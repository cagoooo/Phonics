import { useEffect, useState } from 'react';
import { Cloud, Lock, UserCheck, X, LogOut } from 'lucide-react';
import type { ClassInfo, PracticeRecord, Question, StudentProfile, WrongWordEntry } from '../types';
import { BUSY_HINT, getClassInfo, studentAuth } from '../lib/gasClient';
import { extractClassId, seatLabel } from '../lib/classLink';
import { loadGasUrl, saveGasUrl } from '../lib/storage';

interface StudentAuthModalProps {
  open: boolean;
  onClose: () => void;
  /** 為什麼需要重新登入，例如老師重設了通關碼 */
  notice: string;
  currentProfile: StudentProfile | null;
  activeClass: ClassInfo | null;
  /** 網址帶了班級連結但還沒確認成功（連線失敗或連結有誤） */
  pendingClassLink: string;
  onJoinClass: (info: ClassInfo) => void;
  onLeaveClass: () => void;
  onOpenTeacher: () => void;
  onAuthenticated: (payload: {
    profile: StudentProfile;
    records: PracticeRecord[];
    wrongBook: WrongWordEntry[];
    customQuestions: Question[];
    isNew: boolean;
  }) => void;
  onLogout: () => void;
}

export function StudentAuthModal({
  open,
  onClose,
  notice,
  currentProfile,
  activeClass,
  pendingClassLink,
  onJoinClass,
  onLeaveClass,
  onOpenTeacher,
  onAuthenticated,
  onLogout,
}: StudentAuthModalProps) {
  const [classNo, setClassNo] = useState(currentProfile?.classNo || '');
  const [seatNo, setSeatNo] = useState(currentProfile?.seatNo || '');
  const [nickname, setNickname] = useState(currentProfile?.nickname || '');
  const [pin, setPin] = useState('');
  const [gasUrlInput, setGasUrlInput] = useState(loadGasUrl());
  const [showAdvanced, setShowAdvanced] = useState(!loadGasUrl());
  const [loading, setLoading] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const [classLink, setClassLink] = useState('');

  useEffect(() => {
    if (!pendingClassLink) return;
    setClassLink(pendingClassLink);
    setError('目前讀不到這個班級，請確認網路與連結是否完整，再按一次登入');
  }, [pendingClassLink]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^\d{1,4}$/.test(classNo.trim())) {
      setError('班級請輸入數字（例如 501、602、701、802，測試請輸入 0）');
      return;
    }
    if (!/^\d{1,2}$/.test(seatNo.trim())) {
      setError('座號請輸入 1 到 99 的數字');
      return;
    }
    if (!/^\d{4}$/.test(pin.trim())) {
      setError('通關碼請輸入 4 位數字（記住這組數字，換電腦就能同步！）');
      return;
    }

    if (gasUrlInput.trim()) {
      saveGasUrl(gasUrlInput.trim());
    }
    if (!loadGasUrl()) {
      setError('目前尚未設定後端 GAS 同步網址，你仍可直接關閉視窗以本機模式練習');
      return;
    }

    const linkClassId = activeClass?.classId ?? extractClassId(classLink);
    if (!linkClassId && classLink.trim()) {
      setError('這不是完整的班級連結，請重新複製一次，或直接點老師給的連結');
      return;
    }

    setLoading(true);
    try {
      if (!activeClass && linkClassId) onJoinClass(await getClassInfo(linkClassId));
      const res = await studentAuth(
        {
          classId: linkClassId ?? '',
          classNo: classNo.trim(),
          seatNo: seatNo.trim(),
          pin: pin.trim(),
          nickname: nickname.trim() || `${classNo.trim()}班${seatNo.trim().padStart(2, '0')}號`,
        },
        () => setWaiting(true),
      );
      onAuthenticated(res);
      setPin(''); // 共用電腦登出後，不留給下一位
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '連線失敗';
      if (msg.includes('INVALID_PIN')) {
        setError(
          linkClassId
            ? '這組班級座號已註冊過，但 4 碼通關碼不相符，忘記的話可以請老師到戰情室幫你重設'
            : '通關碼不相符；如果你是用班級連結加入的，請先點老師給的連結再登入，忘記通關碼可以請老師重設',
        );
      } else if (msg.includes('TOO_MANY_ATTEMPTS')) {
        setError('通關碼錯太多次，先休息 10 分鐘再試；忘記的話可以請老師到戰情室重設，馬上就能登入');
      } else if (msg.includes('CLASS_LINK_REQUIRED')) {
        setError('請先加入班級：點老師給的班級連結，或把連結貼到上面的欄位');
      } else if (msg.includes('CLASS_NOT_FOUND')) {
        setError('找不到這個班級，請跟老師確認連結是否正確');
      } else if (msg === 'BUSY') {
        setError(BUSY_HINT);
      } else if (msg === 'TIMEOUT' || msg === 'BAD_RESPONSE') {
        setError('伺服器暫時沒有回應，請等幾秒再按一次登入，你的紀錄仍會安全存在本機');
      } else {
        setError(`同步連線失敗（${msg}），別擔心，你的紀錄仍會安全存在本機！`);
      }
    } finally {
      setLoading(false);
      setWaiting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="paper-card max-w-md w-full p-6 relative animate-fadeIn">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-full text-slate-500 hover:bg-slate-100 cursor-pointer"
          aria-label="關閉"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-2">
          <div className="w-10 h-10 rounded-xl bg-[#1e3a5f] text-white flex items-center justify-center">
            <Cloud className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-extrabold text-[#1e3a5f]">選手雲端同步</h3>
            <p className="text-xs text-slate-500">班級＋座號＋4 碼通關碼，跨裝置同步錯字與紀錄</p>
          </div>
        </div>

        {currentProfile ? (
          <div className="mt-4 space-y-4">
            <div className="p-4 rounded-xl bg-[#eaf5ef] border border-[#b7e4c7] flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-[#2d6a4f]">目前同步中</div>
                <div className="text-base font-extrabold text-[#1e3a5f] mt-0.5">
                  {currentProfile.nickname}（{seatLabel(currentProfile)}）
                </div>
              </div>
              <UserCheck className="w-6 h-6 text-[#2d6a4f]" />
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              每次完成測驗或消滅錯字都會自動同步到學校雲端試算表，指導老師就能即時看到你的努力成果囉～
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => {
                  onLogout();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-50 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                切換帳號／登出
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-full bg-[#1e3a5f] text-white text-sm font-bold cursor-pointer"
              >
                完成
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {notice && (
              <div
                role="status"
                className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-sm font-semibold text-amber-900 leading-relaxed"
              >
                🔑 {notice}
              </div>
            )}
            {activeClass ? (
              <div className="p-3 rounded-xl bg-[#eaf5ef] border border-[#b7e4c7] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#2d6a4f]">你要加入的班級</div>
                  <div className="text-base font-extrabold text-[#1e3a5f] truncate">{activeClass.className}</div>
                </div>
                <button
                  type="button"
                  onClick={onLeaveClass}
                  className="shrink-0 text-xs font-semibold text-slate-600 underline cursor-pointer"
                >
                  不是我的班級
                </button>
              </div>
            ) : (
              <div>
                <label htmlFor="student-class-link" className="block text-xs font-bold text-slate-700 mb-1">
                  班級連結
                </label>
                <input
                  id="student-class-link"
                  type="text"
                  autoComplete="off"
                  value={classLink}
                  onChange={(e) => setClassLink(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] bg-white text-sm focus:outline-none focus:border-[#1e3a5f]"
                  placeholder="點老師給的連結會自動帶入"
                />
                <button
                  type="button"
                  onClick={onOpenTeacher}
                  className="mt-1 text-[11px] font-bold text-[#1e3a5f] underline cursor-pointer"
                >
                  我是老師，要建立班級連結
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">班級（如 501、701）</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={classNo}
                  onChange={(e) => setClassNo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] bg-white text-sm focus:outline-none focus:border-[#1e3a5f]"
                  placeholder="501 / 701"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">座號（如 08）</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={seatNo}
                  onChange={(e) => setSeatNo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] bg-white text-sm focus:outline-none focus:border-[#1e3a5f]"
                  placeholder="08"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                去識別暱稱（公開榜用，例如「王O明」）
              </label>
              <input
                type="text"
                name="display_nickname"
                autoComplete="off"
                maxLength={12}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] bg-white text-sm focus:outline-none focus:border-[#1e3a5f]"
                placeholder="請勿填完整真實姓名，例：王O明"
              />
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                榮譽牆不會公開班級與座號；沒填暱稱會顯示「神秘選手」
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" /> 4 碼通關碼（首次輸入即自動設定）
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] bg-white text-sm tracking-[0.35em] font-bold focus:outline-none focus:border-[#1e3a5f]"
                placeholder="••••"
                required
              />
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="text-xs text-slate-500 underline cursor-pointer"
              >
                {showAdvanced ? '隱藏後端同步網址設定' : '進階：自訂 GAS 同步網址'}
              </button>
              {showAdvanced && (
                <input
                  type="url"
                  value={gasUrlInput}
                  onChange={(e) => setGasUrlInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="mt-1.5 w-full px-3 py-2 rounded-xl border border-[#d6c9b2] bg-slate-50 text-xs focus:outline-none focus:border-[#1e3a5f]"
                />
              )}
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-[#fdf0ec] border border-[#f5c2b6] text-xs text-[#c84b31] font-semibold">
                {error}
              </div>
            )}

            {waiting && (
              <div
                role="status"
                className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 font-semibold"
              >
                現在很多人同時登入，正在幫你排隊，請先不要關掉視窗
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={onClose}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                先不登入，本機直接練
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2.5 rounded-full bg-[#1e3a5f] text-white text-sm font-bold hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                {waiting ? '排隊中…' : loading ? '同步連線中…' : '登入並同步進度'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
