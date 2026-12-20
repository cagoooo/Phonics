import { describe, expect, it } from 'vitest';
import { BUILTIN_QUESTIONS, SOUND_QUESTIONS, SHAPE_QUESTIONS } from '../../data/questions';
import { OFFICIAL_RESOURCES, PRACTICE_SITES, DEDUCTION_TRAPS, TRAINING_WEEKS } from '../../data/resources';
import { isValidZhuyin } from '../zhuyin';

describe('question bank integrity', () => {
  it('contains at least 160 sound questions and 160 shape questions (320+ total)', () => {
    expect(SOUND_QUESTIONS.length).toBeGreaterThanOrEqual(160);
    expect(SHAPE_QUESTIONS.length).toBeGreaterThanOrEqual(160);
    expect(BUILTIN_QUESTIONS.length).toBe(SOUND_QUESTIONS.length + SHAPE_QUESTIONS.length);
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
