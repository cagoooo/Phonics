import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_QUESTIONS, buildQuizSet, withShuffledChoices } from '../../data/questions';
import type { WrongWordEntry } from '../../types';
import { getPracticeFocus } from '../srs';

const NOW = new Date('2026-12-27T08:00:00Z');
const inDays = (d: number) => new Date(NOW.getTime() + d * 24 * 60 * 60 * 1000).toISOString();
const word = (questionId: string, over: Partial<WrongWordEntry> = {}): WrongWordEntry => ({
  questionId,
  wrongCount: 1,
  consecutiveCorrect: 0,
  nextReviewAt: inDays(1),
  lastWrongAt: inDays(0),
  status: 'active',
  ...over,
});
const ALL = { type: 'mixed', category: 'all', difficulty: 0 } as const;
const soundIds = BUILTIN_QUESTIONS.filter((q) => q.type === 'sound').map((q) => q.id);
const shapeIds = BUILTIN_QUESTIONS.filter((q) => q.type === 'shape').map((q) => q.id);

beforeEach(() => {
  // 固定的亂數，測試結果才不會時好時壞
  let s = 20261227;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  });
});
afterEach(() => vi.restoreAllMocks());

describe('哪些錯題要比較常出現', () => {
  it('剛答錯的和複習時間到的都算，錯越多次比重越高', () => {
    const focus = getPracticeFocus(
      [word('S001'), word('S002', { wrongCount: 4 }), word('S003', { consecutiveCorrect: 1, nextReviewAt: inDays(-1) })],
      NOW,
    );
    expect([...focus]).toEqual([['S001', 1], ['S002', 4], ['S003', 1]]);
  });

  it('已經消滅的、剛答對還沒到複習時間的不算，免得一天內就連對 3 次', () => {
    const focus = getPracticeFocus(
      [word('S001', { status: 'mastered', consecutiveCorrect: 3 }), word('S002', { consecutiveCorrect: 1, nextReviewAt: inDays(3) })],
      NOW,
    );
    expect(focus.size).toBe(0);
  });
});

describe('一般練習抽題', () => {
  it('留大約四成給錯過的題目，其他照樣隨機，不重複也不會集中在前面', () => {
    const ids = [...soundIds.slice(0, 15), ...shapeIds.slice(0, 15)];
    const focus = new Map(ids.map((id) => [id, 1]));
    const firstHalf: number[] = [];
    for (let i = 0; i < 50; i++) {
      const picked = buildQuizSet(BUILTIN_QUESTIONS, { ...ALL, count: 20, focus }).map((q) => q.id);
      expect(new Set(picked).size).toBe(20);
      const hit = picked.filter((id) => focus.has(id)).length;
      expect(hit).toBeGreaterThanOrEqual(8);
      expect(hit).toBeLessThanOrEqual(12);
      firstHalf.push(picked.slice(0, 10).filter((id) => focus.has(id)).length / hit);
    }
    const average = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
    expect(average).toBeGreaterThan(0.4);
    expect(average).toBeLessThan(0.6);
  });

  it('錯題不多時全部出現，其餘用隨機題補滿', () => {
    const focus = new Map([['S001', 1], ['F001', 1]]);
    const picked = buildQuizSet(BUILTIN_QUESTIONS, { ...ALL, count: 20, focus }).map((q) => q.id);
    expect(picked).toHaveLength(20);
    expect(picked).toEqual(expect.arrayContaining(['S001', 'F001']));
  });

  it('只從選定的範圍抽，不會因為錯過就混進別的題型', () => {
    const focus = new Map(shapeIds.slice(0, 20).map((id) => [id, 5]));
    const picked = buildQuizSet(BUILTIN_QUESTIONS, { ...ALL, type: 'sound', count: 20, focus });
    expect(picked).toHaveLength(20);
    expect(picked.every((q) => q.type === 'sound')).toBe(true);
  });

  it('錯題很多時，錯越多次的越常抽到', () => {
    const often = soundIds.slice(0, 30);
    const once = soundIds.slice(30, 60);
    const focus = new Map([...often.map((id): [string, number] => [id, 5]), ...once.map((id): [string, number] => [id, 1])]);
    let oftenHits = 0;
    let onceHits = 0;
    for (let i = 0; i < 200; i++) {
      const picked = new Set(buildQuizSet(BUILTIN_QUESTIONS, { ...ALL, count: 10, focus }).map((q) => q.id));
      oftenHits += often.filter((id) => picked.has(id)).length;
      onceHits += once.filter((id) => picked.has(id)).length;
    }
    expect(oftenHits).toBeGreaterThan(onceHits * 2);
  });

  it('200 題模擬考維持隨機，不特別挑錯過的', () => {
    const focus = new Map([...soundIds.slice(0, 20), ...shapeIds.slice(0, 20)].map((id) => [id, 9]));
    let hits = 0;
    for (let i = 0; i < 40; i++) {
      const picked = buildQuizSet(BUILTIN_QUESTIONS, { ...ALL, count: 200, focus });
      expect(picked).toHaveLength(200);
      hits += picked.filter((q) => focus.has(q.id)).length;
    }
    const expected = (20 * 100) / soundIds.length + (20 * 100) / shapeIds.length;
    expect(hits / 40).toBeGreaterThan(expected - 3);
    expect(hits / 40).toBeLessThan(expected + 3);
  });
});

describe('選項順序打亂', () => {
  it('四個選項都還在，正解會出現在每個位置，題庫本身不變', () => {
    const q = BUILTIN_QUESTIONS[0];
    const before = [...q.choices];
    const positions = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const mixed = withShuffledChoices(q);
      expect([...mixed.choices].sort()).toEqual([...before].sort());
      positions.add(mixed.choices.indexOf(mixed.answer));
    }
    expect(positions.size).toBe(4);
    expect(q.choices).toEqual(before);
  });
});
