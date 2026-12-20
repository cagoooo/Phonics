import type { PracticeRecord, Question, StudentProfile, WrongWordEntry } from '../types';

const KEYS = {
  records: 'phonics_records_v1',
  wrongBook: 'phonics_wrong_book_v1',
  profile: 'phonics_student_profile_v1',
  customQuestions: 'phonics_custom_questions_v1',
  retryQueue: 'phonics_sync_retry_v1',
  geminiKey: 'phonics_gemini_key_v1',
  gasUrl: 'phonics_gas_url_v1',
  soundOn: 'phonics_sound_on_v1',
  aiTipsCache: 'phonics_ai_tips_cache_v1',
} as const;

// 預設 GAS /exec 網址（部署完成後自動填入）
export const DEFAULT_GAS_URL = import.meta.env.VITE_GAS_URL || '';

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues silently
  }
}

export function loadRecords(): PracticeRecord[] {
  return safeRead<PracticeRecord[]>(KEYS.records, []);
}

export function saveRecords(records: PracticeRecord[]): void {
  safeWrite(KEYS.records, records.slice(-200));
}

export function loadWrongBook(): WrongWordEntry[] {
  return safeRead<WrongWordEntry[]>(KEYS.wrongBook, []);
}

export function saveWrongBook(book: WrongWordEntry[]): void {
  safeWrite(KEYS.wrongBook, book);
}

export function loadStudentProfile(): StudentProfile | null {
  return safeRead<StudentProfile | null>(KEYS.profile, null);
}

export function saveStudentProfile(profile: StudentProfile | null): void {
  if (!profile) {
    try {
      localStorage.removeItem(KEYS.profile);
    } catch {
      // ignore
    }
    return;
  }
  safeWrite(KEYS.profile, profile);
}

export function loadCustomQuestions(): Question[] {
  return safeRead<Question[]>(KEYS.customQuestions, []);
}

export function saveCustomQuestions(questions: Question[]): void {
  safeWrite(KEYS.customQuestions, questions);
}

export interface PendingSyncItem {
  id: string;
  createdAt: string;
  records: PracticeRecord[];
  wrongBook: WrongWordEntry[];
}

export function loadRetryQueue(): PendingSyncItem[] {
  return safeRead<PendingSyncItem[]>(KEYS.retryQueue, []);
}

export function saveRetryQueue(queue: PendingSyncItem[]): void {
  safeWrite(KEYS.retryQueue, queue.slice(-20));
}

export function loadGeminiKey(): string {
  try {
    return localStorage.getItem(KEYS.geminiKey) || '';
  } catch {
    return '';
  }
}

export function saveGeminiKey(key: string): void {
  try {
    if (key.trim()) {
      localStorage.setItem(KEYS.geminiKey, key.trim());
    } else {
      localStorage.removeItem(KEYS.geminiKey);
    }
  } catch {
    // ignore
  }
}

export function loadGasUrl(): string {
  try {
    const custom = localStorage.getItem(KEYS.gasUrl);
    if (custom && custom.trim()) return custom.trim();
  } catch {
    // ignore
  }
  return DEFAULT_GAS_URL;
}

export function saveGasUrl(url: string): void {
  try {
    if (url.trim()) {
      localStorage.setItem(KEYS.gasUrl, url.trim());
    } else {
      localStorage.removeItem(KEYS.gasUrl);
    }
  } catch {
    // ignore
  }
}

export function loadSoundEnabled(): boolean {
  return safeRead<boolean>(KEYS.soundOn, true);
}

export function saveSoundEnabled(on: boolean): void {
  safeWrite(KEYS.soundOn, on);
}

export function loadAiTipsCache(): Record<string, string> {
  return safeRead<Record<string, string>>(KEYS.aiTipsCache, {});
}

export function saveAiTip(questionId: string, tip: string): Record<string, string> {
  const prev = loadAiTipsCache();
  const next = { ...prev, [questionId]: tip };
  safeWrite(KEYS.aiTipsCache, next);
  return next;
}
