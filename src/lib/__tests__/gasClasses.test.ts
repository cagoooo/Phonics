import { beforeEach, describe, expect, it } from 'vitest';
import { createGas, studentHash, teacherHash } from './gasHarness';

type Gas = ReturnType<typeof createGas>;
let gas: Gas;

const HOME_PIN = teacherHash('home-secret');

beforeEach(() => {
  gas = createGas();
  gas.props.TEACHER_PIN_HASH = HOME_PIN;
});

function createClass(name: string, pin: string): string {
  const res = gas.post('createClass', { className: name, teacherPinHash: teacherHash(pin) });
  expect(res.ok, res.error).toBe(true);
  return res.data.classId;
}

const auth = (classId: string | undefined, classNo: string, seatNo: string, pin: string, nickname = '小隊員甲乙') =>
  gas.post('studentAuth', { classId, classNo, seatNo, nickname, pinHash: studentHash(pin) });

const record = (id: string, total = 10) => ({
  recordId: id, timestamp: new Date().toISOString(), mode: 'quick',
  soundCorrect: total, soundTotal: total, shapeCorrect: 0, shapeTotal: 0,
  score: 100, durationSec: 60, speedQpm: 20, wrongIds: [],
});

const sync = (classId: string | undefined, classNo: string, seatNo: string, pin: string, records: unknown[], wrongBook: unknown[] = []) =>
  gas.post('syncStudentData', { classId, classNo, seatNo, pinHash: studentHash(pin), records, wrongBook });

describe('建立班級', () => {
  it('產生字母開頭、不含易混淆字元的 8 碼代碼，且每次不同', () => {
    const ids = Array.from({ length: 30 }, (_, i) => createClass(`班${i}`, 'pass123'));
    for (const id of ids) expect(id).toMatch(/^[a-hjkmnp-z][a-hjkmnp-z2-9]{7}$/);
    expect(new Set(ids).size).toBe(30);
  });

  it('只公開班級名稱，不洩漏密碼雜湊', () => {
    const id = createClass('小小語文隊', 'pass123');
    expect(gas.post('getClassInfo', { classId: id }).data).toEqual({ classId: id, className: '小小語文隊' });
    expect(gas.post('getClassInfo', { classId: 'smes' }).data).toEqual({ classId: 'smes', className: '石門國小' });
    expect(gas.post('getClassInfo', { classId: 'zzzzzzzz' }).error).toBe('CLASS_NOT_FOUND');
  });

  it('擋掉空白名稱、錯誤的密碼格式與過量建立', () => {
    expect(gas.post('createClass', { className: ' ', teacherPinHash: teacherHash('x') }).error).toBe('INVALID_CLASS_NAME');
    expect(gas.post('createClass', { className: 'A', teacherPinHash: 'plain' }).error).toBe('INVALID_TEACHER_PIN');
    gas.cache.createClassCount = '300';
    expect(gas.post('createClass', { className: 'A', teacherPinHash: teacherHash('x') }).error).toBe('TOO_MANY_ATTEMPTS');
  });

  it('試算表把 enabled 改成 FALSE 就停用', () => {
    const id = createClass('甲隊', 'pass123');
    gas.sheets['班級清單'].rows[1][4] = false;
    expect(gas.post('getClassInfo', { classId: id }).error).toBe('CLASS_NOT_FOUND');
    expect(auth(id, '501', '08', '1234').error).toBe('CLASS_NOT_FOUND');
  });
});

describe('不同班級的同班級座號互不干擾', () => {
  it('兩校的 501 班 8 號用同一組通關碼，也各自獨立', () => {
    const a = createClass('甲隊', 'teacherA');
    const b = createClass('乙隊', 'teacherB');
    expect(auth(a, '501', '8', '1234').data.isNew).toBe(true);
    expect(sync(a, '501', '8', '1234', [record('r1')]).ok).toBe(true);

    const other = auth(b, '501', '08', '1234');
    expect(other.data).toMatchObject({ isNew: true, records: [] });

    expect(auth(a, '501', '08', '1234').data.records).toHaveLength(1);
    expect(auth(a, '501', '08', '9999').error).toBe('INVALID_PIN');
  });

  it('不採信前端送來的 studentId', () => {
    const a = createClass('甲隊', 'teacherA');
    const b = createClass('乙隊', 'teacherB');
    auth(a, '501', '08', '1234');
    sync(a, '501', '08', '1234', [record('r1')]);
    auth(b, '501', '09', '1234');
    const res = gas.post('studentAuth', {
      classId: b, studentId: `${a}-501-08`, classNo: '501', seatNo: '09', pinHash: studentHash('1234'),
    });
    expect(res.data.records).toEqual([]);
  });

  it('班級座號必須是數字', () => {
    const a = createClass('甲隊', 'teacherA');
    expect(auth(a, '501-08', '1', '1234').error).toBe('INVALID_SEAT');
    expect(auth(a, '501', 'x', '1234').error).toBe('INVALID_SEAT');
  });
});

describe('石門既有學生照舊', () => {
  it('沒有連結時，既有帳號可登入與同步，新帳號必須用連結', () => {
    expect(auth('smes', '501', '08', '1234').data.isNew).toBe(true);
    expect(gas.sheets['學生名冊'].rows[1][0]).toBe('501-08');

    // 舊版前端：只送 studentId、不送 classId
    const legacy = { studentId: '501-08', classNo: '501', seatNo: '08', pinHash: studentHash('1234') };
    expect(gas.post('studentAuth', legacy).data.isNew).toBe(false);
    expect(gas.post('syncStudentData', { ...legacy, records: [record('r1')], wrongBook: [] }).ok).toBe(true);
    expect(auth('', '501', '08', '1234').data.records).toHaveLength(1);

    expect(auth('', '602', '01', '1234').error).toBe('CLASS_LINK_REQUIRED');
    expect(auth(undefined, '602', '01', '1234').error).toBe('CLASS_LINK_REQUIRED');
    expect(gas.sheets['學生名冊'].rows).toHaveLength(2);
  });
});

describe('老師與榮譽牆只看得到自己的班', () => {
  let a: string;
  let b: string;
  beforeEach(() => {
    a = createClass('甲隊', 'teacherA');
    b = createClass('乙隊', 'teacherB');
    auth(a, '501', '08', '1234', '甲隊小飛俠們');
    sync(a, '501', '08', '1234', [record('ra', 30)], [{ questionId: 'QA', wrongCount: 2 }]);
    auth(b, '501', '08', '1234', '乙隊小飛俠們');
    sync(b, '501', '08', '1234', [record('rb', 40)], [{ questionId: 'QB', wrongCount: 5 }]);
    auth('smes', '501', '08', '1234', '石門小飛俠們');
    sync('smes', '501', '08', '1234', [record('rh', 50)], [{ questionId: 'QH', wrongCount: 9 }]);
  });

  it.each([
    ['甲隊', () => a, teacherHash('teacherA'), '甲隊小飛俠們', 'QA'],
    ['乙隊', () => b, teacherHash('teacherB'), '乙隊小飛俠們', 'QB'],
    ['石門國小', () => 'smes', HOME_PIN, '石門小飛俠們', 'QH'],
    ['石門國小', () => '', HOME_PIN, '石門小飛俠們', 'QH'],
  ])('%s', (className, id, hash, nickname, wrongId) => {
    const dash = gas.post('teacherDashboard', { classId: id(), teacherPinHash: hash }).data;
    expect(dash.className).toBe(className);
    expect(dash.students.map((s: { nickname: string }) => s.nickname)).toEqual([nickname]);
    expect(dash.topWrongWords.map((w: { questionId: string }) => w.questionId)).toEqual([wrongId]);

    const wall = gas.post('getWeeklyLeaderboard', { classId: id() }).data.entries;
    expect(wall.map((e: { nickname: string }) => e.nickname)).toEqual([nickname]);
  });

  it('最近上線時間在學生登入或交卷時更新，老師重設通關碼不算', () => {
    const row = gas.sheets['學生名冊'].rows.find((r) => String(r[3]) === '甲隊小飛俠們')!;
    const teacher = { classId: a, teacherPinHash: teacherHash('teacherA') };
    const lastActive = (): string => gas.post('teacherDashboard', teacher).data.students[0].lastActiveAt;
    const old = '2026-01-01T00:00:00.000Z';

    row[6] = old;
    const reset = { ...teacher, classNo: '501', seatNo: '08', newPinHash: studentHash('5678') };
    expect(gas.post('teacherResetStudentPin', reset).ok).toBe(true);
    expect(lastActive()).toBe(old);

    expect(auth(a, '501', '08', '5678').ok).toBe(true);
    expect(Date.parse(lastActive())).toBeGreaterThan(Date.parse(old));

    row[6] = old;
    expect(sync(a, '501', '08', '5678', []).ok).toBe(true);
    expect(Date.parse(lastActive())).toBeGreaterThan(Date.parse(old));
  });

  it('密碼不能跨班使用', () => {
    const tryLogin = (classId: string, hash: string) =>
      gas.post('teacherDashboard', { classId, teacherPinHash: hash }).error;
    expect(tryLogin(b, teacherHash('teacherA'))).toBe('INVALID_TEACHER_PIN');
    expect(tryLogin(a, HOME_PIN)).toBe('INVALID_TEACHER_PIN');
    expect(tryLogin('smes', teacherHash('teacherA'))).toBe('INVALID_TEACHER_PIN');
  });

  it('連錯 10 次會暫時鎖住該班，不影響別班', () => {
    for (let i = 0; i < 10; i++) {
      expect(gas.post('teacherDashboard', { classId: a, teacherPinHash: 'bad' }).error).toBe('INVALID_TEACHER_PIN');
    }
    expect(gas.post('teacherDashboard', { classId: a, teacherPinHash: teacherHash('teacherA') }).error).toBe('TOO_MANY_ATTEMPTS');
    expect(gas.post('teacherDashboard', { classId: b, teacherPinHash: teacherHash('teacherB') }).ok).toBe(true);
  });

  it('試算表選單可以重設忘記的老師密碼，並解除鎖定', () => {
    const login = (pin: string) => gas.post('teacherDashboard', { classId: a, teacherPinHash: teacherHash(pin) });
    for (let i = 0; i < 10; i++) login('forgotten');

    gas.ui.answers = [a.toUpperCase(), '123'];
    gas.runMenu('promptResetClassPin');
    expect(gas.ui.alerts.pop()).toContain('至少需要 6 個字元');

    gas.ui.answers = [a, 'newpass1'];
    gas.runMenu('promptResetClassPin');
    expect(login('newpass1').ok).toBe(true);
    expect(login('teacherA').error).toBe('INVALID_TEACHER_PIN');
  });

  it('只有石門管理密碼能寫入共用題庫', () => {
    const question = { phrase: '測試', targetChar: '測', answer: 'ㄘㄜˋ', choices: ['a', 'b'] };
    expect(gas.post('teacherAddQuestion', { classId: a, teacherPinHash: teacherHash('teacherA'), question }).error).toBe('INVALID_TEACHER_PIN');
    expect(gas.post('teacherAddQuestion', { teacherPinHash: HOME_PIN, question }).ok).toBe(true);
  });
});

describe('學生通關碼連錯會暫時鎖住', () => {
  let a: string;
  beforeEach(() => {
    a = createClass('甲隊', 'teacherA');
    auth(a, '501', '08', '1234');
    auth(a, '501', '09', '1234');
  });

  it('錯 5 組不同的通關碼後，連正確的也先擋下，不影響其他同學', () => {
    for (const pin of ['0001', '0002', '0003', '0004', '0005']) {
      expect(auth(a, '501', '08', pin).error).toBe('INVALID_PIN');
    }
    expect(auth(a, '501', '08', '1234').error).toBe('TOO_MANY_ATTEMPTS');
    expect(sync(a, '501', '08', '1234', []).error).toBe('TOO_MANY_ATTEMPTS');
    expect(auth(a, '501', '09', '1234').ok).toBe(true);
  });

  it('從同步功能猜通關碼也一樣會鎖住', () => {
    for (const pin of ['0001', '0002', '0003', '0004', '0005']) {
      expect(sync(a, '501', '08', pin, []).error).toBe('INVALID_PIN');
    }
    expect(auth(a, '501', '08', '1234').error).toBe('TOO_MANY_ATTEMPTS');
  });

  it('舊平板一直送同一組舊通關碼只算錯一次，不會把學生自己鎖住', () => {
    for (let i = 0; i < 20; i++) expect(sync(a, '501', '08', '0001', []).error).toBe('INVALID_PIN');
    expect(auth(a, '501', '08', '1234').ok).toBe(true);
  });

  it('登入成功後重新計算錯誤次數', () => {
    for (const round of ['1', '2']) {
      for (const n of ['1', '2', '3', '4']) auth(a, '501', '08', `00${round}${n}`);
      expect(auth(a, '501', '08', '1234').ok).toBe(true);
    }
  });
});

describe('老師重設學生通關碼', () => {
  let a: string;
  let b: string;
  const reset = (classId: string, teacher: string, classNo: string, seatNo: string, pin: string) =>
    gas.post('teacherResetStudentPin', {
      classId, teacherPinHash: teacher, classNo, seatNo, newPinHash: studentHash(pin),
    });

  beforeEach(() => {
    a = createClass('甲隊', 'teacherA');
    b = createClass('乙隊', 'teacherB');
    for (const id of [a, b, 'smes']) {
      auth(id, '501', '08', '1234');
      sync(id, '501', '08', '1234', [record(`r-${id}`)], [{ questionId: 'Q1', wrongCount: 2 }]);
    }
  });

  it('新通關碼可登入、舊的失效，只改通關碼那一格', () => {
    const before = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(gas.sheets).map(([k, v]) => [k, v.rows]))));
    expect(reset(a, teacherHash('teacherA'), '501', '8', '5678').ok).toBe(true);

    const row = before['學生名冊'].findIndex((r: unknown[]) => r[0] === `${a}-501-08`);
    before['學生名冊'][row][4] = studentHash('5678');
    expect(Object.fromEntries(Object.entries(gas.sheets).map(([k, v]) => [k, v.rows]))).toEqual(before);

    expect(auth(a, '501', '08', '1234').error).toBe('INVALID_PIN');
    const login = auth(a, '501', '08', '5678');
    expect(login.data.isNew).toBe(false);
    expect(login.data.records).toHaveLength(1);
    expect(login.data.wrongBook).toHaveLength(1);
  });

  it('重設後馬上解除鎖定', () => {
    for (let i = 1; i <= 5; i++) auth(a, '501', '08', `000${i}`);
    reset(a, teacherHash('teacherA'), '501', '08', '5678');
    expect(auth(a, '501', '08', '5678').ok).toBe(true);
  });

  it('只能重設自己班的學生，別班同班級座號不受影響', () => {
    expect(reset(b, teacherHash('teacherA'), '501', '08', '5678').error).toBe('INVALID_TEACHER_PIN');
    expect(reset('smes', teacherHash('teacherA'), '501', '08', '5678').error).toBe('INVALID_TEACHER_PIN');

    expect(reset(a, teacherHash('teacherA'), '501', '08', '5678').ok).toBe(true);
    expect(auth(b, '501', '08', '1234').ok).toBe(true);
    expect(auth('smes', '501', '08', '1234').ok).toBe(true);
  });

  it('石門老師用原本的管理密碼也能重設', () => {
    expect(reset('smes', HOME_PIN, '501', '08', '5678').ok).toBe(true);
    expect(auth('', '501', '08', '5678').ok).toBe(true);
    expect(auth(a, '501', '08', '1234').ok).toBe(true);
  });

  it('找不到學生或通關碼格式不對時不寫入', () => {
    const teacher = teacherHash('teacherA');
    expect(reset(a, teacher, '501', '30', '5678').error).toBe('STUDENT_NOT_FOUND');
    expect(gas.post('teacherResetStudentPin', {
      classId: a, teacherPinHash: teacher, classNo: '501', seatNo: '08', newPinHash: '5678',
    }).error).toBe('INVALID_NEW_PIN');
    expect(auth(a, '501', '08', '1234').ok).toBe(true);
  });
});

describe('全班同時使用時不塞車', () => {
  let a: string;
  const wrong = (questionId: string, wrongCount = 1) => ({
    questionId, wrongCount, consecutiveCorrect: 0, nextReviewAt: '2026-12-28T00:00:00.000Z',
    lastWrongAt: '2026-12-27T00:00:00.000Z', status: 'active',
  });
  const queued = (fn: () => void) => gas.opsDuring(fn).filter((o) => o.locked);
  const column = (sheet: string, col: number) => gas.sheets[sheet].rows.slice(1).map((r) => r[col]);

  beforeEach(() => {
    a = createClass('甲隊', 'teacherA');
    auth(a, '501', '08', '1234');
    sync(a, '501', '08', '1234', [record('r1')], [wrong('Q1'), wrong('Q2')]);
  });

  it('既有學生登入不用排隊，就算有人佔著也能登入', () => {
    gas.queue.busy = true;
    const login = auth(a, '501', '08', '1234');
    expect(login.data.records).toHaveLength(1);
    expect(login.data.wrongBook).toHaveLength(2);
  });

  it('同步時沒有新資料就不用排隊，也不重寫沒變的錯題', () => {
    gas.queue.busy = true;
    const ops = gas.opsDuring(() => {
      expect(sync(a, '501', '08', '1234', [record('r1')], [wrong('Q1'), wrong('Q2')]).ok).toBe(true);
    });
    expect(ops.filter((o) => o.op === 'write').map((o) => o.sheet)).toEqual(['學生名冊']);
  });

  it('既有錯題只更新有變的那一筆', () => {
    sync(a, '501', '08', '1234', [], [wrong('Q1'), wrong('Q2', 5)]);
    expect(column('錯題追蹤', 2)).toEqual([1, 5]);
    expect(gas.opsDuring(() => sync(a, '501', '08', '1234', [], [wrong('Q1', 3), wrong('Q2', 5)]))
      .filter((o) => o.op === 'write' && o.sheet === '錯題追蹤')).toHaveLength(1);
    expect(column('錯題追蹤', 2)).toEqual([3, 5]);
  });

  it('寫入新成績時，排隊區內只補讀新增的列，不查名冊也不更新上線時間', () => {
    const ops = queued(() => sync(a, '501', '08', '1234', [record('r1'), record('r2')], [wrong('Q3')]));
    expect(ops.filter((o) => o.op === 'write').map((o) => o.sheet)).toEqual(['練習紀錄', '錯題追蹤']);
    expect(ops.map((o) => o.sheet)).not.toContain('學生名冊');
  });

  it('排隊期間別的同學先寫入，兩人的成績都要在', () => {
    auth(a, '501', '09', '1234');
    gas.queue.whileWaiting = () => sync(a, '501', '09', '1234', [record('other')], [wrong('Q9')]);
    expect(sync(a, '501', '08', '1234', [record('mine')], [wrong('Q8')]).ok).toBe(true);
    expect(column('練習紀錄', 0)).toEqual(['r1', 'other', 'mine']);
    expect(column('錯題追蹤', 1)).toEqual(['Q1', 'Q2', 'Q9', 'Q8']);
  });

  it('就算排到後讀到的最後一列是舊的，也不會蓋掉別人的成績', () => {
    auth(a, '501', '09', '1234');
    gas.queue.staleReads = true;
    gas.queue.whileWaiting = () => sync(a, '501', '09', '1234', [record('other')], [wrong('Q9')]);
    sync(a, '501', '08', '1234', [record('m1'), record('m2')], [wrong('Q7'), wrong('Q8')]);
    expect(column('練習紀錄', 0)).toEqual(['r1', 'other', 'm1', 'm2']);
    expect(column('錯題追蹤', 1)).toEqual(['Q1', 'Q2', 'Q9', 'Q7', 'Q8']);
  });

  it('試算表原本的 1000 列用完了，還是寫得進去', () => {
    const rows = gas.sheets['練習紀錄'].rows;
    while (rows.length < 1000) rows.push([`old${rows.length}`, '', 'x-501-01', 'quick', 0, 0, 0, 0, 0, 0, 0, '[]']);
    expect(sync(a, '501', '08', '1234', [record('m1'), record('m2'), record('m3')], []).ok).toBe(true);
    expect(column('練習紀錄', 0).slice(-3)).toEqual(['m1', 'm2', 'm3']);
  });

  it('同一位學生的兩台裝置同時送出，不會重複寫入', () => {
    const send = (count: number) => sync(a, '501', '08', '1234', [record('r2')], [wrong('Q3', count)]);
    gas.queue.whileWaiting = () => send(1);
    send(4);
    expect(column('練習紀錄', 0)).toEqual(['r1', 'r2']);
    expect(column('錯題追蹤', 1)).toEqual(['Q1', 'Q2', 'Q3']);
    expect(column('錯題追蹤', 2)).toEqual([1, 1, 4]);
  });

  it('同一位新學生連按兩次加入，只會建立一筆，通關碼不同的那次要被擋下', () => {
    gas.queue.whileWaiting = () => auth(a, '501', '10', '1234');
    expect(auth(a, '501', '10', '1234').data.isNew).toBe(false);

    gas.queue.whileWaiting = () => auth(a, '501', '11', '1234');
    expect(auth(a, '501', '11', '9999').error).toBe('INVALID_PIN');
    expect(column('學生名冊', 0)).toEqual([`${a}-501-08`, `${a}-501-10`, `${a}-501-11`]);
  });

  it('排太久就回報忙線，而且什麼都沒寫入', () => {
    gas.queue.busy = true;
    const before = JSON.stringify(Object.values(gas.sheets).map((s) => s.rows));
    expect(auth(a, '501', '20', '1234').error).toBe('BUSY');
    expect(sync(a, '501', '08', '1234', [record('r2')], [wrong('Q1', 9)]).error).toBe('BUSY');
    expect(gas.post('createClass', { className: '乙隊', teacherPinHash: teacherHash('x') }).error).toBe('BUSY');
    expect(JSON.stringify(Object.values(gas.sheets).map((s) => s.rows))).toBe(before);
  });
});

describe('試算表公式注入', () => {
  it('使用者輸入的文字一律存成純文字', () => {
    const evil = '=IMPORTXML("https://evil.test")';
    const a = createClass(evil.slice(0, 20), 'teacherA');
    auth(a, '501', '08', '1234', evil);
    sync(a, '501', '08', '1234', [{ ...record('=1+1'), mode: evil }], [{ questionId: evil, nextReviewAt: evil }]);
    auth(a, '0', '01', '1234', evil);
    expect(JSON.stringify(Object.values(gas.sheets).map((s) => s.rows))).not.toContain('#FORMULA');
  });
});
