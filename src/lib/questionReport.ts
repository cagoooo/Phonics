import { BUSY_HINT } from './gasClient';

export type ReportReason = 'sound' | 'shape' | 'unclear' | 'other';

/** 要和 gas/Code.gs 的 REPORT_REASONS 一致 */
export const REPORT_REASONS: ReadonlyArray<{ key: ReportReason; label: string }> = [
  { key: 'sound', label: '讀音錯' },
  { key: 'shape', label: '字形錯' },
  { key: 'unclear', label: '說明看不懂' },
  { key: 'other', label: '其他' },
];

export function reportErrorText(message: string): string {
  if (message === 'TOO_MANY_ATTEMPTS') return '這個小時收到的回報已經滿了，請晚一點再送';
  if (message === 'UNKNOWN_ACTION') return '回報功能還在準備中，請晚一點再試';
  if (message === 'BUSY') return BUSY_HINT;
  return '沒有送出去，請確認網路後再按一次';
}
