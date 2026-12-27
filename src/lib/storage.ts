import type { ClassInfo, LevelScope, PracticeRecord, Question, StudentProfile, WrongWordEntry } from '../types';
import { withCurrentCategory } from './category';
import { isLevelScope } from './level';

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
  activeClass: 'phonics_class_v1',
  teacherClass: 'phonics_teacher_class_v1',
  dataOwner: 'phonics_data_owner_v1',
  levelScope: 'phonics_level_scope_v1',
  printHeaderOrg: 'phonics_print_header_org_v1',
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

/** 學生透過班級連結加入的班級 */
export function loadActiveClass(): ClassInfo | null {
  return safeRead<ClassInfo | null>(KEYS.activeClass, null);
}

export function saveActiveClass(info: ClassInfo | null): void {
  safeWrite(KEYS.activeClass, info);
}

/** 老師上次進入戰情室的班級，下次免再貼連結 */
export function loadTeacherClass(): ClassInfo | null {
  return safeRead<ClassInfo | null>(KEYS.teacherClass, null);
}

export function saveTeacherClass(info: ClassInfo): void {
  safeWrite(KEYS.teacherClass, info);
}

/** 這台電腦上的本機紀錄屬於誰：共用電腦換人登入時，避免把前一位的紀錄併進新帳號 */
export function ownerKey(p: StudentProfile): string {
  return `${p.classNo}-${p.seatNo}-${p.pinHash}`;
}

/** 本機紀錄是否屬於這位學生；學號相同就是同一個帳號，老師重設過通關碼也算 */
export function isDataOwner(p: StudentProfile): boolean {
  const [key, studentId] = safeRead<string>(KEYS.dataOwner, '').split('|');
  return !key || key === ownerKey(p) || studentId === p.studentId;
}

export function saveDataOwner(p: StudentProfile): void {
  safeWrite(KEYS.dataOwner, `${ownerKey(p)}|${p.studentId}`);
}

export function loadCustomQuestions(): Question[] {
  return safeRead<Question[]>(KEYS.customQuestions, []).map(withCurrentCategory);
}

export function saveCustomQuestions(questions: Question[]): void {
  safeWrite(KEYS.customQuestions, questions);
}

export interface PendingSyncItem {
  id: string;
  studentId?: string;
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

export function loadLevelScope(): LevelScope {
  const raw = safeRead<string>(KEYS.levelScope, 'elementary');
  return isLevelScope(raw) ? raw : 'elementary';
}

export function saveLevelScope(scope: LevelScope): void {
  safeWrite(KEYS.levelScope, scope);
}

export function loadPrintHeaderOrg(): string {
  try {
    return localStorage.getItem(KEYS.printHeaderOrg) || '';
  } catch {
    return '';
  }
}

export function savePrintHeaderOrg(org: string): void {
  try {
    if (org.trim()) {
      localStorage.setItem(KEYS.printHeaderOrg, org.trim());
    } else {
      localStorage.removeItem(KEYS.printHeaderOrg);
    }
  } catch {
    // ignore
  }
}
