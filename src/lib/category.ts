import type { Question, QuestionCategory } from '../types';

export const QUESTION_CATEGORIES: QuestionCategory[] = [
  '破音多音字',
  '日常易誤讀',
  '聲調與鼻音',
  '形近字辨析',
  '成語易錯字',
  '綜合精選題',
  '校本自訂',
];

/**
 * 「歷屆高頻題」查不到出處，v1.9.1 改名為「綜合精選題」
 * 以前發出去的任務連結、匯出的 CSV、試算表和裝置裡的自訂題都還是舊名稱，讀進來時一律換成新的
 */
export function toCurrentCategory(text: string): string {
  return text.split('歷屆高頻題').join('綜合精選題');
}

export function withCurrentCategory(q: Question): Question {
  return { ...q, category: toCurrentCategory(q.category || '校本自訂') as QuestionCategory };
}
