import React from 'react';

interface State {
  hasError: boolean;
  errorMsg: string;
  healFailed: boolean;
}

const CHUNK_RELOAD_FLAG = 'phonics_chunk_reload_attempted';

export function isChunkLoadError(message: string): boolean {
  return /Loading chunk|Failed to fetch dynamically imported module|error loading dynamically imported module|ChunkLoadError|Importing a module script failed/i.test(
    message,
  );
}

async function canReachSite(): Promise<boolean> {
  try {
    return (await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' })).ok;
  } catch {
    return false;
  }
}

export async function attemptChunkSelfHeal(): Promise<boolean> {
  // 斷線也會出現一樣的錯誤，這時清掉快取只會讓離線也打不開
  if (!(await canReachSite())) return false;

  try {
    if (sessionStorage.getItem(CHUNK_RELOAD_FLAG) === '1') {
      return false;
    }
    sessionStorage.setItem(CHUNK_RELOAD_FLAG, '1');
  } catch {
    // Proceed even if sessionStorage unavailable
  }

  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const reg of regs) {
        await reg.unregister();
      }
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // Ignore cleanup errors and reload anyway
  }

  setTimeout(() => {
    window.location.reload();
  }, 900);
  return true;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, errorMsg: '', healFailed: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, errorMsg: error?.message || '未知錯誤' };
  }

  componentDidCatch(error: Error): void {
    const combined = `${error?.message || ''} ${error?.stack || ''}`;
    if (isChunkLoadError(combined)) {
      void attemptChunkSelfHeal().then((healing) => {
        if (!healing) this.setState({ healFailed: true });
      });
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    const { healFailed } = this.state;
    const healing = isChunkLoadError(this.state.errorMsg) && !healFailed;
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#fbf8f1]">
        <div className="paper-card max-w-md w-full p-6 text-center space-y-4">
          <div className="text-4xl">{healing ? '🔄' : '⚠️'}</div>
          <h2 className="text-lg font-bold text-[#1e3a5f]">
            {healing ? '正在同步最新版本…' : '畫面暫時遇到小狀況'}
          </h2>
          <p className="text-sm text-slate-600">
            {healing
              ? '系統偵測到網站剛剛更新了程式檔案，正在自動為你重新載入最新版！'
              : healFailed
                ? '這個畫面還沒下載完成，可能是網路不穩，請確認網路後按下方按鈕，練習紀錄都還在'
                : '別擔心，你的練習紀錄和錯字本都還好好保存在本機裡，點下方按鈕重新整理即可恢復'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-full bg-[#1e3a5f] text-white font-semibold text-sm hover:opacity-90 cursor-pointer"
          >
            重新載入頁面
          </button>
        </div>
      </div>
    );
  }
}
