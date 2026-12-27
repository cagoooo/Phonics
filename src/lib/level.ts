import type { GradeLevel, LevelScope } from '../types';

export const LEVEL_OPTIONS: Array<{
  value: LevelScope;
  label: string;
  shortLabel: string;
  icon: string;
  paperTitle: string;
  paperAnswerTitle: string;
  description: string;
}> = [
  {
    value: 'elementary',
    label: '國小組',
    shortLabel: '國小',
    icon: '🏫',
    paperTitle: '國小高年級國語字音字形正式模擬卷（200 題）',
    paperAnswerTitle: '國小高年級國語字音字形模擬卷【教師紅字解答】',
    description: '高年級全國語文競賽審訂題庫（字音＋字形完整覆蓋）',
  },
  {
    value: 'junior',
    label: '國中組',
    shortLabel: '國中',
    icon: '🎓',
    paperTitle: '國中組國語字音字形正式模擬卷（200 題）',
    paperAnswerTitle: '國中組國語字音字形模擬卷【教師紅字解答】',
    description: '國中語文競賽進階題庫：古文異讀・進階成語・魔鬼字形專攻',
  },
  {
    value: 'all',
    label: '跨組挑戰',
    shortLabel: '跨組',
    icon: '🔥',
    paperTitle: '國語字音字形跨組挑戰模擬卷（200 題）',
    paperAnswerTitle: '國語字音字形跨組挑戰模擬卷【教師紅字解答】',
    description: '國小＋國中全題庫混合抽題，適合全國賽衝刺選手',
  },
];

export function levelOf(item: { level?: GradeLevel }): GradeLevel {
  return item.level === 'junior' ? 'junior' : 'elementary';
}

export function matchesLevelScope(item: { level?: GradeLevel }, scope: LevelScope): boolean {
  return scope === 'all' || levelOf(item) === scope;
}

export function filterByLevelScope<T extends { level?: GradeLevel }>(
  items: T[],
  scope: LevelScope,
): T[] {
  if (scope === 'all') return items;
  return items.filter((item) => levelOf(item) === scope);
}

export function isLevelScope(raw: string | null | undefined): raw is LevelScope {
  return raw === 'elementary' || raw === 'junior' || raw === 'all';
}

export function parseLevelFromSearch(search: string): LevelScope | null {
  if (!search) return null;
  const raw = new URLSearchParams(search).get('level')?.trim().toLowerCase();
  return isLevelScope(raw) ? raw : null;
}

export function getLevelMeta(scope: LevelScope) {
  return LEVEL_OPTIONS.find((opt) => opt.value === scope) ?? LEVEL_OPTIONS[0];
}

export function buildLevelShareUrl(baseUrl: string, scope: LevelScope): string {
  const url = new URL(baseUrl);
  url.search = '';
  url.hash = '';
  if (scope !== 'elementary') {
    url.searchParams.set('level', scope);
  }
  return url.toString();
}
