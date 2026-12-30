import type { LevelScope, Question, QuestionCategory, QuestionType } from '../types';
import { matchesLevelScope } from '../lib/level';
import { SOUND_QUESTIONS as BASE_SOUND_QUESTIONS } from './soundQuestions';
import { EXTRA_SOUND_QUESTIONS } from './soundQuestionsExtra';
import { SHAPE_QUESTIONS as BASE_SHAPE_QUESTIONS } from './shapeQuestions';
import { EXTRA_SHAPE_QUESTIONS } from './shapeQuestionsExtra';
import { JUNIOR_SOUND_QUESTIONS } from './juniorSoundQuestions';
import { JUNIOR_SHAPE_QUESTIONS } from './juniorShapeQuestions';

export const ELEMENTARY_SOUND_QUESTIONS: Question[] = [...BASE_SOUND_QUESTIONS, ...EXTRA_SOUND_QUESTIONS];
export const ELEMENTARY_SHAPE_QUESTIONS: Question[] = [...BASE_SHAPE_QUESTIONS, ...EXTRA_SHAPE_QUESTIONS];
export const ELEMENTARY_QUESTIONS: Question[] = [
  ...ELEMENTARY_SOUND_QUESTIONS,
  ...ELEMENTARY_SHAPE_QUESTIONS,
];

export { JUNIOR_SOUND_QUESTIONS, JUNIOR_SHAPE_QUESTIONS };
export const JUNIOR_QUESTIONS: Question[] = [...JUNIOR_SOUND_QUESTIONS, ...JUNIOR_SHAPE_QUESTIONS];

export const SOUND_QUESTIONS: Question[] = [...ELEMENTARY_SOUND_QUESTIONS, ...JUNIOR_SOUND_QUESTIONS];
export const SHAPE_QUESTIONS: Question[] = [...ELEMENTARY_SHAPE_QUESTIONS, ...JUNIOR_SHAPE_QUESTIONS];

export const BUILTIN_QUESTIONS: Question[] = [...SOUND_QUESTIONS, ...SHAPE_QUESTIONS];

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** 每次作答都重排選項，學生才不會只記得「答案在第幾個」 */
export function withShuffledChoices<T extends { choices: string[] }>(q: T): T {
  return { ...q, choices: shuffleArray(q.choices) };
}

/** 一般練習留給錯題的比例，其餘照樣隨機，才不會每次都是同一批題目 */
const FOCUS_SHARE = 0.4;

/** 依比重抽 count 題，不重複，比重越高越容易抽到 */
function pickWeighted(items: Question[], weights: Map<string, number>, count: number): Question[] {
  return items
    .map((q) => ({ q, key: Math.random() ** (1 / (weights.get(q.id) ?? 1)) }))
    .sort((a, b) => b.key - a.key)
    .slice(0, count)
    .map((x) => x.q);
}

export function buildQuizSet(
  pool: Question[],
  options: {
    type: QuestionType | 'mixed';
    category: QuestionCategory | 'all';
    difficulty: 0 | 1 | 2 | 3;
    count: number;
    /** 若指定組別，只從該組別抽題（未指定則使用傳入 pool 原樣） */
    level?: LevelScope;
    /** 要比較常抽到的題目和比重（見 getPracticeFocus）；200 題模擬卷一律隨機，不使用 */
    focus?: Map<string, number>;
  },
): Question[] {
  const levelPool =
    options.level && options.level !== 'all'
      ? pool.filter((q) => matchesLevelScope(q, options.level!))
      : pool;

  const filtered = levelPool.filter((q) => {
    if (options.type !== 'mixed' && q.type !== options.type) return false;
    if (options.category !== 'all' && q.category !== options.category) return false;
    if (options.difficulty !== 0 && q.difficulty !== options.difficulty) return false;
    return true;
  });

  if (options.type === 'mixed' && options.count === 200) {
    const sounds = shuffleArray(filtered.filter((q) => q.type === 'sound'));
    const shapes = shuffleArray(filtered.filter((q) => q.type === 'shape'));
    const pickSound = sounds.slice(0, 100);
    const pickShape = shapes.slice(0, 100);
    // If custom filter narrows below 100 each, top up from same-level pool so mock200 always has 100+100
    if (pickSound.length < 100) {
      const used = new Set(pickSound.map((q) => q.id));
      const extra = shuffleArray(levelPool.filter((q) => q.type === 'sound' && !used.has(q.id)));
      pickSound.push(...extra.slice(0, 100 - pickSound.length));
    }
    if (pickShape.length < 100) {
      const used = new Set(pickShape.map((q) => q.id));
      const extra = shuffleArray(levelPool.filter((q) => q.type === 'shape' && !used.has(q.id)));
      pickShape.push(...extra.slice(0, 100 - pickShape.length));
    }
    return [...pickSound, ...pickShape];
  }

  const { focus } = options;
  const focused = focus
    ? pickWeighted(filtered.filter((q) => focus.has(q.id)), focus, Math.round(options.count * FOCUS_SHARE))
    : [];
  const used = new Set(focused.map((q) => q.id));
  const others = shuffleArray(filtered.filter((q) => !used.has(q.id))).slice(0, options.count - focused.length);
  return shuffleArray([...focused, ...others]);
}

export function getMoeDictUrl(keyword: string): string {
  return `https://dict.revised.moe.edu.tw/search.jsp?md=1&word=${encodeURIComponent(keyword)}`;
}

export function getMoeStrokeUrl(char: string): string {
  return `https://stroke-order.learningweb.moe.edu.tw/dictView.jsp?ID=${char.codePointAt(0) ?? ''}`;
}
