import type { PracticeRecord, Question, QuestionCategory, WrongWordEntry } from '../types';

export interface RankInfo {
  title: string;
  badge: string;
  minQuestions: number;
  nextMilestone: number | null;
  nextTitle: string | null;
}

export interface CategoryMastery {
  category: QuestionCategory;
  totalInBank: number;
  activeWrongCount: number;
  masteryPct: number;
}

export interface DashboardStats {
  totalQuestions: number;
  totalSoundQuestions: number;
  totalShapeQuestions: number;
  practiceCount: number;
  streakDays: number;
  weekActiveDays: boolean[]; // Mon..Sun or last 7 days
  avgScore: number;
  avgSpeedQpm: number;
  soundAccuracyPct: number;
  shapeAccuracyPct: number;
  activeWrongCount: number;
  dueWrongCount: number;
  masteredWrongCount: number;
  rank: RankInfo;
  categoryMastery: CategoryMastery[];
  recentTrend: Array<{
    label: string;
    score: number;
    speedQpm: number;
    soundPct: number | null;
    shapePct: number | null;
  }>;
}

export function calculateCompetitionScore(
  soundCorrect: number,
  soundTotal: number,
  shapeCorrect: number,
  shapeTotal: number,
): number {
  const total = soundTotal + shapeTotal;
  if (total <= 0) return 0;
  const correct = soundCorrect + shapeCorrect;
  if (total === 200) {
    return Math.round(correct * 0.5 * 10) / 10;
  }
  return Math.round((correct / total) * 1000) / 10;
}

export function calculateSpeedQpm(totalQuestions: number, durationSec: number): number {
  if (totalQuestions <= 0 || durationSec <= 0) return 0;
  const minutes = durationSec / 60;
  return Math.round((totalQuestions / minutes) * 10) / 10;
}

/**
 * 一筆練習真正作答的字音、字形題數與速度，算法要和 gas/Code.gs 的 answeredCount_ 一致
 * 只有 200 題模擬考可以留白，答對加答錯就是有作答的；其他練習照總題數算
 */
function answeredEffort(r: PracticeRecord, typeOf: Map<string, Question['type']>) {
  if (r.mode !== 'mock200') return { sound: r.soundTotal, shape: r.shapeTotal, speedQpm: r.speedQpm };
  const isShape = (id: string) => (typeOf.get(id) ?? (id.startsWith('F') ? 'shape' : 'sound')) === 'shape';
  const wrongShape = r.wrongIds.filter(isShape).length;
  const sound = Math.min(r.soundTotal, r.soundCorrect + r.wrongIds.length - wrongShape);
  const shape = Math.min(r.shapeTotal, r.shapeCorrect + wrongShape);
  return { sound, shape, speedQpm: calculateSpeedQpm(sound + shape, r.durationSec) };
}

const RANKS: Array<{ title: string; badge: string; minQuestions: number; minAcc: number }> = [
  { title: '字音字形狀元', badge: '👑', minQuestions: 2000, minAcc: 92 },
  { title: '校隊主將', badge: '🏆', minQuestions: 1000, minAcc: 88 },
  { title: '審訂達人', badge: '🎖️', minQuestions: 500, minAcc: 82 },
  { title: '筆畫偵探', badge: '🔍', minQuestions: 200, minAcc: 75 },
  { title: '辨音小兵', badge: '🎵', minQuestions: 50, minAcc: 60 },
  { title: '字海新手', badge: '🌱', minQuestions: 0, minAcc: 0 },
];

export function getRankTitle(totalQuestions: number, avgScore: number): RankInfo {
  let idx = RANKS.length - 1;
  for (let i = 0; i < RANKS.length; i++) {
    if (totalQuestions >= RANKS[i].minQuestions && avgScore >= RANKS[i].minAcc) {
      idx = i;
      break;
    }
  }
  const current = RANKS[idx];
  const next = idx > 0 ? RANKS[idx - 1] : null;
  return {
    title: current.title,
    badge: current.badge,
    minQuestions: current.minQuestions,
    nextMilestone: next ? next.minQuestions : null,
    nextTitle: next ? next.title : null,
  };
}

function toLocalDayKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeDashboardStats(
  records: PracticeRecord[],
  wrongBook: WrongWordEntry[],
  allQuestions: Question[],
  now: Date = new Date(),
): DashboardStats {
  const sorted = [...records].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
  );

  const typeOf = new Map(allQuestions.map((q) => [q.id, q.type]));
  let totalSoundQuestions = 0;
  let soundTotalSum = 0;
  let totalSoundCorrect = 0;
  let totalShapeQuestions = 0;
  let shapeTotalSum = 0;
  let totalShapeCorrect = 0;
  let scoreSum = 0;
  let speedSum = 0;
  let speedCount = 0;

  const daySet = new Set<string>();
  for (const r of sorted) {
    const effort = answeredEffort(r, typeOf);
    totalSoundQuestions += effort.sound;
    soundTotalSum += r.soundTotal;
    totalSoundCorrect += r.soundCorrect;
    totalShapeQuestions += effort.shape;
    shapeTotalSum += r.shapeTotal;
    totalShapeCorrect += r.shapeCorrect;
    scoreSum += r.score;
    if (effort.speedQpm > 0) {
      speedSum += effort.speedQpm;
      speedCount += 1;
    }
    daySet.add(toLocalDayKey(r.timestamp));
  }

  const totalQuestions = totalSoundQuestions + totalShapeQuestions;
  const avgScore = sorted.length > 0 ? Math.round((scoreSum / sorted.length) * 10) / 10 : 0;
  const avgSpeedQpm = speedCount > 0 ? Math.round((speedSum / speedCount) * 10) / 10 : 0;
  const soundAccuracyPct =
    soundTotalSum > 0 ? Math.round((totalSoundCorrect / soundTotalSum) * 100) : 0;
  const shapeAccuracyPct =
    shapeTotalSum > 0 ? Math.round((totalShapeCorrect / shapeTotalSum) * 100) : 0;

  // Streak calculation ending today or yesterday
  let streakDays = 0;
  const cursor = new Date(now);
  if (!daySet.has(toLocalDayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (daySet.has(toLocalDayKey(cursor))) {
    streakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Last 7 days activity dots (oldest -> today)
  const weekActiveDays: boolean[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    weekActiveDays.push(daySet.has(toLocalDayKey(d)));
  }

  const nowMs = now.getTime();
  const activeWrong = wrongBook.filter((w) => w.status === 'active');
  const dueWrongCount = activeWrong.filter((w) => new Date(w.nextReviewAt).getTime() <= nowMs).length;
  const masteredWrongCount = wrongBook.filter((w) => w.status === 'mastered').length;

  const activeWrongSet = new Set(activeWrong.map((w) => w.questionId));
  const categories: QuestionCategory[] = [
    '破音多音字',
    '日常易誤讀',
    '聲調與鼻音',
    '形近字辨析',
    '成語易錯字',
    '歷屆高頻題',
  ];
  const categoryMastery: CategoryMastery[] = categories.map((cat) => {
    const inCat = allQuestions.filter((q) => q.category === cat);
    const wrongInCat = inCat.filter((q) => activeWrongSet.has(q.id)).length;
    const totalInBank = inCat.length;
    const masteryPct =
      totalInBank > 0 ? Math.max(0, Math.round(((totalInBank - wrongInCat) / totalInBank) * 100)) : 100;
    return {
      category: cat,
      totalInBank,
      activeWrongCount: wrongInCat,
      masteryPct,
    };
  });

  const recentTrend = sorted.slice(-10).map((r, i) => {
    const d = new Date(r.timestamp);
    return {
      label: `${d.getMonth() + 1}/${d.getDate()} #${i + 1}`,
      score: r.score,
      speedQpm: answeredEffort(r, typeOf).speedQpm,
      soundPct: r.soundTotal > 0 ? Math.round((r.soundCorrect / r.soundTotal) * 100) : null,
      shapePct: r.shapeTotal > 0 ? Math.round((r.shapeCorrect / r.shapeTotal) * 100) : null,
    };
  });

  return {
    totalQuestions,
    totalSoundQuestions,
    totalShapeQuestions,
    practiceCount: sorted.length,
    streakDays,
    weekActiveDays,
    avgScore,
    avgSpeedQpm,
    soundAccuracyPct,
    shapeAccuracyPct,
    activeWrongCount: activeWrong.length,
    dueWrongCount,
    masteredWrongCount,
    rank: getRankTitle(totalQuestions, avgScore),
    categoryMastery,
    recentTrend,
  };
}
