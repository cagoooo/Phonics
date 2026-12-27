import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetStudentPin, syncStudentData } from '../gasClient';
import { isDataOwner, loadRetryQueue, saveDataOwner, saveGasUrl } from '../storage';
import { studentHash, teacherHash } from './gasHarness';
import type { StudentProfile } from '../../types';

let store: Record<string, string>;
let sent: Array<{ action: string; payload: Record<string, unknown> }>;
let reply: { ok: boolean; error?: string; data?: unknown };

beforeEach(() => {
  store = {};
  sent = [];
  reply = { ok: true, data: {} };
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  });
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body));
    return { ok: true, json: async () => reply };
  });
  saveGasUrl('https://example.test/exec');
});

const profile = (pin: string, over: Partial<StudentProfile> = {}): StudentProfile => ({
  studentId: 'k7m2p9qx-501-08', classId: 'k7m2p9qx', classNo: '501', seatNo: '08', nickname: 'n',
  pinHash: studentHash(pin), ...over,
});

describe('老師重設學生通關碼', () => {
  it('送出的通關碼雜湊和學生登入時算出來的一樣，且不送明碼', async () => {
    await resetStudentPin('teacherA', 'k7m2p9qx', { classNo: '501', seatNo: '8' }, '5678');
    expect(sent).toEqual([{
      action: 'teacherResetStudentPin',
      payload: {
        classId: 'k7m2p9qx', teacherPinHash: teacherHash('teacherA'),
        classNo: '501', seatNo: '8', newPinHash: studentHash('5678'),
      },
    }]);
  });
});

describe('通關碼被重設後，原本登入中的平板', () => {
  it('同步時分得出「通關碼已變更」和「連線失敗」，兩種都先留著待補送', async () => {
    reply = { ok: false, error: 'INVALID_PIN' };
    expect(await syncStudentData(profile('1234'), [], [])).toEqual({ ok: false, queued: true, pinChanged: true });

    reply = { ok: false, error: 'TOO_MANY_ATTEMPTS' };
    expect(await syncStudentData(profile('1234'), [], [])).toEqual({ ok: false, queued: true, pinChanged: false });
    expect(loadRetryQueue()).toHaveLength(2);
  });

  it('同一個學生改用新通關碼登入，本機練習仍算他的', () => {
    expect(isDataOwner(profile('1234'))).toBe(true);
    saveDataOwner(profile('1234'));
    expect(isDataOwner(profile('5678'))).toBe(true);
    expect(isDataOwner(profile('1234', { studentId: '501-08', classId: 'smes' }))).toBe(true);
    expect(isDataOwner(profile('5678', { studentId: '501-08', classId: 'smes' }))).toBe(false);
    expect(isDataOwner(profile('1234', { studentId: 'k7m2p9qx-501-09', seatNo: '09' }))).toBe(false);
  });

  it('舊版網站留下的紀錄格式仍可辨認', () => {
    saveDataOwner(profile('1234'));
    const key = Object.keys(store).find((k) => store[k].includes(studentHash('1234')))!;
    store[key] = JSON.stringify(`501-08-${studentHash('1234')}`);
    expect(isDataOwner(profile('1234'))).toBe(true);
    expect(isDataOwner(profile('5678'))).toBe(false);
  });
});
