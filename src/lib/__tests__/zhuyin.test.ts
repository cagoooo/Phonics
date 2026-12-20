import { describe, expect, it } from 'vitest';
import { assembleZhuyin, normalizeZhuyin, isValidZhuyin, compareZhuyin } from '../zhuyin';

describe('zhuyin', () => {
  it('assembles initials, medials, finals, and tones with Taiwan standard placement', () => {
    expect(assembleZhuyin('ㄍ', 'ㄨ', 'ㄥ', '')).toBe('ㄍㄨㄥ');
    expect(assembleZhuyin('ㄌ', 'ㄧ', '', 'ˋ')).toBe('ㄌㄧˋ');
    expect(assembleZhuyin('ㄗ', '', '', '˙')).toBe('˙ㄗ');
    expect(assembleZhuyin('ㄉ', '', 'ㄜ', '˙')).toBe('˙ㄉㄜ');
    expect(assembleZhuyin('', 'ㄧ', 'ㄣ', 'ˊ')).toBe('ㄧㄣˊ');
  });

  it('normalizes trailing light tone mark to leading position and trims spaces', () => {
    expect(normalizeZhuyin(' ㄉㄜ˙ ')).toBe('˙ㄉㄜ');
    expect(normalizeZhuyin('˙ㄉㄜ')).toBe('˙ㄉㄜ');
    expect(normalizeZhuyin(' ㄍㄨㄥˋ')).toBe('ㄍㄨㄥˋ');
  });

  it('validates legal Zhuyin strings and rejects Latin or invalid chars', () => {
    expect(isValidZhuyin('ㄍㄨㄥˋ')).toBe(true);
    expect(isValidZhuyin('˙ㄉㄜ')).toBe(true);
    expect(isValidZhuyin('gong')).toBe(false);
    expect(isValidZhuyin('')).toBe(false);
  });

  it('compares answers accurately regardless of light tone input order', () => {
    expect(compareZhuyin('ㄉㄜ˙', '˙ㄉㄜ')).toBe(true);
    expect(compareZhuyin('ㄍㄨㄥ', 'ㄍㄨㄥˋ')).toBe(false);
  });
});
