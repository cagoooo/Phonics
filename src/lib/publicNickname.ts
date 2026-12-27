/**
 * 公開榮譽榜用的暱稱去識別。
 * 規則與 gas/Code.gs 的 publicNickname_ 相同，修改時兩邊要一起改（publicNickname.test.ts 會同時驗證）。
 */
export const ANONYMOUS_NICKNAME = '神秘選手';

const CLASS_OR_SEAT =
  /[0-9０-９一二三四五六七八九十]+\s*(?:年級|年|班|號)|[甲乙丙丁戊己庚辛忠孝仁愛信義和平]\s*班|[0-9０-９]+/g;
const EDGE_SEPARATORS = /^[\s\-_－—・·.,，、()（）]+|[\s\-_－—・·.,，、()（）]+$/g;

export function toPublicNickname(raw: string): string {
  const name = String(raw ?? '')
    .replace(CLASS_OR_SEAT, '')
    .replace(EDGE_SEPARATORS, '');
  if (!name || name === ANONYMOUS_NICKNAME) return ANONYMOUS_NICKNAME;

  // 2～4 個純中文字很可能是本名，遮住中間的字（王小明 → 王O明）
  const compact = name.replace(/\s+/g, '');
  if (/^\p{Script=Han}{2,4}$/u.test(compact)) {
    const chars = Array.from(compact);
    if (chars.length === 2) return `${chars[0]}O`;
    return chars[0] + 'O'.repeat(chars.length - 2) + chars[chars.length - 1];
  }
  return name.slice(0, 12);
}
