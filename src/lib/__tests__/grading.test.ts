import { describe, expect, it } from 'vitest';
import type { Question } from '../../types';
import { gradeAnswers } from '../grading';

const q = (id: string, type: 'sound' | 'shape', answer: string): Question => ({
  id,
  type,
  category: type === 'sound' ? '破音多音字' : '形近字辨析',
  difficulty: 1,
  phrase: id,
  targetChar: '甲',
  answer,
  choices: [answer],
  explanation: '',
  source: '',
});
const PAPER = [q('S1', 'sound', 'ㄅㄛˊ'), q('S2', 'sound', 'ㄧㄠˊ'), q('F1', 'shape', '厲'), q('F2', 'shape', '副')];
const ids = (list: Question[]) => list.map((x) => x.id);

describe('交卷批改', () => {
  it('沒作答的題目不給分，也不算答錯', () => {
    const r = gradeAnswers(PAPER, { S1: 'ㄅㄛˊ', F1: '勵' }, new Set());
    expect([r.soundCorrect, r.soundTotal, r.shapeCorrect, r.shapeTotal]).toEqual([1, 2, 0, 2]);
    expect(ids(r.wrong)).toEqual(['F1']);
    expect(ids(r.unanswered)).toEqual(['S2', 'F2']);
  });

  it('整張空白交卷，錯字本不會多出任何一題', () => {
    const r = gradeAnswers(PAPER, {}, new Set());
    expect(r.wrong).toEqual([]);
    expect(r.unanswered).toHaveLength(4);
    expect(r.soundCorrect + r.shapeCorrect).toBe(0);
  });

  it('錯字本裡的題目，答對才算複習成功，沒作答就維持原樣', () => {
    const r = gradeAnswers(PAPER, { S1: 'ㄅㄛˊ', F1: '厲' }, new Set(['S1', 'S2']));
    expect(r.reviewedCorrectIds).toEqual(['S1']);
    expect(r.wrong).toEqual([]);
  });

  it('只有空白字元也算沒作答', () => {
    expect(ids(gradeAnswers(PAPER, { F2: ' ' }, new Set()).unanswered)).toContain('F2');
  });
});
