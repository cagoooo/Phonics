import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

/** 以記憶體內的假試算表執行真正的 gas/Code.gs，直接驗證後端行為 */
const GAS_SOURCE = readFileSync(new URL('../../../gas/Code.gs', import.meta.url), 'utf8');

type Cell = unknown;

/** 模擬試算表的自動轉型：開頭單引號為純文字、= 開頭會變成公式、純數字會變成數值 */
function toCell(v: Cell): Cell {
  if (typeof v !== 'string') return v;
  if (v.startsWith("'")) return v.slice(1);
  if (/^[=+]/.test(v)) return `#FORMULA:${v}`;
  if (/^\d{1,15}$/.test(v)) return Number(v);
  return v;
}

class FakeSheet {
  rows: Cell[][] = [];
  getLastRow() {
    return this.rows.length;
  }
  appendRow(row: Cell[]) {
    this.rows.push(row.map(toCell));
  }
  setFrozenRows() {}
  getRange(r: number, c: number, nr = 1, nc = 1) {
    const range = {
      getValues: () =>
        Array.from({ length: nr }, (_, i) =>
          Array.from({ length: nc }, (_, j) => this.rows[r - 1 + i]?.[c - 1 + j] ?? ''),
        ),
      setValues: (vals: Cell[][]) => {
        vals.forEach((row, i) => {
          const target = (this.rows[r - 1 + i] ??= []);
          row.forEach((v, j) => (target[c - 1 + j] = toCell(v)));
        });
        return range;
      },
      setValue: (v: Cell) => range.setValues([[v]]),
      setFontWeight: () => range,
      setBackground: () => range,
      setFontColor: () => range,
    };
    return range;
  }
}

export interface GasResponse {
  ok: boolean;
  error?: string;
  data?: any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export function createGas() {
  const sheets: Record<string, FakeSheet> = {};
  const props: Record<string, string> = {};
  const cache: Record<string, string> = {};
  /** 試算表選單對話框：answers 依序作為使用者輸入，alerts 收集跳出的訊息 */
  const ui = { answers: [] as string[], alerts: [] as string[] };
  const ss = {
    getSpreadsheetTimeZone: () => 'Asia/Taipei',
    setSpreadsheetTimeZone: () => undefined,
    getSheetByName: (n: string) => sheets[n] ?? null,
    insertSheet: (n: string) => (sheets[n] = new FakeSheet()),
  };
  const ctx = vm.createContext({
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      getUi: () => ({
        Button: { OK: 'ok' },
        ButtonSet: { OK_CANCEL: 'ok_cancel' },
        prompt: () => {
          const text = ui.answers.shift();
          return { getSelectedButton: () => (text === undefined ? 'cancel' : 'ok'), getResponseText: () => text };
        },
        alert: (msg: string) => void ui.alerts.push(msg),
      }),
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (s: string) => ({ setMimeType: () => s }),
    },
    LockService: { getScriptLock: () => ({ waitLock: () => undefined, releaseLock: () => undefined }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => props[k] ?? null,
        setProperty: (k: string, v: string) => (props[k] = v),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k: string) => cache[k] ?? null,
        put: (k: string, v: string) => (cache[k] = String(v)),
        remove: (k: string) => delete cache[k],
      }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (_alg: string, text: string) =>
        Array.from(new Int8Array(createHash('sha256').update(text, 'utf8').digest())),
      getUuid: () => randomUUID(),
    },
  });
  vm.runInContext(GAS_SOURCE, ctx);

  return {
    sheets,
    props,
    cache,
    ui,
    runMenu: (name: string) => (ctx as unknown as Record<string, () => void>)[name](),
    post(action: string, payload: Record<string, unknown> = {}): GasResponse {
      const doPost = (ctx as unknown as { doPost: (e: unknown) => string }).doPost;
      return JSON.parse(doPost({ postData: { contents: JSON.stringify({ action, payload }) } }));
    },
    publicNickname: (raw: unknown) =>
      (ctx as unknown as { publicNickname_: (r: unknown) => string }).publicNickname_(raw),
  };
}

export const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
export const teacherHash = (pin: string) => sha256(`smes-phonics-teacher-v1:${pin}`);
export const studentHash = (pin: string) => sha256(`smes-phonics-v1:${pin}`);
