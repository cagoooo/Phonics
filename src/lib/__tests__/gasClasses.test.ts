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
