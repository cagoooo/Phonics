import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildClassUrl, classIdOf, extractClassId, seatLabel, withoutClassParam } from '../classLink';
import { buildTaskShareUrl, parseTaskFromSearch } from '../taskLink';
import { drainRetryQueue, studentAuth, syncStudentData } from '../gasClient';
import { loadRetryQueue, ownerKey, saveGasUrl } from '../storage';
import type { StudentProfile } from '../../types';

const BASE = 'https://cagoooo.github.io/Phonics/?old=1#x';

describe('班級連結', () => {
  it('產生的連結可以再解析回同一個班級', () => {
    const url = buildClassUrl(BASE, 'k7m2p9qx');
    expect(url).toBe('https://cagoooo.github.io/Phonics/?class=k7m2p9qx');
    expect(extractClassId(url)).toBe('k7m2p9qx');
    expect(extractClassId(new URL(url).search)).toBe('k7m2p9qx');
  });

  it.each([
    [' K7M2P9QX ', 'k7m2p9qx'],
    ['smes', 'smes'],
    ['https://x.test/?task=1&class=k7m2p9qx&count=5', 'k7m2p9qx'],
    ['', null],
    ['501', null],
    ['https://x.test/?class=', null],
    ['https://x.test/', null],
    ['?class=../../etc', null],
  ])('extractClassId(%j) → %j', (input, expected) => {
    expect(extractClassId(input)).toBe(expected);
  });

  it('派任務連結可以同時帶班級', () => {
    const url = buildTaskShareUrl(BASE, { category: 'all', type: 'mixed', count: 20, classId: 'k7m2p9qx' });
    expect(extractClassId(url)).toBe('k7m2p9qx');
    expect(parseTaskFromSearch(new URL(url).search)?.count).toBe(20);
  });

  it('加入班級後只拿掉網址上的班級代碼，任務等其他參數保留', () => {
    expect(withoutClassParam('https://x.test/Phonics/?task=1&class=k7m2p9qx&count=20#a')).toBe(
      'https://x.test/Phonics/?task=1&count=20#a',
    );
    expect(withoutClassParam('https://x.test/Phonics/?class=smes')).toBe('https://x.test/Phonics/');
    expect(withoutClassParam('https://x.test/Phonics/')).toBe('https://x.test/Phonics/');
  });

  it('畫面只顯示班級座號，不顯示代碼前綴', () => {
    expect(seatLabel({ classNo: '501', seatNo: '8' })).toBe('501-08');
    expect(classIdOf({})).toBe('smes');
    expect(classIdOf({ classId: 'k7m2p9qx' })).toBe('k7m2p9qx');
  });
});

describe('同步時帶上班級', () => {
  let sent: Array<{ action: string; payload: Record<string, unknown> }>;
  let online: boolean;

  beforeEach(() => {
    const store: Record<string, string> = {};
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => void (store[k] = v),
      removeItem: (k: string) => void delete store[k],
    });
    sent = [];
    online = true;
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      if (!online) throw new Error('offline');
      sent.push(JSON.parse(init.body));
      return { ok: true, json: async () => ({ ok: true, data: { nickname: 'n', isNew: true } }) };
    });
    saveGasUrl('https://example.test/exec');
  });

  const profile = (classId: string, seatNo: string): StudentProfile => ({
    studentId: `${classId}-501-${seatNo}`, classId, classNo: '501', seatNo, nickname: 'n', pinHash: 'h',
  });

  it('登入後的個人資料記住班級，既有學號格式不變', async () => {
    const inClass = await studentAuth({ classId: 'k7m2p9qx', classNo: '501', seatNo: '8', pin: '1234', nickname: '' });
    expect(inClass.profile).toMatchObject({ classId: 'k7m2p9qx', studentId: 'k7m2p9qx-501-08' });
    expect(sent[0].payload.classId).toBe('k7m2p9qx');

    const legacy = await studentAuth({ classId: '', classNo: '501', seatNo: '8', pin: '1234', nickname: '' });
    expect(legacy.profile.studentId).toBe('501-08');
    expect(sent[1].payload.classId).toBe('');
  });

  it('離線補送只送自己的資料，別人的留到他下次登入', async () => {
    const a = profile('k7m2p9qx', '08');
    const b = profile('k7m2p9qx', '09');
    online = false;
    await syncStudentData(a, [], []);
    online = true;

    expect(await drainRetryQueue(b)).toBe(0);
    expect(sent).toHaveLength(0);
    expect(loadRetryQueue()).toHaveLength(1);

    expect(await drainRetryQueue(a)).toBe(1);
    expect(sent[0].payload).toMatchObject({ classId: 'k7m2p9qx', seatNo: '08' });
    expect(loadRetryQueue()).toHaveLength(0);
  });

  it('換班但班級座號與通關碼相同，視為同一人', () => {
    const a = profile('k7m2p9qx', '08');
    expect(ownerKey(a)).toBe(ownerKey({ ...a, classId: 'smes', studentId: '501-08' }));
    expect(ownerKey(a)).not.toBe(ownerKey(profile('k7m2p9qx', '09')));
  });
});
