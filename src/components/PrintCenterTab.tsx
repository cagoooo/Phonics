import { useEffect, useMemo, useState } from 'react';
import { Printer, FileCheck2, FileText, BookMarked, Zap } from 'lucide-react';
import type {
  LevelScope,
  PrintJobConfig,
  Question,
  QuestionCategory,
  QuestionType,
  WrongWordEntry,
} from '../types';
import { buildQuizSet } from '../data/questions';
import { filterByLevelScope, getLevelMeta } from '../lib/level';
import { loadPrintHeaderOrg, savePrintHeaderOrg } from '../lib/storage';

interface PrintCenterTabProps {
  levelScope: LevelScope;
  scopedQuestions: Question[];
  allQuestions: Question[];
  wrongBook: WrongWordEntry[];
  studentLabel: string;
  defaultHeaderOrg?: string;
  onTriggerPrint: (job: PrintJobConfig) => void;
}

type WrongPrintFilter = 'all' | 'shape' | 'sound' | 'level';

export function PrintCenterTab({
  levelScope,
  scopedQuestions,
  allQuestions,
  wrongBook,
  studentLabel,
  defaultHeaderOrg = '',
  onTriggerPrint,
}: PrintCenterTabProps) {
  const levelMeta = getLevelMeta(levelScope);
  const [paperLayout, setPaperLayout] = useState<'horizontal' | 'vertical'>('horizontal');
  const [headerOrg, setHeaderOrg] = useState<string>(() => loadPrintHeaderOrg() || defaultHeaderOrg);
  const [seedQuestions, setSeedQuestions] = useState<Question[]>(() =>
    buildQuizSet(scopedQuestions, { type: 'mixed', category: 'all', difficulty: 0, count: 200 }),
  );
  const [customType, setCustomType] = useState<QuestionType | 'mixed'>('mixed');
  const [customCategory, setCustomCategory] = useState<QuestionCategory | 'all'>('成語易錯字');
  const [customCount, setCustomCount] = useState<number>(50);
  const [customQuestions, setCustomQuestions] = useState<Question[]>(() =>
    buildQuizSet(scopedQuestions, { type: 'mixed', category: '成語易錯字', difficulty: 0, count: 50 }),
  );
  const [wrongFilter, setWrongFilter] = useState<WrongPrintFilter>('all');

  useEffect(() => {
    if (!loadPrintHeaderOrg() && defaultHeaderOrg) {
      setHeaderOrg(defaultHeaderOrg);
    }
  }, [defaultHeaderOrg]);

  // 切換國小組／國中組／跨組挑戰時，重新依新組別抽卷
  useEffect(() => {
    setSeedQuestions(
      buildQuizSet(scopedQuestions, { type: 'mixed', category: 'all', difficulty: 0, count: 200 }),
    );
    setCustomQuestions(
      buildQuizSet(scopedQuestions, {
        type: customType,
        category: customCategory,
        difficulty: 0,
        count: customCount,
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levelScope, scopedQuestions]);

  const regenerate200 = () => {
    setSeedQuestions(
      buildQuizSet(scopedQuestions, { type: 'mixed', category: 'all', difficulty: 0, count: 200 }),
    );
  };

  const regenerateCustom = (
    nextType: QuestionType | 'mixed',
    cat: QuestionCategory | 'all',
    cnt: number,
  ) => {
    setCustomType(nextType);
    setCustomCategory(cat);
    setCustomCount(cnt);
    setCustomQuestions(
      buildQuizSet(scopedQuestions, { type: nextType, category: cat, difficulty: 0, count: cnt }),
    );
  };

  const activeWrongQuestions = useMemo(
    () =>
      wrongBook
        .filter((w) => w.status === 'active')
        .sort((a, b) => b.wrongCount - a.wrongCount)
        .map((w) => allQuestions.find((q) => q.id === w.questionId))
        .filter((q): q is Question => Boolean(q)),
    [wrongBook, allQuestions],
  );

  const shapeWrongQuestions = useMemo(
    () => activeWrongQuestions.filter((q) => q.type === 'shape'),
    [activeWrongQuestions],
  );
  const soundWrongQuestions = useMemo(
    () => activeWrongQuestions.filter((q) => q.type === 'sound'),
    [activeWrongQuestions],
  );
  const levelWrongQuestions = useMemo(
    () => filterByLevelScope(activeWrongQuestions, levelScope),
    [activeWrongQuestions, levelScope],
  );

  const filteredWrongQuestions =
    wrongFilter === 'shape'
      ? shapeWrongQuestions
      : wrongFilter === 'sound'
        ? soundWrongQuestions
        : wrongFilter === 'level'
          ? levelWrongQuestions
          : activeWrongQuestions;

  const resolvedHeaderOrg = headerOrg.trim() || undefined;
  const customTypeLabel =
    customType === 'sound' ? '純字音' : customType === 'shape' ? '純字形' : '字音字形';

  return (
    <div className="space-y-6">
      <div className="paper-card p-5 bg-gradient-to-r from-[#fbf8f1] to-white border-l-4 border-l-[#1e3a5f]">
        <h2 className="text-lg font-extrabold text-[#1e3a5f]">🖨️ 正式比賽紙本模擬卷中心</h2>
        <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
          全國語文競賽採<strong>紙本手寫、限時 10 分鐘、藍黑筆不可塗改</strong>！這裡採用瀏覽器原生高解析排版（標楷體），點按鈕後選「列印」或「另存為 PDF」即可直接印出不跑版、不斷字的標準模擬卷～
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-extrabold text-[#1e3a5f]">考卷排版方向：</span>
          <button
            type="button"
            onClick={() => setPaperLayout('horizontal')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold border cursor-pointer transition ${
              paperLayout === 'horizontal'
                ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                : 'bg-white text-slate-700 border-[#d6c9b2]'
            }`}
          >
            📄 橫書四欄好讀版（日常練寫）
          </button>
          <button
            type="button"
            onClick={() => setPaperLayout('vertical')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold border cursor-pointer transition ${
              paperLayout === 'vertical'
                ? 'bg-[#c84b31] text-white border-[#c84b31]'
                : 'bg-white text-slate-700 border-[#d6c9b2]'
            }`}
          >
            🏛️ 直書正式賽卷版（右至左擬真考場）
          </button>
        </div>
        <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-2">
          <label htmlFor="print-header-org" className="text-xs font-extrabold text-[#1e3a5f] shrink-0">
            🏫 考卷抬頭校名／單位（選填）：
          </label>
          <input
            id="print-header-org"
            type="text"
            value={headerOrg}
            onChange={(e) => {
              setHeaderOrg(e.target.value);
              savePrintHeaderOrg(e.target.value);
            }}
            placeholder="留空預設石門國小，外校國中／國小老師可自填校名與班隊名稱"
            className="flex-1 max-w-lg px-3 py-1.5 rounded-xl border border-[#d6c9b2] bg-white text-xs text-slate-800 focus:outline-none focus:border-[#1e3a5f]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 卡片 1：正式 200 題模擬卷 + 教師紅字解答卷 */}
        <div className="paper-card p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="px-2.5 py-0.5 rounded-full bg-[#fdf0ec] text-[#c84b31] text-xs font-extrabold">
                全國賽標準格式 · {levelMeta.icon} {levelMeta.label}
              </span>
              <h3 className="text-base font-extrabold text-[#1e3a5f] mt-2">
                📄 {levelMeta.label} 10 分鐘 200 題正式模擬卷（100 字音＋100 字形）
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                同組抽題可分別印出「學生手寫卷」與「教師紅字解答卷」，題號 100% 對應、批改超輕鬆
              </p>
            </div>
            <FileText className="w-7 h-7 text-[#1e3a5f] shrink-0" />
          </div>

          <div className="p-3 rounded-xl bg-[#fbf8f1] border border-[#e5dcc9] text-xs text-slate-700 flex items-center justify-between">
            <span>
              目前卷面已備妥：<strong>{seedQuestions.length} 題</strong>（首題：{seedQuestions[0]?.phrase}）
            </span>
            <button
              type="button"
              onClick={regenerate200}
              className="shrink-0 whitespace-nowrap px-3 py-1 rounded-lg bg-white border border-[#d6c9b2] font-bold text-[#1e3a5f] cursor-pointer hover:bg-[#f3ede0]"
            >
              🎲 重新換一份卷
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() =>
                onTriggerPrint({
                  kind: 'mock200',
                  title: levelMeta.paperTitle,
                  subtitle: '時間：10 分鐘 ｜ 滿分：100 分（每字 0.5 分） ｜ 限用藍黑原子筆，塗改一律不計分',
                  questions: seedQuestions,
                  showAnswers: false,
                  studentLabel,
                  headerOrg: resolvedHeaderOrg,
                  layout: paperLayout,
                })
              }
              className="neo-press py-3 px-4 rounded-xl bg-[#1e3a5f] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" /> 列印學生手寫卷
            </button>

            <button
              type="button"
              onClick={() =>
                onTriggerPrint({
                  kind: 'answer200',
                  title: levelMeta.paperAnswerTitle,
                  subtitle: '與同組學生手寫卷題號完全對應，依教育部《一字多音審訂表》與標準字體校對',
                  questions: seedQuestions,
                  showAnswers: true,
                  studentLabel,
                  headerOrg: resolvedHeaderOrg,
                  layout: paperLayout,
                })
              }
              className="neo-press py-3 px-4 rounded-xl bg-[#c84b31] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <FileCheck2 className="w-4 h-4" /> 列印教師解答卷
            </button>
          </div>
        </div>

        {/* 卡片 2：個人專屬錯字加強卷 */}
        <div className="paper-card p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#eaf5ef] text-[#2d6a4f] text-xs font-extrabold">
                  個人弱點精準打擊
                </span>
                <h3 className="text-base font-extrabold text-[#1e3a5f] mt-2">
                  📕 個人專屬錯字手寫加強卷（共 {activeWrongQuestions.length} 題待攻克）
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  自動抓出你的錯字攻克本，可單印字形、字音或目前組別錯字，每題附手寫格與魔鬼筆畫提醒！
                </p>
              </div>
              <BookMarked className="w-7 h-7 text-[#2d6a4f] shrink-0" />
            </div>

            {activeWrongQuestions.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['all', `全部 (${activeWrongQuestions.length})`],
                    ['shape', `只印字形 (${shapeWrongQuestions.length})`],
                    ['sound', `只印字音 (${soundWrongQuestions.length})`],
                    ['level', `只印${levelMeta.shortLabel} (${levelWrongQuestions.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setWrongFilter(key)}
                    className={`px-3 py-1 rounded-full text-xs font-bold border cursor-pointer transition ${
                      wrongFilter === key
                        ? 'bg-[#2d6a4f] text-white border-[#2d6a4f]'
                        : 'bg-white text-slate-700 border-[#d6c9b2] hover:bg-[#f3ede0]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={filteredWrongQuestions.length === 0}
            onClick={() =>
              onTriggerPrint({
                kind: 'wrongSheet',
                title:
                  wrongFilter === 'shape'
                    ? '個人專屬「字形」錯字加強訂正卷'
                    : wrongFilter === 'sound'
                      ? '個人專屬「字音」錯字加強訂正卷'
                      : wrongFilter === 'level'
                        ? `個人專屬「${levelMeta.label}」錯字加強訂正卷`
                        : '個人專屬字音字形錯字加強訂正卷',
                subtitle: '針對待攻克弱點自動生成，請以正楷工整訂正 3 遍並熟記筆畫與審訂音',
                questions: filteredWrongQuestions,
                showAnswers: true,
                studentLabel,
                headerOrg: resolvedHeaderOrg,
              })
            }
            className="neo-press w-full py-3 px-4 rounded-xl bg-[#2d6a4f] text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            {filteredWrongQuestions.length > 0
              ? `列印錯字加強卷（${filteredWrongQuestions.length} 題）`
              : activeWrongQuestions.length > 0
                ? '這個篩選條件下沒有待攻克錯字'
                : '目前沒有待攻克錯字（先去實戰道場練習吧）'}
          </button>
        </div>
      </div>

      {/* 卡片 3：客製主題小考卷 */}
      <div className="paper-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-[#1e3a5f]">
            📝 客製主題週考卷（老師課堂隨堂測驗專用 · {levelMeta.icon} {levelMeta.label}）
          </h3>
          <button
            type="button"
            onClick={() => regenerateCustom('shape', 'all', 100)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#fdf0ec] hover:bg-[#fae2db] border border-[#f2b8a8] text-[#c84b31] text-xs font-extrabold cursor-pointer transition"
          >
            <Zap className="w-3.5 h-3.5" /> 一鍵配卷：{levelMeta.shortLabel}純字形 100 題衝刺卷
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1.5">考題類型</label>
            <div className="flex gap-1.5">
              {(
                [
                  ['mixed', '混合'],
                  ['sound', '純字音'],
                  ['shape', '純字形'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => regenerateCustom(val, customCategory, customCount)}
                  className={`flex-1 py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition ${
                    customType === val
                      ? val === 'shape'
                        ? 'bg-[#c84b31] text-white border-[#c84b31]'
                        : 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                      : 'bg-white text-slate-700 border-[#d6c9b2]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1.5">選擇主題分類</label>
            <select
              value={customCategory}
              onChange={(e) =>
                regenerateCustom(customType, e.target.value as QuestionCategory | 'all', customCount)
              }
              className="w-full px-3 py-2.5 rounded-xl border border-[#d6c9b2] bg-white text-sm font-bold text-[#1e3a5f]"
            >
              <option value="all">全部分類混合</option>
              <option value="破音多音字">破音多音字</option>
              <option value="日常易誤讀">日常易誤讀</option>
              <option value="聲調與鼻音">聲調與鼻音</option>
              <option value="形近字辨析">形近字辨析</option>
              <option value="成語易錯字">成語易錯字</option>
              <option value="綜合精選題">綜合精選題</option>
              <option value="校本自訂">校本自訂</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1.5">題數</label>
            <div className="flex gap-2">
              {[20, 40, 50, 100].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => regenerateCustom(customType, customCategory, n)}
                  className={`flex-1 py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    customCount === n
                      ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                      : 'bg-white text-slate-700 border-[#d6c9b2]'
                  }`}
                >
                  {n} 題
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={customQuestions.length === 0}
            onClick={() =>
              onTriggerPrint({
                kind: 'customQuiz',
                title: `${levelMeta.label}國語${customTypeLabel}主題週考卷（${customCategory === 'all' ? '綜合' : customCategory} ${customQuestions.length} 題）`,
                subtitle: '限用藍黑原子筆作答，塗改不計分',
                questions: customQuestions,
                showAnswers: false,
                studentLabel,
                headerOrg: resolvedHeaderOrg,
                layout: paperLayout,
              })
            }
            className="neo-press px-5 py-2.5 rounded-xl bg-[#1e3a5f] text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-40 cursor-pointer"
          >
            <Printer className="w-4 h-4" /> 列印主題考卷（{customQuestions.length} 題）
          </button>
          <button
            type="button"
            disabled={customQuestions.length === 0}
            onClick={() =>
              onTriggerPrint({
                kind: 'customQuiz',
                title: `${levelMeta.label}國語${customTypeLabel}主題週考卷【解答】（${customCategory === 'all' ? '綜合' : customCategory}）`,
                subtitle: '教師批改對照用',
                questions: customQuestions,
                showAnswers: true,
                studentLabel,
                headerOrg: resolvedHeaderOrg,
                layout: paperLayout,
              })
            }
            className="neo-press px-5 py-2.5 rounded-xl bg-white border-2 border-[#c84b31] text-[#c84b31] text-sm font-bold inline-flex items-center gap-2 disabled:opacity-40 cursor-pointer"
          >
            <FileCheck2 className="w-4 h-4" /> 列印主題解答卷
          </button>
        </div>
      </div>
    </div>
  );
}
