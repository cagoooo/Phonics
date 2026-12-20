import { describe, expect, it } from 'vitest';
import { exportQuestionsToCsv, parseQuestionsFromCsv } from '../csv';
import type { Question } from '../../types';

describe('csv', () => {
  const sample: Question[] = [
    {
      id: 'C001',
      type: 'sound',
      category: '破音多音字',
      difficulty: 2,
      phrase: '供不應求',
      targetChar: '供',
      answer: 'ㄍㄨㄥ',
      choices: ['ㄍㄨㄥ', 'ㄍㄨㄥˋ', 'ㄍㄨㄥˇ', 'ㄎㄨㄥ'],
      explanation: '「供給」之意，依審訂表讀一聲',
      source: '校本自訂',
    },
    {
      id: 'C002',
      type: 'shape',
      category: '成語易錯字',
      difficulty: 3,
      phrase: '再接再（　）',
      targetChar: 'ㄌㄧˋ',
      answer: '厲',
      choices: ['厲', '勵', '歷', '利'],
      explanation: '原指鬥雞磨嘴，故從厂（磨石）',
      strokeTip: '厂字頭裡面是「萬」，不可寫成力字旁的「勵」',
      source: '校本自訂',
    },
  ];

  it('round-trips questions with Chinese, commas, and quotes cleanly via CSV', () => {
    const csv = exportQuestionsToCsv(sample);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const parsed = parseQuestionsFromCsv(csv);
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.questions).toHaveLength(2);
    expect(parsed.questions[0].phrase).toBe('供不應求');
    expect(parsed.questions[0].choices).toEqual(['ㄍㄨㄥ', 'ㄍㄨㄥˋ', 'ㄍㄨㄥˇ', 'ㄎㄨㄥ']);
    expect(parsed.questions[1].strokeTip).toContain('萬');
  });

  it('reports malformed rows without crashing', () => {
    const bad = 'id,type,category,difficulty,phrase,targetChar,answer,choices,explanation,strokeTip,source\nBAD1,invalid,破音多音字,1,測試,測,ㄘㄜˋ,ㄘㄜˋ|ㄘㄜˊ,,,' ;
    const parsed = parseQuestionsFromCsv(bad);
    expect(parsed.questions).toHaveLength(0);
    expect(parsed.errors.length).toBeGreaterThan(0);
  });
});
