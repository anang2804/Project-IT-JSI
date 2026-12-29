/* =========================================
   MODUL DAILY ACTIVITY — IT DEPARTMENT
   File: DailyActivity.gs
   Sheet: "Daily Activity" (kolom A s.d. N)
========================================= */

const DA_CONFIG = {
  SHEET_NAME: 'Daily Activity',
  HEADER_ROW: 4,
  DATA_START_ROW: 5,
  TOTAL_COLS: 14,

  // Folder Google Drive untuk menyimpan foto/file dokumentasi Daily Activity.
  DOCS_FOLDER_ID: '1oqBbcmwc6iwn2YthcvS3rVtYraYzqvvq',
  MAX_UPLOAD_BYTES: 8 * 1024 * 1024, // 8 MB

  SHIFTS: ['Morning', 'Middle', 'Night'],

  TYPES: [
    'Troubleshooting',
    'Preventive Maintenance',
    'Instalasi / Setup',
    'Koordinasi Vendor',
    'Complaint Handling',
    'Lainnya'
  ],

  CATEGORIES: [
    'WiFi / Jaringan',
    'PMS / Sistem Hotel',
    'POS',
    'Printer',
    'CCTV',
    'Firewall',
    'PC / Laptop / Email',
    'Telepon',
    'IPTV',
    'Server / Backup',
    'Infrastruktur',
    'Event / Meeting',
    'Lainnya'
  ],

  DEPARTMENTS: [
    'Engineering',
    'Food & Beverage Product',
    'Food & Beverage Service',
    'Front Office',
    'Housekeeping',
    'Recreation & Activity',
    'Spa',
    'Security',
    'Executive Office',
    'Finance & Accounting',
    'Human Capital',
    'Sales & Marketing',
    'Internal IT',
    'Tamu / Villa'
  ],

  STATUSES: ['Selesai', 'Proses', 'Pending']
};


/* =========================================
   HELPER SHEET & VALIDASI
========================================= */

function getDailyActivitySheet() {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(DA_CONFIG.SHEET_NAME);

  if (!sheet) {
    sheet = ss.insertSheet(DA_CONFIG.SHEET_NAME);
    const headers = [
      'ID', 'Tanggal', 'Nama IT Support', 'Shift', 'Jenis',
      'Kategori', 'Lokasi / Area', 'Dept. Peminta', 'PIC Peminta',
      'Aktivitas / Kendala', 'Status', 'Tindak Lanjut / Catatan', 'Sumber / Diinput',
      'Dokumentasi'
    ];
    sheet.getRange(1, 1, 1, DA_CONFIG.TOTAL_COLS).merge()
      .setValue('LOG DAILY ACTIVITY — IT DEPARTMENT')
      .setBackground('#17365d').setFontColor('#ffffff').setFontWeight('bold')
      .setHorizontalAlignment('center').setVerticalAlignment('middle');
    sheet.getRange(2, 1, 1, DA_CONFIG.TOTAL_COLS).merge()
      .setValue('JSI Resort Megamendung  |  Catatan pekerjaan harian, troubleshooting, & preventive maintenance')
      .setBackground('#eaf1f8').setFontColor('#17365d')
      .setHorizontalAlignment('center').setVerticalAlignment('middle');
    sheet.getRange(DA_CONFIG.HEADER_ROW, 1, 1, DA_CONFIG.TOTAL_COLS)
      .setValues([headers])
      .setBackground('#dce6f1').setFontColor('#17365d').setFontWeight('bold')
      .setHorizontalAlignment('center').setVerticalAlignment('middle');
    sheet.setFrozenRows(DA_CONFIG.HEADER_ROW);
  }

  return sheet;
}

function daTodayStr() {
  return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
}

function daNowTimeStr() {
  return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'HH:mm');
}

function daNowTimestampStr() {
  return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm');
}

function daNormalizeDate(raw) {
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return Utilities.formatDate(raw, CONFIG.TIMEZONE, 'yyyy-MM-dd');
  }
  const s = String(raw == null ? '' : raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    return dmy[3] + '-' + dmy[2].padStart(2, '0') + '-' + dmy[1].padStart(2, '0');
  }
  return s;
}

function daNormalizeTime(raw) {
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return Utilities.formatDate(raw, CONFIG.TIMEZONE, 'HH:mm');
  }
  const s = String(raw == null ? '' : raw).trim();
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  return m ? (m[1].padStart(2, '0') + ':' + m[2]) : s;
}

function daGenerateId(sheet) {
  const props = PropertiesService.getScriptProperties();
  let lastSeq = Number(props.getProperty('DA_TICKET_SEQ') || 0);
  if (!Number.isInteger(lastSeq) || lastSeq < 0) lastSeq = 0;

  const lastRow = sheet.getLastRow();
  let maxSheetSeq = 0;
  let rowCount = 0;

  if (lastRow >= DA_CONFIG.DATA_START_ROW) {
    const ids = sheet.getRange(
      DA_CONFIG.DATA_START_ROW,
      1,
      lastRow - DA_CONFIG.DATA_START_ROW + 1,
      1
    ).getDisplayValues();

    for (let i = 0; i < ids.length; i++) {
      const id = String(ids[i][0] || '').trim();
      if (!id) continue;
      rowCount++;
      const m = id.match(/^DA-(\d+)$/i);
      if (m) {
        const seq = Number(m[1]);
        if (Number.isInteger(seq) && seq > maxSheetSeq) maxSheetSeq = seq;
      }
    }
  }

  const nextSeq = Math.max(lastSeq, maxSheetSeq, rowCount) + 1;
  props.setProperty('DA_TICKET_SEQ', String(nextSeq));
  return 'DA-' + String(nextSeq).padStart(4, '0');
}

function daGetTeamMembers() {
  const currentMonth = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM');
  const keys = Object.keys(CONFIG.MONTHS || {});
  const monthKey = keys.includes(currentMonth) ? currentMonth : keys[0];
  if (!monthKey) return [];

  try {
    if (typeof getTeamMemberNames === 'function') {
      return getTeamMemberNames(monthKey);
    }
    const res = getSchedule(monthKey);
    if (res && res.success && Array.isArray(res.team)) {
      return res.team.map(m => m.name);
    }
  } catch (e) {
    console.warn('daGetTeamMembers fallback: ' + e.message);
  }
  return [];
}

function getDailyActivityOptions() {
  return {
    success: true,
    members: daGetTeamMembers(),
    shifts: DA_CONFIG.SHIFTS,
    types: DA_CONFIG.TYPES,
    categories: DA_CONFIG.CATEGORIES,
    departments: DA_CONFIG.DEPARTMENTS,
    statuses: DA_CONFIG.STATUSES,
    today: daTodayStr()
  };
}

function daFindRowById(sheet, targetId) {
  const id = String(targetId || '').trim();
  if (!id) return -1;
  const lastRow = sheet.getLastRow();
  if (lastRow < DA_CONFIG.DATA_START_ROW) return -1;

  const ids = sheet.getRange(
    DA_CONFIG.DATA_START_ROW,
    1,
    lastRow - DA_CONFIG.DATA_START_ROW + 1,
    1
  ).getDisplayValues();

  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || '').trim() === id) {
      return DA_CONFIG.DATA_START_ROW + i;
    }
  }
  return -1;
}

function daSanitizeFilename(name) {
  return String(name || 'dokumentasi')
    .replace(/[\\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 80);
}

function daSaveBlobToDocsFolder(blob, activityId, originalName) {
  const folderId = String(DA_CONFIG.DOCS_FOLDER_ID || '').trim();
  if (!folderId) throw new Error('DOCS_FOLDER_ID belum dikonfigurasi.');

  const folder = DriveApp.getFolderById(folderId);
  const safeName = (activityId ? activityId + '_' : '') + daSanitizeFilename(originalName || blob.getName() || 'file');
  blob.setName(safeName);

  const file = folder.createFile(blob);
  return file.getUrl();
}

function daUploadDocFromPayload(filePayload, activityId) {
  if (!filePayload || !filePayload.base64) return '';
  const rawBase64 = String(filePayload.base64).trim();
  const base64Body = rawBase64.includes(',') ? rawBase64.split(',').pop() : rawBase64;
  const bytes = Utilities.base64Decode(base64Body);

  if (bytes.length === 0) throw new Error('File dokumentasi kosong.');
  if (bytes.length > DA_CONFIG.MAX_UPLOAD_BYTES) {
    throw new Error('Ukuran file melebihi batas 8 MB.');
  }

  const mimeType = String(filePayload.mimeType || 'application/octet-stream').trim();
  const filename = String(filePayload.name || 'dokumentasi').trim();
  const blob = Utilities.newBlob(bytes, mimeType, filename);

  return daSaveBlobToDocsFolder(blob, activityId, filename);
}

function daSaveTelegramFile(fileId, suggestedName, activityId) {
  if (!fileId) return '';
  const token = (typeof getTgBotToken === 'function')
    ? getTgBotToken()
    : String(PropertiesService.getScriptProperties().getProperty('TG_BOT_TOKEN') || '').trim();
  if (!token) throw new Error('TG_BOT_TOKEN belum diset.');

  const metaResp = UrlFetchApp.fetch(
    'https://api.telegram.org/bot' + token + '/getFile?file_id=' + encodeURIComponent(fileId),
    { muteHttpExceptions: true }
  );
  const meta = JSON.parse(metaResp.getContentText());
  if (!meta || !meta.ok || !meta.result || !meta.result.file_path) {
    throw new Error('Gagal mengambil info file dari Telegram.');
  }

  const filePath = meta.result.file_path;
  const dlResp = UrlFetchApp.fetch(
    'https://api.telegram.org/file/bot' + token + '/' + filePath,
    { muteHttpExceptions: true }
  );
  if (dlResp.getResponseCode() !== 200) {
    throw new Error('Gagal mengunduh file dari Telegram (HTTP ' + dlResp.getResponseCode() + ').');
  }

  const extMatch = filePath.match(/(\.[a-zA-Z0-9]+)$/);
  const fallbackName = 'telegram_' + Date.now() + (extMatch ? extMatch[1] : '.jpg');
  const blob = dlResp.getBlob();
  if (blob.getBytes().length > DA_CONFIG.MAX_UPLOAD_BYTES) {
    throw new Error('Ukuran file Telegram melebihi batas 8 MB.');
  }

  return daSaveBlobToDocsFolder(blob, activityId, suggestedName || fallbackName);
}

function daParseRow(rowValues, rowNumber) {
  return {
    rowNumber: rowNumber,
    id: String(rowValues[0] || '').trim(),
    date: daNormalizeDate(rowValues[1]),
    pic: String(rowValues[2] || '').trim(),
    shift: String(rowValues[3] || '').trim(),
    type: String(rowValues[4] || '').trim(),
    category: String(rowValues[5] || '').trim(),
    location: String(rowValues[6] || '').trim(),
    department: String(rowValues[7] || '').trim(),
    requesterPic: String(rowValues[8] || '').trim(),
    activity: String(rowValues[9] || '').trim(),
    status: String(rowValues[10] || '').trim() || 'Selesai',
    notes: String(rowValues[11] || '').trim(),
    source: String(rowValues[12] || '').trim(),
    docUrl: String(rowValues[13] || '').trim()
  };
}

function daFilterItems(items, filters) {
  const f = filters || {};
  const month = String(f.month || '').trim();
  const date = String(f.date || '').trim();
  const pic = String(f.pic || '').trim().toLowerCase();
  const status = String(f.status || '').trim().toLowerCase();
  const category = String(f.category || '').trim().toLowerCase();
  const search = String(f.search || '').trim().toLowerCase();

  return items.filter(item => {
    if (month && month !== 'all' && !item.date.startsWith(month)) return false;
    if (date && item.date !== date) return false;
    if (pic && pic !== 'all' && item.pic.toLowerCase() !== pic) return false;
    if (status && status !== 'all' && item.status.toLowerCase() !== status) return false;
    if (category && category !== 'all' && item.category.toLowerCase() !== category) return false;
    if (search) {
      const haystack = [
        item.id, item.pic, item.type, item.category,
        item.location, item.department, item.requesterPic, item.activity, item.notes
      ].join(' ').toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });
}

function daCalculateStats(items) {
  const today = daTodayStr();
  let todayCount = 0;
  let done = 0;
  let progress = 0;
  let pending = 0;

  items.forEach(item => {
    if (item.date === today) todayCount++;
    const st = item.status.toLowerCase();
    if (st === 'selesai') done++;
    else if (st === 'proses') progress++;
    else if (st === 'pending') pending++;
  });

  return {
    total: items.length,
    today: todayCount,
    done: done,
    progress: progress,
    pending: pending
  };
}


/* =========================================
   CRUD DAILY ACTIVITY
========================================= */

function getDailyActivities(filters) {
  try {
    const sheet = getDailyActivitySheet();
    const lastRow = sheet.getLastRow();
    const items = [];

    if (lastRow >= DA_CONFIG.DATA_START_ROW) {
      const raw = sheet.getRange(
        DA_CONFIG.DATA_START_ROW,
        1,
        lastRow - DA_CONFIG.DATA_START_ROW + 1,
        DA_CONFIG.TOTAL_COLS
      ).getValues();

      for (let i = 0; i < raw.length; i++) {
        const parsed = daParseRow(raw[i], DA_CONFIG.DATA_START_ROW + i);
        if (!parsed.id && !parsed.activity && !parsed.pic) continue;
        items.push(parsed);
      }
    }

    // Terbaru di atas (tanggal lalu urutan baris/ID descending).
    items.sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      if (a.rowNumber !== b.rowNumber) return b.rowNumber - a.rowNumber;
      return a.id < b.id ? 1 : -1;
    });

    const filtered = daFilterItems(items, filters);
    const monthsSet = {};
    items.forEach(item => {
      if (/^\d{4}-\d{2}/.test(item.date)) {
        monthsSet[item.date.slice(0, 7)] = true;
      }
    });
    const currentMonth = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM');
    monthsSet[currentMonth] = true;

    return {
      success: true,
      items: filtered,
      stats: daCalculateStats(filtered),
      overallStats: daCalculateStats(items),
      availableMonths: Object.keys(monthsSet).sort().reverse(),
      options: getDailyActivityOptions(),
      updatedAt: daNowTimestampStr()
    };
  } catch (error) {
    return {
      success: false,
      message: error.message
    };
  }
}

function addDailyActivity(payload, sessionToken) {
  try {
    const actor = requireAuth_(sessionToken, ['admin', 'super_admin']);
    return addDailyActivityInternal_(payload, actor);
  } catch (error) {
    return authErrorResponse_(error);
  }
}

function addDailyActivityInternal_(payload, actor) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);

    const p = payload || {};
    const activity = String(p.activity || '').trim();
    const pic = String(p.pic || '').trim();
    if (!pic) throw new Error('Nama IT Support wajib diisi.');
    if (!activity) throw new Error('Deskripsi aktivitas / kendala wajib diisi.');

    const sheet = getDailyActivitySheet();
    const dateStr = daNormalizeDate(p.date) || daTodayStr();
    const id = daGenerateId(sheet);
    const status = DA_CONFIG.STATUSES.includes(p.status) ? p.status : 'Selesai';
    const sourceLabel = String(p.source || 'Dashboard').trim() + ' · ' + daNowTimestampStr();

    let docUrl = String(p.docUrl || '').trim();
    if (p.file && p.file.base64) {
      docUrl = daUploadDocFromPayload(p.file, id);
    } else if (p.telegramFileId) {
      docUrl = daSaveTelegramFile(p.telegramFileId, p.telegramFileName, id);
    }

    const row = [
      id,
      dateStr,
      pic,
      String(p.shift || 'Morning').trim(),
      String(p.type || 'Troubleshooting').trim(),
      String(p.category || 'Lainnya').trim(),
      String(p.location || '-').trim(),
      String(p.department || 'Internal IT').trim(),
      String(p.requesterPic || '').trim(),
      activity,
      status,
      String(p.notes || '').trim(),
      sourceLabel,
      docUrl
    ];

    const targetRow = Math.max(DA_CONFIG.DATA_START_ROW, sheet.getLastRow() + 1);
    const range = sheet.getRange(targetRow, 1, 1, DA_CONFIG.TOTAL_COLS);
    // Format tanggal sebagai teks agar tidak berubah menjadi serial date lokal.
    sheet.getRange(targetRow, 2).setNumberFormat('@');
    range.setValues([row]);

    SpreadsheetApp.flush();

    if (actor) {
      authLog_(actor, 'ADD_ACTIVITY', id, pic + ' · ' + activity.slice(0, 120));
    }

    return {
      success: true,
      message: 'Daily activity berhasil ditambahkan (' + id + ').',
      id: id,
      item: daParseRow(row, targetRow)
    };
  } catch (error) {
    return {
      success: false,
      message: error.message
    };
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function updateDailyActivity(payload, sessionToken) {
  const lock = LockService.getScriptLock();
  try {
    const actor = requireAuth_(sessionToken, ['admin', 'super_admin']);
    lock.waitLock(10000);

    const p = payload || {};
    const id = String(p.id || '').trim();
    if (!id) throw new Error('ID aktivitas tidak valid.');

    const sheet = getDailyActivitySheet();
    const rowNumber = daFindRowById(sheet, id);
    if (rowNumber === -1) throw new Error('Data "' + id + '" tidak ditemukan.');

    const existing = sheet.getRange(rowNumber, 1, 1, DA_CONFIG.TOTAL_COLS).getValues()[0];
    const pic = String(p.pic != null ? p.pic : existing[2]).trim();
    const activity = String(p.activity != null ? p.activity : existing[9]).trim();
    if (!pic) throw new Error('Nama IT Support wajib diisi.');
    if (!activity) throw new Error('Deskripsi aktivitas / kendala wajib diisi.');

    const status = p.status && DA_CONFIG.STATUSES.includes(p.status)
      ? p.status
      : (String(existing[10] || 'Selesai').trim());

    let docUrl = String(p.removeDoc ? '' : (p.docUrl != null ? p.docUrl : (existing[13] || ''))).trim();
    if (p.file && p.file.base64) {
      docUrl = daUploadDocFromPayload(p.file, id);
    }

    const updatedRow = [
      id,
      daNormalizeDate(p.date != null ? p.date : existing[1]),
      pic,
      String(p.shift != null ? p.shift : existing[3]).trim(),
      String(p.type != null ? p.type : existing[4]).trim(),
      String(p.category != null ? p.category : existing[5]).trim(),
      String(p.location != null ? p.location : existing[6]).trim(),
      String(p.department != null ? p.department : existing[7]).trim(),
      String(p.requesterPic != null ? p.requesterPic : existing[8]).trim(),
      activity,
      status,
      String(p.notes != null ? p.notes : existing[11]).trim(),
      String(existing[12] || ('Edit · ' + daNowTimestampStr())).trim(),
      docUrl
    ];

    sheet.getRange(rowNumber, 2).setNumberFormat('@');
    sheet.getRange(rowNumber, 1, 1, DA_CONFIG.TOTAL_COLS).setValues([updatedRow]);
    SpreadsheetApp.flush();

    authLog_(actor, 'UPDATE_ACTIVITY', id, pic + ' · ' + activity.slice(0, 120));

    return {
      success: true,
      message: 'Daily activity ' + id + ' berhasil diperbarui.',
      item: daParseRow(updatedRow, rowNumber)
    };
  } catch (error) {
    return authErrorResponse_(error);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function deleteDailyActivity(id, sessionToken) {
  const lock = LockService.getScriptLock();
  try {
    const actor = requireAuth_(sessionToken, ['admin', 'super_admin']);
    lock.waitLock(10000);

    const cleanId = String(id || '').trim();
    if (!cleanId) throw new Error('ID aktivitas tidak valid.');

    const sheet = getDailyActivitySheet();
    const rowNumber = daFindRowById(sheet, cleanId);
    if (rowNumber === -1) throw new Error('Data "' + cleanId + '" tidak ditemukan.');

    sheet.deleteRow(rowNumber);
    SpreadsheetApp.flush();

    authLog_(actor, 'DELETE_ACTIVITY', cleanId, 'Menghapus daily activity.');

    return {
      success: true,
      message: 'Daily activity ' + cleanId + ' berhasil dihapus.'
    };
  } catch (error) {
    return authErrorResponse_(error);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}


/* =========================================
   EXPORT PDF & EXCEL DAILY ACTIVITY
========================================= */

function daFormatDateDisplay(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? (m[3] + '/' + m[2] + '/' + m[1]) : String(dateStr || '-');
}

function exportDailyActivityPDF(filters, sessionToken) {
  try {
    const actor = requireAuth_(sessionToken, ['admin', 'super_admin']);
    const res = getDailyActivities(filters);
    if (!res.success) throw new Error(res.message);

    const logoDataUri = (typeof getReportLogoDataUri === 'function')
      ? getReportLogoDataUri()
      : '';
    const logoHtml = logoDataUri
      ? '<img src="' + logoDataUri + '" height="42" style="display:block;" alt="Logo">'
      : '<div style="font-weight:bold;color:#17365d;font-size:10px;padding:6px;">JSI</div>';

    const esc = v => String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const statusBg = s => {
      const k = String(s || '').toLowerCase();
      if (k === 'selesai') return '#dcfce7';
      if (k === 'proses') return '#fef3c7';
      if (k === 'pending') return '#fee2e2';
      return '#f1f5f9';
    };
    const statusFg = s => {
      const k = String(s || '').toLowerCase();
      if (k === 'selesai') return '#166534';
      if (k === 'proses') return '#92400e';
      if (k === 'pending') return '#991b1b';
      return '#334155';
    };

    const periodLabel = (filters && filters.month && filters.month !== 'all')
      ? filters.month
      : 'Semua Periode';

    const rowsHtml = res.items.length === 0
      ? '<tr><td colspan="11" style="text-align:center;padding:18px;color:#64748b;">Belum ada data daily activity pada filter ini.</td></tr>'
      : res.items.map((item, idx) => {
          const bg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
          const docCell = item.docUrl
            ? '<a href="' + esc(item.docUrl) + '" style="color:#1d4ed8;text-decoration:underline;">Lihat</a>'
            : '-';
          return '<tr bgcolor="' + bg + '">' +
            '<td style="text-align:center;">' + (idx + 1) + '</td>' +
            '<td style="text-align:center;white-space:nowrap;">' + esc(daFormatDateDisplay(item.date)) + '</td>' +
            '<td><b>' + esc(item.pic) + '</b><br><span style="color:#64748b;font-size:7.5px;">Shift: ' + esc(item.shift) + '</span></td>' +
            '<td>' + esc(item.type) + '</td>' +
            '<td>' + esc(item.category) + '</td>' +
            '<td>' + esc(item.location) + '</td>' +
            '<td>' + esc(item.department) + (item.requesterPic ? '<br><span style="color:#64748b;font-size:7.5px;">PIC: ' + esc(item.requesterPic) + '</span>' : '') + '</td>' +
            '<td>' + esc(item.activity) + '</td>' +
            '<td bgcolor="' + statusBg(item.status) + '" style="text-align:center;background-color:' + statusBg(item.status) + ';color:' + statusFg(item.status) + ';font-weight:bold;">' + esc(item.status) + '</td>' +
            '<td>' + esc(item.notes || '-') + '</td>' +
            '<td style="text-align:center;">' + docCell + '</td>' +
            '</tr>';
        }).join('');

    const html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>' +
      '@page { size: A4 landscape; margin: 10mm; }' +
      'body { font-family: Arial, sans-serif; font-size: 8.5px; color: #1e293b; margin: 0; }' +
      'table { width: 100%; border-collapse: collapse; }' +
      '.hdr { background: #17365d; color: #fff; margin-bottom: 12px; border-bottom: 3px solid #2f75b5; }' +
      '.hdr td { border: none; padding: 10px 14px; vertical-align: middle; }' +
      '.stats td { border: 1px solid #cbd5e1; padding: 6px 10px; text-align: center; background: #f8fafc; }' +
      '.data th { background: #dce6f1; color: #17365d; border: 1px solid #cbd5e1; padding: 6px 4px; font-size: 8px; }' +
      '.data td { border: 1px solid #cbd5e1; padding: 5px 4px; vertical-align: top; }' +
      '</style></head><body>' +
      '<table class="hdr" bgcolor="#17365d"><tr>' +
      '<td style="width:74px;"><div style="background:#fff;padding:4px;border-radius:4px;display:inline-block;">' + logoHtml + '</div></td>' +
      '<td><div style="font-size:16px;font-weight:bold;">LAPORAN DAILY ACTIVITY TIM IT</div><div style="color:#dbeafe;font-size:10px;">JSI Resort Megamendung &nbsp;|&nbsp; Periode: ' + esc(periodLabel) + '</div></td>' +
      '<td style="width:190px;text-align:right;color:#dbeafe;font-size:8.5px;">IT Department<br>Total Log: ' + res.stats.total + '<br>Dicetak: ' + esc(res.updatedAt) + '</td>' +
      '</tr></table>' +
      '<table class="stats" style="margin-bottom:10px;"><tr>' +
      '<td><b>Total Aktivitas</b><br><span style="font-size:13px;color:#17365d;">' + res.stats.total + '</span></td>' +
      '<td bgcolor="#dcfce7" style="background:#dcfce7;"><b>Selesai</b><br><span style="font-size:13px;color:#166534;">' + res.stats.done + '</span></td>' +
      '<td bgcolor="#fef3c7" style="background:#fef3c7;"><b>Proses</b><br><span style="font-size:13px;color:#92400e;">' + res.stats.progress + '</span></td>' +
      '<td bgcolor="#fee2e2" style="background:#fee2e2;"><b>Pending</b><br><span style="font-size:13px;color:#991b1b;">' + res.stats.pending + '</span></td>' +
      '</tr></table>' +
      '<table class="data"><thead><tr>' +
      '<th style="width:24px;">No</th><th style="width:58px;">Tanggal</th><th style="width:72px;">IT Support</th>' +
      '<th style="width:70px;">Jenis</th><th style="width:76px;">Kategori</th><th style="width:72px;">Lokasi</th>' +
      '<th style="width:68px;">Dept.</th><th>Aktivitas / Kendala</th><th style="width:52px;">Status</th><th style="width:90px;">Tindak Lanjut</th><th style="width:46px;">Dok.</th>' +
      '</tr></thead><tbody>' + rowsHtml + '</tbody></table>' +
      '<table style="margin-top:22px;page-break-inside:avoid;"><tr>' +
      '<td style="border:none;width:50%;text-align:center;">Dibuat oleh,<br><b>IT Support</b><div style="height:44px;"></div><div style="border-bottom:1px solid #334155;width:180px;margin:0 auto;"></div></td>' +
      '<td style="border:none;width:50%;text-align:center;">Mengetahui,<br><b>' + esc((CONFIG.SIGNATURES && CONFIG.SIGNATURES.IT) || 'Head of Department IT') + '</b><div style="height:44px;"></div><div style="border-bottom:1px solid #334155;width:180px;margin:0 auto;"></div></td>' +
      '</tr></table></body></html>';

    const suffix = (filters && filters.month && filters.month !== 'all') ? filters.month : daTodayStr();
    const pdfBlob = Utilities.newBlob(html, 'text/html', 'Daily_Activity.html')
      .getAs(MimeType.PDF)
      .setName('Daily_Activity_IT_' + suffix + '.pdf');

    authLog_(actor, 'EXPORT_PDF', 'DailyActivity / ' + suffix, 'Export laporan daily activity PDF.');

    return {
      success: true,
      filename: pdfBlob.getName(),
      mimeType: 'application/pdf',
      base64: Utilities.base64Encode(pdfBlob.getBytes())
    };
  } catch (error) {
    return authErrorResponse_(error);
  }
}

function exportDailyActivityExcel(filters, sessionToken) {
  let tempSs = null;
  try {
    const actor = requireAuth_(sessionToken, ['admin', 'super_admin']);
    const res = getDailyActivities(filters);
    if (!res.success) throw new Error(res.message);

    const suffix = (filters && filters.month && filters.month !== 'all') ? filters.month : daTodayStr();
    tempSs = SpreadsheetApp.create('TEMP_Daily_Activity_IT_' + suffix);
    const sheet = tempSs.getSheets()[0];
    sheet.setName('Daily Activity');

    const headers = [
      'ID', 'Tanggal', 'Nama IT Support', 'Shift', 'Jenis',
      'Kategori', 'Lokasi / Area', 'Dept. Peminta', 'PIC Peminta',
      'Aktivitas / Kendala', 'Status', 'Tindak Lanjut / Catatan', 'Sumber / Diinput',
      'Dokumentasi'
    ];

    sheet.getRange(1, 1, 1, headers.length).merge()
      .setValue('LAPORAN DAILY ACTIVITY TIM IT — JSI RESORT MEGAMENDUNG')
      .setBackground('#17365d').setFontColor('#ffffff').setFontWeight('bold')
      .setHorizontalAlignment('center').setVerticalAlignment('middle');
    sheet.setRowHeight(1, 30);

    sheet.getRange(3, 1, 1, headers.length)
      .setValues([headers])
      .setBackground('#dce6f1').setFontColor('#17365d').setFontWeight('bold')
      .setHorizontalAlignment('center').setVerticalAlignment('middle');

    if (res.items.length > 0) {
      const rows = res.items.map(item => [
        item.id, item.date, item.pic, item.shift, item.type,
        item.category, item.location, item.department, item.requesterPic || '',
        item.activity, item.status, item.notes, item.source, item.docUrl || ''
      ]);
      sheet.getRange(4, 1, rows.length, headers.length)
        .setValues(rows)
        .setVerticalAlignment('top')
        .setWrap(true)
        .setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
    }

    sheet.setFrozenRows(3);
    sheet.autoResizeColumns(1, Math.min(9, headers.length));
    sheet.setColumnWidth(10, 300);
    sheet.setColumnWidth(12, 220);
    SpreadsheetApp.flush();

    const exportUrl =
      'https://www.googleapis.com/drive/v3/files/' +
      tempSs.getId() +
      '/export?mimeType=' +
      encodeURIComponent('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

    const response = UrlFetchApp.fetch(exportUrl, {
      method: 'get',
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    });

    if (response.getResponseCode() !== 200) {
      throw new Error('Gagal ekspor Excel: HTTP ' + response.getResponseCode());
    }

    const filename = 'Daily_Activity_IT_' + suffix + '.xlsx';
    authLog_(actor, 'EXPORT_EXCEL', 'DailyActivity / ' + suffix, 'Export laporan daily activity Excel.');
    return {
      success: true,
      filename: filename,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      base64: Utilities.base64Encode(response.getBlob().getBytes())
    };
  } catch (error) {
    return authErrorResponse_(error);
  } finally {
    if (tempSs) {
      try {
        DriveApp.getFileById(tempSs.getId()).setTrashed(true);
      } catch (e) {
        console.error('Gagal hapus temp Daily Activity: ' + e);
      }
    }
  }
}
