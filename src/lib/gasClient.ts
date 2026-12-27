import type {
  ClassInfo,
  PracticeRecord,
  Question,
  StudentProfile,
  TeacherDashboardData,
  WeeklyEffortEntry,
  WrongWordEntry,
} from '../types';
import { withCurrentCategory } from './category';
import { HOME_CLASS_ID } from './classLink';
import type { ReportReason } from './questionReport';
import { toPublicNickname } from './publicNickname';
import { mergeWrongBooks } from './srs';
import { loadGasUrl, loadRetryQueue, saveRetryQueue } from './storage';

export async function hashPin(rawPin: string, salt = 'smes-phonics-v1'): Promise<string> {
  const text = `${salt}:${rawPin.trim()}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(text);
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Simple fallback hash for non-HTTPS local preview if subtle unavailable
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fb-${(h >>> 0).toString(16)}`;
}

/** 自動重試後還是忙線時，給使用者看的說明 */
export const BUSY_HINT = '現在同時使用的人比較多，請等幾秒再按一次';

const MAX_TRIES = 3;

/** 重複送出也不會多出資料的動作，沒拿到正常回應時可以放心重送 */
const SAFE_TO_REPEAT = new Set([
  'getClassInfo',
  'studentAuth',
  'syncStudentData',
  'teacherDashboard',
  'teacherResetStudentPin',
]);

/** BUSY 代表後端排不到隊、什麼都還沒寫入；其他異常可能已經寫入，只有重複送也沒關係的動作才重試 */
function canRetry(action: string, message: string): boolean {
  if (message === 'BUSY') return true;
  return SAFE_TO_REPEAT.has(action) && /^(BAD_RESPONSE|HTTP_429|HTTP_5\d\d)$/.test(message);
}

/** 呼叫後端，忙線時自動再試；等待時間加上隨機，全班才不會又同時擠回來 */
async function postGas<T>(
  action: string,
  payload: Record<string, unknown>,
  opts: { onBusy?: () => void; giveUp?: () => boolean } = {},
): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await postOnce<T>(action, payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (tries >= MAX_TRIES || !canRetry(action, message) || opts.giveUp?.()) throw err;
      opts.onBusy?.();
      await new Promise((r) => setTimeout(r, tries * (1000 + Math.random() * 2000)));
      if (opts.giveUp?.()) throw err;
    }
  }
}

async function postOnce<T>(action: string, payload: Record<string, unknown>): Promise<T> {
  const url = loadGasUrl();
  if (!url) {
    throw new Error('GAS_NOT_CONFIGURED');
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, payload }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP_${res.status}`);
    }
    // 同時使用的人太多時，Google 會回一頁 HTML 錯誤網頁
    const json = (await res.json().catch((err: unknown) => {
      throw ctrl.signal.aborted ? err : new Error('BAD_RESPONSE');
    })) as { ok: boolean; data?: T; error?: string };
    if (!json.ok) {
      throw new Error(json.error || 'GAS_ERROR');
    }
    return json.data as T;
  } catch (err) {
    throw ctrl.signal.aborted ? new Error('TIMEOUT') : err;
  } finally {
    clearTimeout(timer);
  }
}

export async function pingGas(): Promise<{
  ok: boolean;
  version?: string;
  customQuestionCount?: number;
}> {
  const url = loadGasUrl();
  if (!url) return { ok: false };
  try {
    const data = await postGas<{ version: string; customQuestionCount: number }>('ping', {});
    return { ok: true, ...data };
  } catch {
    return { ok: false };
  }
}

export async function getClassInfo(classId: string): Promise<ClassInfo> {
  return postGas<ClassInfo>('getClassInfo', { classId });
}

export async function createClass(className: string, teacherPin: string): Promise<ClassInfo> {
  const teacherPinHash = await hashPin(teacherPin, 'smes-phonics-teacher-v1');
  return postGas<ClassInfo>('createClass', { className, teacherPinHash });
}

/** 回報題目錯誤：只送題目和原因，不送是誰回報的 */
export async function reportQuestion(report: {
  questionId: string;
  phrase: string;
  answer: string;
  reason: ReportReason;
  note: string;
}): Promise<void> {
  await postGas('reportQuestion', { ...report, appVersion: __APP_VERSION__ });
}

export async function studentAuth(
  params: {
    /** 空字串代表沒有班級連結，只能登入石門既有帳號 */
    classId: string;
    classNo: string;
    seatNo: string;
    pin: string;
    nickname: string;
  },
  /** 遇到忙線、準備自動再試時呼叫 */
  onBusy?: () => void,
): Promise<{
  profile: StudentProfile;
  records: PracticeRecord[];
  wrongBook: WrongWordEntry[];
  customQuestions: Question[];
  isNew: boolean;
}> {
  const pinHash = await hashPin(params.pin);
  const classNo = params.classNo.trim();
  const seatNo = params.seatNo.trim().padStart(2, '0');
  const prefix = params.classId && params.classId !== HOME_CLASS_ID ? `${params.classId}-` : '';
  const studentId = `${prefix}${classNo}-${seatNo}`;
  const nickname = params.nickname.trim() || `${classNo}班${seatNo}號`;

  const data = await postGas<{
    nickname: string;
    records: PracticeRecord[];
    wrongBook: WrongWordEntry[];
    customQuestions: Question[];
    isNew: boolean;
  }>(
    'studentAuth',
    { classId: params.classId, studentId, classNo, seatNo, nickname, pinHash },
    { onBusy },
  );

  return {
    profile: {
      studentId,
      classId: params.classId || HOME_CLASS_ID,
      classNo,
      seatNo,
      nickname: data.nickname || nickname,
      pinHash,
    },
    records: data.records || [],
    wrongBook: data.wrongBook || [],
    customQuestions: (data.customQuestions || []).map(withCurrentCategory),
    isNew: Boolean(data.isNew),
  };
}

/** 每位學生目前第幾次同步，用來判斷重試中的那份是否已經過時 */
const syncTurns: Record<string, number> = {};

function sendSync(
  profile: StudentProfile,
  records: PracticeRecord[],
  wrongBook: WrongWordEntry[],
  opts: { onBusy?: () => void; giveUp: () => boolean },
): Promise<unknown> {
  const { classId, studentId, classNo, seatNo, nickname, pinHash } = profile;
  return postGas(
    'syncStudentData',
    { classId, studentId, classNo, seatNo, nickname, pinHash, records, wrongBook },
    opts,
  );
}

/** 已經送出的就不用再留著補送，否則之後會拿舊進度蓋掉新的 */
function dropSentFromQueue(studentId: string, records: PracticeRecord[], wrongBook: WrongWordEntry[]): void {
  const recordIds = new Set(records.map((r) => r.recordId));
  const wrongIds = new Set(wrongBook.map((w) => w.questionId));
  const queue = loadRetryQueue();
  const rest = queue.filter(
    (q) =>
      (q.studentId && q.studentId !== studentId) ||
      q.records.some((r) => !recordIds.has(r.recordId)) ||
      q.wrongBook.some((w) => !wrongIds.has(w.questionId)),
  );
  if (rest.length < queue.length) saveRetryQueue(rest);
}

export async function syncStudentData(
  profile: StudentProfile,
  records: PracticeRecord[],
  wrongBook: WrongWordEntry[],
): Promise<{
  ok: boolean;
  queued: boolean;
  pinChanged?: boolean;
  /** 同一位學生已經有更新的一次同步，這次的結果不用理會 */
  superseded?: boolean;
}> {
  if (!loadGasUrl()) {
    return { ok: false, queued: false };
  }
  const { studentId } = profile;
  const turn = (syncTurns[studentId] ?? 0) + 1;
  syncTurns[studentId] = turn;
  const isStale = () => syncTurns[studentId] !== turn;

  // 等待重試前就先放進待補送，這時關掉網頁也不會漏掉
  let queued = false;
  const enqueue = () => {
    if (queued) return;
    queued = true;
    const item = { id: `q-${Date.now()}`, studentId, createdAt: new Date().toISOString(), records, wrongBook };
    saveRetryQueue([...loadRetryQueue(), item]);
  };

  try {
    await sendSync(profile, records, wrongBook, { onBusy: enqueue, giveUp: isStale });
    dropSentFromQueue(studentId, records, wrongBook);
    return isStale() ? { ok: true, queued: false, superseded: true } : { ok: true, queued: false };
  } catch (err) {
    // 新的那次包含這次的全部內容，會由它負責送出或留著補送
    if (isStale()) return { ok: false, queued: false, superseded: true };
    enqueue();
    return { ok: false, queued: true, pinChanged: err instanceof Error && err.message.includes('INVALID_PIN') };
  }
}

export async function drainRetryQueue(profile: StudentProfile): Promise<number> {
  // 共用電腦上可能有別人沒送出去的資料，只補送自己的
  const { studentId } = profile;
  const mine = loadRetryQueue().filter((q) => !q.studentId || q.studentId === studentId);
  if (mine.length === 0 || !loadGasUrl()) return 0;

  const byId = new Map(mine.flatMap((q) => q.records).map((r) => [r.recordId, r]));
  const records = Array.from(byId.values());
  const wrongBook = mine.reduce<WrongWordEntry[]>((merged, q) => mergeWrongBooks(q.wrongBook, merged), []);
  const turn = syncTurns[studentId];
  try {
    // 等待期間如果又做了練習，就交給新的那次同步
    await sendSync(profile, records, wrongBook, { giveUp: () => syncTurns[studentId] !== turn });
    dropSentFromQueue(studentId, records, wrongBook);
    return mine.length;
  } catch {
    return 0;
  }
}

export async function fetchCloudCustomQuestions(): Promise<Question[]> {
  try {
    const data = await postGas<{ questions: Question[] }>('getCustomQuestions', {});
    return (data.questions || []).map(withCurrentCategory);
  } catch {
    return [];
  }
}

export async function fetchWeeklyLeaderboard(classId: string): Promise<WeeklyEffortEntry[]> {
  try {
    const data = await postGas<{ entries: WeeklyEffortEntry[] }>('getWeeklyLeaderboard', {
      classId,
    });
    // 後端若仍是舊版會帶出班級與原始暱稱，這裡只挑出可公開的欄位
    return (data.entries || []).map((e) => ({
      nickname: toPublicNickname(e.nickname),
      weeklyQuestions: e.weeklyQuestions,
      weeklyPractices: e.weeklyPractices,
      masteredCount: e.masteredCount,
      avgSpeedQpm: e.avgSpeedQpm,
    }));
  } catch {
    return [];
  }
}

export async function fetchTeacherDashboard(
  teacherPin: string,
  classId: string,
): Promise<TeacherDashboardData> {
  const teacherPinHash = await hashPin(teacherPin, 'smes-phonics-teacher-v1');
  return postGas<TeacherDashboardData>('teacherDashboard', { classId, teacherPinHash });
}

export async function resetStudentPin(
  teacherPin: string,
  classId: string,
  student: { classNo: string; seatNo: string },
  newPin: string,
): Promise<void> {
  const teacherPinHash = await hashPin(teacherPin, 'smes-phonics-teacher-v1');
  await postGas('teacherResetStudentPin', {
    classId,
    teacherPinHash,
    classNo: student.classNo,
    seatNo: student.seatNo,
    newPinHash: await hashPin(newPin),
  });
}

export async function teacherAddCloudQuestion(
  teacherPin: string,
  question: Question,
): Promise<{ saved: boolean }> {
  const teacherPinHash = await hashPin(teacherPin, 'smes-phonics-teacher-v1');
  return postGas<{ saved: boolean }>('teacherAddQuestion', { teacherPinHash, question });
}
