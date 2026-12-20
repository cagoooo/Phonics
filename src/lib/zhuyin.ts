export const ZHUYIN_INITIALS = [
  'ㄅ', 'ㄆ', 'ㄇ', 'ㄈ',
  'ㄉ', 'ㄊ', 'ㄋ', 'ㄌ',
  'ㄍ', 'ㄎ', 'ㄏ',
  'ㄐ', 'ㄑ', 'ㄒ',
  'ㄓ', 'ㄔ', 'ㄕ', 'ㄖ',
  'ㄗ', 'ㄘ', 'ㄙ',
] as const;

export const ZHUYIN_MEDIALS = ['ㄧ', 'ㄨ', 'ㄩ'] as const;

export const ZHUYIN_FINALS = [
  'ㄚ', 'ㄛ', 'ㄜ', 'ㄝ',
  'ㄞ', 'ㄟ', 'ㄠ', 'ㄡ',
  'ㄢ', 'ㄣ', 'ㄤ', 'ㄥ',
  'ㄦ',
] as const;

export const ZHUYIN_TONES = [
  { mark: '', label: '一聲（陰平）' },
  { mark: 'ˊ', label: '二聲（陽平）' },
  { mark: 'ˇ', label: '三聲（上聲）' },
  { mark: 'ˋ', label: '四聲（去聲）' },
  { mark: '˙', label: '輕聲' },
] as const;

const VALID_ZHUYIN_RE = /^˙?[ㄅ-ㄩ]{1,3}[ˊˇˋ]?$/;

export function assembleZhuyin(
  initial: string,
  medial: string,
  finalPart: string,
  tone: string,
): string {
  const body = `${initial}${medial}${finalPart}`.trim();
  if (!body) return '';
  if (tone === '˙') return `˙${body}`;
  return `${body}${tone}`;
}

export function normalizeZhuyin(raw: string): string {
  const s = raw.trim().replace(/\s+/g, '');
  if (!s) return '';
  if (s.endsWith('˙')) {
    return `˙${s.slice(0, -1)}`;
  }
  return s;
}

export function isValidZhuyin(raw: string): boolean {
  const norm = normalizeZhuyin(raw);
  if (!norm) return false;
  return VALID_ZHUYIN_RE.test(norm);
}

export function compareZhuyin(input: string, expected: string): boolean {
  return normalizeZhuyin(input) === normalizeZhuyin(expected);
}
