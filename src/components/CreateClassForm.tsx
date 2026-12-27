import { useState } from 'react';
import type { ClassInfo } from '../types';
import { BUSY_HINT, createClass } from '../lib/gasClient';

interface CreateClassFormProps {
  onCreated: (info: ClassInfo, pin: string) => Promise<void>;
}

const FIELD =
  'w-full px-3.5 py-2.5 rounded-xl border border-[#d6c9b2] bg-white text-sm focus:outline-none focus:border-[#1e3a5f]';

export function CreateClassForm({ onCreated }: CreateClassFormProps) {
  const [className, setClassName] = useState('');
  const [pin, setPin] = useState('');
  const [pinAgain, setPinAgain] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!className.trim()) {
      setError('請填寫班級名稱');
      return;
    }
    if (pin.trim().length < 6) {
      setError('密碼至少要 6 碼，避免被學生猜到');
      return;
    }
    if (pin !== pinAgain) {
      setError('兩次輸入的密碼不一樣，請再確認');
      return;
    }
    setLoading(true);
    try {
      const info = await createClass(className.trim(), pin.trim());
      await onCreated(info, pin.trim());
    } catch (err) {
      const msg = err instanceof Error ? err.message : '連線失敗';
      setError(
        msg.includes('TOO_MANY_ATTEMPTS')
          ? '目前建立班級的人比較多，請一小時後再試'
          : msg.includes('UNKNOWN_ACTION')
            ? '後端還沒更新到支援班級連結的版本，請聯絡平台管理老師'
            : msg === 'BUSY'
              ? BUSY_HINT
              : `建立失敗（${msg}），請稍後再試`,
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="new-class-name" className="block text-xs font-bold text-slate-700 mb-1">
          班級名稱
        </label>
        <input
          id="new-class-name"
          type="text"
          maxLength={20}
          autoComplete="off"
          value={className}
          onChange={(e) => setClassName(e.target.value)}
          placeholder="例：小小語文隊"
          className={FIELD}
          required
        />
        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
          學生加入時會看到這個名稱，建議取隊名就好，不要寫校名或學生姓名
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="new-class-pin" className="block text-xs font-bold text-slate-700 mb-1">
            自訂老師密碼（至少 6 碼）
          </label>
          <input
            id="new-class-pin"
            type="password"
            autoComplete="new-password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            className={FIELD}
            required
          />
        </div>
        <div>
          <label htmlFor="new-class-pin2" className="block text-xs font-bold text-slate-700 mb-1">
            再輸入一次密碼
          </label>
          <input
            id="new-class-pin2"
            type="password"
            autoComplete="new-password"
            value={pinAgain}
            onChange={(e) => setPinAgain(e.target.value)}
            className={FIELD}
            required
          />
        </div>
      </div>
      {error && (
        <div className="p-3 rounded-xl bg-[#fdf0ec] border border-[#f5c2b6] text-xs font-semibold text-[#c84b31]">
          {error}
        </div>
      )}
      <button
        type="submit"
        disabled={loading}
        className="neo-press w-full py-3 rounded-xl bg-[#2d6a4f] text-white font-bold text-sm cursor-pointer disabled:opacity-50"
      >
        {loading ? '建立中…' : '✨ 建立班級並產生連結'}
      </button>
    </form>
  );
}
