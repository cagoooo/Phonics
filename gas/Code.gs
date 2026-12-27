/**
 * 桃園市龍潭區石門國民小學 — 國小國語字音字形訓練平台 GAS 後端
 * 使用 clasp -u school 部署，綁定 Google 試算表。
 */

var GAS_VERSION = '1.6.0';

var SHEET_STUDENTS = '學生名冊';
var SHEET_RECORDS = '練習紀錄';
var SHEET_WRONGS = '錯題追蹤';
var SHEET_CUSTOM_BANK = '校本題庫';
var SHEET_TEST_LOGS = '測試紀錄';
var SHEET_CLASSES = '班級清單';
var SHEET_REPORTS = '題目回報';

// 石門國小使用的保留代碼：對應沒有前綴的既有學號（501-08）
var HOME_CLASS_ID = 'smes';
var HOME_CLASS_NAME = '石門國小';
var MAX_CLASSES_PER_HOUR = 300;
var MAX_TEACHER_PIN_FAILS = 10;
var MAX_STUDENT_PIN_FAILS = 5;
var MAX_REPORTS_PER_HOUR = 60;
// 要和 src/lib/questionReport.ts 的 REPORT_REASONS 一致
var REPORT_REASONS = { sound: '讀音錯', shape: '字形錯', unclear: '說明看不懂', other: '其他' };

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * 唯讀健康檢查（絕不回傳任何學生個資）
 */
function doGet() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var bankSheet = ss.getSheetByName(SHEET_CUSTOM_BANK);
    var count = bankSheet ? Math.max(0, bankSheet.getLastRow() - 1) : 0;
    return jsonOut_({
      ok: true,
      service: 'smes-phonics-gas',
      version: GAS_VERSION,
      customQuestionCount: count,
    });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

/**
 * 前端透過 fetch POST (Content-Type: text/plain;charset=utf-8) 呼叫
 */
function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var req = JSON.parse(raw);
    var action = String(req.action || '');
    var payload = req.payload || {};

    ensureSheetsReady_();

    if (action === 'ping') {
      return jsonOut_({
        ok: true,
        data: {
          version: GAS_VERSION,
          customQuestionCount: getEnabledCustomQuestions_().length,
        },
      });
    }
    if (action === 'getCustomQuestions') {
      return jsonOut_({
        ok: true,
        data: { questions: getEnabledCustomQuestions_() },
      });
    }
    if (action === 'getWeeklyLeaderboard') {
      return jsonOut_({
        ok: true,
        data: { entries: buildWeeklyLeaderboard_(resolveClass_(payload.classId)) },
      });
    }
    if (action === 'getClassInfo') {
      var info = resolveClass_(payload.classId);
      return jsonOut_({ ok: true, data: { classId: info.classId, className: info.className } });
    }
    if (action === 'createClass') {
      return jsonOut_({ ok: true, data: handleCreateClass_(payload) });
    }
    if (action === 'reportQuestion') {
      return jsonOut_({ ok: true, data: handleReportQuestion_(payload) });
    }
    if (action === 'studentAuth') {
      return jsonOut_({ ok: true, data: handleStudentAuth_(payload) });
    }
    if (action === 'syncStudentData') {
      return jsonOut_({ ok: true, data: handleSyncStudentData_(payload) });
    }
    if (action === 'teacherDashboard') {
      var cls = resolveClass_(payload.classId);
      verifyTeacherPin_(cls, payload.teacherPinHash);
      return jsonOut_({ ok: true, data: buildTeacherDashboard_(cls) });
    }
    if (action === 'teacherResetStudentPin') {
      var ownCls = resolveClass_(payload.classId);
      verifyTeacherPin_(ownCls, payload.teacherPinHash);
      return jsonOut_({ ok: true, data: handleResetStudentPin_(ownCls, payload) });
    }
    if (action === 'teacherAddQuestion') {
      // 校本題庫是全站共用的，只有石門管理密碼可以寫入
      verifyTeacherPin_(resolveClass_(HOME_CLASS_ID), payload.teacherPinHash);
      return jsonOut_({ ok: true, data: handleTeacherAddQuestion_(payload.question) });
    }

    return jsonOut_({ ok: false, error: 'UNKNOWN_ACTION' });
  } catch (err) {
    return jsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

/**
 * 需要排隊的動作放在 fn 裡，全站共用同一個隊伍，所以只放「不能同時做」的部分，其他先在外面做完。
 * 排不到就回報 BUSY（此時什麼都還沒寫入，前端會自動重試）。
 * 前後都要 flush：排到時才看得到別人剛寫入的資料，離開前要把自己的寫完。
 */
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) throw new Error('BUSY'); // 前端 15 秒就會放棄，要在那之前回報
  try {
    SpreadsheetApp.flush();
    var result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

/** 從第 fromRow 列讀到最後一列，逐列交給 visit(row, rowNum)，回傳下一個還沒讀的列號 */
function eachRow_(sh, fromRow, width, visit) {
  var lastRow = sh.getLastRow();
  if (lastRow < fromRow) return fromRow;
  sh.getRange(fromRow, 1, lastRow - fromRow + 1, width).getValues().forEach(function (row, i) {
    visit(row, fromRow + i);
  });
  return lastRow + 1;
}

/**
 * 在最後面加上多列，要在 withLock_ 裡使用。
 * 第一列用 appendRow，位置由 Google 決定；寫完再讀最後一列就一定是新的，其餘才整批寫，不會蓋到別人的列。
 */
function appendRows_(sh, rows) {
  if (rows.length === 0) return;
  sh.appendRow(rows[0]);
  var rest = rows.slice(1);
  if (rest.length === 0) return;
  var lastRow = sh.getLastRow();
  var missing = lastRow + rest.length - sh.getMaxRows();
  if (missing > 0) sh.insertRowsAfter(sh.getMaxRows(), missing);
  sh.getRange(lastRow + 1, 1, rest.length, rest[0].length).setValues(rest);
}

function sha256Hex_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes
    .map(function (b) {
      var v = (b + 256) % 256;
      return (v < 16 ? '0' : '') + v.toString(16);
    })
    .join('');
}

function verifyTeacherPin_(cls, providedHash) {
  var cache = CacheService.getScriptCache();
  var failKey = 'teacherPinFail:' + cls.classId;
  var fails = Number(cache.get(failKey)) || 0;
  if (fails >= MAX_TEACHER_PIN_FAILS) throw new Error('TOO_MANY_ATTEMPTS');

  var provided = String(providedHash || '');
  var stored = cls.pinHash;
  if (cls.classId === HOME_CLASS_ID) {
    stored = PropertiesService.getScriptProperties().getProperty('TEACHER_PIN_HASH');
    if (!stored) throw new Error('TEACHER_PIN_NOT_CONFIGURED');
  } else {
    provided = classPinHash_(cls.classId, provided);
  }
  if (!providedHash || provided !== String(stored)) {
    cache.put(failKey, String(fails + 1), 600);
    throw new Error('INVALID_TEACHER_PIN');
  }
  cache.remove(failKey);
}

function studentPinFailKey_(studentId) {
  return 'studentPinFail:' + studentId;
}

/**
 * 核對學生通關碼，10 分鐘內錯 5 組就暫時鎖住。登入與同步都要走這裡，否則可以改從另一邊猜。
 * 只計算「不同的」錯誤通關碼：老師重設後，舊平板會一直送同一組舊碼，不能因此把學生鎖住。
 */
function verifyStudentPin_(studentRow, providedHash) {
  var cache = CacheService.getScriptCache();
  var failKey = studentPinFailKey_(studentRow[0]);
  var readWrongHashes = function () {
    return JSON.parse(cache.get(failKey) || '[]');
  };
  var known = readWrongHashes();
  if (known.length >= MAX_STUDENT_PIN_FAILS) throw new Error('TOO_MANY_ATTEMPTS');

  if (String(studentRow[4]) === providedHash) {
    if (known.length > 0) cache.remove(failKey);
    return;
  }

  // 只有輸錯的人需要排隊，次數才不會因為同時送出而漏算
  withLock_(function () {
    var wrongHashes = readWrongHashes();
    var wrong = providedHash.slice(0, 64);
    if (wrongHashes.indexOf(wrong) >= 0) return;
    wrongHashes.push(wrong);
    cache.put(failKey, JSON.stringify(wrongHashes), 600);
  });
  throw new Error('INVALID_PIN');
}

/** 學生忘記通關碼時由老師重設：只改通關碼那一格，練習紀錄不動 */
function handleResetStudentPin_(cls, p) {
  var newPinHash = String(p.newPinHash || '');
  if (!/^[0-9a-f]{64}$/.test(newPinHash)) throw new Error('INVALID_NEW_PIN');
  var studentId = buildStudentId_(cls, String(p.classNo || '').trim(), String(p.seatNo || '').trim());

  return withLock_(function () {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_STUDENTS);
    var found = findStudentRow_(sh, studentId);
    if (!found) throw new Error('STUDENT_NOT_FOUND');
    sh.getRange(found.rowNum, 5).setValue(newPinHash);
    CacheService.getScriptCache().remove(studentPinFailKey_(studentId));
    return { reset: true };
  });
}

// ==================== 班級專屬連結 ====================

/** 各班加上自己的 classId 再雜湊，不同班用同一組密碼也不會存成同樣的值 */
function classPinHash_(classId, teacherPinHash) {
  return sha256Hex_(classId + ':' + teacherPinHash);
}

/**
 * 由班級代碼找出班級；沒有代碼視為石門國小，但 explicit = false（只能登入既有帳號）。
 * prefix 為學號前綴，用來區隔不同班級的同班級座號。
 */
function resolveClass_(rawClassId) {
  var classId = String(rawClassId || '').trim().toLowerCase();
  if (!classId || classId === HOME_CLASS_ID) {
    return { classId: HOME_CLASS_ID, className: HOME_CLASS_NAME, prefix: '', explicit: Boolean(classId) };
  }
  var found = findClassRow_(classId);
  if (!found || String(found.values[4]).toUpperCase() === 'FALSE') throw new Error('CLASS_NOT_FOUND');
  return {
    classId: classId,
    className: String(found.values[1]),
    pinHash: String(found.values[2]),
    prefix: classId + '-',
    explicit: true,
  };
}

function findClassRow_(classId) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_CLASSES);
  if (!sh || sh.getLastRow() < 2) return null;
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) === classId) return { rowNum: i + 2, values: rows[i] };
  }
  return null;
}

/** 學號是否屬於這一班（既有的石門學號沒有前綴，班級代碼一律小寫字母開頭） */
function isInClass_(cls, studentId) {
  return cls.prefix ? studentId.indexOf(cls.prefix) === 0 : !/^[a-z]/.test(studentId);
}

/** 一律由後端組出學號，不採信前端送來的 studentId */
function buildStudentId_(cls, classNo, seatNo) {
  if (!/^\d{1,4}$/.test(classNo) || !/^\d{1,2}$/.test(seatNo)) throw new Error('INVALID_SEAT');
  return cls.prefix + classNo + '-' + (seatNo.length < 2 ? '0' + seatNo : seatNo);
}

/** 使用者輸入的文字寫入試算表前，避免被當成公式執行 */
function safeRow_(row) {
  return row.map(function (v) {
    return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v;
  });
}

function generateClassId_() {
  var letters = 'abcdefghjkmnpqrstuvwxyz'; // 排除易混淆的 i l o
  var chars = letters + '23456789';
  var hex = Utilities.getUuid().slice(0, 8) + Utilities.getUuid().slice(0, 8);
  var id = '';
  for (var i = 0; i < 8; i++) {
    var set = i === 0 ? letters : chars;
    id += set.charAt(parseInt(hex.substr(i * 2, 2), 16) % set.length);
  }
  return id;
}

function handleCreateClass_(p) {
  var className = String(p.className || '').trim().slice(0, 20);
  var teacherPinHash = String(p.teacherPinHash || '');
  if (!className) throw new Error('INVALID_CLASS_NAME');
  if (!/^[0-9a-f]{64}$/.test(teacherPinHash)) throw new Error('INVALID_TEACHER_PIN');

  return withLock_(function () {
    var cache = CacheService.getScriptCache();
    var recent = Number(cache.get('createClassCount')) || 0;
    if (recent >= MAX_CLASSES_PER_HOUR) throw new Error('TOO_MANY_ATTEMPTS');
    cache.put('createClassCount', String(recent + 1), 3600);

    var classId = generateClassId_();
    while (findClassRow_(classId)) classId = generateClassId_();
    SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_CLASSES).appendRow(safeRow_([
      classId, className, classPinHash_(classId, teacherPinHash), new Date().toISOString(), 'TRUE',
    ]));
    return { classId: classId, className: className };
  });
}

function ensureSheetsReady_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss.getSpreadsheetTimeZone() !== 'Asia/Taipei') {
    ss.setSpreadsheetTimeZone('Asia/Taipei');
  }
  ensureSheetWithHeaders_(ss, SHEET_STUDENTS, [
    'studentId', 'classNo', 'seatNo', 'nickname', 'pinHash', 'createdAt', 'lastActiveAt',
  ]);
  ensureSheetWithHeaders_(ss, SHEET_RECORDS, [
    'recordId', 'timestamp', 'studentId', 'mode', 'soundCorrect', 'soundTotal',
    'shapeCorrect', 'shapeTotal', 'score', 'durationSec', 'speedQpm', 'wrongIdsJson',
  ]);
  ensureSheetWithHeaders_(ss, SHEET_WRONGS, [
    'studentId', 'questionId', 'wrongCount', 'consecutiveCorrect', 'nextReviewAt', 'lastWrongAt', 'status',
  ]);
  ensureSheetWithHeaders_(ss, SHEET_CUSTOM_BANK, [
    'id', 'type', 'category', 'difficulty', 'phrase', 'targetChar',
    'answer', 'choicesPipe', 'explanation', 'strokeTip', 'source', 'enabled',
  ]);
  ensureSheetWithHeaders_(ss, SHEET_TEST_LOGS, [
    'timestamp', 'studentId', 'action', 'summary',
  ]);
  ensureSheetWithHeaders_(ss, SHEET_CLASSES, [
    'classId', 'className', 'teacherPinHash', 'createdAt', 'enabled',
  ]);
}

function ensureSheetWithHeaders_(ss, name, headers) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
  }
  if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    sh.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#1e3a5f')
      .setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}

function getEnabledCustomQuestions_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_CUSTOM_BANK);
  if (!sh || sh.getLastRow() < 2) return [];
  var values = sh.getRange(2, 1, sh.getLastRow() - 1, 12).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var r = values[i];
    var enabled = String(r[11] === '' ? 'TRUE' : r[11]).toUpperCase();
    if (enabled === 'FALSE' || enabled === '0') continue;
    var type = String(r[1] || '').trim();
    if (type !== 'sound' && type !== 'shape') continue;
    var choices = String(r[7] || '')
      .split('|')
      .map(function (s) { return s.trim(); })
      .filter(Boolean);
    if (!r[4] || !r[5] || !r[6] || choices.length < 2) continue;
    out.push({
      id: String(r[0] || ('SC' + (i + 1))).trim(),
      type: type,
      category: String(r[2] || '校本自訂').trim(),
      difficulty: Number(r[3]) === 1 || Number(r[3]) === 3 ? Number(r[3]) : 2,
      phrase: String(r[4]).trim(),
      targetChar: String(r[5]).trim(),
      answer: String(r[6]).trim(),
      choices: choices,
      explanation: String(r[8] || '校本補充題目').trim(),
      strokeTip: String(r[9] || '').trim() || undefined,
      source: String(r[10] || '校本試算表題庫').trim(),
    });
  }
  return out;
}

/** fromRow：從哪一列開始找，省略代表整份名冊 */
function findStudentRow_(sh, studentId, fromRow) {
  var found = null;
  eachRow_(sh, fromRow || 2, 7, function (row, rowNum) {
    if (!found && String(row[0]) === studentId) found = { rowNum: rowNum, values: row };
  });
  return found;
}

function handleStudentAuth_(p) {
  var cls = resolveClass_(p.classId);
  var classNo = String(p.classNo || '').trim();
  var seatNo = String(p.seatNo || '').trim();
  var studentId = buildStudentId_(cls, classNo, seatNo);
  var nickname = String(p.nickname || (classNo + '-' + seatNo)).trim().slice(0, 16);
  var pinHash = String(p.pinHash || '').trim();
  if (!pinHash) throw new Error('MISSING_CREDENTIALS');

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var nowIso = new Date().toISOString();
  if (classNo === '0') {
    withLock_(function () {
      ss.getSheetByName(SHEET_TEST_LOGS).appendRow(safeRow_([nowIso, studentId, 'studentAuth', nickname]));
    });
    return {
      nickname: nickname,
      records: [],
      wrongBook: [],
      customQuestions: getEnabledCustomQuestions_(),
      isNew: true,
    };
  }

  var sh = ss.getSheetByName(SHEET_STUDENTS);
  var nextRow = Math.max(sh.getLastRow(), 1) + 1;
  var found = findStudentRow_(sh, studentId);
  var isNew = false;

  if (!found) {
    // 沒有班級連結就只能登入既有帳號，避免別校學生混進石門名冊
    if (!cls.explicit) throw new Error('CLASS_LINK_REQUIRED');
    found = withLock_(function () {
      // 排隊期間可能已經由另一台裝置建立，只需再看新增的列
      var justAdded = findStudentRow_(sh, studentId, nextRow);
      if (!justAdded) sh.appendRow(safeRow_([studentId, classNo, seatNo, nickname, pinHash, nowIso, nowIso]));
      return justAdded;
    });
    isNew = !found;
  }
  if (found) {
    verifyStudentPin_(found.values, pinHash);
    nickname = String(found.values[3] || nickname);
  }

  var result = {
    nickname: nickname,
    records: isNew ? [] : getRecordsForStudent_(ss, studentId),
    wrongBook: isNew ? [] : getWrongsForStudent_(ss, studentId),
    customQuestions: getEnabledCustomQuestions_(),
    isNew: isNew,
  };
  if (found) sh.getRange(found.rowNum, 7).setValue(nowIso);
  return result;
}

function getRecordsForStudent_(ss, studentId) {
  var sh = ss.getSheetByName(SHEET_RECORDS);
  if (!sh || sh.getLastRow() < 2) return [];
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 12).getValues();
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (String(r[2]) !== String(studentId)) continue;
    var wrongIds = [];
    try { wrongIds = JSON.parse(String(r[11] || '[]')); } catch (e) {}
    out.push({
      recordId: String(r[0]),
      timestamp: String(r[1]),
      mode: String(r[3]),
      soundCorrect: Number(r[4]) || 0,
      soundTotal: Number(r[5]) || 0,
      shapeCorrect: Number(r[6]) || 0,
      shapeTotal: Number(r[7]) || 0,
      score: Number(r[8]) || 0,
      durationSec: Number(r[9]) || 0,
      speedQpm: Number(r[10]) || 0,
      wrongIds: wrongIds,
    });
  }
  return out;
}

function getWrongsForStudent_(ss, studentId) {
  var sh = ss.getSheetByName(SHEET_WRONGS);
  if (!sh || sh.getLastRow() < 2) return [];
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues();
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (String(r[0]) !== String(studentId)) continue;
    out.push({
      questionId: String(r[1]),
      wrongCount: Number(r[2]) || 1,
      consecutiveCorrect: Number(r[3]) || 0,
      nextReviewAt: String(r[4]),
      lastWrongAt: String(r[5]),
      status: String(r[6]) === 'mastered' ? 'mastered' : 'active',
    });
  }
  return out;
}

function handleSyncStudentData_(p) {
  var classNo = String(p.classNo || '').trim();
  var studentId = buildStudentId_(resolveClass_(p.classId), classNo, String(p.seatNo || '').trim());
  var pinHash = String(p.pinHash || '').trim();
  var records = Array.isArray(p.records) ? p.records : [];
  var wrongBook = Array.isArray(p.wrongBook) ? p.wrongBook : [];
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  if (classNo === '0') {
    withLock_(function () {
      ss.getSheetByName(SHEET_TEST_LOGS).appendRow([
        new Date().toISOString(),
        studentId,
        'syncStudentData',
        'records=' + records.length + ', wrongs=' + wrongBook.length,
      ]);
    });
    return { synced: true, testMode: true };
  }

  var stuSheet = ss.getSheetByName(SHEET_STUDENTS);
  var found = findStudentRow_(stuSheet, studentId);
  if (!found) throw new Error('INVALID_PIN');
  verifyStudentPin_(found.values, pinHash);

  // 先在排隊前讀完既有資料：練習紀錄依 recordId 去重，錯題依 questionId 更新
  var recSheet = ss.getSheetByName(SHEET_RECORDS);
  var wSheet = ss.getSheetByName(SHEET_WRONGS);
  var recordIds = {};
  var wrongRows = {};
  var addRecordId = function (row) {
    recordIds[String(row[0])] = true;
  };
  var addWrongRow = function (row, rowNum) {
    if (String(row[0]) === studentId) wrongRows[String(row[1])] = { rowNum: rowNum, values: row };
  };
  var isNewRecord = function (rec) {
    return Boolean(rec.recordId) && !recordIds[String(rec.recordId)];
  };
  var isNewWrong = function (w) {
    return !wrongRows[String(w.questionId)];
  };
  var nextRecordRow = eachRow_(recSheet, 2, 1, addRecordId);
  var nextWrongRow = eachRow_(wSheet, 2, 7, addWrongRow);

  var addedRecords = 0;
  if (records.some(isNewRecord) || wrongBook.some(isNewWrong)) {
    addedRecords = withLock_(function () {
      // 只補讀排隊期間別人新增的列
      eachRow_(recSheet, nextRecordRow, 1, addRecordId);
      eachRow_(wSheet, nextWrongRow, 7, addWrongRow);
      var newRecords = records.filter(function (rec) {
        if (!isNewRecord(rec)) return false;
        recordIds[String(rec.recordId)] = true;
        return true;
      });
      appendRows_(recSheet, newRecords.map(function (rec) { return recordRow_(studentId, rec); }));
      appendRows_(wSheet, wrongBook.filter(isNewWrong).map(function (w) { return wrongRow_(studentId, w); }));
      return newRecords.length;
    });
  }

  // 既有錯題只會動到這位學生自己的列，不用排隊；沒變的不重寫
  wrongBook.forEach(function (w) {
    var old = wrongRows[String(w.questionId)];
    if (!old) return;
    var row = wrongRow_(studentId, w);
    if (row.map(String).join('|') !== old.values.map(String).join('|')) {
      wSheet.getRange(old.rowNum, 1, 1, 7).setValues([row]);
    }
  });
  stuSheet.getRange(found.rowNum, 7).setValue(new Date().toISOString());

  return { synced: true, addedRecords: addedRecords };
}

function recordRow_(studentId, rec) {
  return safeRow_([
    String(rec.recordId),
    String(rec.timestamp || new Date().toISOString()),
    studentId,
    String(rec.mode || 'quick'),
    Number(rec.soundCorrect) || 0,
    Number(rec.soundTotal) || 0,
    Number(rec.shapeCorrect) || 0,
    Number(rec.shapeTotal) || 0,
    Number(rec.score) || 0,
    Number(rec.durationSec) || 0,
    Number(rec.speedQpm) || 0,
    JSON.stringify(rec.wrongIds || []),
  ]);
}

function wrongRow_(studentId, w) {
  return safeRow_([
    studentId,
    String(w.questionId),
    Number(w.wrongCount) || 1,
    Number(w.consecutiveCorrect) || 0,
    String(w.nextReviewAt || ''),
    String(w.lastWrongAt || ''),
    w.status === 'mastered' ? 'mastered' : 'active',
  ]);
}

/**
 * 這筆練習真正作答的題數（r 是「練習紀錄」的一列）
 * 只有 200 題模擬考可以留白，答對加答錯就是有作答的；其他練習每題都會作答，照總題數算
 */
function answeredCount_(r) {
  var total = (Number(r[5]) || 0) + (Number(r[7]) || 0);
  if (String(r[3]) !== 'mock200') return total;
  try {
    return Math.min(total, (Number(r[4]) || 0) + (Number(r[6]) || 0) + JSON.parse(String(r[11])).length);
  } catch (e) {
    return total;
  }
}

/** 每分鐘作答幾題：模擬考用真正作答的題數重算，不採信網站送來的數字 */
function answeredSpeed_(r) {
  var durationSec = Number(r[9]) || 0;
  if (String(r[3]) !== 'mock200' || durationSec <= 0) return Number(r[10]) || 0;
  return Math.round((answeredCount_(r) / durationSec) * 600) / 10;
}

function buildTeacherDashboard_(cls) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var stuSheet = ss.getSheetByName(SHEET_STUDENTS);
  var recSheet = ss.getSheetByName(SHEET_RECORDS);
  var wSheet = ss.getSheetByName(SHEET_WRONGS);

  var stuMap = {};
  if (stuSheet && stuSheet.getLastRow() >= 2) {
    var sRows = stuSheet.getRange(2, 1, stuSheet.getLastRow() - 1, 7).getValues();
    for (var i = 0; i < sRows.length; i++) {
      var s = sRows[i];
      var sid = String(s[0]);
      if (!isInClass_(cls, sid)) continue;
      stuMap[sid] = {
        studentId: sid,
        classNo: String(s[1]),
        seatNo: String(s[2]),
        nickname: String(s[3] || sid),
        lastActiveAt: String(s[6] || s[5] || ''),
        practiceCount: 0,
        totalQuestions: 0,
        scoreSum: 0,
        speedSum: 0,
        speedCnt: 0,
        activeWrongIds: [],
        recentRecords: [],
      };
    }
  }

  if (recSheet && recSheet.getLastRow() >= 2) {
    var rRows = recSheet.getRange(2, 1, recSheet.getLastRow() - 1, 12).getValues();
    for (var j = 0; j < rRows.length; j++) {
      var r = rRows[j];
      var sid2 = String(r[2]);
      var st = stuMap[sid2];
      if (!st) continue;
      st.practiceCount += 1;
      st.totalQuestions += answeredCount_(r);
      st.scoreSum += Number(r[8]) || 0;
      var sp = answeredSpeed_(r);
      if (sp > 0) {
        st.speedSum += sp;
        st.speedCnt += 1;
      }
      st.recentRecords.push({
        recordId: String(r[0]),
        timestamp: String(r[1]),
        mode: String(r[3]),
        soundCorrect: Number(r[4]) || 0,
        soundTotal: Number(r[5]) || 0,
        shapeCorrect: Number(r[6]) || 0,
        shapeTotal: Number(r[7]) || 0,
        score: Number(r[8]) || 0,
        durationSec: Number(r[9]) || 0,
        speedQpm: sp,
        wrongIds: [],
      });
    }
  }

  var wrongAgg = {};
  if (wSheet && wSheet.getLastRow() >= 2) {
    var wRows = wSheet.getRange(2, 1, wSheet.getLastRow() - 1, 7).getValues();
    for (var k = 0; k < wRows.length; k++) {
      var w = wRows[k];
      var sid3 = String(w[0]);
      var qid = String(w[1]);
      var wc = Number(w[2]) || 1;
      var status = String(w[6]);
      if (!stuMap[sid3]) continue;
      if (status !== 'mastered') {
        stuMap[sid3].activeWrongIds.push(qid);
      }
      if (!wrongAgg[qid]) {
        wrongAgg[qid] = { questionId: qid, totalWrong: 0, students: {} };
      }
      wrongAgg[qid].totalWrong += wc;
      wrongAgg[qid].students[sid3] = true;
    }
  }

  var students = Object.keys(stuMap)
    .map(function (sid) {
      var st = stuMap[sid];
      return {
        studentId: st.studentId,
        classNo: st.classNo,
        seatNo: st.seatNo,
        nickname: st.nickname,
        practiceCount: st.practiceCount,
        totalQuestions: st.totalQuestions,
        avgScore: st.practiceCount > 0 ? Math.round((st.scoreSum / st.practiceCount) * 10) / 10 : 0,
        avgSpeedQpm: st.speedCnt > 0 ? Math.round((st.speedSum / st.speedCnt) * 10) / 10 : 0,
        activeWrongCount: st.activeWrongIds.length,
        lastActiveAt: st.lastActiveAt,
        recentRecords: st.recentRecords.slice(-10),
        activeWrongIds: st.activeWrongIds,
      };
    })
    .sort(function (a, b) { return b.totalQuestions - a.totalQuestions; });

  var topWrongWords = Object.keys(wrongAgg)
    .map(function (qid) {
      return {
        questionId: qid,
        totalWrong: wrongAgg[qid].totalWrong,
        studentCount: Object.keys(wrongAgg[qid].students).length,
      };
    })
    .sort(function (a, b) {
      if (b.totalWrong !== a.totalWrong) return b.totalWrong - a.totalWrong;
      return b.studentCount - a.studentCount;
    })
    .slice(0, 20);

  return {
    classId: cls.classId,
    className: cls.className,
    students: students,
    topWrongWords: topWrongWords,
    customQuestionCount: getEnabledCustomQuestions_().length,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * 公開榮譽榜用的暱稱去識別：移除班級座號、遮住疑似本名。
 * 規則與前端 src/lib/publicNickname.ts 相同，修改時兩邊要一起改（publicNickname.test.ts 會同時驗證）。
 */
function publicNickname_(raw) {
  var anonymous = '神秘選手';
  var name = String(raw === null || raw === undefined ? '' : raw)
    .replace(/[0-9０-９一二三四五六七八九十]+\s*(?:年級|年|班|號)|[甲乙丙丁戊己庚辛忠孝仁愛信義和平]\s*班|[0-9０-９]+/g, '')
    .replace(/^[\s\-_－—・·.,，、()（）]+|[\s\-_－—・·.,，、()（）]+$/g, '');
  if (!name || name === anonymous) return anonymous;

  // 2～4 個純中文字很可能是本名，遮住中間的字（王小明 → 王O明）
  var compact = name.replace(/\s+/g, '');
  if (/^\p{Script=Han}{2,4}$/u.test(compact)) {
    var chars = Array.from(compact);
    if (chars.length === 2) return chars[0] + 'O';
    return chars[0] + 'O'.repeat(chars.length - 2) + chars[chars.length - 1];
  }
  return name.slice(0, 12);
}

/**
 * 本週努力榜（免登入即可讀取，只能回傳去識別資料，不可加入班級、座號或學號）
 */
function buildWeeklyLeaderboard_(cls) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var stuSheet = ss.getSheetByName(SHEET_STUDENTS);
  var recSheet = ss.getSheetByName(SHEET_RECORDS);
  var wSheet = ss.getSheetByName(SHEET_WRONGS);
  if (!stuSheet || stuSheet.getLastRow() < 2) return [];

  var cutoffMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  var map = {};
  var sRows = stuSheet.getRange(2, 1, stuSheet.getLastRow() - 1, 7).getValues();
  for (var i = 0; i < sRows.length; i++) {
    var sid = String(sRows[i][0]);
    var classNo = String(sRows[i][1]);
    if (classNo === '0' || !isInClass_(cls, sid)) continue;
    map[sid] = {
      nickname: publicNickname_(sRows[i][3]),
      weeklyQuestions: 0,
      weeklyPractices: 0,
      masteredCount: 0,
      speedSum: 0,
      speedCnt: 0,
    };
  }

  if (recSheet && recSheet.getLastRow() >= 2) {
    var rRows = recSheet.getRange(2, 1, recSheet.getLastRow() - 1, 12).getValues();
    for (var j = 0; j < rRows.length; j++) {
      var sid2 = String(rRows[j][2]);
      var st = map[sid2];
      if (!st) continue;
      var ts = new Date(String(rRows[j][1])).getTime();
      if (isNaN(ts) || ts < cutoffMs) continue;
      st.weeklyPractices += 1;
      st.weeklyQuestions += answeredCount_(rRows[j]);
      var sp = answeredSpeed_(rRows[j]);
      if (sp > 0) {
        st.speedSum += sp;
        st.speedCnt += 1;
      }
    }
  }

  if (wSheet && wSheet.getLastRow() >= 2) {
    var wRows = wSheet.getRange(2, 1, wSheet.getLastRow() - 1, 7).getValues();
    for (var k = 0; k < wRows.length; k++) {
      var sid3 = String(wRows[k][0]);
      if (map[sid3] && String(wRows[k][6]) === 'mastered') {
        map[sid3].masteredCount += 1;
      }
    }
  }

  return Object.keys(map)
    .map(function (sid) {
      var s = map[sid];
      return {
        nickname: s.nickname,
        weeklyQuestions: s.weeklyQuestions,
        weeklyPractices: s.weeklyPractices,
        masteredCount: s.masteredCount,
        avgSpeedQpm: s.speedCnt > 0 ? Math.round((s.speedSum / s.speedCnt) * 10) / 10 : 0,
      };
    })
    .filter(function (item) { return item.weeklyQuestions > 0; })
    .sort(function (a, b) {
      if (b.weeklyQuestions !== a.weeklyQuestions) return b.weeklyQuestions - a.weeklyQuestions;
      return b.masteredCount - a.masteredCount;
    })
    .slice(0, 10);
}

/**
 * 任何人都能回報題目錯誤，不用登入；只存題目和原因，不收學生資料
 * 分頁在第一次有人回報時才建立，平常的登入和同步不用多檢查一張分頁
 */
function handleReportQuestion_(p) {
  var questionId = String(p.questionId || '');
  var reasonKey = String(p.reason || '');
  if (!/^[A-Za-z0-9_-]{1,30}$/.test(questionId) || !Object.prototype.hasOwnProperty.call(REPORT_REASONS, reasonKey)) {
    throw new Error('INVALID_REPORT');
  }
  var row = safeRow_([
    Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm'),
    questionId,
    String(p.phrase || '').slice(0, 30),
    String(p.answer || '').slice(0, 10),
    REPORT_REASONS[reasonKey],
    String(p.note || '').replace(/\s+/g, ' ').trim().slice(0, 100),
    'v' + String(p.appVersion || '').slice(0, 20),
    '待處理',
  ]);

  return withLock_(function () {
    var cache = CacheService.getScriptCache();
    var key = 'reports-' + Math.floor(Date.now() / 3600000);
    var recent = Number(cache.get(key)) || 0;
    if (recent >= MAX_REPORTS_PER_HOUR) throw new Error('TOO_MANY_ATTEMPTS');
    cache.put(key, String(recent + 1), 3600);
    ensureSheetWithHeaders_(SpreadsheetApp.getActiveSpreadsheet(), SHEET_REPORTS, [
      '回報時間', '題目編號', '詞語', '網站上的答案', '原因', '補充說明', '網站版本', '處理狀態',
    ]).appendRow(row);
    return { saved: true };
  });
}

function handleTeacherAddQuestion_(q) {
  if (!q || !q.phrase || !q.targetChar || !q.answer) {
    throw new Error('INVALID_QUESTION');
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_CUSTOM_BANK);
  sh.appendRow([
    String(q.id || ('SC' + Date.now())),
    String(q.type || 'sound'),
    String(q.category || '校本自訂'),
    Number(q.difficulty) || 2,
    String(q.phrase),
    String(q.targetChar),
    String(q.answer),
    Array.isArray(q.choices) ? q.choices.join('|') : '',
    String(q.explanation || ''),
    String(q.strokeTip || ''),
    String(q.source || '校本試算表題庫'),
    'TRUE',
  ]);
  return { saved: true };
}

/**
 * 冪等初始化：由擁有者首次授權執行（或於試算表選單執行）
 */
function setup() {
  ensureSheetsReady_();
  Logger.log('石門國小字音字形試算表初始化完成！請於試算表選單設定教師戰情室密碼。');
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🏫 字音字形後台')
    .addItem('🔧 初始化工作表與格式', 'setup')
    .addItem('🔑 變更教師戰情室密碼', 'promptChangeTeacherPin')
    .addItem('🔑 重設某班教師密碼', 'promptResetClassPin')
    .addToUi();
}

function promptChangeTeacherPin() {
  var ui = SpreadsheetApp.getUi();
  var resp = ui.prompt('設定新的教師戰情室管理密碼', '請輸入新密碼（建議 6 碼以上）：', ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() === ui.Button.OK) {
    var raw = resp.getResponseText().trim();
    if (raw.length < 4) {
      ui.alert('密碼長度至少需要 4 個字元');
      return;
    }
    PropertiesService.getScriptProperties().setProperty(
      'TEACHER_PIN_HASH',
      sha256Hex_('smes-phonics-teacher-v1:' + raw)
    );
    ui.alert('✅ 教師戰情室密碼已更新！');
  }
}

/** 老師忘記自己班的密碼時，由試算表擁有者代為重設 */
function promptResetClassPin() {
  var ui = SpreadsheetApp.getUi();
  var idResp = ui.prompt('重設某班教師密碼', '請輸入 8 碼班級代碼（班級連結最後面那一段）：', ui.ButtonSet.OK_CANCEL);
  if (idResp.getSelectedButton() !== ui.Button.OK) return;
  var classId = idResp.getResponseText().trim().toLowerCase();
  var found = findClassRow_(classId);
  if (!found) {
    ui.alert('找不到這個班級代碼，請到「班級清單」分頁確認');
    return;
  }
  var pinResp = ui.prompt('重設「' + found.values[1] + '」的密碼', '請輸入新密碼（至少 6 碼）：', ui.ButtonSet.OK_CANCEL);
  if (pinResp.getSelectedButton() !== ui.Button.OK) return;
  var raw = pinResp.getResponseText().trim();
  if (raw.length < 6) {
    ui.alert('密碼長度至少需要 6 個字元');
    return;
  }
  SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_CLASSES).getRange(found.rowNum, 3)
    .setValue(classPinHash_(classId, sha256Hex_('smes-phonics-teacher-v1:' + raw)));
  CacheService.getScriptCache().remove('teacherPinFail:' + classId);
  ui.alert('✅ 已重設，請把新密碼告訴老師');
}
