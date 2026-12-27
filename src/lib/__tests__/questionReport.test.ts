import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reportQuestion } from '../gasClient';
import { REPORT_REASONS, reportErrorText } from '../questionReport';
import { createGas } from './gasHarness';

const REPORT = { questionId: 'S011', phrase: '湖泊如鏡', answer: 'ㄅㄛˊ', reason: 'sound', note: '課本寫的不一樣', appVersion: '1.8.0' };
type Gas = ReturnType<typeof createGas>;
const rows = (gas: Gas) => gas.sheets['題目回報']?.rows ?? [];

describe('後端：接收題目回報', () => {
  it('存進「題目回報」分頁，一筆一列，狀態是待處理', () => {
    const gas = createGas();
    expect(gas.post('reportQuestion', REPORT)).toMatchObject({ ok: true, data: { saved: true } });
    expect(rows(gas)[0]).toEqual(['回報時間', '題目編號', '詞語', '網站上的答案', '原因', '補充說明', '網站版本', '處理狀態']);
    expect(rows(gas)[1][0]).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d$/);
    expect(rows(gas)[1].slice(1)).toEqual(['S011', '湖泊如鏡', 'ㄅㄛˊ', '讀音錯', '課本寫的不一樣', 'v1.8.0', '待處理']);
  });

  it('只收題目相關的欄位，前端就算多送學生資料也不會存', () => {
    const gas = createGas();
    gas.post('reportQuestion', { ...REPORT, studentId: '501-08', nickname: '測試員', classId: 'smes' });
    expect(rows(gas)).toHaveLength(2);
    expect(JSON.stringify(rows(gas))).not.toMatch(/501-08|測試員|smes/);
  });

  it('題號或原因亂填就不收，也不會多建分頁', () => {
    const gas = createGas();
    for (const bad of [{ questionId: '' }, { questionId: 'S011; DROP' }, { questionId: 'x'.repeat(31) }, { reason: 'spam' }, { reason: 'constructor' }]) {
      expect(gas.post('reportQuestion', { ...REPORT, ...bad }).error).toBe('INVALID_REPORT');
    }
    expect(gas.sheets['題目回報']).toBeUndefined();
  });

  it('補充說明太長會截短，開頭是等號也不會變成公式', () => {
    const gas = createGas();
    gas.post('reportQuestion', { ...REPORT, note: '=HYPERLINK("http://x","y")' });
    gas.post('reportQuestion', { ...REPORT, note: '很'.repeat(500) });
    expect(rows(gas)[1][5]).toBe('=HYPERLINK("http://x","y")');
    expect(String(rows(gas)[2][5])).toHaveLength(100);
  });

  it('一小時超過 60 筆就先擋下，不會洗版', () => {
    const gas = createGas();
    for (let i = 0; i < 60; i++) expect(gas.post('reportQuestion', REPORT).ok).toBe(true);
    expect(gas.post('reportQuestion', REPORT).error).toBe('TOO_MANY_ATTEMPTS');
    expect(rows(gas)).toHaveLength(61);
  });

  it('忙線時回報 BUSY，什麼都不寫入', () => {
    const gas = createGas();
    gas.queue.busy = true;
    expect(gas.post('reportQuestion', REPORT).error).toBe('BUSY');
    expect(gas.sheets['題目回報']).toBeUndefined();
  });
});

describe('網站：送出題目回報', () => {
  let gas: Gas;
  beforeEach(() => {
    gas = createGas();
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'phonics_gas_url_v1' ? 'https://gas.test/exec' : null), setItem: () => {}, removeItem: () => {} });
    vi.stubGlobal('__APP_VERSION__', '1.8.0');
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      const { action, payload } = JSON.parse(init.body);
      return new Response(JSON.stringify(gas.post(action, payload)));
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('網站上的每一種原因，後端都收得下來', async () => {
    for (const { key } of REPORT_REASONS) {
      await reportQuestion({ questionId: 'F001', phrase: '再接再（　）', answer: '厲', reason: key, note: '' });
    }
    expect(rows(gas).slice(1).map((r) => r[4])).toEqual(REPORT_REASONS.map((r) => r.label));
    expect(rows(gas)[1][6]).toBe('v1.8.0');
  });

  it('送不出去時，說明看得懂的原因', () => {
    expect(reportErrorText('TOO_MANY_ATTEMPTS')).toContain('晚一點');
    expect(reportErrorText('UNKNOWN_ACTION')).toContain('準備中');
    expect(reportErrorText('BUSY')).toContain('比較多');
    expect(reportErrorText('Failed to fetch')).toContain('網路');
  });
});
