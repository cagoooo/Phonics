import { describe, expect, it } from 'vitest';
import {
  ELEMENTARY_SHAPE_TWIN_PAIRS,
  JUNIOR_SHAPE_TWIN_PAIRS,
  SHAPE_TWIN_PAIRS,
} from '../../data/shapeTwinPairs';
import { BUILTIN_QUESTIONS, JUNIOR_SHAPE_QUESTIONS, SHAPE_QUESTIONS, buildQuizSet } from '../../data/questions';
import { gradeAnswers } from '../grading';
import { buildMnemonicPrompt } from '../geminiClient';
import { filterByLevelScope, levelOf } from '../level';

describe('形近字雙胞胎題庫完整性與品質', () => {
  it('收錄國小 20 組與國中 20 組（共 40 組）形近字雙胞胎，編號與組別正確', () => {
    expect(ELEMENTARY_SHAPE_TWIN_PAIRS).toHaveLength(20);
    expect(JUNIOR_SHAPE_TWIN_PAIRS).toHaveLength(20);
    expect(SHAPE_TWIN_PAIRS).toHaveLength(40);
    expect(new Set(SHAPE_TWIN_PAIRS.map((p) => p.id)).size).toBe(40);

    for (const p of ELEMENTARY_SHAPE_TWIN_PAIRS) {
      expect(p.id).toMatch(/^ST\d{2}$/);
      expect(levelOf(p)).toBe('elementary');
    }
    for (const p of JUNIOR_SHAPE_TWIN_PAIRS) {
      expect(p.id).toMatch(/^STJ\d{2}$/);
      expect(p.level).toBe('junior');
      expect(levelOf(p)).toBe('junior');
    }

    expect(filterByLevelScope(SHAPE_TWIN_PAIRS, 'elementary')).toHaveLength(20);
    expect(filterByLevelScope(SHAPE_TWIN_PAIRS, 'junior')).toHaveLength(20);
    expect(filterByLevelScope(SHAPE_TWIN_PAIRS, 'all')).toHaveLength(40);
  });

  it('每組形近字雙胞胎都有單一空格、無洩漏正解、4 個相異單字選項與拆字口訣', () => {
    for (const p of SHAPE_TWIN_PAIRS) {
      expect(p.a.answer).not.toBe(p.b.answer);
      expect(p.choices).toHaveLength(4);
      expect(new Set(p.choices).size).toBe(4);
      expect(p.choices).toContain(p.a.answer);
      expect(p.choices).toContain(p.b.answer);
      expect(p.memoryTip.trim().length).toBeGreaterThan(8);
      expect(/[\u{10000}-\u{10FFFF}]/u.test(`${p.memoryTip}${p.a.meaning}${p.b.meaning}`)).toBe(false);

      for (const side of [p.a, p.b]) {
        const blanks = side.phrase.match(/（\s*）/g) ?? [];
        expect(blanks).toHaveLength(1);
        expect(side.phrase.includes(side.answer)).toBe(false);
        expect(side.meaning.trim().length).toBeGreaterThan(1);
      }
    }
  });
});

describe('盲寫自評、純字形衝刺卷與國中 AI 口訣口吻', () => {
  it('盲寫自評「寫對」計入正確並推進錯字複習，「寫錯」自動收錄錯字清單', () => {
    const q1 = JUNIOR_SHAPE_QUESTIONS[0];
    const q2 = JUNIOR_SHAPE_QUESTIONS[1];
    const activeWrongs = new Set([q1.id]);

    const res = gradeAnswers(
      [q1, q2],
      { [q1.id]: q1.answer, [q2.id]: '（手寫自評待加強）' },
      activeWrongs,
    );
    expect(res.shapeCorrect).toBe(1);
    expect(res.shapeTotal).toBe(2);
    expect(res.wrong.map((q) => q.id)).toEqual([q2.id]);
    expect(res.reviewedCorrectIds).toEqual([q1.id]);
    expect(res.unanswered).toEqual([]);
  });

  it('可為國小組與國中組各自抽出 100 題不重複的純字形紙本衝刺卷', () => {
    for (const scope of ['elementary', 'junior'] as const) {
      const pool = filterByLevelScope(BUILTIN_QUESTIONS, scope);
      const quiz = buildQuizSet(pool, { type: 'shape', category: 'all', difficulty: 0, count: 100 });
      expect(quiz).toHaveLength(100);
      expect(new Set(quiz.map((q) => q.id)).size).toBe(100);
      expect(quiz.every((q) => q.type === 'shape' && levelOf(q) === scope)).toBe(true);
    }
  });

  it('AI 記憶口訣提示詞會依題目組別自動切換國小與國中指導老師口吻', () => {
    const elemQ = SHAPE_QUESTIONS.find((q) => levelOf(q) === 'elementary')!;
    const juniorQ = JUNIOR_SHAPE_QUESTIONS[0];

    const elemPrompt = buildMnemonicPrompt(elemQ);
    const juniorPrompt = buildMnemonicPrompt(juniorQ);

    expect(elemPrompt).toContain('國小高年級');
    expect(juniorPrompt).toContain('國中語文競賽');
    expect(juniorPrompt).toContain('部首義或古文典故');
  });
});
