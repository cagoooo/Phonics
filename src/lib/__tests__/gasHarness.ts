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

/** 模擬一次執行的狀態：是否正在排隊區內，以及做過哪些試算表操作 */
interface Execution {
  locked: boolean;
  ops: Array<{ sheet: string; op: 'read' | 'write'; locked: boolean }>;
}

class FakeSheet {
  rows: Cell[][] = [];
  /** 同一次執行讀過的內容會被快取，flush() 之後才看得到別人剛寫入的資料（以最壞情況模擬） */
  seen: Cell[][] | null = null;
  /** 試算表目前的格子列數，超出範圍讀寫會出錯，只有 appendRow 會自動加列 */
  maxRows = 1000;
  private name: string;
  private exec: Execution;
  constructor(name: string, exec: Execution) {
    this.name = name;
    this.exec = exec;
  }
  private read() {
    this.exec.ops.push({ sheet: this.name, op: 'read', locked: this.exec.locked });
    return (this.seen ??= this.rows.map((r) => [...r]));
  }
  private wrote() {
    this.exec.ops.push({ sheet: this.name, op: 'write', locked: this.exec.locked });
    this.seen = null;
  }
  getLastRow() {
    return this.read().length;
  }
  appendRow(row: Cell[]) {
    this.rows.push(row.map(toCell));
    this.maxRows = Math.max(this.maxRows, this.rows.length);
    this.wrote();
  }
  getMaxRows() {
    return this.maxRows;
  }
  insertRowsAfter(_after: number, howMany: number) {
    this.maxRows += howMany;
  }
  setFrozenRows() {}
  getRange(r: number, c: number, nr = 1, nc = 1) {
    if (r + nr - 1 > this.maxRows) throw new Error('RANGE_OUT_OF_BOUNDS');
    const range = {
      getValues: () => {
        const rows = this.read();
        return Array.from({ length: nr }, (_, i) =>
          Array.from({ length: nc }, (_, j) => rows[r - 1 + i]?.[c - 1 + j] ?? ''),
        );
      },
      setValues: (vals: Cell[][]) => {
        vals.forEach((row, i) => {
          const target = (this.rows[r - 1 + i] ??= []);
          row.forEach((v, j) => (target[c - 1 + j] = toCell(v)));
        });
        this.wrote();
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
  const exec: Execution = { locked: false, ops: [] };
  /** busy：一直有人佔用，排不到；whileWaiting：排隊期間別人先完成的動作；staleReads：flush 後仍讀到舊資料 */
  const queue = { busy: false, whileWaiting: null as (() => void) | null, staleReads: false };
  const forget = () => Object.values(sheets).forEach((s) => (s.seen = null));
  const flush = () => {
    if (!queue.staleReads) forget();
  };
  const tryLock = () => {
    const others = queue.whileWaiting;
    queue.whileWaiting = null;
    others?.();
    exec.locked = !queue.busy;
    return exec.locked;
  };
  /** 試算表選單對話框：answers 依序作為使用者輸入，alerts 收集跳出的訊息 */
  const ui = { answers: [] as string[], alerts: [] as string[] };
  const ss = {
    getSpreadsheetTimeZone: () => 'Asia/Taipei',
    setSpreadsheetTimeZone: () => undefined,
    getSheetByName: (n: string) => sheets[n] ?? null,
    insertSheet: (n: string) => (sheets[n] = new FakeSheet(n, exec)),
  };
  const ctx = vm.createContext({
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      flush,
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
    LockService: {
      getScriptLock: () => ({
        tryLock,
        waitLock: () => {
          if (!tryLock()) throw new Error('Lock timeout');
        },
        releaseLock: () => (exec.locked = false),
      }),
    },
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
      /** 只支援後端用到的 yyyy-MM-dd HH:mm */
      formatDate: (d: Date, timeZone: string) =>
        new Date(d.getTime()).toLocaleString('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'short' }),
    },
  });
  vm.runInContext(GAS_SOURCE, ctx);

  return {
    sheets,
    props,
    cache,
    ui,
    queue,
    /** 執行 fn 期間的試算表操作 */
    opsDuring(fn: () => void) {
      exec.ops.length = 0;
      fn();
      return [...exec.ops];
    },
    runMenu: (name: string) => (ctx as unknown as Record<string, () => void>)[name](),
    post(action: string, payload: Record<string, unknown> = {}): GasResponse {
      const doPost = (ctx as unknown as { doPost: (e: unknown) => string }).doPost;
      // 每次請求都是獨立的執行，各自有自己的讀取快取
      const outer = Object.values(sheets).map((s) => [s, s.seen] as const);
      forget();
      const res = JSON.parse(doPost({ postData: { contents: JSON.stringify({ action, payload }) } }));
      forget();
      outer.forEach(([s, seen]) => (s.seen = seen));
      return res;
    },
    publicNickname: (raw: unknown) =>
      (ctx as unknown as { publicNickname_: (r: unknown) => string }).publicNickname_(raw),
  };
}

export const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
export const teacherHash = (pin: string) => sha256(`smes-phonics-teacher-v1:${pin}`);
export const studentHash = (pin: string) => sha256(`smes-phonics-v1:${pin}`);
