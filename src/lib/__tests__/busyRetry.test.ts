import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createClass, drainRetryQueue, studentAuth, syncStudentData } from '../gasClient';
import { loadRetryQueue, saveGasUrl, saveRetryQueue } from '../storage';
import type { PracticeRecord, StudentProfile, WrongWordEntry } from '../../types';

type Reply = { ok: boolean; error?: string; data?: unknown } | 'html' | 'hang';

let store: Record<string, string>;
let sent: Array<{ action: string; payload: Record<string, unknown> }>;
/** 每次送出的時間（假時鐘） */
let sentAt: number[];
/** 依序回應，用完後一直回最後一個 */
let replies: Reply[];
const BUSY: Reply = { ok: false, error: 'BUSY' };
const OK: Reply = { ok: true, data: { nickname: '測試員' } };

beforeEach(() => {
  // 通關碼雜湊是真的非同步運算，保留 setImmediate 讓它跑完
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  store = {};
  sent = [];
  sentAt = [];
  replies = [OK];
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  });
  vi.stubGlobal('fetch', async (_url: string, init: { body: string; signal: AbortSignal }) => {
    sent.push(JSON.parse(init.body));
    sentAt.push(Date.now());
    const reply = replies.length > 1 ? replies.shift()! : replies[0];
    if (reply === 'hang') {
      return new Promise((_, reject) =>
        init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))),
      );
    }
    return {
      ok: true,
      json: async () => {
        if (reply === 'html') throw new SyntaxError('Unexpected token <');
        return reply;
      },
    };
  });
  saveGasUrl('https://example.test/exec');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const login = (onBusy?: () => void) =>
  studentAuth({ classId: 'smes', classNo: '501', seatNo: '8', pin: '1234', nickname: '測試員' }, onBusy);
const outcome = (p: Promise<unknown>) => p.then(() => 'ok', (e: Error) => e.message);
const finish = async <T,>(p: Promise<T>) => {
  let settled = false;
  const done = () => void (settled = true);
  p.then(done, done);
  while (!settled) {
    await new Promise((r) => setImmediate(r));
    await vi.advanceTimersByTimeAsync(100);
  }
  return p;
};

const student = (over: Partial<StudentProfile> = {}): StudentProfile => ({
  studentId: '501-08', classId: 'smes', classNo: '501', seatNo: '08', nickname: 'n', pinHash: 'h', ...over,
});
const rec = (recordId: string) => ({ recordId }) as PracticeRecord;
const wrong = (questionId: string, lastWrongAt = '') => ({ questionId, lastWrongAt }) as WrongWordEntry;
const pending = (id: string, studentId: string, records: string[], wrongs: string[]) => ({
  id, studentId, createdAt: '', records: records.map(rec), wrongBook: wrongs.map((q) => wrong(q)),
});
const queuedIds = () => loadRetryQueue().map((q) => q.id);

describe('忙線自動重試', () => {
  it('登入遇到忙線會自己再試，並通知畫面顯示等待中', async () => {
    replies = [BUSY, BUSY, OK];
    const onBusy = vi.fn();
    expect((await finish(login(onBusy))).profile.nickname).toBe('測試員');
    expect(sent).toHaveLength(3);
    expect(onBusy).toHaveBeenCalledTimes(2);
  });

  it('每個人等的時間不一樣，才不會又同時擠回來', async () => {
    const waitFor = async (random: number) => {
      vi.spyOn(Math, 'random').mockReturnValue(random);
      replies = [BUSY, OK];
      sentAt = [];
      await finish(login());
      // 只算兩次送出之間的等待；通關碼雜湊是真的在算，快慢不一，不能算進去
      return sentAt[1] - sentAt[0];
    };
    const [fast, slow] = [await waitFor(0), await waitFor(0.99)];
    expect(fast).toBeGreaterThanOrEqual(1000);
    expect(slow - fast).toBeGreaterThan(1500);
  });

  it('一直忙線就停下來，不會無止盡重試', async () => {
    replies = [BUSY];
    expect(await finish(outcome(login()))).toBe('BUSY');
    expect(sent).toHaveLength(3);
  });

  it('通關碼錯誤不重試，避免很快被鎖住', async () => {
    replies = [{ ok: false, error: 'INVALID_PIN' }];
    expect(await finish(outcome(login()))).toBe('INVALID_PIN');
    expect(sent).toHaveLength(1);
  });

  it('Google 回錯誤網頁時登入會重試；建立班級不重試，避免多建一班', async () => {
    replies = ['html', OK];
    expect(await finish(outcome(login()))).toBe('ok');
    expect(sent).toHaveLength(2);

    sent = [];
    replies = ['html', OK];
    expect(await finish(outcome(createClass('測試班', 'teacherA')))).toBe('BAD_RESPONSE');
    expect(sent).toHaveLength(1);

    sent = [];
    replies = [BUSY, OK];
    expect(await finish(outcome(createClass('測試班', 'teacherA')))).toBe('ok');
    expect(sent).toHaveLength(2);
  });

  it('等太久沒回應會說是逾時，不再重送', async () => {
    replies = ['hang'];
    expect(await finish(outcome(login()))).toBe('TIMEOUT');
    expect(sent).toHaveLength(1);
  });
});

describe('成績上傳遇到忙線', () => {
  it('等待重試時就先放進待補送，成功後才拿掉', async () => {
    replies = [BUSY, OK];
    const p = syncStudentData(student(), [rec('r1')], [wrong('Q1')]);
    await vi.advanceTimersByTimeAsync(500);
    expect(loadRetryQueue().map((q) => q.records.map((r) => r.recordId))).toEqual([['r1']]);
    expect(await finish(p)).toEqual({ ok: true, queued: false });
    expect(loadRetryQueue()).toEqual([]);
  });

  it('一直忙線時只留一份待補送', async () => {
    replies = [BUSY];
    const res = await finish(syncStudentData(student(), [rec('r1')], []));
    expect(res).toMatchObject({ ok: false, queued: true });
    expect(loadRetryQueue()).toHaveLength(1);
  });

  it('等待期間又做完一次練習，舊的那份讓路，不會蓋掉新的進度', async () => {
    replies = [BUSY, OK];
    const older = syncStudentData(student(), [rec('r1')], [wrong('Q1')]);
    await vi.advanceTimersByTimeAsync(500);
    const newer = syncStudentData(student(), [rec('r1'), rec('r2')], [wrong('Q1')]);
    await finish(Promise.all([older, newer]));
    expect(await older).toEqual({ ok: false, queued: false, superseded: true });
    expect(await newer).toEqual({ ok: true, queued: false });
    expect(sent.map((s) => (s.payload.records as PracticeRecord[]).length)).toEqual([1, 2]);
    expect(loadRetryQueue()).toEqual([]);
  });

  it('等待期間換別人登入，前一位的成績照樣會送出', async () => {
    replies = [BUSY, OK];
    const first = syncStudentData(student(), [rec('r1')], []);
    await vi.advanceTimersByTimeAsync(500);
    await syncStudentData(student({ studentId: '501-09', seatNo: '09' }), [rec('x1')], []);
    expect(await finish(first)).toEqual({ ok: true, queued: false });
    expect(sent.map((s) => s.payload.studentId)).toEqual(['501-08', '501-09', '501-08']);
  });

  it('上傳成功後，只清掉已經包含在內的待補送資料', async () => {
    saveRetryQueue([
      pending('covered', '501-08', ['r1'], ['Q1']),
      pending('missing-record', '501-08', ['r9'], []),
      pending('missing-wrong', '501-08', [], ['Q9']),
      pending('someone-else', '501-09', ['r1'], []),
    ]);
    await finish(syncStudentData(student(), [rec('r1'), rec('r2')], [wrong('Q1')]));
    expect(queuedIds()).toEqual(['missing-record', 'missing-wrong', 'someone-else']);
  });
});

describe('開啟網頁時補送', () => {
  it('留著好幾份時全部合在一起送，不會只送最後一份', async () => {
    saveRetryQueue([
      pending('a', '501-08', ['r1'], ['Q1']),
      pending('b', '501-09', ['x1'], []),
      pending('c', '501-08', ['r2'], ['Q2']),
    ]);
    expect(await finish(drainRetryQueue(student()))).toBe(2);
    expect(sent).toHaveLength(1);
    const { records, wrongBook } = sent[0].payload as { records: PracticeRecord[]; wrongBook: WrongWordEntry[] };
    expect(records.map((r) => r.recordId)).toEqual(['r1', 'r2']);
    expect(wrongBook.map((w) => w.questionId).sort()).toEqual(['Q1', 'Q2']);
    expect(queuedIds()).toEqual(['b']);
  });

  it('補送遇到忙線、等待時別人新增的待補送不會不見', async () => {
    saveRetryQueue([pending('a', '501-08', ['r1'], [])]);
    replies = [BUSY, OK];
    const p = drainRetryQueue(student());
    await vi.advanceTimersByTimeAsync(500);
    saveRetryQueue([...loadRetryQueue(), pending('new', '501-09', ['x1'], [])]);
    await finish(p);
    expect(queuedIds()).toEqual(['new']);
  });

  it('補送等待期間又做完一次練習，由新的那次送出，不再補送舊的', async () => {
    saveRetryQueue([pending('a', '501-08', ['r1'], [])]);
    replies = [BUSY, OK];
    const drain = drainRetryQueue(student());
    await vi.advanceTimersByTimeAsync(500);
    const newer = syncStudentData(student(), [rec('r1'), rec('r2')], []);
    await finish(Promise.all([drain, newer]));
    expect(sent.map((s) => (s.payload.records as PracticeRecord[]).length)).toEqual([1, 2]);
    expect(queuedIds()).toEqual([]);
  });
});
