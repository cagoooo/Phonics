import type {
  ClassInfo,
  PracticeRecord,
  Question,
  StudentProfile,
  TeacherDashboardData,
  WeeklyEffortEntry,
  WrongWordEntry,
} from '../types';
import { HOME_CLASS_ID } from './classLink';
import { toPublicNickname } from './publicNickname';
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

async function postGas<T>(action: string, payload: Record<string, unknown>): Promise<T> {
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
    const json = (await res.json()) as { ok: boolean; data?: T; error?: string };
    if (!json.ok) {
      throw new Error(json.error || 'GAS_ERROR');
    }
    return json.data as T;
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

export async function studentAuth(params: {
  /** 空字串代表沒有班級連結，只能登入石門既有帳號 */
  classId: string;
  classNo: string;
  seatNo: string;
  pin: string;
  nickname: string;
}): Promise<{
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
  }>('studentAuth', {
    classId: params.classId,
    studentId,
    classNo,
    seatNo,
    nickname,
    pinHash,
  });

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
    customQuestions: data.customQuestions || [],
    isNew: Boolean(data.isNew),
  };
}

export async function syncStudentData(
  profile: StudentProfile,
  records: PracticeRecord[],
  wrongBook: WrongWordEntry[],
): Promise<{ ok: boolean; queued: boolean; pinChanged?: boolean }> {
  if (!loadGasUrl()) {
    return { ok: false, queued: false };
  }
  try {
    await postGas('syncStudentData', {
      classId: profile.classId,
      studentId: profile.studentId,
      classNo: profile.classNo,
      seatNo: profile.seatNo,
      nickname: profile.nickname,
      pinHash: profile.pinHash,
      records,
      wrongBook,
    });
    return { ok: true, queued: false };
  } catch (err) {
    const prev = loadRetryQueue();
    prev.push({
      id: `q-${Date.now()}`,
      studentId: profile.studentId,
      createdAt: new Date().toISOString(),
      records,
      wrongBook,
    });
    saveRetryQueue(prev);
    return { ok: false, queued: true, pinChanged: err instanceof Error && err.message.includes('INVALID_PIN') };
  }
}

export async function drainRetryQueue(profile: StudentProfile): Promise<number> {
  // 共用電腦上可能有別人沒送出去的資料，只補送自己的
  const all = loadRetryQueue();
  const queue = all.filter((q) => !q.studentId || q.studentId === profile.studentId);
  if (queue.length === 0 || !loadGasUrl()) return 0;
  const latest = queue[queue.length - 1];
  try {
    await postGas('syncStudentData', {
      classId: profile.classId,
      studentId: profile.studentId,
      classNo: profile.classNo,
      seatNo: profile.seatNo,
      nickname: profile.nickname,
      pinHash: profile.pinHash,
      records: latest.records,
      wrongBook: latest.wrongBook,
    });
    saveRetryQueue(all.filter((q) => !queue.includes(q)));
    return queue.length;
  } catch {
    return 0;
  }
}

export async function fetchCloudCustomQuestions(): Promise<Question[]> {
  try {
    const data = await postGas<{ questions: Question[] }>('getCustomQuestions', {});
    return data.questions || [];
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
