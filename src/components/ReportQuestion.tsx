import { useState } from 'react';
import { Flag } from 'lucide-react';
import { reportQuestion } from '../lib/gasClient';
import { REPORT_REASONS, reportErrorText, type ReportReason } from '../lib/questionReport';
import { loadGasUrl } from '../lib/storage';

/** 這次開站已經回報過的題目，換頁再回來也不用重複回報 */
const reportedIds = new Set<string>();

interface ReportQuestionProps {
  questionId: string;
  phrase: string;
  answer: string;
}

/** 放在每題解析旁邊：看到讀音、字形或說明怪怪的，按一下就能回報 */
export function ReportQuestion({ questionId, phrase, answer }: ReportQuestionProps) {
  const [state, setState] = useState<'closed' | 'open' | 'sending' | 'sent'>(() =>
    reportedIds.has(questionId) ? 'sent' : 'closed',
  );
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  if (!loadGasUrl()) return null;

  if (state === 'sent') {
    return (
      <p role="status" className="text-xs font-semibold text-[#2d6a4f]">
        ✅ 這題已經回報，謝謝你幫忙抓錯！
      </p>
    );
  }

  if (state === 'closed') {
    return (
      <button
        type="button"
        onClick={() => setState('open')}
        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-[#c84b31] underline underline-offset-2 cursor-pointer"
      >
        <Flag className="w-3.5 h-3.5" /> 回報題目錯誤
      </button>
    );
  }

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason) {
      setError('請先選一個原因');
      return;
    }
    setState('sending');
    setError('');
    try {
      await reportQuestion({ questionId, phrase, answer, reason, note: note.trim() });
      reportedIds.add(questionId);
      setState('sent');
    } catch (err) {
      setError(reportErrorText(err instanceof Error ? err.message : ''));
      setState('open');
    }
  };

  return (
    <form
      onSubmit={send}
      // 作答頁用鍵盤選答和換題，填表單時不能誤觸
      onKeyDown={(e) => e.stopPropagation()}
      className="p-3.5 rounded-2xl bg-white border border-[#d6c9b2] space-y-3 text-left"
    >
      <fieldset>
        <legend className="text-sm font-extrabold text-[#1e3a5f]">這題哪裡怪怪的？</legend>
        <div className="flex flex-wrap gap-2 mt-2">
          {REPORT_REASONS.map((r) => (
            <label
              key={r.key}
              className={`px-3 py-2 rounded-full border text-sm font-bold cursor-pointer has-focus-visible:ring-2 has-focus-visible:ring-[#1e3a5f] ${
                reason === r.key ? 'bg-[#1e3a5f] border-[#1e3a5f] text-white' : 'bg-white border-[#d6c9b2] text-slate-700'
              }`}
            >
              <input
                type="radio"
                name={`report-${questionId}`}
                value={r.key}
                checked={reason === r.key}
                onChange={() => setReason(r.key)}
                className="sr-only"
              />
              {r.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block text-xs font-semibold text-slate-600">
        補充說明（可以不填，請不要寫姓名）
        <input
          type="text"
          value={note}
          maxLength={100}
          onChange={(e) => setNote(e.target.value)}
          placeholder="例：和課本寫的不一樣"
          className="mt-1 w-full px-3 py-2 rounded-xl border border-[#d6c9b2] bg-white text-sm text-slate-800"
        />
      </label>
      {error && (
        <p role="alert" className="text-xs font-bold text-[#c84b31]">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={state === 'sending'}
          className="px-5 py-2 rounded-full bg-[#c84b31] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
        >
          {state === 'sending' ? '送出中…' : '送出回報'}
        </button>
        <button
          type="button"
          onClick={() => setState('closed')}
          disabled={state === 'sending'}
          className="px-4 py-2 rounded-full bg-white border border-slate-300 text-slate-700 text-sm font-bold cursor-pointer"
        >
          取消
        </button>
      </div>
    </form>
  );
}
