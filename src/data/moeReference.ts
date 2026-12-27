import type { Question } from '../types';
import { MOE_EVIDENCE } from './moeEvidence';
import { getMoeDictUrl } from './questions';

/** 題目的辭典連結：直接開核對過的詞條，優先開比賽取音依據的《簡編本》；老師自訂題只查考的字 */
export function getQuestionDictUrl(q: Question): string {
  const evidence = MOE_EVIDENCE[q.id];
  if (!evidence) return getMoeDictUrl(q.type === 'sound' ? q.targetChar : q.answer);
  const [word, , dicts] = evidence;
  return dicts.includes('簡')
    ? `https://dict.concised.moe.edu.tw/search.jsp?md=1&word=${encodeURIComponent(word)}`
    : getMoeDictUrl(word);
}

/** 顯示在解析旁的出處；沒有核對過的自訂題回傳 null */
export function getMoeEvidenceText(q: Question): string | null {
  const evidence = MOE_EVIDENCE[q.id];
  if (!evidence) return null;
  const [word, , dicts] = evidence;
  return `教育部《${dicts.includes('簡') ? '國語辭典簡編本' : '重編國語辭典修訂本'}》「${word}」`;
}
