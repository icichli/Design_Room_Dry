/**
 * ElectroCAD — Google Apps Script для синхронизации через Google Таблицу
 * и ежедневного резервного копирования (раз в день).
 *
 * Таблица: https://docs.google.com/spreadsheets/d/1UFAT_Qm808zHdyc9imhvs4SZ4WHzlwoBGb2e8qVhBKg/edit
 */

const SPREADSHEET_ID = '1UFAT_Qm808zHdyc9imhvs4SZ4WHzlwoBGb2e8qVhBKg';
const STATE_SHEET_NAME = 'Текущий_проект';
const BACKUPS_SHEET_NAME = 'Бэкапы';
const CHUNK_SIZE = 45000; // Лимит ячейки Google Sheets — 50 000 символов
const MAX_BACKUPS_TO_KEEP = 60; // Хранить до 60 ежедневных копий

// Необязательный секретный ключ (если зададите непустую строку, введите его же в настройках сайта)
const SYNC_SECRET = '';

function getSpreadsheet_() {
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

function ensureSheets_() {
  const ss = getSpreadsheet_();

  let stateSheet = ss.getSheetByName(STATE_SHEET_NAME);
  if (!stateSheet) {
    stateSheet = ss.insertSheet(STATE_SHEET_NAME);
    stateSheet.getRange(1, 1, 1, 5).setValues([['rev', 'updatedAt', 'editor', 'chunksCount', 'json_chunk_1']]);
    stateSheet.setFrozenRows(1);
  }

  let backupSheet = ss.getSheetByName(BACKUPS_SHEET_NAME);
  if (!backupSheet) {
    backupSheet = ss.insertSheet(BACKUPS_SHEET_NAME);
    backupSheet.getRange(1, 1, 1, 6).setValues([['date', 'createdAt', 'rev', 'editor', 'chunksCount', 'json_chunk_1']]);
    backupSheet.setFrozenRows(1);
  }

  return { stateSheet, backupSheet };
}

function splitChunks_(str) {
  const chunks = [];
  for (let i = 0; i < str.length; i += CHUNK_SIZE) {
    chunks.push(str.slice(i, i + CHUNK_SIZE));
  }
  return chunks.length ? chunks : ['{}'];
}

function readRowChunks_(sheet, rowIndex, startCol, count) {
  if (!count || count < 1) return '';
  const values = sheet.getRange(rowIndex, startCol, 1, count).getValues()[0];
  return values.join('');
}

function readCurrentState_() {
  const { stateSheet } = ensureSheets_();
  if (stateSheet.getLastRow() < 2) {
    return { exists: false, rev: 0, updatedAt: null, editor: '', project: null };
  }
  const meta = stateSheet.getRange(2, 1, 1, 4).getValues()[0];
  const rev = Number(meta[0]) || 0;
  const updatedAt = String(meta[1] || '');
  const editor = String(meta[2] || '');
  const chunksCount = Number(meta[3]) || 1;
  const jsonStr = readRowChunks_(stateSheet, 2, 5, chunksCount);
  const project = jsonStr ? JSON.parse(jsonStr) : null;
  return { exists: Boolean(project), rev, updatedAt, editor, project };
}

function writeCurrentState_(projectObj, rev, editor) {
  const { stateSheet } = ensureSheets_();
  const jsonStr = JSON.stringify(projectObj);
  const chunks = splitChunks_(jsonStr);
  const updatedAt = new Date().toISOString();

  // Очищаем старую строку 2 перед записью
  const lastCol = Math.max(stateSheet.getLastColumn(), 5 + chunks.length);
  if (stateSheet.getLastRow() >= 2) {
    stateSheet.getRange(2, 1, 1, lastCol).clearContent();
  }

  const row = [rev, updatedAt, editor || 'Без имени', chunks.length, ...chunks];
  stateSheet.getRange(2, 1, 1, row.length).setValues([row]);
  return { rev, updatedAt, editor: editor || 'Без имени' };
}

function createBackupRow_(forceToday) {
  const { backupSheet } = ensureSheets_();
  const current = readCurrentState_();
  if (!current.exists || !current.project) {
    return { created: false, reason: 'Проект в таблице пока пуст' };
  }

  const tz = Session.getScriptTimeZone() || 'Europe/Moscow';
  const todayStr = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');

  if (!forceToday && backupSheet.getLastRow() >= 2) {
    const dates = backupSheet.getRange(2, 1, backupSheet.getLastRow() - 1, 1).getValues();
    for (let i = 0; i < dates.length; i++) {
      if (String(dates[i][0]) === todayStr) {
        return { created: false, reason: 'Копия за сегодня уже существует', date: todayStr };
      }
    }
  }

  const jsonStr = JSON.stringify(current.project);
  const chunks = splitChunks_(jsonStr);
  const createdAt = new Date().toISOString();
  const row = [todayStr, createdAt, current.rev, current.editor, chunks.length, ...chunks];
  backupSheet.insertRowBefore(2);
  backupSheet.getRange(2, 1, 1, row.length).setValues([row]);

  // Удаляем старые копии сверх лимита
  const totalRows = backupSheet.getLastRow();
  if (totalRows - 1 > MAX_BACKUPS_TO_KEEP) {
    backupSheet.deleteRows(2 + MAX_BACKUPS_TO_KEEP, totalRows - 1 - MAX_BACKUPS_TO_KEEP);
  }

  return { created: true, date: todayStr, createdAt, rev: current.rev };
}

function listBackups_() {
  const { backupSheet } = ensureSheets_();
  const lastRow = backupSheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = backupSheet.getRange(2, 1, Math.min(lastRow - 1, 30), 5).getValues();
  return rows.map((r, idx) => ({
    rowIndex: idx + 2,
    date: String(r[0] || ''),
    createdAt: String(r[1] || ''),
    rev: Number(r[2]) || 0,
    editor: String(r[3] || ''),
    chunksCount: Number(r[4]) || 1
  }));
}

function readBackupByRow_(rowIndex) {
  const { backupSheet } = ensureSheets_();
  if (rowIndex < 2 || rowIndex > backupSheet.getLastRow()) return null;
  const meta = backupSheet.getRange(rowIndex, 1, 1, 5).getValues()[0];
  const chunksCount = Number(meta[4]) || 1;
  const jsonStr = readRowChunks_(backupSheet, rowIndex, 6, chunksCount);
  return {
    date: String(meta[0] || ''),
    createdAt: String(meta[1] || ''),
    rev: Number(meta[2]) || 0,
    editor: String(meta[3] || ''),
    project: JSON.parse(jsonStr)
  };
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function checkSecret_(provided) {
  if (!SYNC_SECRET) return true;
  return String(provided || '') === SYNC_SECRET;
}

function doGet(e) {
  const params = (e && e.parameter) || {};
  if (!checkSecret_(params.secret)) {
    return jsonOut_({ ok: false, error: 'Неверный секретный ключ' });
  }

  const action = params.action || 'get';

  if (action === 'meta') {
    const { stateSheet } = ensureSheets_();
    if (stateSheet.getLastRow() < 2) {
      return jsonOut_({ ok: true, exists: false, rev: 0, updatedAt: null, editor: '' });
    }
    const meta = stateSheet.getRange(2, 1, 1, 3).getValues()[0];
    return jsonOut_({
      ok: true,
      exists: true,
      rev: Number(meta[0]) || 0,
      updatedAt: String(meta[1] || ''),
      editor: String(meta[2] || '')
    });
  }

  if (action === 'backups') {
    return jsonOut_({ ok: true, backups: listBackups_() });
  }

  if (action === 'getBackup') {
    const rowIndex = Number(params.row) || 0;
    const backup = readBackupByRow_(rowIndex);
    if (!backup) return jsonOut_({ ok: false, error: 'Копия не найдена' });
    return jsonOut_({ ok: true, backup });
  }

  const current = readCurrentState_();
  return jsonOut_({ ok: true, ...current });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const raw = (e && e.postData && e.postData.contents) || '{}';
    const body = JSON.parse(raw);

    if (!checkSecret_(body.secret)) {
      return jsonOut_({ ok: false, error: 'Неверный секретный ключ' });
    }

    const action = body.action || 'save';

    if (action === 'backup') {
      const res = createBackupRow_(true);
      return jsonOut_({ ok: true, ...res });
    }

    if (action === 'save') {
      if (!body.project || typeof body.project !== 'object') {
        return jsonOut_({ ok: false, error: 'Некорректные данные проекта' });
      }
      const current = readCurrentState_();
      const baseRev = Number(body.baseRev) || 0;

      // Проверка конфликта версий (если друг обновил таблицу раньше нас)
      if (current.exists && !body.force && baseRev < current.rev) {
        return jsonOut_({
          ok: false,
          conflict: true,
          rev: current.rev,
          updatedAt: current.updatedAt,
          editor: current.editor,
          project: current.project
        });
      }

      const nextRev = (current.rev || 0) + 1;
      const saved = writeCurrentState_(body.project, nextRev, body.editor || '');
      return jsonOut_({ ok: true, ...saved });
    }

    return jsonOut_({ ok: false, error: 'Неизвестное действие' });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Функция для ежедневного триггера (выполняется сама раз в день).
 */
function dailyBackup() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    return createBackupRow_(false);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Запустите ОДИН раз вручную в редакторе Apps Script,
 * чтобы автоматически создать триггер ежедневного бэкапа (в ~03:00 ночи).
 */
function setupDailyBackupTrigger() {
  const triggers = ScriptApp.getProjectTriggers();
  for (const t of triggers) {
    if (t.getHandlerFunction() === 'dailyBackup') {
      ScriptApp.deleteTrigger(t);
    }
  }
  ScriptApp.newTrigger('dailyBackup')
    .timeBased()
    .everyDays(1)
    .atHour(3)
    .create();
}
