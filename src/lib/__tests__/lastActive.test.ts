import { describe, expect, it } from 'vitest';
import { describeLastActive } from '../lastActive';

const now = new Date(2026, 11, 27, 9, 0);
const at = (...d: [number, number, number, number, number]) =>
  describeLastActive(new Date(...d).toISOString(), now);

describe('最近上線時間', () => {
  it('看日曆上的日子，不是看滿不滿 24 小時', () => {
    expect(at(2026, 11, 27, 0, 5).label).toBe('今天');
    expect(at(2026, 11, 26, 23, 50).label).toBe('昨天');
    expect(at(2026, 11, 26, 0, 5).label).toBe('昨天');
    expect(at(2026, 11, 25, 23, 50).label).toBe('2 天前');
    expect(at(2026, 10, 27, 12, 0).label).toBe('30 天前');
  });

  it('滿 7 天沒上線才提醒老師', () => {
    expect(at(2026, 11, 21, 0, 5).stale).toBe(false);
    expect(at(2026, 11, 20, 23, 50).stale).toBe(true);
  });

  it('附上確切日期與時間', () => {
    expect(at(2026, 11, 5, 8, 7).detail).toBe('2026/12/5 08:07');
  });

  it('學生的裝置時間比老師快一點，還是算今天', () => {
    expect(at(2026, 11, 27, 9, 3).label).toBe('今天');
    expect(at(2026, 11, 28, 0, 1)).toMatchObject({ label: '今天', stale: false });
  });

  it('試算表把時間轉成日期格式時也看得懂', () => {
    const cell = 'Sun Dec 20 2026 10:00:00 GMT+0800 (台北標準時間)';
    expect(describeLastActive(cell, now).detail).not.toBe('');
    expect(describeLastActive(cell, now).label).toBe(at(2026, 11, 20, 10, 0).label);
  });

  it('沒有資料或看不懂時顯示「—」，不亂提醒', () => {
    for (const bad of ['', '不是時間', undefined]) {
      expect(describeLastActive(bad, now)).toEqual({ label: '—', detail: '', stale: false });
    }
  });
});
