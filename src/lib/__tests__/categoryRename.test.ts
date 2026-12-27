import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_QUESTIONS } from '../../data/questions';
import type { Question } from '../../types';
import { QUESTION_CATEGORIES } from '../category';
import { parseQuestionsFromCsv } from '../csv';
import { fetchCloudCustomQuestions } from '../gasClient';
import { loadResumable } from '../practiceResume';
import { loadCustomQuestions } from '../storage';
import { parseTaskFromSearch } from '../taskLink';

const OLD = '歷屆高頻題';
const NEW = '綜合精選題';
const custom = {
  id: 'C001',
  type: 'sound',
  category: OLD,
  difficulty: 2,
  phrase: '測試詞語',
  targetChar: '測',
  answer: 'ㄘㄜˋ',
  choices: ['ㄘㄜˋ', 'ㄗㄜˊ'],
  explanation: '測試',
  source: '校本',
};
const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe(`「${OLD}」改名為「${NEW}」`, () => {
  it('題庫和分類清單都用新名稱，每個分類都有題目', () => {
    expect(QUESTION_CATEGORIES).not.toContain(OLD);
    const used = new Set<string>(BUILTIN_QUESTIONS.map((q) => q.category));
    expect([...used].sort()).toEqual(QUESTION_CATEGORIES.filter((c) => c !== '校本自訂').sort());
  });

  it('老師以前發出去的任務連結照樣出同一個分類的題目', () => {
    const task = parseTaskFromSearch(`?task=1&category=${encodeURIComponent(OLD)}&type=shape&count=30&title=週練習`);
    expect(task).toEqual({ category: NEW, type: 'shape', count: 30, title: '週練習' });
  });

  it('老師以前匯出的 CSV 再匯入時，分類不會變成校本自訂', () => {
    const { questions } = parseQuestionsFromCsv(
      `id,type,category,difficulty,phrase,targetChar,answer,choices\nC001,sound,${OLD},2,測試詞語,測,ㄘㄜˋ,ㄘㄜˋ|ㄗㄜˊ`,
    );
    expect(questions[0].category).toBe(NEW);
  });

  it('裝置上和試算表裡用舊名稱的自訂題，一樣歸在新分類', async () => {
    store.set('phonics_custom_questions_v1', JSON.stringify([custom]));
    expect(loadCustomQuestions()[0].category).toBe(NEW);
    store.set('phonics_gas_url_v1', 'https://example.test/gas');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ ok: true, data: { questions: [custom, { ...custom, category: '老師自己取的' }] } }))),
    );
    expect((await fetchCloudCustomQuestions()).map((q) => q.category)).toEqual([NEW, '老師自己取的']);
  });

  it('更新前做到一半的任務，更新後還是同一個任務', () => {
    const now = Date.parse('2026-12-27T10:00:00Z');
    const q = custom as Question;
    store.set(
      'phonics_practice_resume_v1',
      JSON.stringify({
        owner: '', mode: 'quick', title: '週練習', taskKey: `週練習|${OLD}|shape|30`, items: [[q.id, q.phrase]],
        currentId: q.id, answers: { C001: 'ㄘㄜˋ' }, flagged: [], startTs: now - 60000, savedAt: now - 1000,
      }),
    );
    expect(loadResumable('', [q], now)?.taskKey).toBe(`週練習|${NEW}|shape|30`);
  });
});
