import type { QuestionCategory, QuestionType } from '../types';

export interface TeacherTaskPreset {
  category: QuestionCategory | 'all';
  type: QuestionType | 'mixed';
  count: number;
  title?: string;
  classId?: string;
}

const VALID_CATEGORIES = new Set<string>([
  'all',
  '破音多音字',
  '日常易誤讀',
  '聲調與鼻音',
  '形近字辨析',
  '成語易錯字',
  '歷屆高頻題',
  '校本自訂',
]);

export function buildTaskShareUrl(baseUrl: string, task: TeacherTaskPreset): string {
  const url = new URL(baseUrl);
  url.search = '';
  url.searchParams.set('task', '1');
  url.searchParams.set('category', task.category);
  url.searchParams.set('type', task.type);
  url.searchParams.set('count', String(Math.max(5, Math.min(100, Math.round(task.count)))));
  if (task.title?.trim()) {
    url.searchParams.set('title', task.title.trim().slice(0, 30));
  }
  if (task.classId) {
    url.searchParams.set('class', task.classId);
  }
  return url.toString();
}

export function parseTaskFromSearch(search: string): TeacherTaskPreset | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  if (params.get('task') !== '1') return null;

  const rawCat = params.get('category') || 'all';
  const category = (VALID_CATEGORIES.has(rawCat) ? rawCat : 'all') as QuestionCategory | 'all';

  const rawType = params.get('type') || 'mixed';
  const type = (rawType === 'sound' || rawType === 'shape' ? rawType : 'mixed') as
    | QuestionType
    | 'mixed';

  const rawCount = Number(params.get('count') || '20');
  const count = Number.isFinite(rawCount) ? Math.max(5, Math.min(100, Math.round(rawCount))) : 20;
  const title = params.get('title')?.trim() || undefined;

  return { category, type, count, title };
}
