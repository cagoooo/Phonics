import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toPublicNickname } from '../publicNickname';
import { fetchWeeklyLeaderboard } from '../gasClient';

vi.mock('../storage', () => ({
  loadGasUrl: () => 'https://example.test/exec',
  loadRetryQueue: () => [],
  saveRetryQueue: () => undefined,
}));

const GAS_SOURCE = readFileSync(new URL('../../../gas/Code.gs', import.meta.url), 'utf8');

/** 以假的試算表執行真正的 gas/Code.gs，確認後端實際對外送出的內容 */
function loadGas(sheets: Record<string, unknown[][]> = {}) {
  const getSheetByName = (name: string) => {
    const rows = sheets[name];
    if (!rows) return null;
    return {
      getLastRow: () => rows.length + 1,
      getRange: () => ({ getValues: () => rows }),
    };
  };
  const ctx = vm.createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName }) },
  });
  vm.runInContext(GAS_SOURCE, ctx);
  return ctx as unknown as {
    publicNickname_: (raw: unknown) => string;
    buildWeeklyLeaderboard_: () => Array<Record<string, unknown>>;
  };
}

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
  ['GAS publicNickname_', (raw: string) => loadGas().publicNickname_(raw)],
])('%s', (_label, fn) => {
  it.each(CASES)('「%s」→「%s」', (raw, expected) => {
    expect(fn(raw)).toBe(expected);
  });

  it('重複套用結果不變（後端遮過、前端再遮一次也不會走樣）', () => {
    for (const [raw] of CASES) expect(fn(fn(raw))).toBe(fn(raw));
  });
});

describe('公開榮譽榜不外洩班級座號', () => {
  const now = new Date().toISOString();
  const student = (id: string, nickname: string) => {
    const [classNo, seatNo] = id.split('-');
    return [id, classNo, seatNo, nickname, 'hash', now, now];
  };
  const record = (id: string, total: number) => [
    `r-${id}`, now, id, 'quick', 0, total, 0, 0, 0, 60, 20, '[]',
  ];

  it('GAS 回傳內容沒有 classNo／座號／學號／本名', () => {
    const entries = loadGas({
      學生名冊: [student('501-08', '501班08號'), student('602-13', '王小明')],
      練習紀錄: [record('501-08', 777), record('602-13', 333)],
      錯題追蹤: [],
    }).buildWeeklyLeaderboard_();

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

    expect(await fetchWeeklyLeaderboard()).toEqual([
      {
        nickname: '神秘選手', weeklyQuestions: 600,
        weeklyPractices: 3, masteredCount: 0, avgSpeedQpm: 20,
      },
    ]);
  });
});
