import { useMemo, useState } from 'react';
import { ExternalLink, Flame, Printer, Sparkles, CheckCircle2, RotateCcw, PenTool } from 'lucide-react';
import type { Question, WrongWordEntry } from '../types';
import { getMoeEvidenceText, getQuestionDictUrl } from '../data/moeReference';
import { getMoeStrokeUrl } from '../data/questions';
import { generateMnemonicTip } from '../lib/geminiClient';
import { loadAiTipsCache, saveAiTip } from '../lib/storage';
import { ReportQuestion } from './ReportQuestion';
import { HandwritingPad } from './HandwritingPad';

interface WrongBookTabProps {
  allQuestions: Question[];
  wrongBook: WrongWordEntry[];
  onStartWrongReview: (questionIds?: string[], label?: string) => void;
  onPrintWrongSheet: (questions: Question[], filterLabel?: string) => void;
  onReopenWord: (questionId: string) => void;
}

type FilterMode = 'active' | 'due' | 'sound' | 'shape' | 'elementary' | 'junior' | 'mastered';

const FILTER_LABELS: Record<FilterMode, string> = {
  active: '全部待攻克',
  due: '今日到期',
  sound: '待攻克・字音',
  shape: '待攻克・字形',
  elementary: '國小組',
  junior: '國中組',
  mastered: '全部待攻克',
};

export function WrongBookTab({
  allQuestions,
  wrongBook,
  onStartWrongReview,
  onPrintWrongSheet,
  onReopenWord,
}: WrongBookTabProps) {
  const [filter, setFilter] = useState<FilterMode>('active');
  const [aiTips, setAiTips] = useState<Record<string, string>>(loadAiTipsCache());
  const [loadingTipId, setLoadingTipId] = useState<string>('');
  const [practicePadId, setPracticePadId] = useState<string>('');
  const [aiErr, setAiErr] = useState<string>('');

  const qMap = useMemo(() => {
    const m = new Map<string, Question>();
    allQuestions.forEach((q) => m.set(q.id, q));
    return m;
  }, [allQuestions]);

  const nowMs = Date.now();
  const rows = useMemo(() => {
    return wrongBook
      .map((entry) => ({ entry, q: qMap.get(entry.questionId) }))
      .filter((x): x is { entry: WrongWordEntry; q: Question } => Boolean(x.q))
      .filter(({ entry, q }) => {
        if (filter === 'active') return entry.status === 'active';
        if (filter === 'due')
          return entry.status === 'active' && new Date(entry.nextReviewAt).getTime() <= nowMs;
        if (filter === 'sound') return entry.status === 'active' && q.type === 'sound';
        if (filter === 'shape') return entry.status === 'active' && q.type === 'shape';
        if (filter === 'elementary') return entry.status === 'active' && (q.level ?? 'elementary') === 'elementary';
        if (filter === 'junior') return entry.status === 'active' && q.level === 'junior';
        return entry.status === 'mastered';
      })
      .sort((a, b) => b.entry.wrongCount - a.entry.wrongCount);
  }, [wrongBook, qMap, filter, nowMs]);

  const activeQuestions = useMemo(
    () =>
      wrongBook
        .filter((e) => e.status === 'active')
        .sort((a, b) => b.wrongCount - a.wrongCount)
        .map((e) => qMap.get(e.questionId))
        .filter((q): q is Question => Boolean(q)),
    [wrongBook, qMap],
  );

  const isFilteredActive = filter !== 'active' && filter !== 'mastered';
  const targetQuestions = useMemo(
    () => (filter === 'mastered' ? activeQuestions : rows.map((r) => r.q)),
    [filter, activeQuestions, rows],
  );
  const targetFilterLabel = isFilteredActive ? FILTER_LABELS[filter] : undefined;

  const handleGenerateTip = async (q: Question) => {
    setAiErr('');
    setLoadingTipId(q.id);
    try {
      const tip = await generateMnemonicTip(q);
      setAiTips(saveAiTip(q.id, tip));
    } catch (err) {
      setAiErr(err instanceof Error ? err.message : '無法產生 AI 記憶口訣');
    } finally {
      setLoadingTipId('');
    }
  };

  return (
    <div className="space-y-5">
      {/* 頂部操作列 */}
      <div className="paper-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-extrabold text-[#1e3a5f]">📕 艾賓浩斯錯字攻克本</h2>
          <p className="text-xs text-slate-600 mt-1">
            每次答錯自動排程複習（1 天 → 3 天 → 7 天），同一題<strong>連續答對 3 次</strong>才算真正攻克！
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={targetQuestions.length === 0}
            onClick={() =>
              onStartWrongReview(
                isFilteredActive ? targetQuestions.map((q) => q.id) : undefined,
                targetFilterLabel ? `錯題消滅戰：${targetFilterLabel}` : undefined,
              )
            }
            className="neo-press px-4 py-2.5 rounded-full bg-[#c84b31] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Flame className="w-4 h-4" />
            {targetFilterLabel
              ? `消滅「${targetFilterLabel}」（${targetQuestions.length}）`
              : `開始錯題消滅戰（${targetQuestions.length}）`}
          </button>
          <button
            type="button"
            disabled={targetQuestions.length === 0}
            onClick={() => onPrintWrongSheet(targetQuestions, targetFilterLabel)}
            className="neo-press px-4 py-2.5 rounded-full bg-[#1e3a5f] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            {targetFilterLabel
              ? `印出「${targetFilterLabel}」加強卷（${targetQuestions.length}）`
              : '印出個人錯字加強卷'}
          </button>
        </div>
      </div>

      {/* 篩選膠囊 */}
      <div className="flex flex-wrap gap-2">
        {[
          { k: 'active', label: `全部待攻克 (${wrongBook.filter((w) => w.status === 'active').length})` },
          {
            k: 'due',
            label: `今日到期 (${wrongBook.filter((w) => w.status === 'active' && new Date(w.nextReviewAt).getTime() <= nowMs).length})`,
          },
          { k: 'sound', label: `待攻克・字音 (${activeQuestions.filter((q) => q.type === 'sound').length})` },
          { k: 'shape', label: `待攻克・字形 (${activeQuestions.filter((q) => q.type === 'shape').length})` },
          ...(activeQuestions.some((q) => q.level === 'junior')
            ? [
                {
                  k: 'elementary',
                  label: `🏫 國小組 (${activeQuestions.filter((q) => (q.level ?? 'elementary') === 'elementary').length})`,
                },
                {
                  k: 'junior',
                  label: `🎓 國中組 (${activeQuestions.filter((q) => q.level === 'junior').length})`,
                },
              ]
            : []),
          { k: 'mastered', label: `🏆 已攻克榮譽牆 (${wrongBook.filter((w) => w.status === 'mastered').length})` },
        ].map((tab) => (
          <button
            key={tab.k}
            type="button"
            onClick={() => setFilter(tab.k as FilterMode)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold border cursor-pointer transition ${
              filter === tab.k
                ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                : 'bg-white text-slate-700 border-[#d6c9b2] hover:bg-[#f3ede0]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {aiErr && (
        <div className="p-3 rounded-xl bg-[#fdf0ec] border border-[#f2b8a8] text-xs font-semibold text-[#c84b31]">
          {aiErr}
        </div>
      )}

      {/* 錯字清單 */}
      {rows.length === 0 ? (
        <div className="paper-card p-10 text-center space-y-2">
          <div className="text-4xl">{filter === 'mastered' ? '🌱' : '🎉'}</div>
          <div className="font-extrabold text-[#1e3a5f] text-base">
            {filter === 'mastered' ? '還沒有移入榮譽牆的錯字' : '這個分類目前乾乾淨淨，沒有待攻克錯字！'}
          </div>
          <p className="text-xs text-slate-500">
            去「實戰道場」刷題時，只要答錯就會自動幫你整理在這裡，越練弱點越少～
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 lg:gap-5">
          {rows.map(({ entry, q }) => (
            <div key={q.id} className="paper-card p-4 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        q.type === 'sound'
                          ? 'bg-blue-50 text-[#1e3a5f]'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {q.type === 'sound' ? '字音' : '字形'} · {q.category}
                    </span>
                    {q.level === 'junior' && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#fdf0ec] text-[#c84b31]">
                        🎓 國中組
                      </span>
                    )}
                    <span className="text-[11px] font-bold text-[#c84b31]">
                      累計錯 {entry.wrongCount} 次
                    </span>
                  </div>

                  {/* 連對 3 次進度點 */}
                  <div className="flex items-center gap-1" title="連續答對 3 次即攻克">
                    {[1, 2, 3].map((step) => (
                      <span
                        key={step}
                        className={`w-2.5 h-2.5 rounded-full ${
                          entry.consecutiveCorrect >= step ? 'bg-[#2d6a4f]' : 'bg-[#e5dcc9]'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <div className="font-kai text-2xl font-bold text-[#1e3a5f]">
                    {q.phrase}
                    <span className="text-xs font-sans font-semibold text-slate-500 ml-2">
                      考：{q.targetChar}
                    </span>
                  </div>
                  <div className="px-3 py-0.5 rounded-xl bg-[#eaf5ef] text-[#1b4332] font-extrabold text-lg font-kai">
                    正解：{q.answer}
                  </div>
                </div>

                <p className="text-xs text-slate-700 leading-relaxed">{q.explanation}</p>
                {getMoeEvidenceText(q) && (
                  <p className="text-xs font-semibold text-[#2d6a4f]">📖 依據：{getMoeEvidenceText(q)}</p>
                )}
                {q.strokeTip && (
                  <div className="text-xs font-bold text-[#c84b31] bg-[#fdf0ec] px-3 py-1.5 rounded-xl">
                    ✍️ {q.strokeTip}
                  </div>
                )}

                {aiTips[q.id] && (
                  <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-950 whitespace-pre-wrap leading-relaxed">
                    <div className="font-bold text-indigo-700 mb-1">✨ AI 秒懂記憶口訣</div>
                    {aiTips[q.id]}
                  </div>
                )}
                <ReportQuestion questionId={q.id} phrase={q.phrase} answer={q.answer} />

                {q.type === 'shape' && practicePadId === q.id && (
                  <div className="flex justify-center pt-2">
                    <HandwritingPad
                      targetChar={q.answer}
                      hintZhuyin={q.targetChar}
                      strokeTip={q.strokeTip}
                      size={210}
                      defaultShowOverlay={false}
                    />
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-[#efe8da] flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5 flex-wrap">
                  <a
                    href={getQuestionDictUrl(q)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-lg bg-[#fbf8f1] border border-[#d6c9b2] text-[11px] font-bold text-[#1e3a5f] inline-flex items-center gap-1"
                  >
                    辭典 <ExternalLink className="w-3 h-3" />
                  </a>
                  {q.type === 'shape' && (
                    <>
                      <a
                        href={getMoeStrokeUrl(q.answer)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-[#fbf8f1] border border-[#d6c9b2] text-[11px] font-bold text-[#c84b31] inline-flex items-center gap-1"
                      >
                        筆順 <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setPracticePadId((cur) => (cur === q.id ? '' : q.id))}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                          practicePadId === q.id
                            ? 'bg-[#c84b31] text-white border-[#c84b31]'
                            : 'bg-[#fdf0ec] text-[#c84b31] border-[#f2b8a8]'
                        }`}
                      >
                        <PenTool className="w-3 h-3" /> {practicePadId === q.id ? '收起手寫' : '九宮格練寫'}
                      </button>
                    </>
                  )}
                </div>

                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={loadingTipId === q.id}
                    onClick={() => handleGenerateTip(q)}
                    className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    {loadingTipId === q.id ? '生成中…' : 'AI 口訣'}
                  </button>
                  {entry.status === 'mastered' && (
                    <button
                      type="button"
                      onClick={() => onReopenWord(q.id)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" /> 重新複習
                    </button>
                  )}
                  {entry.status === 'mastered' && (
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#2d6a4f]">
                      <CheckCircle2 className="w-3.5 h-3.5" /> 已攻克
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
