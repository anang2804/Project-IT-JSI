const INV_CONFIG = {
  SHEET_NAME: 'Inventaris IT',
  HEADER_ROW: 4,
  DATA_START_ROW: 5,
  TOTAL_COLS: 12,
  DOCS_FOLDER_ID: '1Z3AG7IsDuhpGhpwNwlegggQveDJOFuDt',
  MAX_UPLOAD_BYTES: 8 * 1024 * 1024,
  CATEGORIES: [
    'Komputer',
    'Networking',
    'Printer',
    'CCTV',
    'Telepon',
    'Elektronik',
    'Peripheral'
  ],
  CONDITIONS: ['Baik', 'Rusak Ringan', 'Rusak Berat', 'Perlu Pengecekan']
};

const INV_HEADERS = [
  'No',
  'ID Barang',
  'Nama User',
  'Posisi / Jabatan',
  'Nama Barang',
  'Kategori',
  'Merek/Model',
  'Lokasi',
  'Jumlah',
  'Kondisi',
  'Keterangan',
  'Lampiran'
];

const INV_LEGACY_HEADERS = [
  'No',
  'ID Barang',
  'Nama Barang',
  'Kategori',
  'Merek/Model',
  'Lokasi',
  'Jumlah',
  'Kondisi',
  'Keterangan'
];

const INV_LEGACY_12_HEADERS = INV_LEGACY_HEADERS.concat([
  'Nama User',
  'Posisi / Jabatan',
  'Lampiran'
]);

function invFormatHeaderAndBanner(sheet) {
  sheet.getRange(1, 1, 1, INV_CONFIG.TOTAL_COLS).breakApart().merge()
    .setValue('LOG INVENTARIS IT - IT DEPARTMENT')
    .setBackground('#0f172a').setFontColor('#ffffff').setFontSize(14)
    .setFontWeight('bold').setVerticalAlignment('middle');
  sheet.getRange(2, 1, 1, INV_CONFIG.TOTAL_COLS).breakApart().merge()
    .setValue('JSI Resort Megamendung')
    .setBackground('#eaf1f8').setFontColor('#475569')
    .setHorizontalAlignment('center').setVerticalAlignment('middle');
  sheet.getRange(INV_CONFIG.HEADER_ROW, 1, 1, INV_CONFIG.TOTAL_COLS)
    .setValues([INV_HEADERS])
    .setBackground('#cbd5e1').setFontColor('#17365d').setFontWeight('bold')
    .setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);
  sheet.setFrozenRows(INV_CONFIG.HEADER_ROW);
  const existingFilter = sheet.getFilter();
  if (existingFilter) existingFilter.remove();
  sheet.getRange(
    INV_CONFIG.HEADER_ROW,
    1,
    sheet.getMaxRows() - INV_CONFIG.HEADER_ROW + 1,
    INV_CONFIG.TOTAL_COLS
  ).createFilter();
}

function invReadHeaders(sheet) {
  return sheet.getRange(
    INV_CONFIG.HEADER_ROW,
    1,
    1,
    INV_CONFIG.TOTAL_COLS
  ).getDisplayValues()[0].map(value => String(value).trim());
}

function invHeadersMatch(actual, expected) {
  const norm = s => String(s || '').trim().replace(/\s*\/\s*/g, '/').toLowerCase();
  return expected.every((header, index) => norm(actual[index]) === norm(header));
}

function invClearBodyValidations(sheet) {
  const existingFilter = sheet.getFilter();
  if (existingFilter) existingFilter.remove();
  const rowCount = sheet.getMaxRows() - INV_CONFIG.DATA_START_ROW + 1;
  if (rowCount > 0) {
    sheet.getRange(INV_CONFIG.DATA_START_ROW, 1, rowCount, INV_CONFIG.TOTAL_COLS).clearDataValidations();
  }
}

function invMigrateSheetIfNeeded(sheet) {
  const lock = LockService.getScriptLock();
  const ownLock = !lock.hasLock();
  if (ownLock) lock.waitLock(10000);
  try {
    if (sheet.getMaxColumns() < INV_CONFIG.TOTAL_COLS) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), INV_CONFIG.TOTAL_COLS - sheet.getMaxColumns());
    }

    const headers = invReadHeaders(sheet);
    if (invHeadersMatch(headers, INV_HEADERS)) return;

    const isBlank = headers.every(h => !h) && sheet.getLastRow() <= INV_CONFIG.HEADER_ROW;
    if (isBlank) {
      invFormatHeaderAndBanner(sheet);
      return;
    }

    const isLegacy9 = invHeadersMatch(headers, INV_LEGACY_HEADERS) &&
      headers.slice(INV_LEGACY_HEADERS.length).every(h => !h);
    if (isLegacy9) {
      invClearBodyValidations(sheet);
      sheet.insertColumnsBefore(3, 2);
      invFormatHeaderAndBanner(sheet);
      return;
    }

    const isLegacy12 = invHeadersMatch(headers, INV_LEGACY_12_HEADERS);
    if (isLegacy12) {
      invClearBodyValidations(sheet);
      const lastRow = sheet.getLastRow();
      if (lastRow >= INV_CONFIG.DATA_START_ROW) {
        const count = lastRow - INV_CONFIG.DATA_START_ROW + 1;
        const rows = sheet.getRange(INV_CONFIG.DATA_START_ROW, 1, count, INV_CONFIG.TOTAL_COLS).getValues();
        const reordered = rows.map(r => [
          r[0], r[1], r[9], r[10], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[11]
        ]);
        sheet.getRange(INV_CONFIG.DATA_START_ROW, 2, count, 1).setNumberFormat('@');
        sheet.getRange(INV_CONFIG.DATA_START_ROW, 1, count, INV_CONFIG.TOTAL_COLS).setValues(reordered);
      }
      invFormatHeaderAndBanner(sheet);
      return;
    }

    throw new Error(
      'Struktur sheet Inventaris IT tidak sesuai. Periksa judul kolom pada baris 4 (terbaca: ' +
      headers.filter(Boolean).join(', ') + ').'
    );
  } finally {
    if (ownLock && lock.hasLock()) lock.releaseLock();
  }
}

function getInventorySheet() {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(INV_CONFIG.SHEET_NAME);

  if (!sheet) {
    sheet = ss.insertSheet(INV_CONFIG.SHEET_NAME);
    invFormatHeaderAndBanner(sheet);
  }

  if (sheet.getMaxColumns() < INV_CONFIG.TOTAL_COLS) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), INV_CONFIG.TOTAL_COLS - sheet.getMaxColumns());
  }

  const headers = invReadHeaders(sheet);
  if (!invHeadersMatch(headers, INV_HEADERS)) {
    invMigrateSheetIfNeeded(sheet);
  }

  invEnsureValidations(sheet);
  return sheet;
}

function invEnsureValidations(sheet) {
  const quantityFormula = '=AND(ISNUMBER(I5);I5>=1;MOD(I5;1)=0)';
  const rules = [
    {
      column: 6,
      criteria: SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST,
      values: INV_CONFIG.CATEGORIES,
      build: () => SpreadsheetApp.newDataValidation()
        .requireValueInList(INV_CONFIG.CATEGORIES, true)
        .setAllowInvalid(false)
        .build()
    },
    {
      column: 9,
      criteria: SpreadsheetApp.DataValidationCriteria.CUSTOM_FORMULA,
      values: [quantityFormula],
      build: () => SpreadsheetApp.newDataValidation()
        .requireFormulaSatisfied(quantityFormula)
        .setAllowInvalid(false)
        .build()
    },
    {
      column: 10,
      criteria: SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST,
      values: INV_CONFIG.CONDITIONS,
      build: () => SpreadsheetApp.newDataValidation()
        .requireValueInList(INV_CONFIG.CONDITIONS, true)
        .setAllowInvalid(false)
        .build()
    }
  ];

  rules.forEach(rule => {
    const range = sheet.getRange(INV_CONFIG.DATA_START_ROW, rule.column);
    const current = range.getDataValidation();
    const currentValues = current ? current.getCriteriaValues() : [];
    const matches = current &&
      current.getCriteriaType() === rule.criteria &&
      JSON.stringify(currentValues) === JSON.stringify(
        rule.criteria === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST
          ? [rule.values, true]
          : rule.values
      );
    if (matches) return;

    const rowCount = sheet.getMaxRows() - INV_CONFIG.DATA_START_ROW + 1;
    sheet.getRange(INV_CONFIG.DATA_START_ROW, rule.column, rowCount, 1)
      .setDataValidation(rule.build());
  });
}

function invText(value, label, maxLength) {
  const text = String(value == null ? '' : value).trim();
  if (text.length > maxLength) {
    throw new Error(label + ' maksimal ' + maxLength + ' karakter.');
  }
  return text;
}

function invCellText(value) {
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}

function invSanitizeFilename(name) {
  return String(name || 'lampiran')
    .replace(/[\\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 80);
}

function invSaveBlobToDocsFolder(blob, itemId, originalName) {
  const folderId = String(INV_CONFIG.DOCS_FOLDER_ID || '').trim();
  if (!folderId) throw new Error('DOCS_FOLDER_ID inventaris belum dikonfigurasi.');

  const folder = DriveApp.getFolderById(folderId);
  const safeName = (itemId ? itemId + '_' : '') + invSanitizeFilename(originalName || blob.getName() || 'file');
  blob.setName(safeName);

  const file = folder.createFile(blob);
  return file.getUrl();
}

function invUploadDocFromPayload(filePayload, itemId) {
  if (!filePayload || !filePayload.base64) return '';
  const rawBase64 = String(filePayload.base64).trim();
  const base64Body = rawBase64.includes(',') ? rawBase64.split(',').pop() : rawBase64;
  const bytes = Utilities.base64Decode(base64Body);

  if (bytes.length === 0) throw new Error('File lampiran kosong.');
  if (bytes.length > INV_CONFIG.MAX_UPLOAD_BYTES) {
    throw new Error('Ukuran file melebihi batas 8 MB.');
  }

  const mimeType = String(filePayload.mimeType || 'application/octet-stream').trim();
  const filename = String(filePayload.name || 'lampiran').trim();
  const blob = Utilities.newBlob(bytes, mimeType, filename);

  return invSaveBlobToDocsFolder(blob, itemId, filename);
}

function invParseRow(values, rowNumber) {
  return {
    rowNumber: rowNumber,
    number: Number(values[0]) || '',
    itemId: String(values[1] || '').trim(),
    userName: String(values[2] || '').trim(),
    position: String(values[3] || '').trim(),
    name: String(values[4] || '').trim(),
    category: String(values[5] || '').trim(),
    brandModel: String(values[6] || '').trim(),
    location: String(values[7] || '').trim(),
    quantity: Number(values[8]) || 0,
    condition: String(values[9] || '').trim(),
    notes: String(values[10] || '').trim(),
    docUrl: String(values[11] || '').trim()
  };
}

function invFilterItems(items, filters) {
  const f = filters || {};
  const category = String(f.category || '').trim().toLowerCase();
  const condition = String(f.condition || '').trim().toLowerCase();
  const search = String(f.search || '').trim().toLowerCase();

  return items.filter(item => {
    if (category && category !== 'all' && item.category.toLowerCase() !== category) return false;
    if (condition && condition !== 'all' && item.condition.toLowerCase() !== condition) return false;
    if (search) {
      const values = [
        item.itemId, item.name, item.category, item.brandModel,
        item.location, item.condition, item.notes, item.userName, item.position
      ];
      if (!values.join(' ').toLowerCase().includes(search)) return false;
    }
    return true;
  });
}

function invCalculateStats(items) {
  const byCategory = Object.create(null);
  let totalUnits = 0;
  let goodUnits = 0;
  let attentionUnits = 0;

  items.forEach(item => {
    const quantity = Number(item.quantity) || 0;
    totalUnits += quantity;
    if (item.category) byCategory[item.category] = (byCategory[item.category] || 0) + quantity;
    if (item.condition === 'Baik') goodUnits += quantity;
    else attentionUnits += quantity;
  });

  return {
    totalUnits: totalUnits,
    itemCount: items.length,
    goodUnits: goodUnits,
    attentionUnits: attentionUnits,
    byCategory: Object.keys(byCategory).map(category => ({
      category: category,
      count: byCategory[category]
    }))
  };
}

function getInventoryData(filters) {
  try {
    const sheet = getInventorySheet();
    const lastRow = sheet.getLastRow();
    const items = [];

    if (lastRow >= INV_CONFIG.DATA_START_ROW) {
      const rows = sheet.getRange(
        INV_CONFIG.DATA_START_ROW,
        1,
        lastRow - INV_CONFIG.DATA_START_ROW + 1,
        INV_CONFIG.TOTAL_COLS
      ).getValues();

      rows.forEach((row, index) => {
        if (row.every(value => value === '' || value == null)) return;
        items.push(invParseRow(row, INV_CONFIG.DATA_START_ROW + index));
      });
    }

    return {
      success: true,
      items: invFilterItems(items, filters),
      stats: invCalculateStats(items),
      options: {
        categories: INV_CONFIG.CATEGORIES,
        conditions: INV_CONFIG.CONDITIONS
      },
      updatedAt: Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm')
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

function invFindRowById(sheet, itemId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < INV_CONFIG.DATA_START_ROW) return -1;

  const ids = sheet.getRange(
    INV_CONFIG.DATA_START_ROW,
    2,
    lastRow - INV_CONFIG.DATA_START_ROW + 1,
    1
  ).getDisplayValues();

  for (let index = 0; index < ids.length; index++) {
    if (String(ids[index][0]).trim() === itemId) {
      return INV_CONFIG.DATA_START_ROW + index;
    }
  }
  return -1;
}

function invNextId(sheet) {
  const year = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy');
  const prefix = 'IT-' + year + '-';
  const lastRow = sheet.getLastRow();
  let maxSequence = 0;

  if (lastRow >= INV_CONFIG.DATA_START_ROW) {
    const ids = sheet.getRange(
      INV_CONFIG.DATA_START_ROW,
      2,
      lastRow - INV_CONFIG.DATA_START_ROW + 1,
      1
    ).getDisplayValues();
    ids.forEach(row => {
      const id = String(row[0] || '').trim();
      if (!id.startsWith(prefix)) return;
      const sequence = Number(id.slice(prefix.length));
      if (Number.isInteger(sequence) && sequence > maxSequence) maxSequence = sequence;
    });
  }

  return prefix + String(maxSequence + 1).padStart(4, '0');
}

function invNextNumber(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < INV_CONFIG.DATA_START_ROW) return 1;

  const numbers = sheet.getRange(
    INV_CONFIG.DATA_START_ROW,
    1,
    lastRow - INV_CONFIG.DATA_START_ROW + 1,
    1
  ).getValues().map(row => Number(row[0]) || 0);

  return Math.max(0, ...numbers) + 1;
}

function invBuildRow(payload, existing) {
  const p = payload || {};
  const old = existing || [];
  const value = (key, index) => p[key] == null ? old[index] : p[key];
  const userName = invText(value('userName', 2), 'Nama user', 100);
  const position = invText(value('position', 3), 'Posisi / jabatan', 100);
  const name = invText(value('name', 4), 'Nama barang', 120);
  const category = invText(value('category', 5), 'Kategori', 80);
  const condition = invText(value('condition', 9) || 'Baik', 'Kondisi', 40);
  const quantity = Number(value('quantity', 8));

  if (!userName) throw new Error('Nama user wajib diisi.');
  if (!position) throw new Error('Posisi / jabatan wajib diisi.');
  if (!name) throw new Error('Nama barang wajib diisi.');
  if (!INV_CONFIG.CATEGORIES.includes(category)) throw new Error('Pilih kategori yang tersedia.');
  if (!INV_CONFIG.CONDITIONS.includes(condition)) throw new Error('Pilih kondisi yang tersedia.');
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error('Jumlah harus berupa bilangan bulat minimal 1.');
  }

  return {
    userName: invCellText(userName),
    position: invCellText(position),
    name: invCellText(name),
    category: category,
    brandModel: invCellText(invText(value('brandModel', 6), 'Merek/Model', 100)),
    location: invCellText(invText(value('location', 7), 'Lokasi', 100)),
    quantity: quantity,
    condition: condition,
    notes: invCellText(invText(value('notes', 10), 'Keterangan', 500))
  };
}

function addInventoryItem(payload, sessionToken) {
  const lock = LockService.getScriptLock();
  try {
    const actor = requireAuth_(sessionToken, ['admin', 'super_admin']);
    lock.waitLock(10000);
    const p = payload || {};
    const sheet = getInventorySheet();
    const item = invBuildRow(p);
    const targetRow = Math.max(INV_CONFIG.DATA_START_ROW, sheet.getLastRow() + 1);
    const itemId = invNextId(sheet);

    let docUrl = String(p.docUrl || '').trim();
    if (p.file && p.file.base64) {
      docUrl = invUploadDocFromPayload(p.file, itemId);
    }

    const row = [
      invNextNumber(sheet),
      itemId,
      item.userName,
      item.position,
      item.name,
      item.category,
      item.brandModel,
      item.location,
      item.quantity,
      item.condition,
      item.notes,
      docUrl
    ];

    sheet.getRange(targetRow, 2).setNumberFormat('@');
    sheet.getRange(targetRow, 1, 1, INV_CONFIG.TOTAL_COLS).setValues([row]);
    SpreadsheetApp.flush();

    authLog_(actor, 'ADD_INVENTORY', itemId, item.name + ' (' + item.quantity + ' unit)');

    return {
      success: true,
      message: 'Barang berhasil ditambahkan (' + itemId + ').',
      item: invParseRow(row, targetRow)
    };
  } catch (error) {
    return authErrorResponse_(error);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function updateInventoryItem(payload, sessionToken) {
  const lock = LockService.getScriptLock();
  try {
    const actor = requireAuth_(sessionToken, ['admin', 'super_admin']);
    lock.waitLock(10000);
    const p = payload || {};
    const itemId = String(p.itemId || '').trim();
    if (!itemId) throw new Error('ID barang tidak valid.');

    const sheet = getInventorySheet();
    const rowNumber = invFindRowById(sheet, itemId);
    if (rowNumber < 0) throw new Error('Barang "' + itemId + '" tidak ditemukan.');

    const existing = sheet.getRange(rowNumber, 1, 1, INV_CONFIG.TOTAL_COLS).getValues()[0];
    const item = invBuildRow(p, existing);

    let docUrl = String(p.removeDoc ? '' : (p.docUrl != null ? p.docUrl : (existing[11] || ''))).trim();
    if (p.file && p.file.base64) {
      docUrl = invUploadDocFromPayload(p.file, itemId);
    }

    const row = [
      existing[0],
      itemId,
      item.userName,
      item.position,
      item.name,
      item.category,
      item.brandModel,
      item.location,
      item.quantity,
      item.condition,
      item.notes,
      docUrl
    ];

    sheet.getRange(rowNumber, 2).setNumberFormat('@');
    sheet.getRange(rowNumber, 1, 1, INV_CONFIG.TOTAL_COLS).setValues([row]);
    SpreadsheetApp.flush();

    authLog_(actor, 'UPDATE_INVENTORY', itemId, item.name + ' (' + item.quantity + ' unit)');

    return {
      success: true,
      message: 'Barang ' + itemId + ' berhasil diperbarui.',
      item: invParseRow(row, rowNumber)
    };
  } catch (error) {
    return authErrorResponse_(error);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function deleteInventoryItem(itemId, sessionToken) {
  const lock = LockService.getScriptLock();
  try {
    const actor = requireAuth_(sessionToken, ['admin', 'super_admin']);
    lock.waitLock(10000);
    const id = String(itemId || '').trim();
    if (!id) throw new Error('ID barang tidak valid.');

    const sheet = getInventorySheet();
    const rowNumber = invFindRowById(sheet, id);
    if (rowNumber < 0) throw new Error('Barang "' + id + '" tidak ditemukan.');

    sheet.deleteRow(rowNumber);
    SpreadsheetApp.flush();
    authLog_(actor, 'DELETE_INVENTORY', id, 'Menghapus barang inventaris.');
    return { success: true, message: 'Barang ' + id + ' berhasil dihapus.' };
  } catch (error) {
    return authErrorResponse_(error);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}
