import { describe, expect, it } from 'vitest';
import { buildTaskShareUrl, parseTaskFromSearch } from '../taskLink';

describe('taskLink (teacher assignment URL helper)', () => {
  it('builds a clean task URL with category, type, count, and optional title', () => {
    const url = buildTaskShareUrl('https://cagoooo.github.io/Phonics/', {
      category: '成語易錯字',
      type: 'shape',
      count: 30,
      title: '第4週成語特訓',
    });
    expect(url).toContain('task=1');
    expect(url).toContain('count=30');
    expect(url).toContain('type=shape');

    const parsed = parseTaskFromSearch(new URL(url).search);
    expect(parsed).toEqual({
      category: '成語易錯字',
      type: 'shape',
      count: 30,
      title: '第4週成語特訓',
    });
  });

  it('returns null when no task parameter is present and clamps invalid counts', () => {
    expect(parseTaskFromSearch('')).toBeNull();
    expect(parseTaskFromSearch('?v=120')).toBeNull();
    const clamped = parseTaskFromSearch('?task=1&category=破音多音字&count=999&type=sound');
    expect(clamped?.count).toBe(100);
    expect(clamped?.category).toBe('破音多音字');
  });
});
