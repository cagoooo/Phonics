import { describe, expect, it } from 'vitest';
import type { PracticeRecord } from '../../types';
import { computeDashboardStats } from '../scoring';
import { createGas, studentHash, teacherHash } from './gasHarness';

const NOW = new Date();
const mock = (id: string, correct: [number, number], wrongIds: string[], durationSec: number, speedQpm: number): PracticeRecord => ({
  recordId: id,
  timestamp: NOW.toISOString(),
  mode: 'mock200',
  soundCorrect: correct[0],
  soundTotal: 100,
  shapeCorrect: correct[1],
  shapeTotal: 100,
  score: (correct[0] + correct[1]) / 2,
  durationSec,
  speedQpm,
  wrongIds,
});
const nums = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);

/** 交白卷，v1.7.1 以前的網站會送出每分鐘 12000 題 */
const BLANK = mock('blank', [0, 0], [], 1, 12000);
/** 作答 60 題（對 50、錯 10），花 5 分鐘 */
const PARTIAL = mock('partial', [30, 20], [...nums('S', 4), ...nums('F', 6)], 300, 40);
/** v1.7.0 以前的成績，沒作答的也記在 wrongIds，分不出來就照舊算 200 題 */
const OLD = mock('old', [90, 85], [...nums('S', 10), ...nums('F', 15)], 600, 20);
/** 紙本卷只登記答對幾題，沒有錯題名單 */
const PAPER: PracticeRecord = { ...mock('paper', [85, 80], [], 600, 20), mode: 'paper200' };

const seats = [
  { seatNo: '01', nickname: '白卷同學', records: [BLANK] },
  { seatNo: '02', nickname: '認真同學', records: [PARTIAL] },
  { seatNo: '03', nickname: '紙本同學', records: [PAPER] },
];

function classWithRecords() {
  const gas = createGas();
  gas.props.TEACHER_PIN_HASH = teacherHash('home-secret');
  for (const s of seats) {
    const who = { classId: 'smes', classNo: '501', seatNo: s.seatNo, pinHash: studentHash('1234') };
    gas.post('studentAuth', { ...who, nickname: s.nickname });
    expect(gas.post('syncStudentData', { ...who, records: s.records, wrongBook: [] }).ok).toBe(true);
  }
  return gas;
}

describe('題數和速度只算真的有作答的題目', () => {
  it('榮譽榜：交白卷不會上榜，作答幾題就算幾題', () => {
    const { entries } = classWithRecords().post('getWeeklyLeaderboard', { classId: 'smes' }).data;
    const rows = entries.map((e: { weeklyQuestions: number; avgSpeedQpm: number }) => [e.weeklyQuestions, e.avgSpeedQpm]);
    expect(rows).toEqual([[200, 20], [60, 12]]);
  });

  it('戰情室：每位學生的題數和平均速度也一樣', () => {
    const res = classWithRecords().post('teacherDashboard', { classId: 'smes', teacherPinHash: teacherHash('home-secret') });
    const bySeat = Object.fromEntries(
      res.data.students.map((s: { seatNo: string; totalQuestions: number; avgSpeedQpm: number }) => [Number(s.seatNo), [s.totalQuestions, s.avgSpeedQpm]]),
    );
    expect(bySeat).toEqual({ 1: [0, 0], 2: [60, 12], 3: [200, 20] });
  });

  it('錯題欄位壞掉時照整份考卷算，不會讓榮譽榜開不起來', () => {
    const gas = classWithRecords();
    gas.sheets['練習紀錄'].rows[2][11] = '[壞掉';
    const { entries } = gas.post('getWeeklyLeaderboard', { classId: 'smes' }).data;
    expect(entries.map((e: { weeklyQuestions: number }) => e.weeklyQuestions)).toEqual([200, 200]);
  });

  it('個人儀表板：累計題數、字音字形題數和速度都只算有作答的', () => {
    const stats = (records: PracticeRecord[]) => computeDashboardStats(records, [], [], NOW);
    expect(stats([BLANK])).toMatchObject({ totalQuestions: 0, avgSpeedQpm: 0 });
    expect(stats([PARTIAL])).toMatchObject({
      totalQuestions: 60, totalSoundQuestions: 34, totalShapeQuestions: 26, avgSpeedQpm: 12,
    });
    expect(stats([OLD, PAPER])).toMatchObject({ totalQuestions: 400, totalSoundQuestions: 200, avgSpeedQpm: 20 });
    expect(stats([PARTIAL]).recentTrend[0].speedQpm).toBe(12);
  });
});
