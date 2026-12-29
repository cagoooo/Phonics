import { describe, expect, it } from 'vitest';
import { BUILTIN_QUESTIONS, SOUND_QUESTIONS, SHAPE_QUESTIONS } from '../../data/questions';
import { POLYPHONE_PAIRS } from '../../data/polyphonePairs';
import { OFFICIAL_RESOURCES, PRACTICE_SITES, DEDUCTION_TRAPS, TRAINING_WEEKS } from '../../data/resources';
import { isValidZhuyin } from '../zhuyin';

describe('question bank integrity', () => {
  it('contains at least 250 sound questions and 260 shape questions (520+ total)', () => {
    expect(SOUND_QUESTIONS.length).toBeGreaterThanOrEqual(250);
    expect(SHAPE_QUESTIONS.length).toBeGreaterThanOrEqual(260);
    expect(BUILTIN_QUESTIONS.length).toBeGreaterThanOrEqual(520);
    expect(BUILTIN_QUESTIONS.length).toBe(SOUND_QUESTIONS.length + SHAPE_QUESTIONS.length);
  });

  it('contains at least 30 verified polyphone twin pairs with distinct MOE pronunciations', () => {
    expect(POLYPHONE_PAIRS.length).toBeGreaterThanOrEqual(30);
    const ids = new Set<string>();
    for (const pair of POLYPHONE_PAIRS) {
      expect(ids.has(pair.id), `duplicate pair ${pair.id}`).toBe(false);
      ids.add(pair.id);
      expect(pair.a.phrase).toContain(pair.char);
      expect(pair.b.phrase).toContain(pair.char);
      expect(pair.a.answer).not.toBe(pair.b.answer);
      expect(isValidZhuyin(pair.a.answer), `${pair.id} a ${pair.a.answer}`).toBe(true);
      expect(isValidZhuyin(pair.b.answer), `${pair.id} b ${pair.b.answer}`).toBe(true);
      expect(pair.choices.length).toBeGreaterThanOrEqual(3);
      expect(pair.choices).toContain(pair.a.answer);
      expect(pair.choices).toContain(pair.b.answer);
    }
  });

  it('來源欄寫明是自編練習題，不會被誤認成歷屆試題或官方題庫', () => {
    for (const q of BUILTIN_QUESTIONS) {
      const level = q.level === 'junior' ? '國中組' : '國小組';
      const basis = q.type === 'sound' ? '讀音' : '用字';
      expect(q.source, q.id).toBe(`${level}自編練習題（${basis}對照教育部國語辭典）`);
    }
  });

  it('has unique IDs across all built-in questions', () => {
    const ids = BUILTIN_QUESTIONS.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('validates every sound question has legal Zhuyin, 4 unique choices, and target char inside phrase', () => {
    for (const q of SOUND_QUESTIONS) {
      expect(q.type).toBe('sound');
      expect(q.choices, `${q.id} choices length`).toHaveLength(4);
      expect(new Set(q.choices).size, `${q.id} unique choices`).toBe(4);
      expect(q.choices, `${q.id} choices include answer`).toContain(q.answer);
      expect(isValidZhuyin(q.answer), `${q.id} answer ${q.answer}`).toBe(true);
      for (const c of q.choices) {
        expect(isValidZhuyin(c), `${q.id} choice ${c}`).toBe(true);
      }
      expect(q.phrase, `${q.id} phrase contains ${q.targetChar}`).toContain(q.targetChar);
      expect(q.explanation.trim().length, `${q.id} explanation`).toBeGreaterThan(3);
    }
  });

  it('validates every shape question has single Traditional char answer, legal Zhuyin prompt, and 4 unique choices', () => {
    for (const q of SHAPE_QUESTIONS) {
      expect(q.type).toBe('shape');
      expect(q.choices, `${q.id} choices length`).toHaveLength(4);
      expect(new Set(q.choices).size, `${q.id} unique choices`).toBe(4);
      expect(q.choices, `${q.id} choices include answer`).toContain(q.answer);
      expect(Array.from(q.answer).length, `${q.id} single char`).toBe(1);
      expect(isValidZhuyin(q.targetChar), `${q.id} target Zhuyin ${q.targetChar}`).toBe(true);
      expect(q.phrase, `${q.id} has blank`).toMatch(/（\s*）/);
      expect(q.explanation.trim().length, `${q.id} explanation`).toBeGreaterThan(3);
    }
  });

  it('has rich curated resources, deduction traps, and 8-week training roadmap with zero wrong school name', () => {
    expect(OFFICIAL_RESOURCES.length).toBeGreaterThanOrEqual(5);
    expect(PRACTICE_SITES.length).toBeGreaterThanOrEqual(5);
    expect(DEDUCTION_TRAPS.length).toBeGreaterThanOrEqual(5);
    expect(TRAINING_WEEKS.length).toBe(8);
    const dump = JSON.stringify({ OFFICIAL_RESOURCES, PRACTICE_SITES, DEDUCTION_TRAPS, TRAINING_WEEKS });
    expect(dump).not.toContain('新明');
  });
});
