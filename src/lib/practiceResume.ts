import type { PracticeMode, Question } from '../types';
import { toCurrentCategory } from './category';

/** 作答到一半離開（重新整理、點到別的分頁、平板把網頁關掉）時，留在這台裝置上的進度 */
export interface PracticeSnapshot {
  /** 誰在作答（studentId，沒登入是空字串）：共用電腦換人登入時，不能接到前一位的考卷 */
  owner: string;
  mode: PracticeMode;
  title: string;
  /** 老師任務連結的識別，重新整理同一個連結時才接著做，不重新出題 */
  taskKey: string;
  /** [題目編號, 詞語, 選項順序]：題庫更新後同一個編號可能換成別的詞；舊版留下的進度沒有選項順序 */
  items: Array<[id: string, phrase: string, choices?: string[]]>;
  currentId: string;
  answers: Record<string, string>;
  flagged: string[];
  startTs: number;
  savedAt: number;
}

export interface ResumablePractice {
  mode: PracticeMode;
  title: string;
  taskKey: string;
  questions: Question[];
  currentIdx: number;
  answers: Record<string, string>;
  flagged: string[];
  startTs: number;
  /** 模擬考的 10 分鐘已經用完，只能交卷 */
  timeUp: boolean;
}

export const MOCK_LIMIT_SEC = 600;
const KEY = 'phonics_practice_resume_v1';
const KEEP_MS = 24 * 60 * 60 * 1000;

export function savePracticeSnapshot(snapshot: PracticeSnapshot): void {
  if (Object.keys(snapshot.answers).length === 0) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(snapshot));
  } catch {
    // 空間不足時就不保留進度，不影響作答
  }
}

export function clearPracticeSnapshot(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

export function loadResumable(owner: string, bank: Question[], now = Date.now()): ResumablePractice | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null') as PracticeSnapshot | null;
    if (!s || s.owner !== owner || now - s.savedAt > KEEP_MS) return null;

    const byId = new Map(bank.map((q) => [q.id, q]));
    const questions = s.items.flatMap(([id, phrase, choices]) => {
      const q = byId.get(id);
      if (q?.phrase !== phrase) return [];
      const sameChoices = choices?.length === q.choices.length && choices.every((c) => q.choices.includes(c));
      return [sameChoices ? { ...q, choices } : q];
    });
    const answers = Object.fromEntries(questions.filter((q) => s.answers[q.id]).map((q) => [q.id, s.answers[q.id]]));
    if (Object.keys(answers).length === 0) return null;

    let currentIdx = questions.findIndex((q) => q.id === s.currentId);
    if (currentIdx < 0) currentIdx = Math.max(0, questions.findIndex((q) => !answers[q.id]));

    const isMock = s.mode === 'mock200';
    return {
      mode: s.mode,
      title: s.title,
      taskKey: toCurrentCategory(s.taskKey),
      questions,
      currentIdx,
      answers,
      flagged: s.flagged,
      // 模擬考比照正式比賽，離開也照樣計時；一般練習扣掉離開的時間
      startTs: isMock ? s.startTs : now - (s.savedAt - s.startTs),
      timeUp: isMock && now - s.startTs >= MOCK_LIMIT_SEC * 1000,
    };
  } catch {
    return null;
  }
}
