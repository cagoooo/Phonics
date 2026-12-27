import type {
  PracticeRecord,
  Question,
  StudentProfile,
  TeacherDashboardData,
  WeeklyEffortEntry,
  WrongWordEntry,
} from '../types';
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

export async function studentAuth(params: {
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
  const studentId = `${classNo}-${seatNo}`;
  const nickname = params.nickname.trim() || `${classNo}班${seatNo}號`;

  const data = await postGas<{
    nickname: string;
    records: PracticeRecord[];
    wrongBook: WrongWordEntry[];
    customQuestions: Question[];
    isNew: boolean;
  }>('studentAuth', {
    studentId,
    classNo,
    seatNo,
    nickname,
    pinHash,
  });

  return {
    profile: {
      studentId,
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
): Promise<{ ok: boolean; queued: boolean }> {
  if (!loadGasUrl()) {
    return { ok: false, queued: false };
  }
  try {
    await postGas('syncStudentData', {
      studentId: profile.studentId,
      classNo: profile.classNo,
      seatNo: profile.seatNo,
      nickname: profile.nickname,
      pinHash: profile.pinHash,
      records,
      wrongBook,
    });
    return { ok: true, queued: false };
  } catch {
    const prev = loadRetryQueue();
    prev.push({
      id: `q-${Date.now()}`,
      createdAt: new Date().toISOString(),
      records,
      wrongBook,
    });
    saveRetryQueue(prev);
    return { ok: false, queued: true };
  }
}

export async function drainRetryQueue(profile: StudentProfile): Promise<number> {
  const queue = loadRetryQueue();
  if (queue.length === 0 || !loadGasUrl()) return 0;
  const latest = queue[queue.length - 1];
  try {
    await postGas('syncStudentData', {
      studentId: profile.studentId,
      classNo: profile.classNo,
      seatNo: profile.seatNo,
      nickname: profile.nickname,
      pinHash: profile.pinHash,
      records: latest.records,
      wrongBook: latest.wrongBook,
    });
    saveRetryQueue([]);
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

export async function fetchWeeklyLeaderboard(): Promise<WeeklyEffortEntry[]> {
  try {
    const data = await postGas<{ entries: WeeklyEffortEntry[] }>('getWeeklyLeaderboard', {});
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

export async function fetchTeacherDashboard(teacherPin: string): Promise<TeacherDashboardData> {
  const teacherPinHash = await hashPin(teacherPin, 'smes-phonics-teacher-v1');
  return postGas<TeacherDashboardData>('teacherDashboard', { teacherPinHash });
}

export async function teacherAddCloudQuestion(
  teacherPin: string,
  question: Question,
): Promise<{ saved: boolean }> {
  const teacherPinHash = await hashPin(teacherPin, 'smes-phonics-teacher-v1');
  return postGas<{ saved: boolean }>('teacherAddQuestion', { teacherPinHash, question });
}
