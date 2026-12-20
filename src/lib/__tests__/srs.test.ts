import { describe, expect, it } from 'vitest';
import { getDueWrongWords, recordWrongAttempt, recordCorrectReview, mergeWrongBooks } from '../srs';
import type { WrongWordEntry } from '../../types';

describe('srs (Ebbinghaus wrong word tracker)', () => {
  const now = new Date('2026-12-20T08:00:00.000Z');

  it('adds a new wrong word with 1-day next review and resets streak on repeat error', () => {
    const first = recordWrongAttempt([], 'S001', now);
    expect(first).toHaveLength(1);
    expect(first[0].wrongCount).toBe(1);
    expect(first[0].consecutiveCorrect).toBe(0);
    expect(first[0].status).toBe('active');
    expect(first[0].nextReviewAt).toBe('2026-12-21T08:00:00.000Z');

    const afterCorrect = recordCorrectReview(first, 'S001', now);
    expect(afterCorrect[0].consecutiveCorrect).toBe(1);

    const wrongAgain = recordWrongAttempt(afterCorrect, 'S001', now);
    expect(wrongAgain[0].wrongCount).toBe(2);
    expect(wrongAgain[0].consecutiveCorrect).toBe(0);
    expect(wrongAgain[0].status).toBe('active');
  });

  it('advances intervals 3d -> 7d -> mastered after 3 consecutive correct reviews', () => {
    let book = recordWrongAttempt([], 'F005', now);

    book = recordCorrectReview(book, 'F005', new Date('2026-12-21T08:00:00.000Z'));
    expect(book[0].consecutiveCorrect).toBe(1);
    expect(book[0].nextReviewAt).toBe('2026-12-24T08:00:00.000Z');
    expect(book[0].status).toBe('active');

    book = recordCorrectReview(book, 'F005', new Date('2026-12-24T08:00:00.000Z'));
    expect(book[0].consecutiveCorrect).toBe(2);
    expect(book[0].nextReviewAt).toBe('2026-12-31T08:00:00.000Z');
    expect(book[0].status).toBe('active');

    book = recordCorrectReview(book, 'F005', new Date('2026-12-31T08:00:00.000Z'));
    expect(book[0].consecutiveCorrect).toBe(3);
    expect(book[0].status).toBe('mastered');
  });

  it('filters due wrong words sorted by highest wrongCount first', () => {
    const entries: WrongWordEntry[] = [
      {
        questionId: 'S001',
        wrongCount: 1,
        consecutiveCorrect: 0,
        nextReviewAt: '2026-12-19T08:00:00.000Z',
        lastWrongAt: '2026-12-18T08:00:00.000Z',
        status: 'active',
      },
      {
        questionId: 'S002',
        wrongCount: 4,
        consecutiveCorrect: 0,
        nextReviewAt: '2026-12-20T07:00:00.000Z',
        lastWrongAt: '2026-12-19T07:00:00.000Z',
        status: 'active',
      },
      {
        questionId: 'S003',
        wrongCount: 5,
        consecutiveCorrect: 3,
        nextReviewAt: '2026-12-19T00:00:00.000Z',
        lastWrongAt: '2026-12-10T00:00:00.000Z',
        status: 'mastered',
      },
      {
        questionId: 'S004',
        wrongCount: 2,
        consecutiveCorrect: 1,
        nextReviewAt: '2026-12-25T00:00:00.000Z',
        lastWrongAt: '2026-12-18T00:00:00.000Z',
        status: 'active',
      },
    ];
    const due = getDueWrongWords(entries, now);
    expect(due.map((e) => e.questionId)).toEqual(['S002', 'S001']);
  });

  it('merges local and cloud wrong books keeping max wrongCount and freshest review state', () => {
    const local: WrongWordEntry[] = [
      {
        questionId: 'S001',
        wrongCount: 3,
        consecutiveCorrect: 1,
        nextReviewAt: '2026-12-23T00:00:00.000Z',
        lastWrongAt: '2026-12-20T05:00:00.000Z',
        status: 'active',
      },
    ];
    const cloud: WrongWordEntry[] = [
      {
        questionId: 'S001',
        wrongCount: 2,
        consecutiveCorrect: 2,
        nextReviewAt: '2026-12-27T00:00:00.000Z',
        lastWrongAt: '2026-12-19T05:00:00.000Z',
        status: 'active',
      },
      {
        questionId: 'F010',
        wrongCount: 1,
        consecutiveCorrect: 0,
        nextReviewAt: '2026-12-21T00:00:00.000Z',
        lastWrongAt: '2026-12-20T00:00:00.000Z',
        status: 'active',
      },
    ];
    const merged = mergeWrongBooks(local, cloud);
    expect(merged).toHaveLength(2);
    const s1 = merged.find((e) => e.questionId === 'S001');
    expect(s1?.wrongCount).toBe(3);
  });
});
