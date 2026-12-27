import { afterEach, describe, expect, it, vi } from 'vitest';
import { toPublicNickname } from '../publicNickname';
import { fetchWeeklyLeaderboard } from '../gasClient';
import { createGas, studentHash } from './gasHarness';

vi.mock('../storage', () => ({
  loadGasUrl: () => 'https://example.test/exec',
  loadRetryQueue: () => [],
  saveRetryQueue: () => undefined,
}));

// [原始暱稱, 公開榜應顯示]
const CASES: Array<[string, string]> = [
  // 已去識別：維持原樣
  ['王O明', '王O明'],
  ['陳o華', '陳o華'],
  ['神秘選手', '神秘選手'],
  // 誤填本名：自動遮字
  ['王小明', '王O明'],
  ['王明', '王O'],
  ['歐陽小明', '歐OO明'],
  ['王 小明', '王O明'],
  // 夾帶班級座號：移除
  ['501班08號', '神秘選手'],
  ['501-08', '神秘選手'],
  ['５０１班０８號', '神秘選手'],
  ['五年一班', '神秘選手'],
  ['五年甲班', '神秘選手'],
  ['501王O明', '王O明'],
  ['五年一班王小明', '王O明'],
  ['王小明(501)', '王O明'],
  ['', '神秘選手'],
  ['   ', '神秘選手'],
  // 一般綽號：不受影響
  ['語文小尖兵', '語文小尖兵'],
  ['Phonics King', 'Phonics King'],
];

afterEach(() => vi.unstubAllGlobals());

describe.each([
  ['前端 toPublicNickname', toPublicNickname],
  ['GAS publicNickname_', (raw: string) => createGas().publicNickname(raw)],
])('%s', (_label, fn) => {
  it.each(CASES)('「%s」→「%s」', (raw, expected) => {
    expect(fn(raw)).toBe(expected);
  });

  it('重複套用結果不變（後端遮過、前端再遮一次也不會走樣）', () => {
    for (const [raw] of CASES) expect(fn(fn(raw))).toBe(fn(raw));
  });
});

describe('公開榮譽榜不外洩班級座號', () => {
  it('GAS 回傳內容沒有 classNo／座號／學號／本名', () => {
    const gas = createGas();
    const join = (classNo: string, seatNo: string, nickname: string, total: number) => {
      const who = { classId: 'smes', classNo, seatNo, pinHash: studentHash('1234') };
      gas.post('studentAuth', { ...who, nickname });
      gas.post('syncStudentData', {
        ...who,
        wrongBook: [],
        records: [{ recordId: `r-${classNo}`, timestamp: new Date().toISOString(), soundTotal: total, speedQpm: 20 }],
      });
    };
    join('501', '08', '501班08號', 777);
    join('602', '13', '王小明', 333);

    const { entries } = gas.post('getWeeklyLeaderboard', { classId: 'smes' }).data as {
      entries: Array<Record<string, unknown>>;
    };
    expect(entries.map((e) => e.nickname)).toEqual(['神秘選手', '王O明']);
    for (const e of entries) {
      expect(Object.keys(e).sort()).toEqual([
        'avgSpeedQpm', 'masteredCount', 'nickname', 'weeklyPractices', 'weeklyQuestions',
      ]);
    }
    expect(JSON.stringify(entries)).not.toMatch(/501|602|08|13|王小明/);
  });

  it('後端尚未更新、仍送出班級時，前端也會先濾掉', async () => {
    vi.stubGlobal('fetch', async () => ({
      ok: true,
      json: async () => ({
        ok: true,
        data: {
          entries: [
            {
              nickname: '501班08號', classNo: '501', weeklyQuestions: 600,
              weeklyPractices: 3, masteredCount: 0, avgSpeedQpm: 20,
            },
          ],
        },
      }),
    }));

    expect(await fetchWeeklyLeaderboard('smes')).toEqual([
      {
        nickname: '神秘選手', weeklyQuestions: 600,
        weeklyPractices: 3, masteredCount: 0, avgSpeedQpm: 20,
      },
    ]);
  });
});
