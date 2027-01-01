const CONFIG = {
  SPREADSHEET_ID: '1086wmY8qLePG8objeZRZVjS6fE1QQN4Sax-kzQehjQ0',

  MONTHS: {
    '2026-12': 'Desember 2026',
    '2027-01': 'Januari 2027',
    '2027-02': 'Februari 2027',
    '2027-03': 'Maret 2027',
    '2027-04': 'April 2027',
    '2027-05': 'Mei 2027'
  },

  NAME_COLUMN: 2,
  DATE_START_COLUMN: 3,
  MAX_DAYS: 31,

  HEADER_SEARCH_START: 1,
  HEADER_SEARCH_END: 15,

  // Batas default hanya sebagai referensi; pembacaan anggota sekarang dinamis.
  TEAM_SIZE: 5,

  STATUSES: ['', 'ON', 'OFF', 'I', 'SB', 'NS', '1'],

  // ID file logo JSI Resort Megamendung di Google Drive.
  // Kosongkan jika laporan tidak menggunakan gambar logo.
  LOGO_FILE_ID: '17M35dekr60GQrjokCnP0F7ClA0MbKIxV',

  TIMEZONE: 'Asia/Jakarta',

  SIGNATURES: {
    IT: 'Head of Department IT',
    HC: 'Human Capital'
  }
};


/* =========================================
   KALENDER NASIONAL INDONESIA
========================================= */

// Daftar tanggal menggunakan format yyyy-MM-dd.
// Jenis NATIONAL = libur nasional.
// Jenis COLLECTIVE = cuti bersama.

const NATIONAL_HOLIDAYS = {
  '2026-12-25': 'Hari Raya Natal',

  '2027-01-01': 'Tahun Baru 2027 Masehi',
  '2027-01-05': 'Isra Mikraj Nabi Muhammad SAW',

  '2027-02-06': 'Tahun Baru Imlek 2578 Kongzili',

  '2027-03-08': 'Hari Suci Nyepi (Tahun Baru Saka 1949)',
  '2027-03-10': 'Hari Raya Idulfitri 1448 Hijriah',
  '2027-03-11': 'Hari Raya Idulfitri 1448 Hijriah',
  '2027-03-26': 'Wafat Yesus Kristus',
  '2027-03-28': 'Kebangkitan Yesus Kristus (Paskah)',

  '2027-05-01': 'Hari Buruh Internasional',
  '2027-05-06': 'Kenaikan Yesus Kristus',
  '2027-05-17': 'Hari Raya Iduladha 1448 Hijriah',
  '2027-05-20': 'Hari Raya Waisak 2571 BE'
};

const COLLECTIVE_LEAVES = {
  '2026-12-24': 'Cuti Bersama Hari Raya Natal',

  '2027-02-05': 'Cuti Bersama Tahun Baru Imlek',
  '2027-03-09': 'Cuti Bersama Idulfitri 1448 H',
  '2027-03-12': 'Cuti Bersama Idulfitri 1448 H',
  '2027-03-15': 'Cuti Bersama Idulfitri 1448 H',
  '2027-03-25': 'Cuti Bersama Wafat Yesus Kristus',
  '2027-05-18': 'Cuti Bersama Iduladha 1448 H',
  '2027-05-19': 'Cuti Bersama Hari Raya Waisak'
};


/* =========================================
   WEB APP DAN HTML
========================================= */

function doGet() {
  const template = HtmlService.createTemplateFromFile('Index');

  return template
    .evaluate()
    .setTitle('Jadwal & Rekap Tim IT')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}


/* =========================================
   KONEKSI SPREADSHEET
========================================= */

let _cachedSpreadsheet = null;

function getSpreadsheet() {
  if (_cachedSpreadsheet) return _cachedSpreadsheet;

  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active && active.getId() === CONFIG.SPREADSHEET_ID) {
    _cachedSpreadsheet = active;
    return active;
  }

  _cachedSpreadsheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  return _cachedSpreadsheet;
}

function validateMonth(monthKey) {
  if (!Object.prototype.hasOwnProperty.call(CONFIG.MONTHS, monthKey)) {
    throw new Error('Periode tidak terdaftar: ' + monthKey);
  }
}

function getMonthSheet(monthKey) {
  validateMonth(monthKey);

  const sheetName = CONFIG.MONTHS[monthKey];
  const sheet = getSpreadsheet().getSheetByName(sheetName);

  if (!sheet) {
    throw new Error('Sheet "' + sheetName + '" tidak ditemukan.');
  }

  return sheet;
}

function getDaysInMonth(monthKey) {
  validateMonth(monthKey);

  const parts = monthKey.split('-');

  return new Date(
    Number(parts[0]),
    Number(parts[1]),
    0
  ).getDate();
}


/* =========================================
   MENCARI HEADER TANGGAL
========================================= */

function findHeaderRow(sheet, monthKey) {
  const lastRow = Math.min(
    CONFIG.HEADER_SEARCH_END,
    sheet.getLastRow()
  );

  if (lastRow < CONFIG.HEADER_SEARCH_START) {
    throw new Error('Header tanggal tidak ditemukan.');
  }

  const totalDays = monthKey
    ? getDaysInMonth(monthKey)
    : CONFIG.MAX_DAYS;

  const values = sheet.getRange(
    CONFIG.HEADER_SEARCH_START,
    CONFIG.DATE_START_COLUMN,
    lastRow - CONFIG.HEADER_SEARCH_START + 1,
    totalDays
  ).getDisplayValues();

  const minimumDateCount = Math.min(20, totalDays);

  for (let i = 0; i < values.length; i++) {
    const dateCount = values[i].filter(value => {
      const number = Number(String(value).trim());

      return Number.isInteger(number) &&
        number >= 1 &&
        number <= totalDays;
    }).length;

    if (dateCount >= minimumDateCount) {
      return CONFIG.HEADER_SEARCH_START + i;
    }
  }

  throw new Error('Baris header tanggal tidak ditemukan.');
}


/* =========================================
   DATA KALENDER NASIONAL
========================================= */

function getHolidayInformation(dateString) {
  if (NATIONAL_HOLIDAYS[dateString]) {
    return {
      isHoliday: true,
      isCollectiveLeave: false,
      holidayType: 'NATIONAL',
      holidayName: NATIONAL_HOLIDAYS[dateString]
    };
  }

  if (COLLECTIVE_LEAVES[dateString]) {
    return {
      isHoliday: false,
      isCollectiveLeave: true,
      holidayType: 'COLLECTIVE',
      holidayName: COLLECTIVE_LEAVES[dateString]
    };
  }

  return {
    isHoliday: false,
    isCollectiveLeave: false,
    holidayType: '',
    holidayName: ''
  };
}


/* =========================================
   DATA KALENDER
========================================= */

function getCalendarDays(monthKey, sheet, headerRow) {
  const parts = monthKey.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const totalDays = getDaysInMonth(monthKey);

  const dayNames = [
    'Minggu',
    'Senin',
    'Selasa',
    'Rabu',
    'Kamis',
    'Jumat',
    'Sabtu'
  ];

  const calendar = [];

  const monthPadded = String(month).padStart(2, '0');

  for (let day = 1; day <= totalDays; day++) {
    const date = new Date(year, month - 1, day);
    const dayIndex = date.getDay();
    const dateString = year + '-' + monthPadded + '-' + String(day).padStart(2, '0');

    const holiday = getHolidayInformation(dateString);
    const isSunday = dayIndex === 0;

    // Merah untuk Minggu, libur nasional,
    // dan cuti bersama.
    const isRed =
      isSunday ||
      holiday.isHoliday ||
      holiday.isCollectiveLeave;

    calendar.push({
      day: day,
      date: dateString,

      dayName: dayNames[dayIndex],
      shortDay: dayNames[dayIndex].substring(0, 3),

      isSunday: isSunday,

      isHoliday: holiday.isHoliday,
      isCollectiveLeave: holiday.isCollectiveLeave,

      holidayType: holiday.holidayType,
      holidayName: holiday.holidayName,

      isRed: isRed
    });
  }

  return calendar;
}


/* =========================================
   NORMALISASI DAN REKAP STATUS
========================================= */

function normalizeStatus(value) {
  return String(value == null ? '' : value)
    .trim()
    .toUpperCase();
}

function isSummaryRowName(name) {
  const value = String(name || '').trim().toUpperCase();

  const excludedNames = [
    'KODE', 'ON', 'OFF', 'I', 'SB', 'NS', '1'
  ];

  return excludedNames.includes(value) ||
    /^(TOTAL\b|JUMLAH\b|REKAP\b)/.test(value);
}

function calculateSummary(shifts) {
  const count = status =>
    shifts.filter(value => normalizeStatus(value) === status).length;

  return {
    totalON: count('ON'),
    totalOFF: count('OFF'),
    totalI: count('I'),
    totalSB: count('SB'),
    totalNS: count('NS'),

    totalOther: shifts.filter(value => {
      const status = normalizeStatus(value);

      return status !== '' &&
        !['ON', 'OFF', 'I', 'SB', 'NS'].includes(status);
    }).length
  };
}

function sumMembers(members, key) {
  return members.reduce((total, member) => {
    return total + (Number(member[key]) || 0);
  }, 0);
}


/* =========================================
   MENGAMBIL DATA JADWAL
========================================= */

function getTeamMemberNames(monthKey) {
  try {
    const sheet = getMonthSheet(monthKey);
    const headerRow = findHeaderRow(sheet, monthKey);
    const firstDataRow = headerRow + 1;
    const lastRow = sheet.getLastRow();
    if (lastRow < firstDataRow) return [];

    const readRows = Math.min(lastRow - firstDataRow + 1, 50);
    const names = sheet.getRange(firstDataRow, CONFIG.NAME_COLUMN, readRows, 1).getDisplayValues();
    const result = [];

    for (let i = 0; i < names.length; i++) {
      const name = String(names[i][0] || '').trim();
      if (!name || isSummaryRowName(name)) break;
      result.push(name);
    }
    return result;
  } catch (e) {
    return [];
  }
}

function getSchedule(monthKey, sessionToken) {
  try {
    requireAuth_(sessionToken, ['super_admin']);
    return getScheduleInternal_(monthKey);
  } catch (error) {
    return authErrorResponse_(error);
  }
}

function getScheduleInternal_(monthKey) {
  try {
    const sheet = getMonthSheet(monthKey);
    const headerRow = findHeaderRow(sheet, monthKey);

    const firstDataRow = headerRow + 1;
    const lastRow = sheet.getLastRow();
    const totalDays = getDaysInMonth(monthKey);

    if (lastRow < firstDataRow) {
      throw new Error('Data anggota belum tersedia.');
    }

    const totalCols = CONFIG.DATE_START_COLUMN + totalDays - 1;
    const nameIdx = CONFIG.NAME_COLUMN - 1;
    const dateStartIdx = CONFIG.DATE_START_COLUMN - 1;

    // Baca blok awal maks. 60 baris dalam satu panggilan agar sheet hasil ekspor Excel (1000+ baris kosong) tidak lambat.
    const availableRows = lastRow - firstDataRow + 1;
    const initialRows = Math.min(availableRows, 60);
    let grid = sheet.getRange(firstDataRow, 1, initialRows, totalCols).getDisplayValues();

    let hitBoundary = false;
    const members = [];

    const parseGridSlice = (rows, startRowNumber) => {
      for (let i = 0; i < rows.length; i++) {
        const name = String(rows[i][nameIdx] || '').trim();
        if (!name || isSummaryRowName(name)) {
          hitBoundary = true;
          break;
        }
        const rawShifts = rows[i].slice(dateStartIdx, dateStartIdx + totalDays);
        const shifts = rawShifts.map(normalizeStatus);
        const summary = calculateSummary(shifts);
        members.push({
          rowNumber: startRowNumber + i,
          name: name,
          shifts: shifts,
          ...summary
        });
      }
    };

    parseGridSlice(grid, firstDataRow);

    if (!hitBoundary && availableRows > initialRows) {
      const restRows = availableRows - initialRows;
      const restGrid = sheet.getRange(firstDataRow + initialRows, 1, restRows, totalCols).getDisplayValues();
      parseGridSlice(restGrid, firstDataRow + initialRows);
    }

    if (members.length === 0) {
      throw new Error('Tidak ada data anggota yang ditemukan.');
    }

    // Dinamis: menampilkan semua anggota yang ada pada sheet bulan tersebut.
    const team = members;

    const memberSummary = team.map(member => ({
      rowNumber: member.rowNumber,
      name: member.name,
      totalON: member.totalON,
      totalOFF: member.totalOFF,
      totalI: member.totalI,
      totalSB: member.totalSB,
      totalNS: member.totalNS,
      totalOther: member.totalOther
    }));

    const stats = {
      totalMembers: team.length,
      totalON: sumMembers(team, 'totalON'),
      totalOFF: sumMembers(team, 'totalOFF'),
      totalI: sumMembers(team, 'totalI'),
      totalSB: sumMembers(team, 'totalSB'),
      totalNS: sumMembers(team, 'totalNS'),
      totalOther: sumMembers(team, 'totalOther')
    };

    const calendar = getCalendarDays(monthKey);

    return {
      success: true,
      month: monthKey,
      monthName: CONFIG.MONTHS[monthKey],
      sheetName: sheet.getName(),
      totalDays: totalDays,

      days: calendar.map(item => item.day),

      calendar: calendar,
      members: members,
      team: team,
      memberSummary: memberSummary,
      stats: stats,

      updatedAt: Utilities.formatDate(
        new Date(),
        CONFIG.TIMEZONE,
        'dd/MM/yyyy HH:mm:ss'
      )
    };

  } catch (error) {
    return {
      success: false,
      message: error.message
    };
  }
}


/* =========================================
   MENGAMBIL SEMUA BULAN (DES 2026 - MEI 2027)
========================================= */

function getAllSchedules(sessionToken) {
  try {
    requireAuth_(sessionToken, ['super_admin']);
    const keys = Object.keys(CONFIG.MONTHS || {});
    const months = [];

    for (let i = 0; i < keys.length; i++) {
      const monthKey = keys[i];
      const res = getScheduleInternal_(monthKey);
      if (res && res.success) {
        months.push(res);
      }
    }

    if (months.length === 0) {
      throw new Error('Tidak ada sheet jadwal bulan yang berhasil dimuat.');
    }

    return {
      success: true,
      months: months,
      sheetName: months.length + ' Sheet (' + months.map(m => m.monthName).join(', ') + ')',
      updatedAt: Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm:ss')
    };
  } catch (error) {
    return authErrorResponse_(error);
  }
}


/* =========================================
   DATA RINGKAS: IT ON DUTY HARI INI (PUBLIK)
   Hanya mengembalikan nama yang berstatus ON hari ini.
========================================= */

function getTodayOnDuty() {
  try {
    const todayIso = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
    const monthKey = todayIso.slice(0, 7);

    if (!CONFIG.MONTHS || !Object.prototype.hasOwnProperty.call(CONFIG.MONTHS, monthKey)) {
      return {
        success: true,
        available: false,
        date: todayIso,
        dayLabel: todayIso,
        onDuty: [],
        count: 0,
        message: 'Jadwal bulan ini belum tersedia.',
        updatedAt: Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm:ss')
      };
    }

    const sched = getScheduleInternal_(monthKey);
    if (!sched || !sched.success) {
      return {
        success: false,
        message: (sched && sched.message) || 'Gagal memuat jadwal hari ini.'
      };
    }

    const cal = Array.isArray(sched.calendar) ? sched.calendar : [];
    const dayIdx = cal.findIndex(function (d) { return String(d.date || '') === todayIso; });
    if (dayIdx === -1) {
      return {
        success: true,
        available: false,
        date: todayIso,
        dayLabel: todayIso,
        onDuty: [],
        count: 0,
        message: 'Tanggal hari ini belum tersedia di jadwal.',
        updatedAt: sched.updatedAt
      };
    }

    const dayInfo = cal[dayIdx];
    const team = Array.isArray(sched.team) ? sched.team : [];
    const onDuty = [];
    for (let i = 0; i < team.length; i++) {
      const m = team[i];
      const st = normalizeStatus(m.shifts && m.shifts[dayIdx] ? m.shifts[dayIdx] : '');
      if (st === 'ON' && m.name) {
        onDuty.push(String(m.name).trim());
      }
    }

    return {
      success: true,
      available: true,
      date: todayIso,
      dayLabel: (dayInfo.dayName || '') + ', ' + dayInfo.day + ' ' + (sched.monthName || ''),
      onDuty: onDuty,
      count: onDuty.length,
      updatedAt: sched.updatedAt
    };
  } catch (error) {
    return {
      success: false,
      message: error && error.message ? error.message : 'Gagal memuat daftar IT bertugas hari ini.'
    };
  }
}


/* =========================================
   DATA JADWAL TIM
========================================= */

function getTeamSchedule(monthKey, sessionToken) {
  try {
    requireAuth_(sessionToken, ['super_admin']);
  } catch (error) {
    return authErrorResponse_(error);
  }
  const result = getScheduleInternal_(monthKey);

  if (!result.success) return result;

  return {
    success: true,
    month: result.month,
    monthName: result.monthName,
    totalDays: result.totalDays,
    calendar: result.calendar,
    team: result.team,
    stats: result.stats,
    updatedAt: result.updatedAt
  };
}


/* =========================================
   DATA REKAP ANGGOTA
========================================= */

function getMemberRecap(monthKey, sessionToken) {
  try {
    requireAuth_(sessionToken, ['super_admin']);
  } catch (error) {
    return authErrorResponse_(error);
  }
  const result = getScheduleInternal_(monthKey);

  if (!result.success) return result;

  return {
    success: true,
    month: result.month,
    monthName: result.monthName,
    memberSummary: result.memberSummary,
    stats: result.stats,
    updatedAt: result.updatedAt
  };
}


/* =========================================
   MEMPERBARUI SHIFT
========================================= */

function updateShift(rowNumber, day, status, monthKey, sessionToken) {
  try {
    const actor = requireAuth_(sessionToken, ['super_admin']);
    return updateShiftInternal_(rowNumber, day, status, monthKey, actor);
  } catch (error) {
    return authErrorResponse_(error);
  }
}

function updateShiftInternal_(rowNumber, day, status, monthKey, actor) {
  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    const sheet = getMonthSheet(monthKey);
    const headerRow = findHeaderRow(sheet, monthKey);

    const firstDataRow = headerRow + 1;
    const totalDays = getDaysInMonth(monthKey);

    rowNumber = Number(rowNumber);
    day = Number(day);
    status = normalizeStatus(status);

    if (
      !Number.isInteger(rowNumber) ||
      rowNumber < firstDataRow ||
      rowNumber > sheet.getLastRow()
    ) {
      throw new Error('Baris anggota tidak valid.');
    }

    if (
      !Number.isInteger(day) ||
      day < 1 ||
      day > totalDays
    ) {
      throw new Error('Tanggal tidak valid.');
    }

    if (!CONFIG.STATUSES.includes(status)) {
      throw new Error('Status shift tidak dikenal.');
    }

    const name = String(
      sheet.getRange(rowNumber, CONFIG.NAME_COLUMN)
        .getDisplayValue() || ''
    ).trim();

    if (!name || isSummaryRowName(name)) {
      throw new Error('Baris tersebut bukan data anggota.');
    }

    const column = CONFIG.DATE_START_COLUMN + day - 1;

    sheet.getRange(rowNumber, column).setValue(status);

    SpreadsheetApp.flush();

    if (actor) {
      authLog_(actor, 'UPDATE_SHIFT', monthKey + ' / ' + name, 'Tanggal ' + day + ' -> ' + (status || '-'));
    }

    return {
      success: true,
      message: 'Jadwal berhasil diperbarui.',
      rowNumber: rowNumber,
      name: name,
      day: day,
      status: status,
      month: monthKey
    };

  } catch (error) {
    return {
      success: false,
      message: error.message
    };

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


/* =========================================
   KELOLA ANGGOTA (TAMBAH / EDIT / HAPUS)
========================================= */

function columnToLetter(colIndex) {
  let letter = '';
  let num = Number(colIndex);

  while (num > 0) {
    const rem = (num - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    num = Math.floor((num - 1) / 26);
  }

  return letter;
}

function findMemberBlock(sheet, monthKey) {
  const headerRow = findHeaderRow(sheet, monthKey);
  const firstDataRow = headerRow + 1;
  const lastRow = sheet.getLastRow();

  if (lastRow < firstDataRow) {
    return {
      headerRow: headerRow,
      firstDataRow: firstDataRow,
      lastMemberRow: firstDataRow - 1,
      memberCount: 0
    };
  }

  const totalRows = lastRow - firstDataRow + 1;
  const names = sheet.getRange(
    firstDataRow,
    CONFIG.NAME_COLUMN,
    totalRows,
    1
  ).getDisplayValues();

  let lastMemberRow = firstDataRow - 1;
  let memberCount = 0;

  for (let i = 0; i < totalRows; i++) {
    const name = String(names[i][0] || '').trim();
    if (!name || isSummaryRowName(name)) break;
    lastMemberRow = firstDataRow + i;
    memberCount++;
  }

  return {
    headerRow: headerRow,
    firstDataRow: firstDataRow,
    lastMemberRow: lastMemberRow,
    memberCount: memberCount
  };
}

function renumberMembers(sheet, firstDataRow, lastMemberRow) {
  if (lastMemberRow < firstDataRow) return;
  const count = lastMemberRow - firstDataRow + 1;
  const numbers = [];

  for (let i = 1; i <= count; i++) {
    numbers.push([i]);
  }

  sheet.getRange(firstDataRow, 1, count, 1).setValues(numbers);
}

function rebuildDailySummaryFormulas(sheet, firstDataRow, lastMemberRow, totalDays) {
  if (lastMemberRow < firstDataRow) return;

  const lastRow = sheet.getLastRow();
  const searchStart = lastMemberRow + 1;
  if (lastRow < searchStart) return;

  const codes = sheet.getRange(
    searchStart,
    1,
    lastRow - searchStart + 1,
    1
  ).getDisplayValues();

  const statusCodes = ['ON', 'OFF', 'I', 'SB', 'NS'];

  for (let i = 0; i < codes.length; i++) {
    const code = String(codes[i][0] || '').trim().toUpperCase();
    if (!statusCodes.includes(code)) continue;

    const row = searchStart + i;
    const formulas = [];

    for (let d = 0; d < totalDays; d++) {
      const colLetter = columnToLetter(CONFIG.DATE_START_COLUMN + d);
      formulas.push('=COUNTIF(' + colLetter + firstDataRow + ':' + colLetter + lastMemberRow + ',"' + code + '")');
    }

    sheet.getRange(row, CONFIG.DATE_START_COLUMN, 1, totalDays).setFormulas([formulas]);

    const firstLetter = columnToLetter(CONFIG.DATE_START_COLUMN);
    const lastLetter = columnToLetter(CONFIG.DATE_START_COLUMN + totalDays - 1);
    sheet.getRange(row, CONFIG.DATE_START_COLUMN + totalDays)
      .setFormula('=SUM(' + firstLetter + row + ':' + lastLetter + row + ')');
  }
}

function addMember(name, monthKey, sessionToken) {
  const lock = LockService.getScriptLock();

  try {
    const actor = requireAuth_(sessionToken, ['super_admin']);
    lock.waitLock(10000);

    const cleanName = String(name == null ? '' : name).trim();
    if (!cleanName) {
      throw new Error('Nama anggota tidak boleh kosong.');
    }

    if (isSummaryRowName(cleanName)) {
      throw new Error('Nama anggota tidak valid.');
    }

    const sheet = getMonthSheet(monthKey);
    const totalDays = getDaysInMonth(monthKey);
    const block = findMemberBlock(sheet, monthKey);

    if (block.memberCount === 0) {
      throw new Error('Struktur tabel anggota tidak ditemukan pada sheet ini.');
    }

    const sourceRow = block.lastMemberRow;
    const newRow = sourceRow + 1;
    const totalTableCols = CONFIG.DATE_START_COLUMN + totalDays + 4; // 5 kolom rekap di kanan

    sheet.insertRowAfter(sourceRow);

    // Salin format, border, dropdown validasi, dan rumus rekap dari baris anggota terakhir.
    sheet.getRange(sourceRow, 1, 1, totalTableCols)
      .copyTo(sheet.getRange(newRow, 1, 1, totalTableCols), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);

    sheet.getRange(sourceRow, CONFIG.DATE_START_COLUMN, 1, totalDays)
      .copyTo(sheet.getRange(newRow, CONFIG.DATE_START_COLUMN, 1, totalDays), SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);

    // Set nomor urut, nama anggota baru, dan kosongkan isi jadwal.
    const newNumber = block.memberCount + 1;
    sheet.getRange(newRow, 1).setValue(newNumber);
    sheet.getRange(newRow, CONFIG.NAME_COLUMN).setValue(cleanName);
    sheet.getRange(newRow, CONFIG.DATE_START_COLUMN, 1, totalDays).clearContent();

    // Pasang rumus rekap per anggota (ON / OFF / I / SB / NS).
    const firstLetter = columnToLetter(CONFIG.DATE_START_COLUMN);
    const lastLetter = columnToLetter(CONFIG.DATE_START_COLUMN + totalDays - 1);
    const summaryFormulas = [
      '=COUNTIF(' + firstLetter + newRow + ':' + lastLetter + newRow + ',"ON")',
      '=COUNTIF(' + firstLetter + newRow + ':' + lastLetter + newRow + ',"OFF")',
      '=COUNTIF(' + firstLetter + newRow + ':' + lastLetter + newRow + ',"I")',
      '=COUNTIF(' + firstLetter + newRow + ':' + lastLetter + newRow + ',"SB")',
      '=COUNTIF(' + firstLetter + newRow + ':' + lastLetter + newRow + ',"NS")'
    ];
    sheet.getRange(newRow, CONFIG.DATE_START_COLUMN + totalDays, 1, 5).setFormulas([summaryFormulas]);

    // Perbarui rumus total harian agar mencakup anggota baru.
    rebuildDailySummaryFormulas(sheet, block.firstDataRow, newRow, totalDays);

    SpreadsheetApp.flush();

    authLog_(actor, 'ADD_MEMBER', monthKey, 'Menambah anggota "' + cleanName + '".');

    return {
      success: true,
      message: 'Anggota "' + cleanName + '" berhasil ditambahkan.',
      schedule: getScheduleInternal_(monthKey)
    };

  } catch (error) {
    return authErrorResponse_(error);

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}

function renameMember(rowNumber, newName, monthKey, sessionToken) {
  const lock = LockService.getScriptLock();

  try {
    const actor = requireAuth_(sessionToken, ['super_admin']);
    lock.waitLock(10000);

    const cleanName = String(newName == null ? '' : newName).trim();
    if (!cleanName) {
      throw new Error('Nama anggota tidak boleh kosong.');
    }

    if (isSummaryRowName(cleanName)) {
      throw new Error('Nama anggota tidak valid.');
    }

    const sheet = getMonthSheet(monthKey);
    const block = findMemberBlock(sheet, monthKey);
    const targetRow = Number(rowNumber);

    if (
      !Number.isInteger(targetRow) ||
      targetRow < block.firstDataRow ||
      targetRow > block.lastMemberRow
    ) {
      throw new Error('Baris anggota tidak valid.');
    }

    sheet.getRange(targetRow, CONFIG.NAME_COLUMN).setValue(cleanName);
    SpreadsheetApp.flush();

    authLog_(actor, 'RENAME_MEMBER', monthKey + ' / Row ' + targetRow, 'Mengubah nama menjadi "' + cleanName + '".');

    return {
      success: true,
      message: 'Nama anggota berhasil diubah menjadi "' + cleanName + '".',
      schedule: getScheduleInternal_(monthKey)
    };

  } catch (error) {
    return authErrorResponse_(error);

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}

function removeMember(rowNumber, monthKey, sessionToken) {
  const lock = LockService.getScriptLock();

  try {
    const actor = requireAuth_(sessionToken, ['super_admin']);
    lock.waitLock(10000);

    const sheet = getMonthSheet(monthKey);
    const totalDays = getDaysInMonth(monthKey);
    const block = findMemberBlock(sheet, monthKey);
    const targetRow = Number(rowNumber);

    if (block.memberCount <= 1) {
      throw new Error('Minimal harus tersisa 1 anggota pada jadwal.');
    }

    if (
      !Number.isInteger(targetRow) ||
      targetRow < block.firstDataRow ||
      targetRow > block.lastMemberRow
    ) {
      throw new Error('Baris anggota tidak valid.');
    }

    const removedName = String(
      sheet.getRange(targetRow, CONFIG.NAME_COLUMN).getDisplayValue() || ''
    ).trim();

    sheet.deleteRow(targetRow);

    const newLastMemberRow = block.lastMemberRow - 1;
    renumberMembers(sheet, block.firstDataRow, newLastMemberRow);
    rebuildDailySummaryFormulas(sheet, block.firstDataRow, newLastMemberRow, totalDays);

    SpreadsheetApp.flush();

    authLog_(actor, 'REMOVE_MEMBER', monthKey, 'Menghapus anggota "' + removedName + '".');

    return {
      success: true,
      message: 'Anggota "' + removedName + '" berhasil dihapus dari ' + CONFIG.MONTHS[monthKey] + '.',
      schedule: getScheduleInternal_(monthKey)
    };

  } catch (error) {
    return authErrorResponse_(error);

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


/* =========================================
   DATA LAPORAN
========================================= */

function getReportData(monthKey) {
  const result = getScheduleInternal_(monthKey);

  if (!result.success) {
    throw new Error(result.message);
  }

  return result;
}


/* =========================================
   LOGO LAPORAN (OPSIONAL)
========================================= */

function getReportLogoDataUri() {
  const fileId = String(CONFIG.LOGO_FILE_ID || '').trim();
  if (!fileId) return '';

  const cacheKey = 'report_logo_' + fileId;
  try {
    const cached = CacheService.getScriptCache().get(cacheKey);
    if (cached) return cached;
  } catch (e) {
    // Abaikan jika CacheService tidak tersedia.
  }

  const saveCache = uri => {
    if (uri && uri.length <= 95000) {
      try {
        CacheService.getScriptCache().put(cacheKey, uri, 21600);
      } catch (e) {}
    }
    return uri;
  };

  const normalizeMime = (rawMime, fileName) => {
    const mime = String(rawMime || '').toLowerCase();
    const name = String(fileName || '').toLowerCase();

    if (mime === 'image/png' || mime === 'image/x-png') return 'image/png';
    if (mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/pjpeg') return 'image/jpeg';
    if (mime === 'image/webp') return 'image/webp';
    if (mime === 'image/gif') return 'image/gif';

    if (name.endsWith('.png')) return 'image/png';
    if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
    if (name.endsWith('.webp')) return 'image/webp';
    if (name.endsWith('.gif')) return 'image/gif';

    return '';
  };

  // Cara 1: Baca langsung dari Google Drive (tidak perlu UrlFetchApp).
  try {
    const file = DriveApp.getFileById(fileId);
    const blob = file.getBlob();
    const contentType = normalizeMime(blob.getContentType(), file.getName());
    const bytes = blob.getBytes();

    if (contentType && bytes && bytes.length > 0 && bytes.length <= 1500000) {
      return saveCache('data:' + contentType + ';base64,' + Utilities.base64Encode(bytes));
    }

    if (bytes && bytes.length > 1500000) {
      console.warn('Ukuran logo besar (' + bytes.length + ' bytes), mencoba thumbnail.');
    } else if (!contentType) {
      console.warn('Tipe MIME logo tidak dikenali: ' + blob.getContentType() + ' (' + file.getName() + ')');
    }
  } catch (driveError) {
    console.error('DriveApp gagal memuat logo: ' + driveError.message);
  }

  // Cara 2 (fallback): Ambil versi thumbnail yang sudah diperkecil dari Drive.
  try {
    const thumbUrl = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(fileId) + '&sz=w400';
    const resp = UrlFetchApp.fetch(thumbUrl, { muteHttpExceptions: true, followRedirects: true });
    if (resp.getResponseCode() === 200) {
      const thumbBlob = resp.getBlob();
      const thumbMime = normalizeMime(thumbBlob.getContentType(), 'logo.png') || 'image/png';
      return saveCache('data:' + thumbMime + ';base64,' + Utilities.base64Encode(thumbBlob.getBytes()));
    }
  } catch (fetchError) {
    console.error('Fallback thumbnail logo gagal: ' + fetchError.message);
  }

  return '';
}


/* =========================================
   MEMBUAT HTML LAPORAN
========================================= */

function createReportHtml(data) {
  const logoDataUri = getReportLogoDataUri();
  const logoHtml = logoDataUri
    ? '<img class="report-logo" src="' + logoDataUri + '" height="46" alt="Logo JSI Resort">'
    : '<div class="brand-fallback">JSI RESORT</div>';
  const esc = value => String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const getPdfShiftClass = status => {
    switch (normalizeStatus(status)) {
      case 'ON': return 'cell-on';
      case 'OFF': return 'cell-off';
      case 'I': return 'cell-izin';
      case 'SB': return 'cell-sb';
      case 'NS': return 'cell-ns';
      case '1': return 'cell-night';
      default: return '';
    }
  };

  const getPdfShiftBg = status => {
    switch (normalizeStatus(status)) {
      case 'ON': return '#dcfce7';
      case 'OFF': return '#fee2e2';
      case 'I': return '#f3e8ff';
      case 'SB': return '#dbeafe';
      case 'NS': return '#fef3c7';
      case '1': return '#e2e8f0';
      default: return '#ffffff';
    }
  };

  // Header hari dan tanggal (merah untuk Minggu, libur nasional, dan cuti bersama).
  const headers = data.calendar.map(item => {
    const title = item.holidayName ? esc(item.holidayName) : '';
    const bg = item.isRed ? '#fee2e2' : '#e6eff8';
    const fg = item.isRed ? '#b91c1c' : '#1e3a5f';
    return '<th class="day-col ' + (item.isRed ? 'red' : '') +
      '" bgcolor="' + bg + '" style="background-color:' + bg + ';color:' + fg + ';" title="' + title + '">' +
      '<div class="day-num">' + item.day + '</div>' +
      '<div class="day-name" style="color:' + (item.isRed ? '#b91c1c' : '#475569') + ';">' + esc(item.shortDay) + '</div>' +
      '</th>';
  }).join('');

  // Baris jadwal anggota.
  const rows = data.team.map((member, idx) => {
    const shifts = member.shifts.map(status => {
      const s = normalizeStatus(status);
      const cls = getPdfShiftClass(s);
      const bg = getPdfShiftBg(s);
      return '<td class="shift-cell ' + cls + '" bgcolor="' + bg + '" style="background-color:' + bg + ';">' + esc(s || '-') + '</td>';
    }).join('');

    const rowBg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
    return '<tr bgcolor="' + rowBg + '">' +
      '<td class="no-col" bgcolor="' + rowBg + '">' + (idx + 1) + '</td>' +
      '<td class="name-col" bgcolor="' + rowBg + '">' + esc(member.name) + '</td>' +
      shifts +
      '</tr>';
  }).join('');

  // Daftar hari libur pada bulan ini.
  const holidayList = data.calendar
    .filter(item => item.holidayName)
    .map(item => '<b>' + item.day + ' ' + esc(data.monthName.split(' ')[0]) + '</b>: ' + esc(item.holidayName));

  const holidayInfoHtml = holidayList.length > 0
    ? '<br>Hari Libur / Cuti Bersama: ' + holidayList.join(' &bull; ')
    : '';

  // Baris rekap per anggota.
  const summaryRows = data.memberSummary.map((member, idx) => {
    const rowBg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
    return '<tr bgcolor="' + rowBg + '">' +
      '<td class="no-col" bgcolor="' + rowBg + '">' + (idx + 1) + '</td>' +
      '<td class="name-col" bgcolor="' + rowBg + '">' + esc(member.name) + '</td>' +
      '<td class="cell-on" bgcolor="#dcfce7" style="background-color:#dcfce7;"><b>' + member.totalON + '</b></td>' +
      '<td class="cell-off" bgcolor="#fee2e2" style="background-color:#fee2e2;"><b>' + member.totalOFF + '</b></td>' +
      '<td bgcolor="' + rowBg + '">' + member.totalI + '</td>' +
      '<td bgcolor="' + rowBg + '">' + member.totalSB + '</td>' +
      '<td bgcolor="' + rowBg + '">' + member.totalNS + '</td>' +
      '<td bgcolor="' + rowBg + '">' + member.totalOther + '</td>' +
      '</tr>';
  }).join('');

  return `
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  @page { size: A3 landscape; margin: 12mm; }
  * { box-sizing: border-box; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    color: #1e293b;
    font-size: 9.5px;
    line-height: 1.4;
    margin: 0;
    padding: 0;
  }

  /* Header dengan logo di kiri atas (menggunakan tabel agar rapi di PDF) */
  .report-header {
    width: 100%;
    border-collapse: collapse;
    background-color: #17365d;
    color: #ffffff;
    margin-bottom: 14px;
    border-bottom: 4px solid #2f75b5;
  }
  .report-header td {
    border: none;
    padding: 12px 16px;
    vertical-align: middle;
  }
  .header-logo-cell {
    width: 96px;
    text-align: left;
    padding-right: 8px;
  }
  .logo-box {
    display: inline-block;
    background-color: #ffffff;
    padding: 5px;
    border-radius: 5px;
    text-align: center;
  }
  .report-logo {
    height: 46px;
    width: auto;
    display: block;
  }
  .brand-fallback {
    border: 1px solid #cbd5e1;
    padding: 10px 8px;
    font-weight: bold;
    letter-spacing: 1px;
    font-size: 10px;
    color: #ffffff;
    text-align: center;
  }
  .header-title-cell {
    text-align: left;
    padding-left: 8px;
  }
  .report-title {
    margin: 0 0 3px 0;
    font-size: 18px;
    font-weight: bold;
    letter-spacing: 0.6px;
    color: #ffffff;
  }
  .report-subtitle {
    margin: 0;
    font-size: 11px;
    color: #dbeafe;
  }
  .header-meta-cell {
    width: 220px;
    text-align: right;
    font-size: 9px;
    color: #dbeafe;
    line-height: 1.5;
  }

  .section-title {
    color: #17365d;
    font-size: 11px;
    font-weight: bold;
    margin: 14px 0 6px 0;
    padding: 6px 10px;
    background-color: #eaf1f8;
    border-left: 4px solid #17365d;
    text-transform: uppercase;
    letter-spacing: 0.4px;
  }

  /* Tabel umum */
  table.data-table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 8px;
    table-layout: fixed;
  }
  table.data-table th,
  table.data-table td {
    border: 1px solid #cbd5e1;
    padding: 5px 2px;
    text-align: center;
    vertical-align: middle;
  }
  table.data-table th {
    background-color: #dce6f1;
    color: #17365d;
    font-weight: bold;
    font-size: 8.5px;
  }
  table.data-table tbody tr:nth-child(even) td {
    background-color: #f8fafc;
  }

  .no-col { width: 28px; text-align: center; color: #475569; }
  .name-col { width: 115px; text-align: left !important; padding-left: 7px !important; font-weight: bold; color: #0f172a; }
  .day-col { padding: 4px 1px !important; background-color: #e6eff8 !important; color: #1e3a5f !important; }
  .day-num { font-size: 9.5px; font-weight: bold; line-height: 1.2; }
  .day-name { font-size: 7.5px; font-weight: normal; color: #475569; }
  th.sched-fixed { background-color: #d4e3f4 !important; color: #17365d !important; border-color: #b8cde3 !important; }
  th.red { background-color: #fee2e2 !important; color: #b91c1c !important; }
  th.red .day-name { color: #b91c1c !important; font-weight: bold; }

  /* Warna status shift */
  .shift-cell { font-size: 8px; font-weight: bold; }
  .cell-on { background-color: #dcfce7 !important; color: #166534; }
  .cell-off { background-color: #fee2e2 !important; color: #991b1b; }
  .cell-izin { background-color: #f3e8ff !important; color: #6b21a8; }
  .cell-sb { background-color: #dbeafe !important; color: #1e40af; }
  .cell-ns { background-color: #fef3c7 !important; color: #92400e; }
  .cell-night { background-color: #e2e8f0 !important; color: #334155; }

  .note {
    font-size: 8.5px;
    margin: 4px 0 12px 0;
    color: #475569;
    line-height: 1.5;
  }

  /* Warna soft header per status (Rekap & Statistik) */
  th.th-soft-slate { background-color: #e2e8f0 !important; color: #1e293b !important; }
  th.th-soft-green { background-color: #d1fae5 !important; color: #065f46 !important; }
  th.th-soft-red   { background-color: #ffe4e6 !important; color: #9f1239 !important; }
  th.th-soft-purple{ background-color: #ede9fe !important; color: #5b21b6 !important; }
  th.th-soft-blue  { background-color: #dbeafe !important; color: #1e40af !important; }
  th.th-soft-amber { background-color: #fef3c7 !important; color: #92400e !important; }
  th.th-soft-gray  { background-color: #f1f5f9 !important; color: #334155 !important; }

  /* Tabel rekap & statistik */
  .summary-table { table-layout: auto !important; }
  .summary-table th { padding: 7px 8px; font-size: 9px; border-color: #cbd5e1; }
  .summary-table td { padding: 6px 8px; font-size: 9.5px; }

  .stats-table { table-layout: auto !important; }
  .stats-table th { padding: 7px 8px; font-size: 9px; border-color: #cbd5e1; }
  .stats-table td { background-color: #f8fafc !important; font-weight: bold; font-size: 11px; padding: 8px 8px; color: #0f172a; }

  /* Tanda tangan */
  table.signature {
    width: 100%;
    margin-top: 26px;
    border: none;
    border-collapse: collapse;
    page-break-inside: avoid;
  }
  table.signature td {
    border: none;
    width: 50%;
    text-align: center;
    font-size: 10px;
    padding: 2px 10px;
    vertical-align: top;
  }
  .sign-space { height: 56px; }
  .sign-line {
    border-bottom: 1px solid #334155;
    width: 210px;
    margin: 0 auto;
  }
  .sign-label {
    font-size: 8.5px;
    color: #64748b;
    padding-top: 4px;
  }
</style>
</head>

<body>
  <table class="report-header" bgcolor="#17365d">
    <tr bgcolor="#17365d">
      <td class="header-logo-cell" bgcolor="#17365d">
        <div class="logo-box">${logoHtml}</div>
      </td>
      <td class="header-title-cell" bgcolor="#17365d">
        <h2 class="report-title">JADWAL DAN REKAP TIM IT</h2>
        <p class="report-subtitle">JSI Resort Megamendung &nbsp;|&nbsp; Periode: ${esc(data.monthName)}</p>
      </td>
      <td class="header-meta-cell" bgcolor="#17365d">
        <b>IT Department</b><br>
        Total Anggota: ${data.stats.totalMembers} Orang<br>
        Dicetak: ${esc(data.updatedAt)}
      </td>
    </tr>
  </table>

  <div class="section-title">1. Jadwal Kerja Bulanan</div>

  <table class="data-table">
    <thead>
      <tr bgcolor="#e6eff8">
        <th class="no-col sched-fixed" bgcolor="#d4e3f4" style="background-color:#d4e3f4;color:#17365d;">No</th>
        <th class="name-col sched-fixed" bgcolor="#d4e3f4" style="background-color:#d4e3f4;color:#17365d;">Nama Anggota</th>
        ${headers}
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>

  <p class="note">
    <b>Keterangan:</b> <b>ON</b> = Masuk, <b>OFF</b> = Libur, <b>I</b> = Izin, <b>SB</b> = Standby, <b>NS</b> = Shift Malam.
    Header tanggal berwarna merah menandakan hari Minggu, libur nasional, dan cuti bersama.${holidayInfoHtml}
  </p>

  <div class="section-title">2. Rekap Jadwal Anggota</div>

  <table class="data-table summary-table">
    <thead>
      <tr>
        <th class="no-col th-soft-slate" bgcolor="#e2e8f0" style="background-color:#e2e8f0;color:#1e293b;">No</th>
        <th class="name-col th-soft-slate" bgcolor="#e2e8f0" style="background-color:#e2e8f0;color:#1e293b;">Nama Anggota</th>
        <th class="th-soft-green" bgcolor="#d1fae5" style="background-color:#d1fae5;color:#065f46;">ON (Masuk)</th>
        <th class="th-soft-red" bgcolor="#ffe4e6" style="background-color:#ffe4e6;color:#9f1239;">OFF (Libur)</th>
        <th class="th-soft-purple" bgcolor="#ede9fe" style="background-color:#ede9fe;color:#5b21b6;">I (Izin)</th>
        <th class="th-soft-blue" bgcolor="#dbeafe" style="background-color:#dbeafe;color:#1e40af;">SB (Standby)</th>
        <th class="th-soft-amber" bgcolor="#fef3c7" style="background-color:#fef3c7;color:#92400e;">NS (Shift Malam)</th>
        <th class="th-soft-gray" bgcolor="#f1f5f9" style="background-color:#f1f5f9;color:#334155;">Lainnya</th>
      </tr>
    </thead>
    <tbody>${summaryRows}</tbody>
  </table>

  <div class="section-title">3. Statistik Keseluruhan Tim</div>

  <table class="data-table stats-table">
    <tr>
      <th class="th-soft-slate" bgcolor="#e2e8f0" style="background-color:#e2e8f0;color:#1e293b;">Total Anggota</th>
      <th class="th-soft-green" bgcolor="#d1fae5" style="background-color:#d1fae5;color:#065f46;">Total ON</th>
      <th class="th-soft-red" bgcolor="#ffe4e6" style="background-color:#ffe4e6;color:#9f1239;">Total OFF</th>
      <th class="th-soft-purple" bgcolor="#ede9fe" style="background-color:#ede9fe;color:#5b21b6;">Total I</th>
      <th class="th-soft-blue" bgcolor="#dbeafe" style="background-color:#dbeafe;color:#1e40af;">Total SB</th>
      <th class="th-soft-amber" bgcolor="#fef3c7" style="background-color:#fef3c7;color:#92400e;">Total NS</th>
      <th class="th-soft-gray" bgcolor="#f1f5f9" style="background-color:#f1f5f9;color:#334155;">Total Lainnya</th>
    </tr>
    <tr>
      <td bgcolor="#f8fafc" style="background-color:#f8fafc;">${data.stats.totalMembers}</td>
      <td class="cell-on" bgcolor="#dcfce7" style="background-color:#dcfce7;">${data.stats.totalON}</td>
      <td class="cell-off" bgcolor="#fee2e2" style="background-color:#fee2e2;">${data.stats.totalOFF}</td>
      <td class="cell-izin" bgcolor="#f3e8ff" style="background-color:#f3e8ff;">${data.stats.totalI}</td>
      <td class="cell-sb" bgcolor="#dbeafe" style="background-color:#dbeafe;">${data.stats.totalSB}</td>
      <td class="cell-ns" bgcolor="#fef3c7" style="background-color:#fef3c7;">${data.stats.totalNS}</td>
      <td class="cell-night" bgcolor="#e2e8f0" style="background-color:#e2e8f0;">${data.stats.totalOther}</td>
    </tr>
  </table>

  <table class="signature">
    <tr>
      <td>Mengetahui,</td>
      <td>Disetujui oleh,</td>
    </tr>
    <tr>
      <td><b>${esc(CONFIG.SIGNATURES.IT)}</b></td>
      <td><b>${esc(CONFIG.SIGNATURES.HC)}</b></td>
    </tr>
    <tr>
      <td class="sign-space"></td>
      <td class="sign-space"></td>
    </tr>
    <tr>
      <td><div class="sign-line"></div></td>
      <td><div class="sign-line"></div></td>
    </tr>
    <tr>
      <td class="sign-label">JSI Resort Megamendung</td>
      <td class="sign-label">JSI Resort Megamendung</td>
    </tr>
  </table>
</body>
</html>`;
}


/* =========================================
   EKSPOR PDF
========================================= */

function exportPDF(monthKey, sessionToken) {
  try {
    const actor = requireAuth_(sessionToken, ['super_admin']);
    const data = getReportData(monthKey);
    const html = createReportHtml(data);

    const htmlBlob = Utilities.newBlob(
      html,
      'text/html',
      'Laporan_Tim_IT.html'
    );

    const pdfBlob = htmlBlob
      .getAs(MimeType.PDF)
      .setName('Laporan_Tim_IT_' + monthKey + '.pdf');

    authLog_(actor, 'EXPORT_PDF', 'Schedule / ' + monthKey, 'Export laporan jadwal PDF.');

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


/* =========================================
   EKSPOR EXCEL
========================================= */

function exportExcel(monthKey, sessionToken) {
  let tempSpreadsheet = null;

  try {
    const actor = requireAuth_(sessionToken, ['super_admin']);
    const data = getReportData(monthKey);

    tempSpreadsheet = SpreadsheetApp.create(
      'TEMP_Laporan_Tim_IT_' + monthKey
    );

    const sheet = tempSpreadsheet.getSheets()[0];
    sheet.setName('Laporan Tim IT');

    const totalDays = data.totalDays;
    const columnCount = totalDays + 1;

    sheet.getRange(1, 1, 1, columnCount)
      .merge()
      .setValue('JADWAL DAN REKAP TIM IT');

    sheet.getRange(2, 1, 1, columnCount)
      .merge()
      .setValue(data.monthName + ' - JSI Resort');

    sheet.getRange(1, 1, 1, columnCount)
      .setBackground('#17365D')
      .setFontColor('#FFFFFF')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle')
      .setFontWeight('bold');

    sheet.getRange(2, 1, 1, columnCount)
      .setBackground('#DCE6F1')
      .setFontColor('#17365D')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle')
      .setFontWeight('bold');

    sheet.getRange(1, 1).setFontSize(16);
    sheet.setRowHeight(1, 30);
    sheet.setRowHeight(2, 23);

    // Header jadwal dengan background soft.
    const headers = ['Nama Anggota'].concat(
      data.calendar.map(item => item.day + ' - ' + item.dayName)
    );

    const scheduleHeaderBgs = ['#D4E3F4'].concat(
      data.calendar.map(item => item.isRed ? '#FEE2E2' : '#E6EFF8')
    );
    const scheduleHeaderFgs = ['#17365D'].concat(
      data.calendar.map(item => item.isRed ? '#B91C1C' : '#1E3A5F')
    );

    sheet.getRange(4, 1, 1, headers.length)
      .setValues([headers])
      .setFontWeight('bold')
      .setBackgrounds([scheduleHeaderBgs])
      .setFontColors([scheduleHeaderFgs])
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle')
      .setWrap(true)
      .setBorder(true, true, true, true, true, true, '#C7D2E0', SpreadsheetApp.BorderStyle.SOLID);

    // Data jadwal.
    const scheduleRows = data.team.map(member => {
      return [member.name].concat(
        member.shifts.slice(0, totalDays)
      );
    });

    if (scheduleRows.length > 0) {
      sheet.getRange(
        5,
        1,
        scheduleRows.length,
        headers.length
      ).setValues(scheduleRows);

      sheet.getRange(5, 1, scheduleRows.length, headers.length)
        .setHorizontalAlignment('center')
        .setVerticalAlignment('middle')
        .setBorder(true, true, true, true, true, true, '#D5DDE7', SpreadsheetApp.BorderStyle.SOLID);
      sheet.getRange(5, 1, scheduleRows.length, 1)
        .setHorizontalAlignment('left')
        .setFontWeight('bold');
    }

    // Warna merah hanya pada header tanggal.
    data.calendar.forEach((item, index) => {
      if (!item.isRed) return;

      sheet.getRange(4, index + 2)
        .setBackground('#fce8e6')
        .setFontColor('#b3261e')
        .setFontWeight('bold')
        .setNote(item.holidayName || (
          item.isSunday ? 'Hari Minggu' : ''
        ));
    });

    // Rekap anggota.
    const summaryStart = 7 + scheduleRows.length;

    const summaryHeaders = [
      'Nama',
      'ON',
      'OFF',
      'I',
      'SB',
      'NS',
      'Lainnya'
    ];

    const softHeaderBgs = [
      '#E2E8F0', // Nama / Total Anggota
      '#D1FAE5', // ON
      '#FFE4E6', // OFF
      '#EDE9FE', // I
      '#DBEAFE', // SB
      '#FEF3C7', // NS
      '#F1F5F9'  // Lainnya
    ];
    const softHeaderFgs = [
      '#1E293B',
      '#065F46',
      '#9F1239',
      '#5B21B6',
      '#1E40AF',
      '#92400E',
      '#334155'
    ];

    sheet.getRange(
      summaryStart,
      1,
      1,
      summaryHeaders.length
    )
      .setValues([summaryHeaders])
      .setFontWeight('bold')
      .setBackgrounds([softHeaderBgs])
      .setFontColors([softHeaderFgs])
      .setHorizontalAlignment('center')
      .setBorder(true, true, true, true, true, true, '#CBD5E1', SpreadsheetApp.BorderStyle.SOLID);

    const summaryRows = data.memberSummary.map(member => [
      member.name,
      member.totalON,
      member.totalOFF,
      member.totalI,
      member.totalSB,
      member.totalNS,
      member.totalOther
    ]);

    if (summaryRows.length > 0) {
      sheet.getRange(
        summaryStart + 1,
        1,
        summaryRows.length,
        summaryHeaders.length
      ).setValues(summaryRows);
      sheet.getRange(summaryStart + 1, 1, summaryRows.length, summaryHeaders.length)
        .setBorder(true, true, true, true, true, true, '#D5DDE7', SpreadsheetApp.BorderStyle.SOLID);
    }

    // Statistik tim.
    const statsStart = summaryStart + summaryRows.length + 3;

    sheet.getRange(statsStart, 1)
      .setValue('STATISTIK KESELURUHAN TIM')
      .setFontWeight('bold')
      .setFontColor('#17365D');

    const statsHeaders = [
      'Total Anggota',
      'ON',
      'OFF',
      'I',
      'SB',
      'NS',
      'Lainnya'
    ];

    const statsValues = [[
      data.stats.totalMembers,
      data.stats.totalON,
      data.stats.totalOFF,
      data.stats.totalI,
      data.stats.totalSB,
      data.stats.totalNS,
      data.stats.totalOther
    ]];

    sheet.getRange(
      statsStart + 1,
      1,
      1,
      statsHeaders.length
    )
      .setValues([statsHeaders])
      .setFontWeight('bold')
      .setBackgrounds([softHeaderBgs])
      .setFontColors([softHeaderFgs])
      .setHorizontalAlignment('center')
      .setBorder(true, true, true, true, true, true, '#CBD5E1', SpreadsheetApp.BorderStyle.SOLID);

    sheet.getRange(
      statsStart + 2,
      1,
      1,
      statsValues[0].length
    ).setValues(statsValues);
    sheet.getRange(statsStart + 2, 1, 1, statsHeaders.length)
      .setBackground('#EEF4FA')
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setBorder(true, true, true, true, true, true, '#D5DDE7', SpreadsheetApp.BorderStyle.SOLID);

    // Tanda tangan.
    const signatureStart = statsStart + 5;

    sheet.getRange(signatureStart, 1)
      .setValue('Mengetahui,');

    sheet.getRange(signatureStart, 5)
      .setValue('Disetujui oleh,');

    sheet.getRange(signatureStart + 1, 1)
      .setValue(CONFIG.SIGNATURES.IT);

    sheet.getRange(signatureStart + 1, 5)
      .setValue(CONFIG.SIGNATURES.HC);

    sheet.getRange(signatureStart + 5, 1)
      .setValue('________________________');

    sheet.getRange(signatureStart + 5, 5)
      .setValue('________________________');

    // Format.
    sheet.setFrozenRows(4);
    sheet.setColumnWidth(1, 180);

    if (totalDays > 0) {
      sheet.setColumnWidths(2, totalDays, 65);
    }

    sheet.getDataRange()
      .setVerticalAlignment('middle')
      .setWrap(true);

    sheet.getDataRange().setVerticalAlignment('middle');
    SpreadsheetApp.flush();
    Utilities.sleep(500);

    // Ekspor XLSX menggunakan Drive API.
    const exportUrl =
      'https://www.googleapis.com/drive/v3/files/' +
      tempSpreadsheet.getId() +
      '/export?mimeType=' +
      encodeURIComponent(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );

    const response = UrlFetchApp.fetch(exportUrl, {
      method: 'get',
      headers: {
        Authorization: 'Bearer ' + ScriptApp.getOAuthToken()
      },
      muteHttpExceptions: true
    });

    if (response.getResponseCode() !== 200) {
      throw new Error(
        'Gagal mengekspor Excel. HTTP ' +
        response.getResponseCode() +
        ': ' +
        response.getContentText().substring(0, 300)
      );
    }

    const filename = 'Laporan_Tim_IT_' + monthKey + '.xlsx';

    const excelBlob = response.getBlob().setName(filename);

    authLog_(actor, 'EXPORT_EXCEL', 'Schedule / ' + monthKey, 'Export laporan jadwal Excel.');

    return {
      success: true,
      filename: filename,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      base64: Utilities.base64Encode(excelBlob.getBytes())
    };

  } catch (error) {
    return authErrorResponse_(error);

  } finally {
    if (tempSpreadsheet) {
      try {
        DriveApp.getFileById(tempSpreadsheet.getId()).setTrashed(true);
      } catch (cleanupError) {
        console.error('Gagal menghapus file sementara: ' + cleanupError);
      }
    }
  }
}


/* =========================================
   PENGUJIAN KONEKSI
========================================= */

function testConnection() {
  try {
    const ss = getSpreadsheet();

    return {
      success: true,
      spreadsheet: ss.getName(),
      sheets: ss.getSheets().map(sheet => sheet.getName())
    };

  } catch (error) {
    return {
      success: false,
      message: error.message
    };
  }
}


/* =========================================
   PENGUJIAN DATA JADWAL
========================================= */

function testScheduleData() {
  return {
    desember: getScheduleInternal_('2026-12'),
    januari: getScheduleInternal_('2027-01')
  };
}


/* =========================================
   PENGUJIAN REKAP
========================================= */

function testTeamSummary() {
  const desember = getScheduleInternal_('2026-12');
  const januari = getScheduleInternal_('2027-01');

  return {
    desember: desember.success ? {
      team: desember.team,
      memberSummary: desember.memberSummary,
      stats: desember.stats
    } : desember,

    januari: januari.success ? {
      team: januari.team,
      memberSummary: januari.memberSummary,
      stats: januari.stats
    } : januari
  };
}


/* =========================================
   PENGUJIAN KALENDER
========================================= */

function testCalendar() {
  const desember = getScheduleInternal_('2026-12');
  const januari = getScheduleInternal_('2027-01');

  return {
    desember: desember.success
      ? desember.calendar
      : desember,

    januari: januari.success
      ? januari.calendar
      : januari
  };
}

/* =========================================
   API WEBHOOK (TELEGRAM 24/7 + N8N/WA)
========================================= */

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function getApiToken() {
  return String(
    PropertiesService.getScriptProperties().getProperty('WA_API_TOKEN') || ''
  ).trim();
}

function resolveMonthKey(rawMonth) {
  if (!rawMonth) {
    const currentKey = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM');
    if (Object.prototype.hasOwnProperty.call(CONFIG.MONTHS, currentKey)) {
      return currentKey;
    }
    throw new Error('Bulan tidak disebutkan dan bulan berjalan tidak ada di CONFIG.MONTHS.');
  }

  const input = String(rawMonth).trim();
  if (Object.prototype.hasOwnProperty.call(CONFIG.MONTHS, input)) {
    return input;
  }

  const lower = input.toLowerCase();
  const keys = Object.keys(CONFIG.MONTHS);
  for (let i = 0; i < keys.length; i++) {
    if (CONFIG.MONTHS[keys[i]].toLowerCase() === lower) {
      return keys[i];
    }
  }

  throw new Error('Periode tidak ditemukan: ' + input + '. Pilihan: ' + keys.join(', '));
}

function resolveWaStatus(rawStatus) {
  const s = normalizeStatus(rawStatus);
  if (s === '-' || s === 'KOSONG' || s === 'HAPUS' || s === 'CLEAR') {
    return '';
  }
  return s;
}

function findMemberByName(schedule, rawName) {
  const target = String(rawName || '').trim().toLowerCase();
  if (!target) {
    throw new Error('Nama anggota wajib diisi.');
  }

  const pools = [schedule.team || [], schedule.members || []];

  for (let p = 0; p < pools.length; p++) {
    const pool = pools[p];

    const exact = pool.filter(m => m.name.toLowerCase() === target);
    if (exact.length === 1) return exact[0];

    const partial = pool.filter(m => m.name.toLowerCase().includes(target));
    if (partial.length === 1) return partial[0];
    if (partial.length > 1) {
      throw new Error(
        'Nama "' + rawName + '" cocok dengan beberapa anggota: ' +
        partial.map(m => m.name).join(', ')
      );
    }
  }

  const available = (schedule.team || []).map(m => m.name).join(', ');
  throw new Error('Anggota "' + rawName + '" tidak ditemukan. Daftar tim: ' + available);
}

function doPost(e) {
  try {
    const rawBody = e && e.postData && e.postData.contents;
    if (!rawBody) {
      return jsonResponse({ success: false, message: 'Body request kosong.' });
    }

    const body = JSON.parse(rawBody);

  

     // 1. Jalur Webhook Bot Telegram 24/7 (dari TelegramBot.gs)
 if (e.parameter && e.parameter.tg_secret) {
   if (isAuthorizedTelegramRequest(e)) {
     handleTelegramWebhook(body);
     return HtmlService.createHtmlOutput('OK');
   }
   return HtmlService.createHtmlOutput('Forbidden');
 }

    // 2. Jalur API eksternal (n8n / PowerShell / WA)
    const expectedToken = getApiToken();
    if (!expectedToken) {
      return jsonResponse({
        success: false,
        message: 'WA_API_TOKEN belum diset di Script Properties.'
      });
    }

    if (String(body.token || '') !== expectedToken) {
      return jsonResponse({ success: false, message: 'Token tidak valid.' });
    }

    const action = String(body.action || '').trim();

    if (action === 'getMembers') {
      const monthKey = resolveMonthKey(body.month);
      const data = getScheduleInternal_(monthKey);
      if (!data.success) return jsonResponse(data);

      return jsonResponse({
        success: true,
        month: monthKey,
        monthName: data.monthName,
        availableMonths: CONFIG.MONTHS,
        members: data.team.map(m => ({ rowNumber: m.rowNumber, name: m.name }))
      });
    }

    if (action === 'getSchedule') {
      const monthKey = resolveMonthKey(body.month);
      const data = getScheduleInternal_(monthKey);
      if (!data.success) return jsonResponse(data);

      if (body.name) {
        const member = findMemberByName(data, body.name);
        return jsonResponse({
          success: true,
          month: monthKey,
          monthName: data.monthName,
          member: member
        });
      }

      return jsonResponse({
        success: true,
        month: monthKey,
        monthName: data.monthName,
        stats: data.stats,
        memberSummary: data.memberSummary
      });
    }

    if (action === 'updateShift') {
      const monthKey = resolveMonthKey(body.month);
      const data = getScheduleInternal_(monthKey);
      if (!data.success) return jsonResponse(data);

      const member = findMemberByName(data, body.name);
      const newStatus = resolveWaStatus(body.status);

      if (!CONFIG.STATUSES.includes(newStatus)) {
        throw new Error(
          'Status "' + body.status + '" tidak dikenal. Pilihan: ON, OFF, I, SB, NS, 1, atau KOSONG.'
        );
      }

      const rawDays = Array.isArray(body.days) ? body.days : [body.day];
      const days = rawDays
        .map(d => Number(d))
        .filter(d => Number.isInteger(d) && d >= 1 && d <= data.totalDays);

      if (days.length === 0) {
        throw new Error('Tanggal tidak valid. Harus antara 1 s.d. ' + data.totalDays + '.');
      }

      const changes = [];
      for (let i = 0; i < days.length; i++) {
        const day = days[i];
        const previousStatus = normalizeStatus(member.shifts[day - 1] || '');
        const res = updateShiftInternal_(member.rowNumber, day, newStatus, monthKey, { username: 'api_webhook', role: 'webhook' });
        if (!res.success) {
          throw new Error('Gagal di tanggal ' + day + ': ' + res.message);
        }
        changes.push({
          day: day,
          from: previousStatus || '-',
          to: newStatus || '-'
        });
      }

      return jsonResponse({
        success: true,
        month: monthKey,
        monthName: data.monthName,
        name: member.name,
        changes: changes,
        message: 'Jadwal ' + member.name + ' (' + data.monthName + ') berhasil diperbarui.'
      });
    }

    return jsonResponse({
      success: false,
      message: 'Action tidak dikenal: ' + action
    });
  } catch (error) {
    return jsonResponse({
      success: false,
      message: error.message
    });
  }
}
