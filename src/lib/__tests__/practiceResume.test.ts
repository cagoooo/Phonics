import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Question } from '../../types';
import { clearPracticeSnapshot, loadResumable, savePracticeSnapshot, type PracticeSnapshot } from '../practiceResume';

const q = (id: string, phrase: string): Question => ({
  id,
  type: 'sound',
  category: '破音多音字',
  difficulty: 1,
  phrase,
  targetChar: phrase[0],
  answer: 'ㄅㄛˊ',
  choices: ['ㄅㄛˊ', 'ㄆㄛ', 'ㄅㄛ', 'ㄆㄛˊ'],
  explanation: '',
  source: '',
});
const BANK = [q('S001', '甲題'), q('S002', '乙題'), q('S003', '丙題')];
const START = Date.parse('2026-12-27T08:00:00Z');
const MIN = 60_000;

const snap = (over: Partial<PracticeSnapshot> = {}): PracticeSnapshot => ({
  owner: '501-01',
  mode: 'quick',
  title: '',
  taskKey: '',
  items: BANK.map((x): [string, string] => [x.id, x.phrase]),
  currentId: 'S002',
  answers: { S001: 'ㄆㄛ' },
  flagged: [],
  startTs: START,
  savedAt: START + MIN,
  ...over,
});

describe('作答到一半離開，回來可以接著做', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });

  it('選項順序和離開前一樣，不會重新整理就換位置', () => {
    const shown = ['ㄆㄛˊ', 'ㄅㄛ', 'ㄅㄛˊ', 'ㄆㄛ'];
    savePracticeSnapshot(snap({ items: [['S001', '甲題', shown], ['S002', '乙題', ['ㄅㄛˊ', '舊選項', 'ㄅㄛ', 'ㄆㄛˊ']]] }));
    const r = loadResumable('501-01', BANK, START + 2 * MIN);
    expect(r?.questions[0].choices).toEqual(shown);
    // 題庫換過選項時，以新的題庫為準
    expect(r?.questions[1].choices).toEqual(BANK[1].choices);
  });

  it('題目順序、答案、目前題號都還在', () => {
    savePracticeSnapshot(snap({ flagged: ['S003'], title: '第4週特訓' }));
    const r = loadResumable('501-01', BANK, START + 2 * MIN)!;
    expect(r.questions.map((x) => x.id)).toEqual(['S001', 'S002', 'S003']);
    expect(r.currentIdx).toBe(1);
    expect(r.answers).toEqual({ S001: 'ㄆㄛ' });
    expect(r.flagged).toEqual(['S003']);
    expect(r.title).toBe('第4週特訓');
  });

  it('一般練習離開的時間不算進作答時間', () => {
    savePracticeSnapshot(snap());
    const now = START + 60 * MIN;
    expect(now - loadResumable('501-01', BANK, now)!.startTs).toBe(MIN);
  });

  it('200 題模擬考離開時照樣計時，超過 10 分鐘就是時間到', () => {
    savePracticeSnapshot(snap({ mode: 'mock200' }));
    const back = loadResumable('501-01', BANK, START + 4 * MIN)!;
    expect(back.startTs).toBe(START);
    expect(back.timeUp).toBe(false);
    expect(loadResumable('501-01', BANK, START + 10 * MIN)!.timeUp).toBe(true);
  });

  it('共用電腦換人登入，看不到前一位的作答', () => {
    savePracticeSnapshot(snap());
    expect(loadResumable('501-02', BANK, START + 2 * MIN)).toBeNull();
    expect(loadResumable('', BANK, START + 2 * MIN)).toBeNull();
    expect(loadResumable('501-01', BANK, START + 2 * MIN)).not.toBeNull();
  });

  it('一題都還沒作答就不保留，也不蓋掉前一份', () => {
    savePracticeSnapshot(snap());
    savePracticeSnapshot(snap({ mode: 'mock200', answers: {} }));
    expect(loadResumable('501-01', BANK, START + 2 * MIN)!.mode).toBe('quick');
  });

  it('做完或放棄後不再出現，超過一天也不再提醒', () => {
    savePracticeSnapshot(snap());
    expect(loadResumable('501-01', BANK, START + 25 * 60 * MIN)).toBeNull();
    clearPracticeSnapshot();
    expect(loadResumable('501-01', BANK, START + 2 * MIN)).toBeNull();
  });

  it('題庫更新後換掉的題目不拿舊答案來算分', () => {
    savePracticeSnapshot(snap({ answers: { S001: 'ㄆㄛ', S002: 'ㄅㄛˊ' } }));
    const r = loadResumable('501-01', [BANK[0], q('S002', '換過的題'), BANK[2]], START + 2 * MIN)!;
    expect(r.questions.map((x) => x.id)).toEqual(['S001', 'S003']);
    expect(r.answers).toEqual({ S001: 'ㄆㄛ' });
    // 原本停在被換掉的那一題，改停在第一個還沒作答的題目
    expect(r.currentIdx).toBe(1);
  });

  it('資料壞掉時當作沒有，不影響開站', () => {
    localStorage.setItem('phonics_practice_resume_v1', '{"owner":"501-01"');
    expect(loadResumable('501-01', BANK, START)).toBeNull();
    localStorage.setItem('phonics_practice_resume_v1', '{"owner":"501-01"}');
    expect(loadResumable('501-01', BANK, START)).toBeNull();
  });
});
