import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import type { TeacherStudentSummary } from '../types';
import { seatLabel } from '../lib/classLink';
import { BUSY_HINT, resetStudentPin } from '../lib/gasClient';

interface ResetPinDialogProps {
  student: TeacherStudentSummary;
  classId: string;
  teacherPin: string;
  onClose: () => void;
}

export function ResetPinDialog({ student, classId, teacherPin, onClose }: ResetPinDialogProps) {
  const [newPin, setNewPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^\d{4}$/.test(newPin)) {
      setError('請輸入 4 位數字');
      return;
    }
    setLoading(true);
    try {
      await resetStudentPin(teacherPin, classId, student, newPin);
      setDone(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '連線失敗';
      setError(
        msg.includes('INVALID_TEACHER_PIN')
          ? '老師密碼已經變更，請回首頁重新進入戰情室'
          : msg.includes('TOO_MANY_ATTEMPTS')
            ? '老師密碼被連續輸錯，暫時鎖住了，請 10 分鐘後再試'
            : msg.includes('STUDENT_NOT_FOUND')
              ? '名冊裡找不到這位學生，請按「重新整理試算表數據」後再試'
              : msg.includes('UNKNOWN_ACTION')
                ? '後端還沒更新到支援重設的版本，請聯絡平台管理老師'
                : msg === 'BUSY'
                  ? BUSY_HINT
                  : `重設沒有完成（${msg}），請再按一次`,
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-pin-title"
        className="paper-card max-w-md w-full p-6 space-y-4 animate-fadeIn"
      >
        <h3 id="reset-pin-title" className="text-lg font-extrabold text-[#1e3a5f] flex items-center gap-2">
          <KeyRound className="w-5 h-5 shrink-0 text-[#c84b31]" />
          <span>
            重設通關碼：{student.nickname}
            <span className="whitespace-nowrap">（{seatLabel(student)}）</span>
          </span>
        </h3>

        {done ? (
          <>
            <div role="status" className="p-4 rounded-xl bg-[#eaf5ef] border border-[#b7e4c7] text-center">
              <div className="text-sm font-bold text-[#2d6a4f]">✅ 重設完成，請把新的通關碼告訴學生</div>
              <div className="mt-2 text-4xl font-black tracking-[0.3em] pl-[0.3em] text-[#1e3a5f]">{newPin}</div>
            </div>
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className="neo-press w-full py-2.5 rounded-full bg-[#1e3a5f] text-white text-sm font-bold cursor-pointer"
            >
              完成
            </button>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-sm text-slate-600 leading-relaxed">
              重設後舊的通關碼馬上失效，如果帳號被鎖住也會一起解鎖，練習紀錄和錯字本都不會變
            </p>
            <div>
              <label htmlFor="reset-pin-input" className="block text-sm font-bold text-slate-700 mb-1">
                新的通關碼（4 位數字）
              </label>
              <input
                id="reset-pin-input"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                maxLength={4}
                value={newPin}
                onChange={(e) => {
                  setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                  setError('');
                }}
                className="w-full px-3 py-2.5 rounded-xl border border-[#d6c9b2] bg-white text-2xl text-center tracking-[0.35em] font-bold focus:outline-none focus:border-[#1e3a5f]"
              />
            </div>
            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-[#fdf0ec] border border-[#f5c2b6] text-sm text-[#c84b31] font-semibold"
              >
                {error}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={onClose}
                className="px-5 py-2.5 rounded-full border border-[#d6c9b2] bg-white text-sm font-bold text-slate-600 cursor-pointer disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={loading}
                className="neo-press px-5 py-2.5 rounded-full bg-[#c84b31] text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {loading ? '重設中…' : '確定重設'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
