import { describe, expect, it } from 'vitest';
import {
  calculateCompetitionScore,
  calculateSpeedQpm,
  computeDashboardStats,
  getRankTitle,
} from '../scoring';
import type { PracticeRecord, Question, WrongWordEntry } from '../../types';

describe('scoring', () => {
  it('calculates 200-question competition score at 0.5 points per item', () => {
    expect(calculateCompetitionScore(92, 100, 88, 100)).toBe(90);
    expect(calculateCompetitionScore(95, 100, 96, 100)).toBe(95.5);
    expect(calculateCompetitionScore(100, 100, 100, 100)).toBe(100);
  });

  it('normalizes non-200 quizzes to a 100-point scale rounded to 1 decimal', () => {
    expect(calculateCompetitionScore(8, 10, 9, 10)).toBe(85);
    expect(calculateCompetitionScore(1, 3, 0, 0)).toBe(33.3);
    expect(calculateCompetitionScore(0, 0, 0, 0)).toBe(0);
  });

  it('calculates speed in questions per minute safely for zero or tiny durations', () => {
    expect(calculateSpeedQpm(200, 600)).toBe(20);
    expect(calculateSpeedQpm(50, 120)).toBe(25);
    expect(calculateSpeedQpm(20, 0)).toBe(0);
    expect(calculateSpeedQpm(0, 120)).toBe(0);
  });

  it('assigns progressive rank titles based on total questions and accuracy', () => {
    expect(getRankTitle(0, 0).title).toBe('字海新手');
    expect(getRankTitle(60, 72).title).toBe('辨音小兵');
    expect(getRankTitle(250, 80).title).toBe('筆畫偵探');
    expect(getRankTitle(600, 86).title).toBe('審訂達人');
    expect(getRankTitle(1200, 90).title).toBe('校隊主將');
    expect(getRankTitle(2500, 95).title).toBe('字音字形狀元');
  });

  it('computes dashboard effort stats, streak days, and category mastery', () => {
    const questions: Question[] = [
      {
        id: 'S001',
        type: 'sound',
        category: '破音多音字',
        difficulty: 1,
        phrase: '供不應求',
        targetChar: '供',
        answer: 'ㄍㄨㄥ',
        choices: ['ㄍㄨㄥ', 'ㄍㄨㄥˋ', 'ㄍㄨㄥˇ', 'ㄎㄨㄥ'],
        explanation: '供給之意讀一聲',
        source: '教育部一字多音審訂表',
      },
      {
        id: 'F001',
        type: 'shape',
        category: '成語易錯字',
        difficulty: 1,
        phrase: '再接再（　）',
        targetChar: 'ㄌㄧˋ',
        answer: '厲',
        choices: ['厲', '勵', '歷', '利'],
        explanation: '磨礪之意用厲',
        source: '歷屆高頻',
      },
    ];
    const records: PracticeRecord[] = [
      {
        recordId: 'r1',
        timestamp: '2026-12-19T10:00:00.000Z',
        mode: 'quick',
        soundCorrect: 9,
        soundTotal: 10,
        shapeCorrect: 8,
        shapeTotal: 10,
        score: 85,
        durationSec: 60,
        speedQpm: 20,
        wrongIds: ['F001'],
      },
      {
        recordId: 'r2',
        timestamp: '2026-12-20T09:00:00.000Z',
        mode: 'mock200',
        soundCorrect: 94,
        soundTotal: 100,
        shapeCorrect: 92,
        shapeTotal: 100,
        score: 93,
        durationSec: 540,
        speedQpm: 22.2,
        wrongIds: ['S001', 'S002', 'S003', 'S004', 'S005', 'S006', 'F001', 'F002', 'F003', 'F004', 'F005', 'F006', 'F007', 'F008'],
      },
    ];
    const wrongs: WrongWordEntry[] = [
      {
        questionId: 'F001',
        wrongCount: 2,
        consecutiveCorrect: 0,
        nextReviewAt: '2026-12-20T00:00:00.000Z',
        lastWrongAt: '2026-12-19T10:00:00.000Z',
        status: 'active',
      },
    ];

    const stats = computeDashboardStats(records, wrongs, questions, new Date('2026-12-20T12:00:00.000Z'));
    expect(stats.totalQuestions).toBe(220);
    expect(stats.totalSoundQuestions).toBe(110);
    expect(stats.totalShapeQuestions).toBe(110);
    expect(stats.streakDays).toBe(2);
    expect(stats.avgScore).toBe(89);
    expect(stats.avgSpeedQpm).toBe(21.1);
    expect(stats.activeWrongCount).toBe(1);
    expect(stats.dueWrongCount).toBe(1);
  });
});
