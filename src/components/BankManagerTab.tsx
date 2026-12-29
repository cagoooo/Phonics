import { useMemo, useRef, useState } from 'react';
import { Download, Upload, Plus, Search, RefreshCw, KeyRound, Trash2 } from 'lucide-react';
import type { Question, QuestionCategory, QuestionType } from '../types';
import { exportQuestionsToCsv, parseQuestionsFromCsv } from '../lib/csv';
import { loadGeminiKey, saveGeminiKey } from '../lib/storage';
import { QuestionSourceNote } from './QuestionSourceNote';

interface BankManagerTabProps {
  builtinQuestions: Question[];
  customQuestions: Question[];
  onAddCustomQuestion: (q: Question) => void;
  onImportCustomQuestions: (qs: Question[]) => void;
  onDeleteCustomQuestion: (id: string) => void;
  onSyncCloudBank: () => Promise<number>;
}

export function BankManagerTab({
  builtinQuestions,
  customQuestions,
  onAddCustomQuestion,
  onImportCustomQuestions,
  onDeleteCustomQuestion,
  onSyncCloudBank,
}: BankManagerTabProps) {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<
    'all' | 'elementary' | 'junior' | 'sound' | 'shape' | 'custom'
  >('all');
  const [syncing, setSyncing] = useState(false);
  const [msg, setMsg] = useState('');

  // 新增自訂題目表單
  const [type, setType] = useState<QuestionType>('sound');
  const [category, setCategory] = useState<QuestionCategory>('校本自訂');
  const [phrase, setPhrase] = useState('');
  const [targetChar, setTargetChar] = useState('');
  const [answer, setAnswer] = useState('');
  const [wrongChoices, setWrongChoices] = useState('');
  const [explanation, setExplanation] = useState('');
  const [strokeTip, setStrokeTip] = useState('');

  // 選配 Gemini API Key
  const [geminiKey, setGeminiKey] = useState(loadGeminiKey());
  const fileRef = useRef<HTMLInputElement>(null);

  const allQuestions = useMemo(
    () => [...customQuestions, ...builtinQuestions],
    [customQuestions, builtinQuestions],
  );
  const customIdSet = useMemo(() => new Set(customQuestions.map((q) => q.id)), [customQuestions]);

  const elementaryBuiltinCount = useMemo(
    () => builtinQuestions.filter((q) => q.level !== 'junior').length,
    [builtinQuestions],
  );
  const juniorBuiltinCount = useMemo(
    () => builtinQuestions.filter((q) => q.level === 'junior').length,
    [builtinQuestions],
  );

  const filtered = useMemo(() => {
    const kw = search.trim();
    return allQuestions.filter((q) => {
      if (filterType === 'elementary' && q.level === 'junior') return false;
      if (filterType === 'junior' && q.level !== 'junior') return false;
      if (filterType === 'sound' && q.type !== 'sound') return false;
      if (filterType === 'shape' && q.type !== 'shape') return false;
      if (filterType === 'custom' && !customIdSet.has(q.id)) return false;
      if (!kw) return true;
      return (
        q.phrase.includes(kw) ||
        q.targetChar.includes(kw) ||
        q.answer.includes(kw) ||
        q.category.includes(kw) ||
        q.explanation.includes(kw)
      );
    });
  }, [allQuestions, customIdSet, filterType, search]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    const dist = wrongChoices
      .split(/[,，|、\s]+/)
      .map((s) => s.trim())
      .filter((s) => s && s !== answer.trim());
    if (!phrase.trim() || !targetChar.trim() || !answer.trim() || dist.length < 3) {
      setMsg('請填妥詞語、考點、正解，以及至少 3 個干擾選項（以逗號分隔）');
      return;
    }
    const q: Question = {
      id: `C${Date.now().toString(36).toUpperCase()}`,
      type,
      category,
      difficulty: 2,
      phrase: phrase.trim(),
      targetChar: targetChar.trim(),
      targetIndex: type === 'sound' ? phrase.trim().indexOf(targetChar.trim()) : undefined,
      answer: answer.trim(),
      choices: [answer.trim(), dist[0], dist[1], dist[2]],
      explanation: explanation.trim() || '校本自訂練習題',
      strokeTip: strokeTip.trim() || undefined,
      source: '校本自訂',
    };
    onAddCustomQuestion(q);
    setPhrase('');
    setTargetChar('');
    setAnswer('');
    setWrongChoices('');
    setExplanation('');
    setStrokeTip('');
    setMsg('✅ 已新增至本機自訂題庫！');
  };

  const handleExportCsv = () => {
    const csv = exportQuestionsToCsv(allQuestions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `字音字形題庫_${allQuestions.length}題.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const { questions, errors } = parseQuestionsFromCsv(text);
    if (questions.length > 0) {
      onImportCustomQuestions(questions);
    }
    setMsg(
      `匯入完成：成功 ${questions.length} 題${errors.length > 0 ? `，略過 ${errors.length} 列格式異常` : ''}`,
    );
    e.target.value = '';
  };

  const handleSyncCloud = async () => {
    setSyncing(true);
    setMsg('');
    try {
      const cnt = await onSyncCloudBank();
      setMsg(cnt > 0 ? `✅ 已從學校 Google 試算表同步 ${cnt} 題校本題庫！` : '目前雲端校本題庫尚無額外題目（老師可直接在 Google 試算表新增）');
    } catch {
      setMsg('目前尚未連線到 GAS 雲端題庫，請確認網路或後端網址');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <QuestionSourceNote builtinCount={builtinQuestions.length} />

      {/* 題庫總覽與匯入匯出工具列 */}
      <div className="paper-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-extrabold text-[#1e3a5f]">
            🗂️ 題庫管理與擴充（目前共 {allQuestions.length} 題）
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            內建 <strong>{builtinQuestions.length} 題</strong>自編練習題（國小組 {elementaryBuiltinCount} 題＋國中組 {juniorBuiltinCount} 題）＋ 校本／自訂 <strong>{customQuestions.length} 題</strong>，支援 CSV 與 Google 試算表無限擴充
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncCloud}
            className="px-3.5 py-2 rounded-xl bg-[#2d6a4f] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} /> 同步試算表題庫
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl bg-white border border-[#d6c9b2] text-[#1e3a5f] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#fbf8f1]"
          >
            <Download className="w-3.5 h-3.5" /> 匯出 CSV
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="px-3.5 py-2 rounded-xl bg-white border border-[#d6c9b2] text-[#1e3a5f] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#fbf8f1]"
          >
            <Upload className="w-3.5 h-3.5" /> 匯入 CSV
          </button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleImportCsv} />
        </div>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-[#eaf5ef] border border-[#b7e4c7] text-xs font-bold text-[#1b4332]">
          {msg}
        </div>
      )}

      {/* 新增自訂題目 + 選配 Gemini AI 金鑰 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form onSubmit={handleAdd} className="paper-card p-5 lg:col-span-8 space-y-3">
          <h3 className="text-base font-extrabold text-[#1e3a5f] flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> 快速新增自訂練習題
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">題型</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as QuestionType)}
                className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] text-xs font-bold bg-white"
              >
                <option value="sound">字音題</option>
                <option value="shape">字形題</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">分類</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as QuestionCategory)}
                className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] text-xs font-bold bg-white"
              >
                <option value="校本自訂">校本自訂</option>
                <option value="破音多音字">破音多音字</option>
                <option value="日常易誤讀">日常易誤讀</option>
                <option value="形近字辨析">形近字辨析</option>
                <option value="成語易錯字">成語易錯字</option>
                <option value="綜合精選題">綜合精選題</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">
                {type === 'sound' ? '題目詞語（如：供不應求）' : '題目詞語（用全形括號留空，如：再接再（　））'}
              </label>
              <input
                type="text"
                value={phrase}
                onChange={(e) => setPhrase(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] text-xs"
                placeholder={type === 'sound' ? '供不應求' : '再接再（　）'}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                {type === 'sound' ? '目標國字（如：供）' : '注音提示（如：ㄌㄧˋ）'}
              </label>
              <input
                type="text"
                value={targetChar}
                onChange={(e) => setTargetChar(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                {type === 'sound' ? '正確注音（如：ㄍㄨㄥ）' : '正確國字（如：厲）'}
              </label>
              <input
                type="text"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">3 個干擾選項（逗號分隔）</label>
              <input
                type="text"
                value={wrongChoices}
                onChange={(e) => setWrongChoices(e.target.value)}
                placeholder={type === 'sound' ? 'ㄍㄨㄥˋ,ㄍㄨㄥˇ,ㄎㄨㄥ' : '勵,歷,利'}
                className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="審訂音依據或詞義解析…"
              className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] text-xs"
            />
            <input
              type="text"
              value={strokeTip}
              onChange={(e) => setStrokeTip(e.target.value)}
              placeholder="（選填）魔鬼筆畫提醒…"
              className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] text-xs"
            />
          </div>

          <button
            type="submit"
            className="neo-press px-5 py-2 rounded-full bg-[#1e3a5f] text-white text-xs font-bold cursor-pointer"
          >
            ➕ 加入自訂題庫
          </button>
        </form>

        {/* 選配 Gemini API Key 設定卡 */}
        <div className="paper-card p-5 lg:col-span-4 space-y-3 bg-gradient-to-br from-white to-indigo-50/40">
          <h3 className="text-base font-extrabold text-[#1e3a5f] flex items-center gap-1.5">
            <KeyRound className="w-4 h-4 text-indigo-600" /> 選配 Gemini AI 助教金鑰
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            <strong>不填完全不影響任何測驗、列印與同步功能！</strong>填入你自己的免費 Google AI Studio 金鑰（僅存在你這台瀏覽器本機），即可解鎖錯字本「AI 拆字記憶口訣」與教師端「AI 家長通知信」
          </p>
          <input
            type="password"
            value={geminiKey}
            onChange={(e) => setGeminiKey(e.target.value)}
            placeholder="AIzaSy…（選填）"
            className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] bg-white text-xs"
          />
          <div className="flex items-center justify-between gap-2">
            <a
              href="https://aistudio.google.com/app/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-bold text-indigo-700 hover:underline"
            >
              前往免費申請金鑰 →
            </a>
            <button
              type="button"
              onClick={() => {
                saveGeminiKey(geminiKey);
                setMsg(geminiKey.trim() ? '✅ 已儲存本機 Gemini API 金鑰' : '已清除本機 Gemini API 金鑰');
              }}
              className="shrink-0 whitespace-nowrap px-4 py-1.5 rounded-full bg-indigo-600 text-white text-xs font-bold cursor-pointer"
            >
              儲存設定
            </button>
          </div>
        </div>
      </div>

      {/* 題庫搜尋瀏覽列表 */}
      <div className="paper-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜尋詞語、生字、注音或分類…"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#d6c9b2] text-sm bg-white"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { k: 'all', label: `全部 (${allQuestions.length})` },
              { k: 'elementary', label: `🏫 國小組 (${elementaryBuiltinCount})` },
              { k: 'junior', label: `🎓 國中組 (${juniorBuiltinCount})` },
              { k: 'sound', label: '字音' },
              { k: 'shape', label: '字形' },
              { k: 'custom', label: `自訂 (${customQuestions.length})` },
            ].map((f) => (
              <button
                key={f.k}
                type="button"
                onClick={() =>
                  setFilterType(
                    f.k as 'all' | 'elementary' | 'junior' | 'sound' | 'shape' | 'custom',
                  )
                }
                className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer ${
                  filterType === f.k
                    ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                    : 'bg-white text-slate-700 border-[#d6c9b2]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="text-xs text-slate-500">
          符合條件：{filtered.length} 題（顯示前 80 筆，建議用上方搜尋快速定位）
        </div>

        <div className="divide-y divide-[#efe8da] max-h-[520px] overflow-y-auto pr-1">
          {filtered.slice(0, 80).map((q) => (
            <div key={q.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-mono text-slate-400">{q.id}</span>
                  {q.level === 'junior' && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#fdf0ec] text-[#c84b31]">
                      🎓 國中組
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                      q.type === 'sound' ? 'bg-blue-50 text-[#1e3a5f]' : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {q.type === 'sound' ? '字音' : '字形'} · {q.category}
                  </span>
                  <span className="font-kai text-base font-bold text-[#1e3a5f]">{q.phrase}</span>
                  <span className="text-xs text-slate-500">考：{q.targetChar}</span>
                  <span className="text-sm font-extrabold text-[#2d6a4f]">→ {q.answer}</span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">{q.explanation}</p>
              </div>
              {customIdSet.has(q.id) && (
                <button
                  type="button"
                  onClick={() => onDeleteCustomQuestion(q.id)}
                  className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer self-end sm:self-center"
                  title="刪除此自訂題"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
