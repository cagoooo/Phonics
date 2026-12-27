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
  Flag,
  Split,
  Eye,
  EyeOff,
  Columns2,
} from 'lucide-react';
import { HandwritingPad } from './HandwritingPad';
import { PolyphoneTwinDrill } from './PolyphoneTwinDrill';
import { ShapeTwinDrill } from './ShapeTwinDrill';
import { ReportQuestion } from './ReportQuestion';
import type {
  LevelScope,
  PracticeMode,
  PracticeRecord,
  Question,
  QuestionCategory,
  QuestionType,
  WrongWordEntry,
} from '../types';
import { getMoeEvidenceText, getQuestionDictUrl } from '../data/moeReference';
import { buildQuizSet, getMoeStrokeUrl, withShuffledChoices } from '../data/questions';
import { POLYPHONE_PAIRS } from '../data/polyphonePairs';
import { SHAPE_TWIN_PAIRS } from '../data/shapeTwinPairs';
import { filterByLevelScope, getLevelMeta } from '../lib/level';
import { calculateCompetitionScore, calculateSpeedQpm } from '../lib/scoring';
import { gradeAnswers } from '../lib/grading';
import { QUESTION_CATEGORIES } from '../lib/category';
import { getDueWrongWords, getPracticeFocus } from '../lib/srs';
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
import { MOCK_LIMIT_SEC, clearPracticeSnapshot, loadResumable, savePracticeSnapshot } from '../lib/practiceResume';

interface PracticeTabProps {
  levelScope: LevelScope;
  scopedQuestions: Question[];
  allQuestions: Question[];
  /** 目前登入的學生（沒登入是空字串），沒做完的練習只給本人接著做 */
  ownerId: string;
  wrongBook: WrongWordEntry[];
  initialPreset?: {
    mode?: PracticeMode;
    category?: QuestionCategory | 'all';
    type?: QuestionType | 'mixed';
    count?: number;
    title?: string;
    taskKey?: string;
    level?: LevelScope;
    wrongQuestionIds?: string[];
    wrongLabel?: string;
  } | null;
  onPresetConsumed: () => void;
  onBusyChange?: (busy: boolean) => void;
  onCompleteSession: (
    record: PracticeRecord,
    wrongIds: string[],
    reviewedCorrectIds: string[],
  ) => void;
  onMarkWrongManual: (questionId: string) => void;
}

type Stage = 'setup' | 'running' | 'paperTimer' | 'flashcard' | 'polyphoneTwin' | 'shapeTwin' | 'summary';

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
  levelScope,
  scopedQuestions,
  allQuestions,
  ownerId,
  wrongBook,
  initialPreset,
  onPresetConsumed,
  onBusyChange,
  onCompleteSession,
  onMarkWrongManual,
}: PracticeTabProps) {
  const levelMeta = getLevelMeta(levelScope);
  const polyphoneCount = useMemo(
    () => filterByLevelScope(POLYPHONE_PAIRS, levelScope).length,
    [levelScope],
  );
  const shapeTwinCount = useMemo(
    () => filterByLevelScope(SHAPE_TWIN_PAIRS, levelScope).length,
    [levelScope],
  );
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
  const [flaggedIds, setFlaggedIds] = useState<Set<string>>(() => new Set());
  const [showWritePad, setShowWritePad] = useState(false);
  const [blindWrite, setBlindWrite] = useState(false);
  const [blindRevealed, setBlindRevealed] = useState(false);
  const [activeTask, setActiveTask] = useState({ title: '', key: '' });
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

  // 按「不做了」清掉進度後，重新畫一次設定頁
  const [, setDiscardCount] = useState(0);

  // 結算結果
  const [lastRecord, setLastRecord] = useState<PracticeRecord | null>(null);
  const [sessionWrongQuestions, setSessionWrongQuestions] = useState<Question[]>([]);
  const [sessionUnanswered, setSessionUnanswered] = useState<Question[]>([]);

  const dueWrongs = useMemo(() => getDueWrongWords(wrongBook), [wrongBook]);
  const activeWrongIds = useMemo(
    () => new Set(wrongBook.filter((w) => w.status === 'active').map((w) => w.questionId)),
    [wrongBook],
  );

  // 通知 SwUpdateBanner 與頂部組別切換列：學生是否在測驗中
  useEffect(() => {
    const busy =
      stage === 'running' ||
      stage === 'polyphoneTwin' ||
      stage === 'shapeTwin' ||
      stage === 'flashcard' ||
      (stage === 'paperTimer' && paperRunning);
    setQuizActive(busy);
    onBusyChange?.(busy);
    return () => {
      setQuizActive(false);
      onBusyChange?.(false);
    };
  }, [stage, paperRunning, onBusyChange]);

  // 作答途中隨時留一份進度，不小心離開時可以接著做
  useEffect(() => {
    if (stage !== 'running' || !questions[currentIdx]) return;
    savePracticeSnapshot({
      owner: ownerId,
      mode,
      title: activeTask.title,
      taskKey: activeTask.key,
      items: questions.map((q) => [q.id, q.phrase, q.choices]),
      currentId: questions[currentIdx].id,
      answers,
      flagged: [...flaggedIds],
      startTs,
      savedAt: Date.now(),
    });
  }, [stage, ownerId, mode, activeTask, questions, currentIdx, answers, flaggedIds, startTs]);

  // 處理從儀表板、錯字本或老師派任務連結帶來的快速開練指令
  useEffect(() => {
    if (!initialPreset) return;
    if (initialPreset.mode === 'mock200') {
      startSession('mock200', { type: 'mixed', category: 'all', difficulty: 0, count: 200 });
    } else if (initialPreset.mode === 'wrongReview') {
      startWrongReviewSession(initialPreset.wrongQuestionIds, initialPreset.wrongLabel);
    } else if (initialPreset.mode === 'polyphoneTwin') {
      setStage('polyphoneTwin');
    } else if (initialPreset.mode === 'shapeTwin') {
      setStage('shapeTwin');
    } else if (initialPreset.category || initialPreset.count || initialPreset.type) {
      const cat = initialPreset.category || 'all';
      setCategory(cat);
      startSession('quick', {
        type: initialPreset.type || 'mixed',
        category: cat,
        difficulty: 0,
        count: initialPreset.count || 20,
        level: initialPreset.level,
      });
    }
    if (initialPreset.title || initialPreset.taskKey) {
      setActiveTask({ title: initialPreset.title || '', key: initialPreset.taskKey || '' });
    }
    onPresetConsumed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPreset]);

  // 鍵盤快捷鍵（作答中支援 1/2/3/4 選答、Enter 下一題、盲寫 Enter 揭曉、左右方向鍵切題、F 標記待檢查）
  useEffect(() => {
    if (stage !== 'running') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const curQ = questions[currentIdx];
      if (!curQ) return;

      if (blindWrite && curQ.type === 'shape' && !revealed) {
        if (!blindRevealed && e.key === 'Enter') {
          e.preventDefault();
          setBlindRevealed(true);
        } else if (blindRevealed && e.key === '1') {
          e.preventDefault();
          handleBlindSelfGrade(true);
        } else if (blindRevealed && e.key === '2') {
          e.preventDefault();
          handleBlindSelfGrade(false);
        }
        return;
      }

      if (mode !== 'zhuyinBuild' && !revealed && ['1', '2', '3', '4'].includes(e.key)) {
        const choice = curQ.choices[Number(e.key) - 1];
        if (choice) {
          e.preventDefault();
          handleSelectChoice(choice);
        }
        return;
      }
      if (e.key === 'Enter' && revealed) {
        e.preventDefault();
        handleNextQuestion();
        return;
      }
      if (mode === 'mock200') {
        if (e.key === 'ArrowLeft' && currentIdx > 0) {
          e.preventDefault();
          setCurrentIdx((i) => Math.max(0, i - 1));
        } else if (e.key === 'ArrowRight' && currentIdx + 1 < questions.length) {
          e.preventDefault();
          setCurrentIdx((i) => Math.min(questions.length - 1, i + 1));
        } else if (e.key.toLowerCase() === 'f') {
          e.preventDefault();
          toggleFlag(curQ.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, mode, questions, currentIdx, revealed, answers, blindWrite, blindRevealed]);

  // 計時器（使用真實時間戳防切頁漂移）
  useEffect(() => {
    if (stage !== 'running' || !startTs) return;
    const limitSec = mode === 'mock200' ? MOCK_LIMIT_SEC : null;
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
      level?: LevelScope;
    },
  ) => {
    const useType = chosenMode === 'zhuyinBuild' ? 'sound' : chosenMode === 'strokeDrill' ? 'shape' : opts?.type ?? qType;
    const useCat = opts?.category ?? category;
    const useDiff = opts?.difficulty ?? difficulty;
    const useCount = chosenMode === 'mock200' ? 200 : opts?.count ?? count;
    const pool = opts?.level ? filterByLevelScope(allQuestions, opts.level) : scopedQuestions;

    const list = buildQuizSet(pool, {
      type: useType,
      category: useCat,
      difficulty: useDiff,
      count: useCount,
      // 模擬考比照正式比賽，維持完全隨機
      focus: chosenMode === 'mock200' ? undefined : getPracticeFocus(wrongBook),
    });
    if (list.length === 0) return;

    setMode(chosenMode);
    setQuestions(list.map(withShuffledChoices));
    setCurrentIdx(0);
    setAnswers({});
    setFlaggedIds(new Set());
    setShowWritePad(chosenMode === 'strokeDrill');
    setBlindWrite(chosenMode === 'strokeDrill');
    setBlindRevealed(false);
    setRevealed(false);
    resetZhuyinBuilder();
    warned2Min.current = false;
    warned1Min.current = false;
    setStartTs(Date.now());
    setElapsedSec(0);
    setTimeLeftSec(chosenMode === 'mock200' ? MOCK_LIMIT_SEC : null);
    setActiveTask({ title: '', key: '' });
    setStage('running');
  };

  const resumeSession = () => {
    const r = loadResumable(ownerId, allQuestions);
    if (!r) return;
    const elapsed = Math.max(0, Math.floor((Date.now() - r.startTs) / 1000));
    const left = r.mode === 'mock200' ? Math.max(0, MOCK_LIMIT_SEC - elapsed) : null;
    setMode(r.mode);
    setQuestions(r.questions);
    setCurrentIdx(r.currentIdx);
    setAnswers(r.answers);
    setFlaggedIds(new Set(r.flagged));
    setShowWritePad(r.mode === 'strokeDrill');
    setBlindWrite(r.mode === 'strokeDrill');
    setBlindRevealed(false);
    // 一般練習停在已作答的題目時，把解析也接回來
    setRevealed(r.mode !== 'mock200' && Boolean(r.answers[r.questions[r.currentIdx].id]));
    resetZhuyinBuilder();
    warned2Min.current = left !== null && left <= 120;
    warned1Min.current = left !== null && left <= 60;
    setStartTs(r.startTs);
    setElapsedSec(elapsed);
    setTimeLeftSec(left);
    setActiveTask({ title: r.title, key: r.taskKey });
    setStage('running');
  };

  const startWrongReviewSession = (customIds?: string[], label?: string) => {
    const targetIds =
      customIds && customIds.length > 0
        ? customIds.slice(0, 30)
        : (dueWrongs.length > 0 ? dueWrongs : wrongBook.filter((w) => w.status === 'active'))
            .slice(0, 30)
            .map((w) => w.questionId);
    const idSet = new Set(targetIds);
    const orderedMap = new Map<string, Question>();
    allQuestions.forEach((q) => {
      if (idSet.has(q.id)) orderedMap.set(q.id, q);
    });
    const list = targetIds
      .map((id) => orderedMap.get(id))
      .filter((q): q is Question => Boolean(q));
    if (list.length === 0) {
      startSession('quick', { type: 'mixed', category: 'all', difficulty: 0, count: 15 });
      return;
    }
    setMode('wrongReview');
    setQuestions(list.map(withShuffledChoices));
    setCurrentIdx(0);
    setAnswers({});
    setShowWritePad(false);
    setBlindWrite(false);
    setBlindRevealed(false);
    setRevealed(false);
    resetZhuyinBuilder();
    setStartTs(Date.now());
    setElapsedSec(0);
    setTimeLeftSec(null);
    setActiveTask({ title: label || '', key: '' });
    setStage('running');
  };

  const startFlashcards = () => {
    const list = buildQuizSet(scopedQuestions, {
      type: qType,
      category,
      difficulty,
      count: Math.min(30, scopedQuestions.length),
      focus: getPracticeFocus(wrongBook),
    });
    if (list.length === 0) return;
    setQuestions(list);
    setCurrentIdx(0);
    setFlashFlip(false);
    setStage('flashcard');
  };

  const finishRunningSession = (overrideAnswers?: Record<string, string>) => {
    const ansMap = overrideAnswers || answers;
    const spentSec = Math.max(1, Math.floor((Date.now() - startTs) / 1000));
    const durationSec = mode === 'mock200' ? Math.min(MOCK_LIMIT_SEC, spentSec) : spentSec;
    const { soundCorrect, soundTotal, shapeCorrect, shapeTotal, wrong, unanswered, reviewedCorrectIds } =
      gradeAnswers(questions, ansMap, activeWrongIds);
    const wrongIds = wrong.map((q) => q.id);

    const score = calculateCompetitionScore(soundCorrect, soundTotal, shapeCorrect, shapeTotal);
    const speedQpm = calculateSpeedQpm(questions.length - unanswered.length, durationSec);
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
    setSessionWrongQuestions(wrong);
    setSessionUnanswered(unanswered);
    setStage('summary');
    clearPracticeSnapshot();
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

  const toggleFlag = (qid: string) => {
    setFlaggedIds((prev) => {
      const next = new Set(prev);
      if (next.has(qid)) next.delete(qid);
      else next.add(qid);
      return next;
    });
  };

  const jumpToNextUnanswered = () => {
    for (let step = 1; step <= questions.length; step++) {
      const idx = (currentIdx + step) % questions.length;
      if (!answers[questions[idx].id]) {
        setCurrentIdx(idx);
        return;
      }
    }
  };

  const handleBlindSelfGrade = (passed: boolean) => {
    const q = questions[currentIdx];
    if (!q) return;
    const recorded = passed ? q.answer : '（手寫自評待加強）';
    const nextAnswers = { ...answers, [q.id]: recorded };
    setAnswers(nextAnswers);
    if (passed) playCorrectFx();
    else playWrongFx();

    if (currentIdx + 1 < questions.length) {
      setCurrentIdx(currentIdx + 1);
      setRevealed(false);
      setBlindRevealed(false);
      resetZhuyinBuilder();
    } else {
      finishRunningSession(nextAnswers);
    }
  };

  const handleNextQuestion = () => {
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx(currentIdx + 1);
      setRevealed(false);
      setBlindRevealed(false);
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
    setSessionUnanswered([]);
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
    const categories: Array<QuestionCategory | 'all'> = ['all', ...QUESTION_CATEGORIES];
    const matchedCount = scopedQuestions.filter((q) => {
      if (qType !== 'mixed' && q.type !== qType) return false;
      if (category !== 'all' && q.category !== category) return false;
      if (difficulty !== 0 && q.difficulty !== difficulty) return false;
      return true;
    }).length;
    const unfinished = loadResumable(ownerId, allQuestions);

    return (
      <div className="space-y-6">
        {unfinished && (
          <div
            role="status"
            className="paper-card p-5 border-2 border-[#c84b31]/50 bg-[#fdf0ec] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-[#c84b31]">
                📌 {unfinished.title || (unfinished.mode === 'mock200' ? '200 題模擬考' : '上次的練習')}還沒做完
              </h3>
              <p className="text-sm text-slate-700 mt-1 leading-relaxed">
                已經作答 {Object.keys(unfinished.answers).length}／{unfinished.questions.length} 題，
                {unfinished.timeUp
                  ? '10 分鐘已經到了，可以交卷看成績'
                  : unfinished.mode === 'mock200'
                    ? '考試時間還在計時，趕快回來繼續！'
                    : '可以從剛剛的地方接著做'}
              </p>
            </div>
            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={resumeSession}
                className="neo-press px-5 py-2.5 rounded-full bg-[#c84b31] text-white text-sm font-bold whitespace-nowrap cursor-pointer"
              >
                {unfinished.timeUp ? '交卷看成績' : '繼續作答'}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearPracticeSnapshot();
                  setDiscardCount((n) => n + 1);
                }}
                className="px-4 py-2.5 rounded-full bg-white border border-slate-300 text-slate-700 text-sm font-bold whitespace-nowrap cursor-pointer"
              >
                不做了
              </button>
            </div>
          </div>
        )}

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
              自選題數與考點分類，作答立刻看教育部審訂音與解析，答錯自動收進錯字本，之後也會比較常抽到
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
            className="paper-card p-5 text-left border-2 border-amber-300/60 hover:border-[#c84b31] hover:shadow-md transition cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <span className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <PenTool className="w-5 h-5" />
              </span>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
                預設盲寫自評
              </span>
            </div>
            <h3 className="text-base font-extrabold text-[#1e3a5f] mt-3 group-hover:text-[#c84b31]">
              ✍️ 字形魔鬼筆畫・九宮格盲寫
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              先隱藏四選一！只看注音在九宮格手寫，寫完疊紅字標準標楷體比對自評，最貼近無選項真實考場
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStage('polyphoneTwin')}
            className="paper-card p-5 text-left hover:border-[#1e3a5f] hover:shadow-md transition cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <span className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
                <Split className="w-5 h-5" />
              </span>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-800">
                {polyphoneCount} 組{levelMeta.shortLabel}對照
              </span>
            </div>
            <h3 className="text-base font-extrabold text-[#1e3a5f] mt-3 group-hover:text-[#c84b31]">
              👯 破音字雙胞胎對決
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              同字雙詞並列 PK（說明 vs 說服、千載難逢 vs 載歌載舞），結束還能重練剛錯的組別！
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStage('shapeTwin')}
            className="paper-card p-5 text-left border-2 border-[#c84b31]/25 hover:border-[#c84b31] hover:shadow-md transition cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <span className="w-10 h-10 rounded-xl bg-[#fdf0ec] text-[#c84b31] flex items-center justify-center">
                <Columns2 className="w-5 h-5" />
              </span>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#fdf0ec] text-[#c84b31]">
                NEW · {shapeTwinCount} 組{levelMeta.shortLabel}
              </span>
            </div>
            <h3 className="text-base font-extrabold text-[#1e3a5f] mt-3 group-hover:text-[#c84b31]">
              🧩 形近字雙胞胎對決
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              魔鬼形近字成對 PK（寒暄 vs 喧賓奪主、脈搏 vs 赤膊），附部首拆字口訣與即時九宮格練寫！
            </p>
          </button>

          <button
            type="button"
            onClick={() => startWrongReviewSession()}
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
              <h3 className="text-base font-extrabold text-[#1e3a5f]">
                🎛️ 自訂自由短測條件（{levelMeta.icon} {levelMeta.label}）
              </h3>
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

  // ==================== STAGE: POLYPHONE TWIN DRILL ====================
  if (stage === 'polyphoneTwin') {
    return (
      <PolyphoneTwinDrill
        key={levelScope}
        levelScope={levelScope}
        onExit={() => setStage('setup')}
        onFinish={(correctPairs, totalPairs, durationSec) => {
          const score = calculateCompetitionScore(correctPairs * 2, totalPairs * 2, 0, 0);
          const speedQpm = calculateSpeedQpm(totalPairs * 2, durationSec);
          const rec: PracticeRecord = {
            recordId: `twin-${Date.now()}`,
            timestamp: new Date().toISOString(),
            mode: 'polyphoneTwin',
            soundCorrect: correctPairs * 2,
            soundTotal: totalPairs * 2,
            shapeCorrect: 0,
            shapeTotal: 0,
            score,
            durationSec,
            speedQpm,
            wrongIds: [],
          };
          onCompleteSession(rec, [], []);
        }}
      />
    );
  }

  // ==================== STAGE: SHAPE TWIN DRILL ====================
  if (stage === 'shapeTwin') {
    return (
      <ShapeTwinDrill
        key={levelScope}
        levelScope={levelScope}
        onExit={() => setStage('setup')}
        onFinish={(correctPairs, totalPairs, durationSec) => {
          const score = calculateCompetitionScore(0, 0, correctPairs * 2, totalPairs * 2);
          const speedQpm = calculateSpeedQpm(totalPairs * 2, durationSec);
          const rec: PracticeRecord = {
            recordId: `shapetwin-${Date.now()}`,
            timestamp: new Date().toISOString(),
            mode: 'shapeTwin',
            soundCorrect: 0,
            soundTotal: 0,
            shapeCorrect: correctPairs * 2,
            shapeTotal: totalPairs * 2,
            score,
            durationSec,
            speedQpm,
            wrongIds: [],
          };
          onCompleteSession(rec, [], []);
        }}
      />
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
    const renderReviewRow = (q: Question) => (
      <div
        key={q.id}
        className="p-3.5 rounded-2xl bg-[#fdfaf5] border border-[#e5dcc9] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
      >
        <div className="min-w-0 flex-1">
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
          <div className="mt-1.5">
            <ReportQuestion questionId={q.id} phrase={q.phrase} answer={q.answer} />
          </div>
        </div>
        <div className="flex gap-1.5 shrink-0">
          <a
            href={getQuestionDictUrl(q)}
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
    );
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
                onClick={() => startWrongReviewSession()}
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
              {sessionWrongQuestions.map(renderReviewRow)}
            </div>
          </div>
        )}

        {sessionUnanswered.length > 0 && (
          <details className="paper-card p-5">
            <summary className="font-extrabold text-[#1e3a5f] text-base cursor-pointer">
              ⬜ 沒作答 {sessionUnanswered.length} 題（不給分，也不會放進錯字攻克本），點開看正解
            </summary>
            <div className="space-y-2.5 mt-3">{sessionUnanswered.map(renderReviewRow)}</div>
          </details>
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
  const unansweredCount = questions.length - answeredCount;
  const pct = Math.round(((currentIdx + 1) / questions.length) * 100);
  const isFlagged = flaggedIds.has(q.id);

  return (
    <div
      className={
        mode === 'mock200'
          ? 'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_22.5rem] gap-5 items-start'
          : 'max-w-5xl mx-auto space-y-4'
      }
    >
      <div className="space-y-4 min-w-0">
        {activeTask.title && (
          <div className="px-4 py-2.5 rounded-2xl bg-amber-50 border border-amber-300 text-xs font-extrabold text-amber-900 flex items-center justify-between">
            <span>📌 老師指定任務：{activeTask.title}</span>
            <button
              type="button"
              onClick={() => setActiveTask((t) => ({ ...t, title: '' }))}
              className="text-amber-700 hover:underline cursor-pointer"
            >
              知道了
            </button>
          </div>
        )}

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

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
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
              交卷（已答 {answeredCount}/{questions.length}）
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
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-500">
          <span className="hidden sm:inline">
            {blindWrite && q.type === 'shape'
              ? '⌨️ Enter 疊紅字揭曉 · 1 寫對了 · 2 寫錯收錄'
              : `⌨️ 鍵盤 1–4 速選${mode === 'mock200' ? ' · ←/→ 切題 · F 標記' : ' · Enter 下一題'}`}
          </span>
          <span className="mx-auto sm:mx-0">
            {q.type === 'sound'
              ? '選出標紅字的【教育部審訂讀音】'
              : blindWrite
                ? '先依注音在九宮格盲寫國字，再疊紅字比對自評'
                : '依注音選出空格【教育部標準國字】'}
          </span>
          {mode === 'mock200' ? (
            <button
              type="button"
              onClick={() => toggleFlag(q.id)}
              className={`px-2.5 py-1 rounded-full border text-xs font-bold inline-flex shrink-0 whitespace-nowrap items-center gap-1 cursor-pointer ${
                isFlagged
                  ? 'bg-amber-100 border-amber-400 text-amber-900'
                  : 'bg-white border-[#d6c9b2] text-slate-600'
              }`}
            >
              <Flag className="w-3.5 h-3.5" /> {isFlagged ? '已標記' : '標記待查'}
            </button>
          ) : q.type === 'shape' ? (
            <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
              {!revealed && !blindRevealed && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !blindWrite;
                    setBlindWrite(next);
                    setBlindRevealed(false);
                    if (next) setShowWritePad(true);
                  }}
                  className={`whitespace-nowrap px-3 py-1 rounded-full border text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                    blindWrite
                      ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                      : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                  }`}
                >
                  {blindWrite ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  {blindWrite ? '改回四選一' : '切換盲寫不看選項'}
                </button>
              )}
              {!blindWrite && (
                <button
                  type="button"
                  onClick={() => setShowWritePad((v) => !v)}
                  className={`whitespace-nowrap px-3 py-1 rounded-full border text-xs font-bold cursor-pointer ${
                    showWritePad
                      ? 'bg-[#c84b31] text-white border-[#c84b31]'
                      : 'bg-white text-[#1e3a5f] border-[#d6c9b2]'
                  }`}
                >
                  ✍️ {showWritePad ? '收起手寫格' : '九宮格手寫'}
                </button>
              )}
            </div>
          ) : (
            <span className="hidden sm:inline" />
          )}
        </div>

        <div className="py-2">{renderHighlightedPhrase(q)}</div>

        {q.type === 'shape' && (
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#fdf0ec] border border-[#f5c2b6] text-[#c84b31] font-extrabold text-lg">
            注音：{q.targetChar}
          </div>
        )}

        {/* 九宮格手寫默寫畫布（字形題可展開，魔鬼筆畫盲寫特訓必開） */}
        {q.type === 'shape' && (showWritePad || blindWrite) && mode !== 'mock200' && (
          <div className="flex justify-center pt-1">
            <HandwritingPad
              targetChar={q.answer}
              hintZhuyin={q.targetChar}
              strokeTip={q.strokeTip}
              defaultShowOverlay={blindWrite ? blindRevealed : revealed}
              hideOverlayToggle={blindWrite && !blindRevealed}
            />
          </div>
        )}

        {/* 作答區：注音拼組模式 vs 盲寫自評模式 vs 四選一模式 */}
        {blindWrite && q.type === 'shape' && !revealed ? (
          <div className="max-w-xl mx-auto space-y-4 pt-1">
            {!blindRevealed ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setBlindRevealed(true)}
                  className="neo-press w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-[#c84b31] hover:bg-[#b53e25] text-white font-extrabold text-base inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                >
                  <Eye className="w-5 h-5" /> 寫好了，疊加紅字標楷體揭曉正解
                </button>
                <p className="text-xs text-slate-500 m-0">
                  先在上方九宮格手寫完整個字再揭曉，最能抓出考場手寫漏點漏撇的盲點～
                </p>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-[#fbf8f1] border-2 border-[#c84b31]/40 text-left space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-500">教育部標準國字：</span>
                    <span className="px-3 py-0.5 rounded-xl bg-[#eaf5ef] text-[#1b4332] font-kai text-3xl font-extrabold">
                      {q.answer}
                    </span>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <a
                      href={getQuestionDictUrl(q)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-white text-xs font-bold text-[#1e3a5f] border border-[#d6c9b2] inline-flex items-center gap-1"
                    >
                      教育部辭典 <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={getMoeStrokeUrl(q.answer)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-white text-xs font-bold text-[#c84b31] border border-[#d6c9b2] inline-flex items-center gap-1"
                    >
                      筆順動畫 <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                <p className="text-sm text-slate-800 leading-relaxed m-0">{q.explanation}</p>
                {getMoeEvidenceText(q) && (
                  <p className="text-xs font-semibold text-[#2d6a4f] m-0">📖 依據：{getMoeEvidenceText(q)}</p>
                )}
                {q.strokeTip && (
                  <div className="p-2.5 rounded-xl bg-white border border-[#f2b8a8] text-xs font-bold text-[#c84b31] flex items-start gap-1.5">
                    <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>魔鬼筆畫核對：{q.strokeTip}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => handleBlindSelfGrade(true)}
                    className="neo-press py-3 px-4 rounded-xl bg-[#2d6a4f] hover:bg-[#23563f] text-white font-bold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" /> 我寫對了（完全符合標準字）
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBlindSelfGrade(false)}
                    className="neo-press py-3 px-4 rounded-xl bg-[#c84b31] hover:bg-[#b53e25] text-white font-bold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" /> 寫錯／漏筆畫（收進錯字本）
                  </button>
                </div>

                <ReportQuestion key={q.id} questionId={q.id} phrase={q.phrase} answer={q.answer} />
              </div>
            )}
          </div>
        ) : mode === 'zhuyinBuild' && q.type === 'sound' ? (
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
                className="shrink-0 whitespace-nowrap px-3 py-1.5 rounded-xl border border-[#d6c9b2] bg-white text-xs font-bold text-slate-600 inline-flex items-center gap-1 cursor-pointer"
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
            {q.choices.map((choice, cIdx) => {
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
                  className={`neo-press relative min-h-[68px] lg:min-h-[82px] px-4 py-3 rounded-2xl border-2 font-extrabold transition cursor-pointer ${
                    q.type === 'shape' ? 'font-kai text-3xl lg:text-4xl' : 'text-2xl lg:text-3xl'
                  } ${btnStyle}`}
                >
                  <span className="hidden sm:inline-flex absolute top-2 left-2.5 text-[11px] font-mono opacity-45">
                    {cIdx + 1}
                  </span>
                  {choice}
                </button>
              );
            })}
          </div>
        )}

        {/* 200 題模擬考跳題列 */}
        {mode === 'mock200' && (
          <div className="pt-3 flex items-center justify-between gap-2 text-xs text-slate-500 border-t border-[#efe8da]">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className="shrink-0 whitespace-nowrap px-3 py-1.5 rounded-lg border border-[#d6c9b2] disabled:opacity-40 cursor-pointer"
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
              className="shrink-0 whitespace-nowrap px-3 py-1.5 rounded-lg border border-[#d6c9b2] font-bold text-[#1e3a5f] cursor-pointer"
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
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-extrabold text-sm">
                {isRightNow ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 shrink-0 text-[#2d6a4f]" />
                    <span className="text-[#1b4332]">答對了！正解：{q.answer}</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 shrink-0 text-[#c84b31]" />
                    <span className="text-[#9b2c1a]">
                      差一點！正解是「{q.answer}」（已自動收進錯字攻克本）
                    </span>
                  </>
                )}
              </div>
              <div className="flex gap-1.5 shrink-0 whitespace-nowrap">
                <a
                  href={getQuestionDictUrl(q)}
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
            {getMoeEvidenceText(q) && (
              <p className="text-xs font-semibold text-[#2d6a4f]">📖 依據：{getMoeEvidenceText(q)}</p>
            )}
            {q.strokeTip && (
              <div className="p-2.5 rounded-xl bg-white/80 border border-[#f2b8a8] text-xs font-bold text-[#c84b31] flex items-start gap-1.5">
                <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
                <span>魔鬼筆畫提示：{q.strokeTip}</span>
              </div>
            )}
            <ReportQuestion key={q.id} questionId={q.id} phrase={q.phrase} answer={q.answer} />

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

      {/* 200 題正式模擬考右側即時答題卡側欄（電腦版 sticky 可獨立捲動） */}
      {mode === 'mock200' && (
        <aside className="paper-card p-4 space-y-3 lg:sticky lg:top-20 lg:max-h-[calc(100vh-110px)] lg:overflow-y-auto overscroll-contain">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-extrabold text-[#1e3a5f] text-sm">📋 200 題即時答題卡</h4>
            <span className="text-xs font-bold text-[#2d6a4f]">
              {answeredCount} / {questions.length}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
            <span className="px-2 py-0.5 rounded bg-[#eaf5ef] text-[#2d6a4f]">綠＝已答</span>
            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900">橘＝標記 ({flaggedIds.size})</span>
            <span className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-600">
              白＝未答 ({unansweredCount})
            </span>
          </div>

          {unansweredCount > 0 && (
            <button
              type="button"
              onClick={jumpToNextUnanswered}
              className="w-full py-2 rounded-xl bg-[#f3ede0] hover:bg-[#1e3a5f] hover:text-white text-[#1e3a5f] text-xs font-bold cursor-pointer transition"
            >
              ⚡ 跳到下一題未作答（剩 {unansweredCount} 題）
            </button>
          )}

          <div className="grid grid-cols-10 gap-1">
            {questions.map((item, i) => {
              const isCur = i === currentIdx;
              const isAns = Boolean(answers[item.id]);
              const isFlg = flaggedIds.has(item.id);
              let tile = 'bg-white border-slate-300 text-slate-600 hover:border-[#1e3a5f]';
              if (isFlg) tile = 'bg-amber-100 border-amber-400 text-amber-900';
              else if (isAns) tile = 'bg-[#eaf5ef] border-[#2d6a4f] text-[#1b4332]';
              if (isCur) tile += ' ring-2 ring-[#c84b31] font-black';

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCurrentIdx(i)}
                  className={`h-7 rounded border text-[11px] font-bold flex items-center justify-center cursor-pointer transition ${tile}`}
                  title={`第 ${i + 1} 題（${item.type === 'sound' ? '字音' : '字形'}）`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        </aside>
      )}
    </div>
  );
}
