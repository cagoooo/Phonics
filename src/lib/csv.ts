import type { Question, QuestionCategory, QuestionType } from '../types';
import { QUESTION_CATEGORIES, toCurrentCategory } from './category';

const CSV_HEADERS = [
  'id',
  'type',
  'category',
  'difficulty',
  'phrase',
  'targetChar',
  'answer',
  'choices',
  'explanation',
  'strokeTip',
  'source',
] as const;

const VALID_CATEGORIES = new Set<QuestionCategory>(QUESTION_CATEGORIES);

function escapeCsvCell(val: string): string {
  if (/[",\r\n]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function exportQuestionsToCsv(questions: Question[]): string {
  const rows = [CSV_HEADERS.join(',')];
  for (const q of questions) {
    const cells = [
      q.id,
      q.type,
      q.category,
      String(q.difficulty),
      q.phrase,
      q.targetChar,
      q.answer,
      q.choices.join('|'),
      q.explanation,
      q.strokeTip || '',
      q.source,
    ];
    rows.push(cells.map(escapeCsvCell).join(','));
  }
  return '\uFEFF' + rows.join('\r\n');
}

function parseCsvLines(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\r') {
        if (clean[i + 1] === '\n') i++;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else if (ch === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

export function parseQuestionsFromCsv(csvText: string): {
  questions: Question[];
  errors: string[];
} {
  const rows = parseCsvLines(csvText);
  const questions: Question[] = [];
  const errors: string[] = [];
  if (rows.length < 2) {
    return { questions, errors: ['CSV 內容為空或缺少資料列'] };
  }

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const lineNo = i + 1;
    const id = (r[0] || `C${String(i).padStart(3, '0')}`).trim();
    const type = (r[1] || '').trim() as QuestionType;
    const rawCat = toCurrentCategory((r[2] || '校本自訂').trim()) as QuestionCategory;
    const difficulty = Number(r[3] || '2');
    const phrase = (r[4] || '').trim();
    const targetChar = (r[5] || '').trim();
    const answer = (r[6] || '').trim();
    const choices = (r[7] || '')
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    const explanation = (r[8] || '').trim();
    const strokeTip = (r[9] || '').trim();
    const source = (r[10] || '校本匯入').trim();

    if (type !== 'sound' && type !== 'shape') {
      errors.push(`第 ${lineNo} 列：題型必須是 sound 或 shape`);
      continue;
    }
    if (!phrase || !targetChar || !answer) {
      errors.push(`第 ${lineNo} 列：詞語、目標字與答案不可空白`);
      continue;
    }
    if (choices.length < 2 || !choices.includes(answer)) {
      errors.push(`第 ${lineNo} 列：選項至少需 2 個且包含正解`);
      continue;
    }

    questions.push({
      id,
      type,
      category: VALID_CATEGORIES.has(rawCat) ? rawCat : '校本自訂',
      difficulty: difficulty === 1 || difficulty === 3 ? difficulty : 2,
      phrase,
      targetChar,
      answer,
      choices: Array.from(new Set(choices)),
      explanation: explanation || '校本自訂練習題',
      strokeTip: strokeTip || undefined,
      source,
    });
  }

  return { questions, errors };
}
