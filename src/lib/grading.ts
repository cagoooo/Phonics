import type { Question } from '../types';
import { compareZhuyin } from './zhuyin';

export interface GradeResult {
  soundCorrect: number;
  soundTotal: number;
  shapeCorrect: number;
  shapeTotal: number;
  /** 有作答但答錯的，才放進錯字本 */
  wrong: Question[];
  /** 沒作答的：不給分，但不知道是不會還是來不及寫，不當成錯字 */
  unanswered: Question[];
  /** 原本在錯字本、這次答對的 */
  reviewedCorrectIds: string[];
}

export function gradeAnswers(
  questions: Question[],
  answers: Record<string, string>,
  activeWrongIds: ReadonlySet<string>,
): GradeResult {
  const result: GradeResult = {
    soundCorrect: 0,
    soundTotal: 0,
    shapeCorrect: 0,
    shapeTotal: 0,
    wrong: [],
    unanswered: [],
    reviewedCorrectIds: [],
  };
  for (const q of questions) {
    if (q.type === 'sound') result.soundTotal += 1;
    else result.shapeTotal += 1;

    const userAns = (answers[q.id] ?? '').trim();
    if (!userAns) {
      result.unanswered.push(q);
      continue;
    }
    const isRight = q.type === 'sound' ? compareZhuyin(userAns, q.answer) : userAns === q.answer.trim();
    if (!isRight) {
      result.wrong.push(q);
      continue;
    }
    if (q.type === 'sound') result.soundCorrect += 1;
    else result.shapeCorrect += 1;
    if (activeWrongIds.has(q.id)) result.reviewedCorrectIds.push(q.id);
  }
  return result;
}
