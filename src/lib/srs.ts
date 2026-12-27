import type { WrongWordEntry } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;

export function recordWrongAttempt(
  book: WrongWordEntry[],
  questionId: string,
  now: Date = new Date(),
): WrongWordEntry[] {
  const nowIso = now.toISOString();
  const nextIso = new Date(now.getTime() + 1 * DAY_MS).toISOString();
  const existing = book.find((e) => e.questionId === questionId);

  if (!existing) {
    return [
      ...book,
      {
        questionId,
        wrongCount: 1,
        consecutiveCorrect: 0,
        nextReviewAt: nextIso,
        lastWrongAt: nowIso,
        status: 'active',
      },
    ];
  }

  return book.map((e) =>
    e.questionId === questionId
      ? {
          ...e,
          wrongCount: e.wrongCount + 1,
          consecutiveCorrect: 0,
          nextReviewAt: nextIso,
          lastWrongAt: nowIso,
          status: 'active',
        }
      : e,
  );
}

export function recordCorrectReview(
  book: WrongWordEntry[],
  questionId: string,
  now: Date = new Date(),
): WrongWordEntry[] {
  return book.map((e) => {
    if (e.questionId !== questionId) return e;
    const nextStreak = e.consecutiveCorrect + 1;
    if (nextStreak >= 3) {
      return {
        ...e,
        consecutiveCorrect: 3,
        nextReviewAt: new Date(now.getTime() + 30 * DAY_MS).toISOString(),
        status: 'mastered',
      };
    }
    const days = nextStreak === 1 ? 3 : 7;
    return {
      ...e,
      consecutiveCorrect: nextStreak,
      nextReviewAt: new Date(now.getTime() + days * DAY_MS).toISOString(),
      status: 'active',
    };
  });
}

export function getDueWrongWords(
  book: WrongWordEntry[],
  now: Date = new Date(),
): WrongWordEntry[] {
  const nowMs = now.getTime();
  return book
    .filter((e) => e.status === 'active' && new Date(e.nextReviewAt).getTime() <= nowMs)
    .sort((a, b) => {
      if (b.wrongCount !== a.wrongCount) return b.wrongCount - a.wrongCount;
      return new Date(a.nextReviewAt).getTime() - new Date(b.nextReviewAt).getTime();
    });
}

/**
 * 一般練習要比較常抽到的錯題 → 抽中的比重（錯越多次越高）
 * 剛答對、還沒到複習時間的先不算：間隔幾天再考才記得牢，也免得一天內就連對 3 次
 */
export function getPracticeFocus(book: WrongWordEntry[], now: Date = new Date()): Map<string, number> {
  return new Map(
    book
      .filter(
        (e) =>
          e.status === 'active' &&
          (e.consecutiveCorrect === 0 || new Date(e.nextReviewAt).getTime() <= now.getTime()),
      )
      .map((e) => [e.questionId, Math.max(1, e.wrongCount)]),
  );
}

export function mergeWrongBooks(
  local: WrongWordEntry[],
  cloud: WrongWordEntry[],
): WrongWordEntry[] {
  const map = new Map<string, WrongWordEntry>();
  for (const item of [...cloud, ...local]) {
    const prev = map.get(item.questionId);
    if (!prev) {
      map.set(item.questionId, item);
      continue;
    }
    const prevTime = new Date(prev.lastWrongAt).getTime();
    const curTime = new Date(item.lastWrongAt).getTime();
    const newer = curTime >= prevTime ? item : prev;
    map.set(item.questionId, {
      ...newer,
      wrongCount: Math.max(prev.wrongCount, item.wrongCount),
    });
  }
  return Array.from(map.values());
}
