/**
 * 桃園市龍潭區石門國民小學 — 國小國語字音字形訓練平台 GAS 後端
 * 使用 clasp -u school 部署，綁定 Google 試算表。
 */

var GAS_VERSION = '1.2.2';

var SHEET_STUDENTS = '學生名冊';
var SHEET_RECORDS = '練習紀錄';
var SHEET_WRONGS = '錯題追蹤';
var SHEET_CUSTOM_BANK = '校本題庫';
var SHEET_TEST_LOGS = '測試紀錄';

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
        data: { entries: buildWeeklyLeaderboard_() },
      });
    }
    if (action === 'studentAuth') {
      return jsonOut_({ ok: true, data: handleStudentAuth_(payload) });
    }
    if (action === 'syncStudentData') {
      return jsonOut_({ ok: true, data: handleSyncStudentData_(payload) });
    }
    if (action === 'teacherDashboard') {
      verifyTeacherPin_(payload.teacherPinHash);
      return jsonOut_({ ok: true, data: buildTeacherDashboard_() });
    }
    if (action === 'teacherAddQuestion') {
      verifyTeacherPin_(payload.teacherPinHash);
      return jsonOut_({ ok: true, data: handleTeacherAddQuestion_(payload.question) });
    }

    return jsonOut_({ ok: false, error: 'UNKNOWN_ACTION' });
  } catch (err) {
    return jsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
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

function verifyTeacherPin_(providedHash) {
  var props = PropertiesService.getScriptProperties();
  var stored = props.getProperty('TEACHER_PIN_HASH');
  if (!stored) {
    throw new Error('TEACHER_PIN_NOT_CONFIGURED');
  }
  if (!providedHash || String(providedHash) !== String(stored)) {
    throw new Error('INVALID_TEACHER_PIN');
  }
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

function findStudentRow_(sh, studentId) {
  var lastRow = sh.getLastRow();
  if (lastRow < 2) return null;
  var rows = sh.getRange(2, 1, lastRow - 1, 7).getValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) === String(studentId)) {
      return { rowNum: i + 2, values: rows[i] };
    }
  }
  return null;
}

function handleStudentAuth_(p) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var studentId = String(p.studentId || '').trim();
    var classNo = String(p.classNo || '').trim();
    var seatNo = String(p.seatNo || '').trim();
    var nickname = String(p.nickname || studentId).trim().slice(0, 16);
    var pinHash = String(p.pinHash || '').trim();
    if (!studentId || !pinHash) throw new Error('MISSING_CREDENTIALS');

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (classNo === '0') {
      ss.getSheetByName(SHEET_TEST_LOGS).appendRow([
        new Date().toISOString(), studentId, 'studentAuth', nickname,
      ]);
      return {
        nickname: nickname,
        records: [],
        wrongBook: [],
        customQuestions: getEnabledCustomQuestions_(),
        isNew: true,
      };
    }

    var sh = ss.getSheetByName(SHEET_STUDENTS);
    var found = findStudentRow_(sh, studentId);
    var nowIso = new Date().toISOString();
    var isNew = false;

    if (!found) {
      sh.appendRow([studentId, classNo, seatNo, nickname, pinHash, nowIso, nowIso]);
      isNew = true;
    } else {
      if (String(found.values[4]) !== pinHash) {
        throw new Error('INVALID_PIN');
      }
      nickname = String(found.values[3] || nickname);
      sh.getRange(found.rowNum, 7).setValue(nowIso);
    }

    return {
      nickname: nickname,
      records: getRecordsForStudent_(ss, studentId),
      wrongBook: getWrongsForStudent_(ss, studentId),
      customQuestions: getEnabledCustomQuestions_(),
      isNew: isNew,
    };
  } finally {
    lock.releaseLock();
  }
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
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var studentId = String(p.studentId || '').trim();
    var classNo = String(p.classNo || '').trim();
    var pinHash = String(p.pinHash || '').trim();
    var records = Array.isArray(p.records) ? p.records : [];
    var wrongBook = Array.isArray(p.wrongBook) ? p.wrongBook : [];
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (classNo === '0') {
      ss.getSheetByName(SHEET_TEST_LOGS).appendRow([
        new Date().toISOString(),
        studentId,
        'syncStudentData',
        'records=' + records.length + ', wrongs=' + wrongBook.length,
      ]);
      return { synced: true, testMode: true };
    }

    var stuSheet = ss.getSheetByName(SHEET_STUDENTS);
    var found = findStudentRow_(stuSheet, studentId);
    if (!found || String(found.values[4]) !== pinHash) {
      throw new Error('INVALID_PIN');
    }
    stuSheet.getRange(found.rowNum, 7).setValue(new Date().toISOString());

    // 寫入新練習紀錄（依 recordId 去重）
    var recSheet = ss.getSheetByName(SHEET_RECORDS);
    var existingIds = {};
    if (recSheet.getLastRow() >= 2) {
      var idCol = recSheet.getRange(2, 1, recSheet.getLastRow() - 1, 1).getValues();
      for (var i = 0; i < idCol.length; i++) existingIds[String(idCol[i][0])] = true;
    }
    var toAppend = [];
    for (var j = 0; j < records.length; j++) {
      var rec = records[j];
      if (!rec.recordId || existingIds[String(rec.recordId)]) continue;
      existingIds[String(rec.recordId)] = true;
      toAppend.push([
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
    if (toAppend.length > 0) {
      recSheet.getRange(recSheet.getLastRow() + 1, 1, toAppend.length, 12).setValues(toAppend);
    }

    // 更新該學生錯題表（upsert）
    var wSheet = ss.getSheetByName(SHEET_WRONGS);
    var wIndex = {};
    if (wSheet.getLastRow() >= 2) {
      var wRows = wSheet.getRange(2, 1, wSheet.getLastRow() - 1, 2).getValues();
      for (var k = 0; k < wRows.length; k++) {
        if (String(wRows[k][0]) === studentId) {
          wIndex[String(wRows[k][1])] = k + 2;
        }
      }
    }
    var newWrongs = [];
    for (var m = 0; m < wrongBook.length; m++) {
      var w = wrongBook[m];
      var rowArr = [
        studentId,
        String(w.questionId),
        Number(w.wrongCount) || 1,
        Number(w.consecutiveCorrect) || 0,
        String(w.nextReviewAt || ''),
        String(w.lastWrongAt || ''),
        String(w.status === 'mastered' ? 'mastered' : 'active'),
      ];
      if (wIndex[String(w.questionId)]) {
        wSheet.getRange(wIndex[String(w.questionId)], 1, 1, 7).setValues([rowArr]);
      } else {
        newWrongs.push(rowArr);
      }
    }
    if (newWrongs.length > 0) {
      wSheet.getRange(wSheet.getLastRow() + 1, 1, newWrongs.length, 7).setValues(newWrongs);
    }

    return { synced: true, addedRecords: toAppend.length };
  } finally {
    lock.releaseLock();
  }
}

function buildTeacherDashboard_() {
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
      st.totalQuestions += (Number(r[5]) || 0) + (Number(r[7]) || 0);
      st.scoreSum += Number(r[8]) || 0;
      var sp = Number(r[10]) || 0;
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
      if (stuMap[sid3] && status !== 'mastered') {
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
function buildWeeklyLeaderboard_() {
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
    if (classNo === '0') continue;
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
      st.weeklyQuestions += (Number(rRows[j][5]) || 0) + (Number(rRows[j][7]) || 0);
      var sp = Number(rRows[j][10]) || 0;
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
