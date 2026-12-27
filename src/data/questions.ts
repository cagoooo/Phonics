import type { Question, QuestionCategory, QuestionType } from '../types';
import { MOE_EVIDENCE } from './moeEvidence';
import { SOUND_QUESTIONS as BASE_SOUND_QUESTIONS } from './soundQuestions';
import { EXTRA_SOUND_QUESTIONS } from './soundQuestionsExtra';
import { SHAPE_QUESTIONS as BASE_SHAPE_QUESTIONS } from './shapeQuestions';
import { EXTRA_SHAPE_QUESTIONS } from './shapeQuestionsExtra';

export const SOUND_QUESTIONS: Question[] = [...BASE_SOUND_QUESTIONS, ...EXTRA_SOUND_QUESTIONS];
export const SHAPE_QUESTIONS: Question[] = [...BASE_SHAPE_QUESTIONS, ...EXTRA_SHAPE_QUESTIONS];

export const BUILTIN_QUESTIONS: Question[] = [...SOUND_QUESTIONS, ...SHAPE_QUESTIONS];

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildQuizSet(
  pool: Question[],
  options: {
    type: QuestionType | 'mixed';
    category: QuestionCategory | 'all';
    difficulty: 0 | 1 | 2 | 3;
    count: number;
  },
): Question[] {
  const filtered = pool.filter((q) => {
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
    // If custom filter narrows below 100 each, top up from full bank so mock200 always has 100+100
    if (pickSound.length < 100) {
      const used = new Set(pickSound.map((q) => q.id));
      const extra = shuffleArray(pool.filter((q) => q.type === 'sound' && !used.has(q.id)));
      pickSound.push(...extra.slice(0, 100 - pickSound.length));
    }
    if (pickShape.length < 100) {
      const used = new Set(pickShape.map((q) => q.id));
      const extra = shuffleArray(pool.filter((q) => q.type === 'shape' && !used.has(q.id)));
      pickShape.push(...extra.slice(0, 100 - pickShape.length));
    }
    return [...pickSound, ...pickShape];
  }

  return shuffleArray(filtered).slice(0, Math.min(options.count, filtered.length));
}

export function getMoeDictUrl(keyword: string): string {
  return `https://dict.revised.moe.edu.tw/search.jsp?md=1&word=${encodeURIComponent(keyword)}`;
}

/** 題目的辭典連結：直接開核對過的詞條，優先開比賽取音依據的《簡編本》；老師自訂題只查考的字 */
export function getQuestionDictUrl(q: Question): string {
  const evidence = MOE_EVIDENCE[q.id];
  if (!evidence) return getMoeDictUrl(q.type === 'sound' ? q.targetChar : q.answer);
  const [word, , dicts] = evidence;
  return dicts.includes('簡')
    ? `https://dict.concised.moe.edu.tw/search.jsp?md=1&word=${encodeURIComponent(word)}`
    : getMoeDictUrl(word);
}

/** 顯示在解析旁的出處；沒有核對過的自訂題回傳 null */
export function getMoeEvidenceText(q: Question): string | null {
  const evidence = MOE_EVIDENCE[q.id];
  if (!evidence) return null;
  const [word, , dicts] = evidence;
  return `教育部《${dicts.includes('簡') ? '國語辭典簡編本' : '重編國語辭典修訂本'}》「${word}」`;
}

export function getMoeStrokeUrl(char: string): string {
  return `https://stroke-order.learningweb.moe.edu.tw/dictView.jsp?ID=${encodeURIComponent(char)}`;
}
