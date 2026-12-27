import { useEffect, useState } from 'react';
import { RefreshCw, X, Sparkles } from 'lucide-react';
import { createTakeoverGate, isNewerSwVersion } from '../lib/swVersionGate';
import { isQuizActive, subscribeQuizActive } from '../lib/quizActivity';

const ACK_KEY = 'phonics_sw_ack_ver';
const DISMISS_KEY = 'phonics_sw_dismiss_ver';
const LAST_SEEN_KEY = 'phonics_last_seen_build';
const PAGE_BUILD_VERSION = typeof __BUILD_VERSION__ !== 'undefined' ? __BUILD_VERSION__ : '1.0.0-localdev';
const WHATS_NEW = '新增頁內「國中組」切換：內建國中字音 200 題＋魔鬼字形 200 題＋20 組國中破音雙胞胎，全數對齊教育部辭典，紙本模擬卷與派任務連結同步支援';

function getWorkerVersion(worker: ServiceWorker): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const ch = new MessageChannel();
      const timer = setTimeout(() => resolve(null), 1500);
      ch.port1.onmessage = (e) => {
        clearTimeout(timer);
        resolve(typeof e.data?.version === 'string' ? e.data.version : null);
      };
      worker.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
    } catch {
      resolve(null);
    }
  });
}

export function SwUpdateBanner() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [candidateVer, setCandidateVer] = useState<string>('');
  const [quizBusy, setQuizBusy] = useState<boolean>(isQuizActive());
  const [updating, setUpdating] = useState(false);
  const [justUpdatedToast, setJustUpdatedToast] = useState(false);

  useEffect(() => {
    return subscribeQuizActive(setQuizBusy);
  }, []);

  // 換版後的「已更新」友善提示（9 秒自動消失）
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('updateddemo') === '1') {
      setJustUpdatedToast(true);
      const t = setTimeout(() => setJustUpdatedToast(false), 9000);
      return () => clearTimeout(t);
    }
    try {
      const last = localStorage.getItem(LAST_SEEN_KEY);
      if (last && last !== PAGE_BUILD_VERSION && isNewerSwVersion(PAGE_BUILD_VERSION, last)) {
        setJustUpdatedToast(true);
        setTimeout(() => setJustUpdatedToast(false), 9000);
      }
      localStorage.setItem(LAST_SEEN_KEY, PAGE_BUILD_VERSION);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('swdemo') === '1') {
      setCandidateVer('demo-preview');
      return;
    }

    if (!('serviceWorker' in navigator)) return;
    if (import.meta.env.DEV || ['localhost', '127.0.0.1'].includes(window.location.hostname)) {
      return;
    }

    let announcedVersion = '';
    let refreshing = false;
    let mounted = true;
    const justRefreshed = params.has('__sw_refresh');
    const silenceUntil = justRefreshed ? Date.now() + 15000 : 0;

    const inspectWaiting = async (worker: ServiceWorker, reg: ServiceWorkerRegistration) => {
      if (!mounted) return;
      if (Date.now() < silenceUntil) return;
      const active = reg.active || navigator.serviceWorker.controller;
      if (!active) return; // 首次安裝不彈窗

      const [wVer, aVer] = await Promise.all([
        getWorkerVersion(worker),
        getWorkerVersion(active),
      ]);
      const targetVer = wVer || 'unknown-new';
      const currentVer = aVer || PAGE_BUILD_VERSION;

      if (wVer && !isNewerSwVersion(wVer, currentVer)) {
        return; // 假更新或 CDN 殘留：靜默忽略，絕不 SKIP_WAITING
      }
      if (wVer && wVer === PAGE_BUILD_VERSION) {
        return;
      }
      try {
        if (sessionStorage.getItem(ACK_KEY) === targetVer) return;
        if (sessionStorage.getItem(DISMISS_KEY) === targetVer) return;
      } catch {
        // ignore
      }
      if (announcedVersion === targetVer) return;
      announcedVersion = targetVer;
      if (mounted) {
        setWaitingWorker(worker);
        setCandidateVer(targetVer);
      }
    };

    const needsReload = createTakeoverGate(Boolean(navigator.serviceWorker.controller));
    const onControllerChange = () => {
      if (!needsReload() || refreshing) return;
      refreshing = true;
      const url = new URL(window.location.href);
      url.searchParams.set('__sw_refresh', String(Date.now()));
      window.location.replace(url.toString());
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    let regRef: ServiceWorkerRegistration | null = null;
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        regRef = reg;
        if (reg.waiting && navigator.serviceWorker.controller) {
          void inspectWaiting(reg.waiting, reg);
        }
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              void inspectWaiting(nw, reg);
            }
          });
        });
      })
      .catch(() => {
        // SW registration failed silently
      });

    // 每 30 分鐘或切回分頁（間隔 10 分鐘）檢查更新
    let lastCheck = Date.now();
    const checkNow = () => {
      if (!regRef) return;
      const now = Date.now();
      if (now - lastCheck < 10 * 60 * 1000) return;
      lastCheck = now;
      void regRef.update();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkNow();
    };
    const interval = setInterval(() => {
      if (regRef) void regRef.update();
    }, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      mounted = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  const handleUpdate = () => {
    setUpdating(true);
    try {
      if (candidateVer) sessionStorage.setItem(ACK_KEY, candidateVer);
    } catch {
      // ignore
    }
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
      // 安全 8 秒 fallback，絕不清 cache、絕不 unregister
      setTimeout(() => {
        window.location.reload();
      }, 8000);
    } else {
      window.location.reload();
    }
  };

  const handleDismiss = () => {
    try {
      if (candidateVer) sessionStorage.setItem(DISMISS_KEY, candidateVer);
    } catch {
      // ignore
    }
    setWaitingWorker(null);
    setCandidateVer('');
  };

  if (justUpdatedToast && !candidateVer) {
    return (
      <div className="no-print fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-sm z-50 bg-[#2d6a4f] text-white rounded-2xl px-4 py-3 shadow-xl flex items-start gap-3">
        <Sparkles className="w-5 h-5 shrink-0 mt-0.5 text-amber-200" />
        <div className="text-xs leading-relaxed flex-1">
          <div className="font-bold text-sm">已更新到最新版本（v{__APP_VERSION__}）</div>
          <div className="opacity-90 mt-0.5">{WHATS_NEW}</div>
        </div>
        <button
          type="button"
          onClick={() => setJustUpdatedToast(false)}
          className="text-white/80 hover:text-white cursor-pointer p-1"
          aria-label="關閉通知"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  // 學生作答中靜默，等交卷回結果頁再顯示
  if (!candidateVer || quizBusy) return null;

  return (
    <div
      role="status"
      className="no-print fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-sm z-50 neo-card rounded-2xl p-4"
    >
      <span className="absolute -top-2.5 left-4 px-2 py-0.5 rounded-md bg-[#c84b31] text-white text-[10px] font-extrabold tracking-wider -rotate-2 shadow">
        NEW
      </span>
      <div className="flex items-start gap-3 mt-1">
        <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center shrink-0 text-[#1e3a5f]">
          <RefreshCw className={`w-5 h-5 ${updating ? 'animate-spin' : ''}`} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-bold text-[#1e3a5f] text-sm">有新版本可以用了！</div>
          <p className="text-xs text-slate-600 mt-0.5">
            新版題庫與介面已經準備好，建議先把剛寫的資料存好再點更新～
          </p>
          <div className="text-[11px] text-slate-500 mt-1">📦 版本標記：{candidateVer.slice(0, 16)}</div>
          <div className="flex items-center gap-2 mt-3">
            <button
              type="button"
              disabled={updating}
              onClick={handleUpdate}
              className="neo-press px-4 py-1.5 rounded-full bg-[#c84b31] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {updating ? '更新中…' : '立即更新'}
            </button>
            <button
              type="button"
              disabled={updating}
              onClick={handleDismiss}
              className="neo-press px-3.5 py-1.5 rounded-full bg-white border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50"
            >
              稍後再說
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
