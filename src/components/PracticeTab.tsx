import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Volume2,
  VolumeX,
  RotateCcw,
  Sparkles,
  Play,
  Layers,
  Keyboard,
  PenTool,
  Flame,
  Trophy,
  Zap,
} from 'lucide-react';
import type { PracticeMode, PracticeRecord, Question, QuestionCategory, QuestionType, WrongWordEntry } from '../types';
import { buildQuizSet, getMoeDictUrl, getMoeStrokeUrl } from '../data/questions';
import { calculateCompetitionScore, calculateSpeedQpm } from '../lib/scoring';
import { getDueWrongWords } from '../lib/srs';
import {
  ZHUYIN_FINALS,
  ZHUYIN_INITIALS,
  ZHUYIN_MEDIALS,
  ZHUYIN_TONES,
  assembleZhuyin,
  compareZhuyin,
} from '../lib/zhuyin';
import { playCorrectFx, playTimeUpBell, playWarningChime, playWrongFx } from '../lib/soundFx';
import { loadSoundEnabled, saveSoundEnabled } from '../lib/storage';
import { setQuizActive } from '../lib/quizActivity';

interface PracticeTabProps {
  allQuestions: Question[];
  wrongBook: WrongWordEntry[];
  initialPreset?: { mode?: PracticeMode; category?: QuestionCategory } | null;
  onPresetConsumed: () => void;
  onCompleteSession: (
    record: PracticeRecord,
    wrongIds: string[],
    reviewedCorrectIds: string[],
  ) => void;
  onMarkWrongManual: (questionId: string) => void;
}

type Stage = 'setup' | 'running' | 'paperTimer' | 'flashcard' | 'summary';

function renderHighlightedPhrase(q: Question) {
  if (q.type === 'shape') {
    return (
      <span className="font-kai text-3xl sm:text-4xl lg:text-5xl tracking-wider text-[#1e3a5f]">
        {q.phrase}
      </span>
    );
  }
  const idx = q.targetIndex !== undefined && q.targetIndex >= 0 ? q.targetIndex : q.phrase.indexOf(q.targetChar);
  if (idx < 0) {
    return <span className="font-kai text-3xl sm:text-4xl lg:text-5xl text-[#1e3a5f]">{q.phrase}</span>;
  }
  return (
    <span className="font-kai text-3xl sm:text-4xl lg:text-5xl tracking-wider text-[#1e3a5f]">
      {q.phrase.slice(0, idx)}
      <span className="inline-block mx-0.5 px-2.5 py-0.5 rounded-xl bg-[#fdf0ec] text-[#c84b31] border-2 border-[#c84b31]">
        {q.phrase[idx]}
      </span>
      {q.phrase.slice(idx + 1)}
    </span>
  );
}

export function PracticeTab({
  allQuestions,
  wrongBook,
  initialPreset,
  onPresetConsumed,
  onCompleteSession,
  onMarkWrongManual,
}: PracticeTabProps) {
  const [stage, setStage] = useState<Stage>('setup');
  const [mode, setMode] = useState<PracticeMode>('quick');
  const [qType, setQType] = useState<QuestionType | 'mixed'>('mixed');
  const [category, setCategory] = useState<QuestionCategory | 'all'>('all');
  const [difficulty, setDifficulty] = useState<0 | 1 | 2 | 3>(0);
  const [count, setCount] = useState<number>(20);
  const [soundOn, setSoundOn] = useState<boolean>(loadSoundEnabled());

  // 作答中狀態
  const [questions, setQuestions] = useState<Question[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState(false);
  const [startTs, setStartTs] = useState(0);
  const [timeLeftSec, setTimeLeftSec] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const warned2Min = useRef(false);
  const warned1Min = useRef(false);

  // 注音拼組狀態
  const [zInitial, setZInitial] = useState('');
  const [zMedial, setZMedial] = useState('');
  const [zFinal, setZFinal] = useState('');
  const [zTone, setZTone] = useState('');

  // 紙本 10 分鐘計時模式狀態
  const [paperRunning, setPaperRunning] = useState(false);
  const [paperLeft, setPaperLeft] = useState(600);
  const [paperSoundCorrect, setPaperSoundCorrect] = useState('85');
  const [paperShapeCorrect, setPaperShapeCorrect] = useState('85');

  // 閃卡模式狀態
  const [flashFlip, setFlashFlip] = useState(false);

  // 結算結果
  const [lastRecord, setLastRecord] = useState<PracticeRecord | null>(null);
  const [sessionWrongQuestions, setSessionWrongQuestions] = useState<Question[]>([]);

  const dueWrongs = useMemo(() => getDueWrongWords(wrongBook), [wrongBook]);
  const activeWrongIds = useMemo(
    () => new Set(wrongBook.filter((w) => w.status === 'active').map((w) => w.questionId)),
    [wrongBook],
  );

  // 通知 SwUpdateBanner 學生是否在測驗中
  useEffect(() => {
    const busy = stage === 'running' || (stage === 'paperTimer' && paperRunning);
    setQuizActive(busy);
    return () => setQuizActive(false);
  }, [stage, paperRunning]);

  // 處理從儀表板或錯字本帶來的快速開練指令
  useEffect(() => {
    if (!initialPreset) return;
    if (initialPreset.mode === 'mock200') {
      startSession('mock200', { type: 'mixed', category: 'all', difficulty: 0, count: 200 });
    } else if (initialPreset.mode === 'wrongReview') {
      startWrongReviewSession();
    } else if (initialPreset.category) {
      setCategory(initialPreset.category);
      startSession('quick', { type: 'mixed', category: initialPreset.category, difficulty: 0, count: 20 });
    }
    onPresetConsumed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPreset]);

  // 計時器（使用真實時間戳防切頁漂移）
  useEffect(() => {
    if (stage !== 'running' || !startTs) return;
    const limitSec = mode === 'mock200' ? 600 : null;
    const id = setInterval(() => {
      const elapsed = Math.max(1, Math.floor((Date.now() - startTs) / 1000));
      setElapsedSec(elapsed);
      if (limitSec !== null) {
        const left = Math.max(0, limitSec - elapsed);
        setTimeLeftSec(left);
        if (left <= 120 && !warned2Min.current) {
          warned2Min.current = true;
          playWarningChime();
        }
        if (left <= 60 && !warned1Min.current) {
          warned1Min.current = true;
          playWarningChime();
        }
        if (left === 0) {
          playTimeUpBell();
          finishRunningSession();
        }
      }
    }, 500);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, startTs, mode, answers, questions]);

  // 紙本 10 分鐘倒數計時器
  useEffect(() => {
    if (stage !== 'paperTimer' || !paperRunning) return;
    const id = setInterval(() => {
      setPaperLeft((prev) => {
        if (prev <= 1) {
          setPaperRunning(false);
          playTimeUpBell();
          return 0;
        }
        if (prev === 121 || prev === 61) {
          playWarningChime();
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [stage, paperRunning]);

  const resetZhuyinBuilder = () => {
    setZInitial('');
    setZMedial('');
    setZFinal('');
    setZTone('');
  };

  const startSession = (
    chosenMode: PracticeMode,
    opts?: {
      type: QuestionType | 'mixed';
      category: QuestionCategory | 'all';
      difficulty: 0 | 1 | 2 | 3;
      count: number;
    },
  ) => {
    const useType = chosenMode === 'zhuyinBuild' ? 'sound' : chosenMode === 'strokeDrill' ? 'shape' : opts?.type ?? qType;
    const useCat = opts?.category ?? category;
    const useDiff = opts?.difficulty ?? difficulty;
    const useCount = chosenMode === 'mock200' ? 200 : opts?.count ?? count;

    const list = buildQuizSet(allQuestions, {
      type: useType,
      category: useCat,
      difficulty: useDiff,
      count: useCount,
    });
    if (list.length === 0) return;

    setMode(chosenMode);
    setQuestions(list);
    setCurrentIdx(0);
    setAnswers({});
    setRevealed(false);
    resetZhuyinBuilder();
    warned2Min.current = false;
    warned1Min.current = false;
    setStartTs(Date.now());
    setElapsedSec(0);
    setTimeLeftSec(chosenMode === 'mock200' ? 600 : null);
    setStage('running');
  };

  const startWrongReviewSession = () => {
    const targetIds = (dueWrongs.length > 0 ? dueWrongs : wrongBook.filter((w) => w.status === 'active'))
      .slice(0, 30)
      .map((w) => w.questionId);
    const idSet = new Set(targetIds);
    const list = allQuestions.filter((q) => idSet.has(q.id));
    if (list.length === 0) {
      startSession('quick', { type: 'mixed', category: 'all', difficulty: 0, count: 15 });
      return;
    }
    setMode('wrongReview');
    setQuestions(list);
    setCurrentIdx(0);
    setAnswers({});
    setRevealed(false);
    resetZhuyinBuilder();
    setStartTs(Date.now());
    setElapsedSec(0);
    setTimeLeftSec(null);
    setStage('running');
  };

  const startFlashcards = () => {
    const list = buildQuizSet(allQuestions, {
      type: qType,
      category,
      difficulty,
      count: Math.min(30, allQuestions.length),
    });
    if (list.length === 0) return;
    setQuestions(list);
    setCurrentIdx(0);
    setFlashFlip(false);
    setStage('flashcard');
  };

  const finishRunningSession = (overrideAnswers?: Record<string, string>) => {
    const ansMap = overrideAnswers || answers;
    const durationSec = Math.max(1, Math.floor((Date.now() - startTs) / 1000));
    let soundTotal = 0;
    let soundCorrect = 0;
    let shapeTotal = 0;
    let shapeCorrect = 0;
    const wrongIds: string[] = [];
    const wrongList: Question[] = [];
    const reviewedCorrectIds: string[] = [];

    for (const q of questions) {
      const userAns = ansMap[q.id] || '';
      const isRight =
        q.type === 'sound' ? compareZhuyin(userAns, q.answer) : userAns.trim() === q.answer.trim();
      if (q.type === 'sound') {
        soundTotal += 1;
        if (isRight) soundCorrect += 1;
      } else {
        shapeTotal += 1;
        if (isRight) shapeCorrect += 1;
      }
      if (isRight) {
        if (activeWrongIds.has(q.id)) reviewedCorrectIds.push(q.id);
      } else {
        wrongIds.push(q.id);
        wrongList.push(q);
      }
    }

    const totalQ = soundTotal + shapeTotal;
    const score = calculateCompetitionScore(soundCorrect, soundTotal, shapeCorrect, shapeTotal);
    const speedQpm = calculateSpeedQpm(totalQ, durationSec);
    const record: PracticeRecord = {
      recordId: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      mode,
      soundCorrect,
      soundTotal,
      shapeCorrect,
      shapeTotal,
      score,
      durationSec,
      speedQpm,
      wrongIds,
    };

    setLastRecord(record);
    setSessionWrongQuestions(wrongList);
    setStage('summary');
    onCompleteSession(record, wrongIds, reviewedCorrectIds);
  };

  const handleSelectChoice = (choice: string) => {
    const q = questions[currentIdx];
    if (!q) return;

    const nextAnswers = { ...answers, [q.id]: choice };
    setAnswers(nextAnswers);

    const isRight =
      q.type === 'sound' ? compareZhuyin(choice, q.answer) : choice.trim() === q.answer.trim();

    if (mode === 'mock200') {
      // 200 題正式模擬考：直接跳下一題追求實戰節奏！
      if (currentIdx + 1 < questions.length) {
        setCurrentIdx(currentIdx + 1);
      } else {
        finishRunningSession(nextAnswers);
      }
      return;
    }

    if (isRight) playCorrectFx();
    else playWrongFx();
    setRevealed(true);
  };

  const handleSubmitZhuyinBuild = () => {
    const built = assembleZhuyin(zInitial, zMedial, zFinal, zTone);
    if (!built) return;
    handleSelectChoice(built);
  };

  const handleNextQuestion = () => {
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx(currentIdx + 1);
      setRevealed(false);
      resetZhuyinBuilder();
    } else {
      finishRunningSession();
    }
  };

  const handleSavePaperResult = () => {
    const sC = Math.max(0, Math.min(100, Number(paperSoundCorrect) || 0));
    const fC = Math.max(0, Math.min(100, Number(paperShapeCorrect) || 0));
    const usedSec = Math.max(60, 600 - paperLeft);
    const score = calculateCompetitionScore(sC, 100, fC, 100);
    const speedQpm = calculateSpeedQpm(200, usedSec);
    const record: PracticeRecord = {
      recordId: `paper-${Date.now()}`,
      timestamp: new Date().toISOString(),
      mode: 'paper200',
      soundCorrect: sC,
      soundTotal: 100,
      shapeCorrect: fC,
      shapeTotal: 100,
      score,
      durationSec: usedSec,
      speedQpm,
      wrongIds: [],
    };
    setLastRecord(record);
    setSessionWrongQuestions([]);
    setStage('summary');
    onCompleteSession(record, [], []);
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    saveSoundEnabled(next);
  };

  const formatMMSS = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // ==================== STAGE: SETUP ====================
  if (stage === 'setup') {
    const categories: Array<QuestionCategory | 'all'> = [
      'all',
      '破音多音字',
      '日常易誤讀',
      '聲調與鼻音',
      '形近字辨析',
      '成語易錯字',
      '歷屆高頻題',
      '校本自訂',
    ];
    const matchedCount = allQuestions.filter((q) => {
      if (qType !== 'mixed' && q.type !== qType) return false;
      if (category !== 'all' && q.category !== category) return false;
      if (difficulty !== 0 && q.difficulty !== difficulty) return false;
      return true;
    }).length;

    return (
      <div className="space-y-6">
        {/* 六大訓練模式卡片 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => startSession('quick')}
            className="paper-card p-5 text-left hover:border-[#1e3a5f] hover:shadow-md transition cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <span className="w-10 h-10 rounded-xl bg-blue-50 text-[#1e3a5f] flex items-center justify-center">
                <Zap className="w-5 h-5" />
              </span>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1e3a5f]">
                即時詳解
              </span>
            </div>
            <h3 className="text-base font-extrabold text-[#1e3a5f] mt-3 group-hover:text-[#c84b31]">
              ⚡ 自由短測練習
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              自選題數與考點分類，作答立刻看教育部審訂音與解析，答錯自動收進錯字本
            </p>
          </button>

          <button
            type="button"
            onClick={() => startSession('mock200', { type: 'mixed', category: 'all', difficulty: 0, count: 200 })}
            className="paper-card p-5 text-left border-2 border-[#1e3a5f]/30 bg-gradient-to-br from-white to-[#f6f1e6] hover:border-[#c84b31] hover:shadow-md transition cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <span className="w-10 h-10 rounded-xl bg-[#fdf0ec] text-[#c84b31] flex items-center justify-center">
                <Trophy className="w-5 h-5" />
              </span>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#c84b31] text-white">
                全國賽規格
              </span>
            </div>
            <h3 className="text-base font-extrabold text-[#1e3a5f] mt-3 group-hover:text-[#c84b31]">
              🏆 10 分鐘 200 題正式模擬
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              100 字音＋100 字形、每題 0.5 分、滿分 100，附剩 2 分／1 分鐘音效與即時速度統計
            </p>
          </button>

          <button
            type="button"
            onClick={() => startSession('zhuyinBuild', { type: 'sound', category: 'all', difficulty: 0, count: 15 })}
            className="paper-card p-5 text-left hover:border-[#1e3a5f] hover:shadow-md transition cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <span className="w-10 h-10 rounded-xl bg-emerald-50 text-[#2d6a4f] flex items-center justify-center">
                <Keyboard className="w-5 h-5" />
              </span>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#2d6a4f]">
                獨家特訓
              </span>
            </div>
            <h3 className="text-base font-extrabold text-[#1e3a5f] mt-3 group-hover:text-[#c84b31]">
              🎵 注音聲調拼組特訓
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              不靠四選一用猜的！親手點出聲母＋介音＋韻母＋聲調，專治二三聲與鼻音混淆
            </p>
          </button>

          <button
            type="button"
            onClick={() => startSession('strokeDrill', { type: 'shape', category: 'all', difficulty: 0, count: 20 })}
            className="paper-card p-5 text-left hover:border-[#1e3a5f] hover:shadow-md transition cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <span className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <PenTool className="w-5 h-5" />
              </span>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800">
                防扣分必練
              </span>
            </div>
            <h3 className="text-base font-extrabold text-[#1e3a5f] mt-3 group-hover:text-[#c84b31]">
              ✍️ 字形魔鬼筆畫辨析
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              專攻形近字與成語易錯字，逐題亮出紅字魔鬼筆畫口訣＋教育部筆順網一鍵查證
            </p>
          </button>

          <button
            type="button"
            onClick={startWrongReviewSession}
            className="paper-card p-5 text-left hover:border-[#c84b31] hover:shadow-md transition cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <span className="w-10 h-10 rounded-xl bg-rose-50 text-[#c84b31] flex items-center justify-center">
                <Flame className="w-5 h-5" />
              </span>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-rose-50 text-[#c84b31]">
                待攻克 {activeWrongIds.size} 字
              </span>
            </div>
            <h3 className="text-base font-extrabold text-[#1e3a5f] mt-3 group-hover:text-[#c84b31]">
              🔥 艾賓浩斯錯題消滅戰
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              優先撈出到期與高頻答錯字，每題連對 3 次才算真正消滅！
            </p>
          </button>

          <div className="paper-card p-5 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between">
                <span className="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center">
                  <Clock className="w-5 h-5" />
                </span>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700">
                  紙本＆衝刺
                </span>
              </div>
              <h3 className="text-base font-extrabold text-[#1e3a5f] mt-3">
                ⏱️ 紙本計時器 & 閃卡速讀
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                搭配印出的紙本卷倒數 10 分鐘並登記成績，或賽前 3 分鐘快速翻卡
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPaperLeft(600);
                  setPaperRunning(false);
                  setStage('paperTimer');
                }}
                className="flex-1 py-2 rounded-xl bg-[#1e3a5f] text-white text-xs font-bold cursor-pointer"
              >
                ⏱️ 紙本計時
              </button>
              <button
                type="button"
                onClick={startFlashcards}
                className="flex-1 py-2 rounded-xl bg-[#f3ede0] text-[#1e3a5f] text-xs font-bold hover:bg-[#e5dcc9] cursor-pointer"
              >
                🃏 閃卡速讀
              </button>
            </div>
          </div>
        </div>

        {/* 自訂短測篩選面板 */}
        <div className="paper-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-[#1e3a5f]">🎛️ 自訂自由短測條件</h3>
              <p className="text-xs text-slate-500">目前條件符合 {matchedCount} 題可抽考</p>
            </div>
            <button
              type="button"
              onClick={toggleSound}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#d6c9b2] text-xs font-bold text-slate-700 cursor-pointer hover:bg-[#f3ede0]"
            >
              {soundOn ? <Volume2 className="w-4 h-4 text-[#2d6a4f]" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
              {soundOn ? '音效開啟' : '音效靜音'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <div className="text-xs font-bold text-slate-600 mb-1.5">考題類型</div>
              <div className="flex gap-1.5">
                {[
                  { v: 'mixed', label: '混合' },
                  { v: 'sound', label: '純字音' },
                  { v: 'shape', label: '純字形' },
                ].map((opt) => (
                  <button
                    key={opt.v}
                    type="button"
                    onClick={() => setQType(opt.v as QuestionType | 'mixed')}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer transition ${
                      qType === opt.v
                        ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                        : 'bg-white text-slate-700 border-[#d6c9b2] hover:bg-[#fbf8f1]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-600 mb-1.5">題數設定</div>
              <div className="flex gap-1.5">
                {[10, 20, 30, 50].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCount(n)}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer transition ${
                      count === n
                        ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                        : 'bg-white text-slate-700 border-[#d6c9b2] hover:bg-[#fbf8f1]'
                    }`}
                  >
                    {n} 題
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-600 mb-1.5">難度篩選</div>
              <div className="flex gap-1.5">
                {[
                  { v: 0, label: '全部' },
                  { v: 1, label: '基礎' },
                  { v: 2, label: '進階' },
                  { v: 3, label: '競賽' },
                ].map((d) => (
                  <button
                    key={d.v}
                    type="button"
                    onClick={() => setDifficulty(d.v as 0 | 1 | 2 | 3)}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer transition ${
                      difficulty === d.v
                        ? 'bg-[#c84b31] text-white border-[#c84b31]'
                        : 'bg-white text-slate-700 border-[#d6c9b2] hover:bg-[#fbf8f1]'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <div className="text-xs font-bold text-slate-600 mb-1.5">專攻分類</div>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer transition ${
                    category === cat
                      ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                      : 'bg-white text-slate-700 border-[#d6c9b2] hover:bg-[#f3ede0]'
                  }`}
                >
                  {cat === 'all' ? '全部分類' : cat}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={matchedCount === 0}
              onClick={() => startSession('quick')}
              className="neo-press px-6 py-2.5 rounded-full bg-[#1e3a5f] text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-40 cursor-pointer"
            >
              <Play className="w-4 h-4" /> 依上方條件開始短測
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== STAGE: PAPER TIMER ====================
  if (stage === 'paperTimer') {
    const danger = paperLeft <= 60;
    const warn = paperLeft <= 120 && paperLeft > 60;
    return (
      <div className="paper-card p-6 max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-extrabold text-[#1e3a5f]">⏱️ 紙本 200 題實戰計時器</h3>
            <p className="text-xs text-slate-500">
              搭配紙本模擬卷使用！剩 2 分鐘與 1 分鐘響提示音，時間到響起立停筆鐘聲
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setPaperRunning(false);
              setStage('setup');
            }}
            className="px-3.5 py-1.5 rounded-full border border-[#d6c9b2] text-xs font-bold text-slate-700 cursor-pointer"
          >
            返回模式選單
          </button>
        </div>

        <div
          className={`rounded-3xl p-8 text-center border-2 ${
            danger
              ? 'bg-[#fdf0ec] border-[#c84b31]'
              : warn
                ? 'bg-amber-50 border-amber-400'
                : 'bg-[#fbf8f1] border-[#d6c9b2]'
          }`}
        >
          <div className="text-xs font-bold uppercase tracking-widest text-slate-500">正式競賽倒數</div>
          <div
            className={`text-6xl sm:text-7xl font-black tabular-nums my-3 ${
              danger ? 'text-[#c84b31]' : warn ? 'text-amber-700' : 'text-[#1e3a5f]'
            }`}
          >
            {formatMMSS(paperLeft)}
          </div>
          <div className="text-xs text-slate-600">
            節奏提示：05:00 時建議寫完第 100 題（字音全完），限用藍／黑原子筆不可塗改！
          </div>
          <div className="mt-5 flex justify-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => setPaperRunning((r) => !r)}
              className="neo-press px-6 py-2.5 rounded-full bg-[#1e3a5f] text-white font-bold text-sm cursor-pointer"
            >
              {paperRunning ? '⏸ 暫停計時' : '▶ 開始 10 分鐘倒數'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPaperRunning(false);
                setPaperLeft(600);
              }}
              className="px-5 py-2.5 rounded-full border border-[#d6c9b2] bg-white text-slate-700 font-bold text-sm cursor-pointer"
            >
              ↺ 重置 10:00
            </button>
          </div>
        </div>

        <div className="rounded-2xl p-4 bg-[#f8f5ee] border border-[#e5dcc9] space-y-3">
          <div className="font-bold text-sm text-[#1e3a5f]">📝 批改完登記本次紙本成績（自動併入努力儀表板與雲端同步）</div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">字音答對題數（滿 100）</label>
              <input
                type="number"
                min={0}
                max={100}
                value={paperSoundCorrect}
                onChange={(e) => setPaperSoundCorrect(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] bg-white text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">字形答對題數（滿 100）</label>
              <input
                type="number"
                min={0}
                max={100}
                value={paperShapeCorrect}
                onChange={(e) => setPaperShapeCorrect(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] bg-white text-sm font-bold"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleSavePaperResult}
            className="neo-press w-full py-2.5 rounded-xl bg-[#2d6a4f] text-white font-bold text-sm cursor-pointer"
          >
            💾 儲存紙本模擬成績（換算 {calculateCompetitionScore(Number(paperSoundCorrect) || 0, 100, Number(paperShapeCorrect) || 0, 100)} 分）
          </button>
        </div>
      </div>
    );
  }

  // ==================== STAGE: FLASHCARD ====================
  if (stage === 'flashcard') {
    const q = questions[currentIdx];
    if (!q) return null;
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-[#1e3a5f] inline-flex items-center gap-1.5">
            <Layers className="w-4 h-4" /> 賽前閃卡速讀（{currentIdx + 1} / {questions.length}）
          </span>
          <button
            type="button"
            onClick={() => setStage('setup')}
            className="px-3.5 py-1.5 rounded-full border border-[#d6c9b2] bg-white text-xs font-bold text-slate-700 cursor-pointer"
          >
            結束閃卡
          </button>
        </div>

        <div
          onClick={() => setFlashFlip((f) => !f)}
          className="paper-card p-8 min-h-[290px] flex flex-col items-center justify-center text-center cursor-pointer hover:border-[#1e3a5f] transition select-none"
        >
          <span className="px-3 py-0.5 rounded-full bg-[#f3ede0] text-[#1e3a5f] text-xs font-bold mb-4">
            {q.type === 'sound' ? '字音考點' : '字形考點'} · {q.category}
          </span>
          <div>{renderHighlightedPhrase(q)}</div>
          {q.type === 'shape' && (
            <div className="mt-2 text-lg font-extrabold text-[#c84b31]">注音提示：{q.targetChar}</div>
          )}

          {flashFlip ? (
            <div className="mt-6 pt-5 border-t border-[#efe8da] w-full space-y-2">
              <div className="text-3xl font-extrabold text-[#2d6a4f] font-kai">{q.answer}</div>
              <p className="text-sm text-slate-700">{q.explanation}</p>
              {q.strokeTip && (
                <div className="text-xs font-bold text-[#c84b31] bg-[#fdf0ec] px-3 py-1.5 rounded-xl inline-block">
                  ✍️ {q.strokeTip}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-8 text-xs font-semibold text-slate-400">👆 點一下卡片翻面看解答與解析</div>
          )}
        </div>

        <div className="flex gap-2.5 justify-between">
          <button
            type="button"
            onClick={() => {
              onMarkWrongManual(q.id);
              if (currentIdx + 1 < questions.length) {
                setCurrentIdx(currentIdx + 1);
                setFlashFlip(false);
              } else {
                setStage('setup');
              }
            }}
            className="flex-1 py-3 rounded-2xl bg-[#fdf0ec] border border-[#f2b8a8] text-[#c84b31] font-bold text-sm cursor-pointer"
          >
            📌 不熟，加入錯字本
          </button>
          <button
            type="button"
            onClick={() => {
              if (currentIdx + 1 < questions.length) {
                setCurrentIdx(currentIdx + 1);
                setFlashFlip(false);
              } else {
                setStage('setup');
              }
            }}
            className="flex-1 py-3 rounded-2xl bg-[#2d6a4f] text-white font-bold text-sm cursor-pointer"
          >
            ✅ 我會了，下一張 →
          </button>
        </div>
      </div>
    );
  }

  // ==================== STAGE: SUMMARY ====================
  if (stage === 'summary' && lastRecord) {
    const speedOk = lastRecord.speedQpm >= 20;
    return (
      <div className="space-y-5 max-w-5xl mx-auto">
        <div className="paper-card p-6 text-center space-y-4">
          <div className="text-5xl">{lastRecord.score >= 90 ? '🏆' : lastRecord.score >= 75 ? '🌟' : '💪'}</div>
          <div>
            <h2 className="text-2xl font-extrabold text-[#1e3a5f]">本次訓練完成！</h2>
            <p className="text-xs text-slate-500 mt-1">
              所有成績與錯字已自動存入你的學習檔案（若已登入同步會立即上傳 Google 試算表）
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div className="p-3.5 rounded-2xl bg-[#fbf8f1] border border-[#e5dcc9]">
              <div className="text-xs text-slate-500 font-bold">得分（滿 100）</div>
              <div className="text-2xl font-black text-[#1e3a5f] mt-1">{lastRecord.score}</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#fbf8f1] border border-[#e5dcc9]">
              <div className="text-xs text-slate-500 font-bold">作答速度</div>
              <div className={`text-2xl font-black mt-1 ${speedOk ? 'text-[#2d6a4f]' : 'text-amber-700'}`}>
                {lastRecord.speedQpm} <span className="text-xs font-bold">題/分</span>
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#fbf8f1] border border-[#e5dcc9]">
              <div className="text-xs text-slate-500 font-bold">字音表現</div>
              <div className="text-xl font-black text-[#1e3a5f] mt-1">
                {lastRecord.soundCorrect}/{lastRecord.soundTotal}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#fbf8f1] border border-[#e5dcc9]">
              <div className="text-xs text-slate-500 font-bold">字形表現</div>
              <div className="text-xl font-black text-[#c84b31] mt-1">
                {lastRecord.shapeCorrect}/{lastRecord.shapeTotal}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setStage('setup')}
              className="px-5 py-2.5 rounded-full bg-[#1e3a5f] text-white text-sm font-bold cursor-pointer"
            >
              再來一回訓練
            </button>
            {sessionWrongQuestions.length > 0 && (
              <button
                type="button"
                onClick={startWrongReviewSession}
                className="px-5 py-2.5 rounded-full bg-[#c84b31] text-white text-sm font-bold cursor-pointer"
              >
                🔥 馬上重練剛錯的題目
              </button>
            )}
          </div>
        </div>

        {sessionWrongQuestions.length > 0 && (
          <div className="paper-card p-5 space-y-3">
            <h3 className="font-extrabold text-[#c84b31] text-base">
              📕 本次答錯清單（共 {sessionWrongQuestions.length} 題，已自動收錄進錯字攻克本）
            </h3>
            <div className="space-y-2.5">
              {sessionWrongQuestions.map((q) => (
                <div
                  key={q.id}
                  className="p-3.5 rounded-2xl bg-[#fdfaf5] border border-[#e5dcc9] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#f3ede0] text-[#1e3a5f]">
                        {q.type === 'sound' ? '字音' : '字形'}
                      </span>
                      <span className="font-kai text-lg font-bold text-[#1e3a5f]">{q.phrase}</span>
                      <span className="text-xs text-slate-500">考：{q.targetChar}</span>
                      <span className="text-sm font-extrabold text-[#2d6a4f]">正解：{q.answer}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{q.explanation}</p>
                    {q.strokeTip && (
                      <p className="text-xs font-bold text-[#c84b31] mt-0.5">✍️ {q.strokeTip}</p>
                    )}
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <a
                      href={getMoeDictUrl(q.type === 'sound' ? q.targetChar : q.answer)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#d6c9b2] text-xs font-semibold text-[#1e3a5f] inline-flex items-center gap-1"
                    >
                      辭典 <ExternalLink className="w-3 h-3" />
                    </a>
                    {q.type === 'shape' && (
                      <a
                        href={getMoeStrokeUrl(q.answer)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-white border border-[#d6c9b2] text-xs font-semibold text-[#c84b31] inline-flex items-center gap-1"
                      >
                        筆順 <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== STAGE: RUNNING ====================
  const q = questions[currentIdx];
  if (!q) return null;
  const userAns = answers[q.id] || '';
  const isRightNow =
    revealed &&
    (q.type === 'sound' ? compareZhuyin(userAns, q.answer) : userAns.trim() === q.answer.trim());
  const builtZhuyin = assembleZhuyin(zInitial, zMedial, zFinal, zTone);
  const answeredCount = Object.keys(answers).length;
  const pct = Math.round(((currentIdx + 1) / questions.length) * 100);

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* 頂部進度與計時狀態條 */}
      <div className="paper-card px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="px-2.5 py-1 rounded-full bg-[#1e3a5f] text-white text-xs font-extrabold">
            第 {currentIdx + 1} / {questions.length} 題
          </span>
          <span className="text-xs font-bold text-slate-600">
            {q.type === 'sound' ? '🔊 字音題' : '✍️ 字形題'} · {q.category}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold tabular-nums ${
              timeLeftSec !== null && timeLeftSec <= 60
                ? 'bg-[#fdf0ec] text-[#c84b31]'
                : 'bg-[#f3ede0] text-[#1e3a5f]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            {timeLeftSec !== null ? `剩餘 ${formatMMSS(timeLeftSec)}` : `已用 ${formatMMSS(elapsedSec)}`}
          </span>

          {mode === 'mock200' && (
            <button
              type="button"
              onClick={() => finishRunningSession()}
              className="px-3 py-1 rounded-full bg-[#2d6a4f] text-white text-xs font-bold cursor-pointer"
            >
              提前交卷（已答 {answeredCount}）
            </button>
          )}
          <button
            type="button"
            onClick={() => setStage('setup')}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            退出
          </button>
        </div>

        <div className="w-full h-1.5 rounded-full bg-[#efe8da] overflow-hidden mt-1">
          <div className="h-full bg-[#1e3a5f] transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* 主題目卡 */}
      <div className="paper-card p-6 sm:p-8 text-center space-y-5">
        <div className="text-xs font-bold text-slate-500">
          {q.type === 'sound'
            ? '請選出標紅國字在此詞語中的【教育部審訂正確讀音】'
            : '請依注音與詞義選出空格中【教育部標準正確國字】'}
        </div>

        <div className="py-2">{renderHighlightedPhrase(q)}</div>

        {q.type === 'shape' && (
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#fdf0ec] border border-[#f5c2b6] text-[#c84b31] font-extrabold text-lg">
            注音：{q.targetChar}
          </div>
        )}

        {/* 作答區：注音拼組模式 vs 四選一模式 */}
        {mode === 'zhuyinBuild' && q.type === 'sound' ? (
          <div className="space-y-4 text-left max-w-xl mx-auto">
            <div className="p-4 rounded-2xl bg-[#fbf8f1] border-2 border-[#1e3a5f]/30 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-bold text-slate-500">你拼出的注音</div>
                <div className="text-3xl font-extrabold text-[#1e3a5f] min-h-[2.2rem] mt-0.5">
                  {builtZhuyin || <span className="text-slate-300 text-lg">請點下方注音符號拼組…</span>}
                </div>
              </div>
              <button
                type="button"
                disabled={revealed}
                onClick={resetZhuyinBuilder}
                className="px-3 py-1.5 rounded-xl border border-[#d6c9b2] bg-white text-xs font-bold text-slate-600 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> 清除
              </button>
            </div>

            <div className="space-y-2.5">
              <div>
                <div className="text-[11px] font-bold text-slate-500 mb-1">1. 聲母（可省略）</div>
                <div className="grid grid-cols-7 gap-1.5">
                  {ZHUYIN_INITIALS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      disabled={revealed}
                      onClick={() => setZInitial((prev) => (prev === sym ? '' : sym))}
                      className={`py-2 rounded-xl text-base font-bold border cursor-pointer ${
                        zInitial === sym
                          ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                          : 'bg-white text-slate-800 border-[#e2d8c5] hover:bg-[#fbf8f1]'
                      }`}
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <div className="text-[11px] font-bold text-slate-500 mb-1">2. 介音（ㄧ ㄨ ㄩ）</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {ZHUYIN_MEDIALS.map((sym) => (
                      <button
                        key={sym}
                        type="button"
                        disabled={revealed}
                        onClick={() => setZMedial((prev) => (prev === sym ? '' : sym))}
                        className={`py-2 rounded-xl text-base font-bold border cursor-pointer ${
                          zMedial === sym
                            ? 'bg-[#2d6a4f] text-white border-[#2d6a4f]'
                            : 'bg-white text-slate-800 border-[#e2d8c5]'
                        }`}
                      >
                        {sym}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-bold text-slate-500 mb-1">4. 聲調（必選正確調號）</div>
                  <div className="grid grid-cols-5 gap-1">
                    {ZHUYIN_TONES.map((t) => (
                      <button
                        key={t.label}
                        type="button"
                        disabled={revealed}
                        onClick={() => setZTone(t.mark)}
                        className={`py-2 rounded-xl text-sm font-extrabold border cursor-pointer ${
                          zTone === t.mark
                            ? 'bg-[#c84b31] text-white border-[#c84b31]'
                            : 'bg-white text-slate-800 border-[#e2d8c5]'
                        }`}
                        title={t.label}
                      >
                        {t.mark === '' ? '一聲' : t.mark}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-bold text-slate-500 mb-1">3. 韻母</div>
                <div className="grid grid-cols-7 gap-1.5">
                  {ZHUYIN_FINALS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      disabled={revealed}
                      onClick={() => setZFinal((prev) => (prev === sym ? '' : sym))}
                      className={`py-2 rounded-xl text-base font-bold border cursor-pointer ${
                        zFinal === sym
                          ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                          : 'bg-white text-slate-800 border-[#e2d8c5]'
                      }`}
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {!revealed && (
              <button
                type="button"
                disabled={!builtZhuyin}
                onClick={handleSubmitZhuyinBuild}
                className="neo-press w-full py-3 rounded-2xl bg-[#1e3a5f] text-white font-bold text-base disabled:opacity-40 cursor-pointer"
              >
                確認送出注音「{builtZhuyin || '…'}」
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3.5 lg:gap-5 max-w-2xl mx-auto pt-2">
            {q.choices.map((choice) => {
              const isSelected = userAns === choice;
              const isCorrectChoice =
                q.type === 'sound' ? compareZhuyin(choice, q.answer) : choice === q.answer;
              let btnStyle =
                'bg-white border-[#d6c9b2] text-[#1e3a5f] hover:border-[#1e3a5f] hover:bg-[#fbf8f1]';
              if (revealed) {
                if (isCorrectChoice) {
                  btnStyle = 'bg-[#eaf5ef] border-[#2d6a4f] text-[#1b4332] ring-2 ring-[#2d6a4f]/30';
                } else if (isSelected && !isCorrectChoice) {
                  btnStyle = 'bg-[#fdf0ec] border-[#c84b31] text-[#9b2c1a]';
                } else {
                  btnStyle = 'bg-slate-50 border-slate-200 text-slate-400';
                }
              } else if (isSelected) {
                btnStyle = 'bg-[#1e3a5f] border-[#1e3a5f] text-white';
              }

              return (
                <button
                  key={choice}
                  type="button"
                  disabled={revealed}
                  onClick={() => handleSelectChoice(choice)}
                  className={`neo-press min-h-[64px] px-4 py-3 rounded-2xl border-2 font-extrabold transition cursor-pointer ${
                    q.type === 'shape' ? 'font-kai text-3xl' : 'text-2xl'
                  } ${btnStyle}`}
                >
                  {choice}
                </button>
              );
            })}
          </div>
        )}

        {/* 200 題模擬考跳題列 */}
        {mode === 'mock200' && (
          <div className="pt-3 flex items-center justify-between text-xs text-slate-500 border-t border-[#efe8da]">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className="px-3 py-1.5 rounded-lg border border-[#d6c9b2] disabled:opacity-40 cursor-pointer"
            >
              ← 上一題
            </button>
            <span>小提醒：卡住 3 秒就先跳過，全卷掃完再回頭！</span>
            <button
              type="button"
              onClick={() =>
                currentIdx + 1 < questions.length
                  ? setCurrentIdx((i) => i + 1)
                  : finishRunningSession()
              }
              className="px-3 py-1.5 rounded-lg border border-[#d6c9b2] font-bold text-[#1e3a5f] cursor-pointer"
            >
              {currentIdx + 1 < questions.length ? '先跳過 →' : '交卷結算'}
            </button>
          </div>
        )}

        {/* 即時詳解卡片（非 200 題模擬考顯示） */}
        {revealed && (
          <div
            className={`mt-4 p-4 rounded-2xl text-left border-2 space-y-2 ${
              isRightNow
                ? 'bg-[#eaf5ef] border-[#95d5b2]'
                : 'bg-[#fdf0ec] border-[#f2b8a8]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-extrabold text-sm">
                {isRightNow ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-[#2d6a4f]" />
                    <span className="text-[#1b4332]">答對了！正解：{q.answer}</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 text-[#c84b31]" />
                    <span className="text-[#9b2c1a]">
                      差一點！正解是「{q.answer}」（已自動收進錯字攻克本）
                    </span>
                  </>
                )}
              </div>
              <div className="flex gap-1.5">
                <a
                  href={getMoeDictUrl(q.type === 'sound' ? q.targetChar : q.answer)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 rounded-lg bg-white text-xs font-bold text-[#1e3a5f] border border-[#d6c9b2] inline-flex items-center gap-1"
                >
                  教育部辭典 <ExternalLink className="w-3 h-3" />
                </a>
                {q.type === 'shape' && (
                  <a
                    href={getMoeStrokeUrl(q.answer)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-lg bg-white text-xs font-bold text-[#c84b31] border border-[#d6c9b2] inline-flex items-center gap-1"
                  >
                    筆順動畫 <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            <p className="text-sm text-slate-800 leading-relaxed">{q.explanation}</p>
            {q.strokeTip && (
              <div className="p-2.5 rounded-xl bg-white/80 border border-[#f2b8a8] text-xs font-bold text-[#c84b31] flex items-start gap-1.5">
                <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
                <span>魔鬼筆畫提示：{q.strokeTip}</span>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={handleNextQuestion}
                className="neo-press px-6 py-2.5 rounded-full bg-[#1e3a5f] text-white text-sm font-bold cursor-pointer"
              >
                {currentIdx + 1 < questions.length ? '下一題 →' : '查看本次結算 🏆'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
