import { describe, expect, it } from 'vitest';
import {
  BUILTIN_QUESTIONS,
  ELEMENTARY_QUESTIONS,
  JUNIOR_QUESTIONS,
  JUNIOR_SHAPE_QUESTIONS,
  JUNIOR_SOUND_QUESTIONS,
  buildQuizSet,
} from '../../data/questions';
import {
  ELEMENTARY_POLYPHONE_PAIRS,
  JUNIOR_POLYPHONE_PAIRS,
  POLYPHONE_PAIRS,
} from '../../data/polyphonePairs';
import { buildClassUrl } from '../classLink';
import {
  buildLevelShareUrl,
  filterByLevelScope,
  levelOf,
  parseLevelFromSearch,
} from '../level';
import { buildTaskShareUrl, parseTaskFromSearch } from '../taskLink';

describe('國中組題庫完整度與品質把關', () => {
  it('內建國中組字音 200 題、字形 200 題（共 400 題）及 20 組國中破音雙胞胎', () => {
    expect(JUNIOR_SOUND_QUESTIONS).toHaveLength(200);
    expect(JUNIOR_SHAPE_QUESTIONS).toHaveLength(200);
    expect(JUNIOR_QUESTIONS).toHaveLength(400);
    expect(JUNIOR_POLYPHONE_PAIRS).toHaveLength(20);
    expect(BUILTIN_QUESTIONS).toHaveLength(ELEMENTARY_QUESTIONS.length + JUNIOR_QUESTIONS.length);
    expect(POLYPHONE_PAIRS).toHaveLength(
      ELEMENTARY_POLYPHONE_PAIRS.length + JUNIOR_POLYPHONE_PAIRS.length,
    );
  });

  it('國中組題目編號維持 S/F 開頭以相容既有的後端與統計推斷，並標註 level=junior', () => {
    for (const q of JUNIOR_SOUND_QUESTIONS) {
      expect(q.id).toMatch(/^SJ\d{3}$/);
      expect(q.level).toBe('junior');
      expect(levelOf(q)).toBe('junior');
    }
    for (const q of JUNIOR_SHAPE_QUESTIONS) {
      expect(q.id).toMatch(/^FJ\d{3}$/);
      expect(q.level).toBe('junior');
      expect(levelOf(q)).toBe('junior');
    }
    for (const p of JUNIOR_POLYPHONE_PAIRS) {
      expect(p.id).toMatch(/^PJ\d{2}$/);
      expect(p.level).toBe('junior');
    }
  });

  it('國中字形題不會在題幹中直接洩漏答案字（無疊字送分題），且全部附筆畫提醒', () => {
    const leaks = JUNIOR_SHAPE_QUESTIONS.filter((q) => q.phrase.includes(q.answer)).map(
      (q) => `${q.id} ${q.phrase}`,
    );
    expect(leaks).toEqual([]);
    const missingTip = JUNIOR_SHAPE_QUESTIONS.filter((q) => !q.strokeTip?.trim()).map((q) => q.id);
    expect(missingTip).toEqual([]);
  });

  it('國中破音雙胞胎的 20 個考字皆為獨立新字，不與國小 32 組重複', () => {
    const elemChars = new Set(ELEMENTARY_POLYPHONE_PAIRS.map((p) => p.char));
    const juniorChars = JUNIOR_POLYPHONE_PAIRS.map((p) => p.char);
    expect(new Set(juniorChars).size).toBe(20);
    expect(juniorChars.filter((c) => elemChars.has(c))).toEqual([]);
  });

  it('國中組在三種難度與六大考點皆有足夠題目，且能組出不重複的 200 題正式模擬卷', () => {
    for (const diff of [1, 2, 3] as const) {
      expect(JUNIOR_SOUND_QUESTIONS.filter((q) => q.difficulty === diff).length).toBeGreaterThanOrEqual(20);
      expect(JUNIOR_SHAPE_QUESTIONS.filter((q) => q.difficulty === diff).length).toBeGreaterThanOrEqual(20);
    }
    const mock200 = buildQuizSet(BUILTIN_QUESTIONS, {
      type: 'mixed',
      category: 'all',
      difficulty: 0,
      count: 200,
      level: 'junior',
    });
    expect(mock200).toHaveLength(200);
    expect(new Set(mock200.map((q) => q.id)).size).toBe(200);
    expect(mock200.every((q) => q.level === 'junior')).toBe(true);
    expect(mock200.filter((q) => q.type === 'sound')).toHaveLength(100);
    expect(mock200.filter((q) => q.type === 'shape')).toHaveLength(100);
  });
});

describe('國小組／國中組切換與網址參數', () => {
  it('預設篩選國小組不混入國中題，切換國中組不混入國小題', () => {
    const elem = filterByLevelScope(BUILTIN_QUESTIONS, 'elementary');
    const junior = filterByLevelScope(BUILTIN_QUESTIONS, 'junior');
    const all = filterByLevelScope(BUILTIN_QUESTIONS, 'all');
    expect(elem.every((q) => levelOf(q) === 'elementary')).toBe(true);
    expect(junior.every((q) => levelOf(q) === 'junior')).toBe(true);
    expect(all.length).toBe(elem.length + junior.length);
  });

  it('支援解析 ?level=junior / ?level=all 並保留既有國小連結乾淨無參數', () => {
    expect(parseLevelFromSearch('?level=junior')).toBe('junior');
    expect(parseLevelFromSearch('?class=k7m2p9qx&level=all')).toBe('all');
    expect(parseLevelFromSearch('?level=unknown')).toBeNull();
    expect(parseLevelFromSearch('')).toBeNull();

    const base = 'https://cagoooo.github.io/Phonics/';
    expect(buildLevelShareUrl(base, 'elementary')).toBe(base);
    expect(buildLevelShareUrl(base, 'junior')).toBe(`${base}?level=junior`);
    expect(buildClassUrl(base, 'k7m2p9qx', 'junior')).toBe(`${base}?class=k7m2p9qx&level=junior`);
    expect(buildClassUrl(base, 'k7m2p9qx', 'elementary')).toBe(`${base}?class=k7m2p9qx`);
  });

  it('老師派任務連結支援指定國中組', () => {
    const url = buildTaskShareUrl('https://cagoooo.github.io/Phonics/', {
      category: '形近字辨析',
      type: 'shape',
      count: 30,
      title: '國中魔鬼字形特訓',
      level: 'junior',
    });
    expect(url).toContain('level=junior');
    const parsed = parseTaskFromSearch(new URL(url).search);
    expect(parsed).toEqual({
      category: '形近字辨析',
      type: 'shape',
      count: 30,
      title: '國中魔鬼字形特訓',
      level: 'junior',
    });
  });
});
