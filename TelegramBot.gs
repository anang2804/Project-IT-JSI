/* =========================================
   BOT TELEGRAM 24/7 DI GOOGLE APPS SCRIPT
   File: TelegramBot.gs
   - Gratis 24/7, laptop tidak perlu nyala
   - Menggunakan fungsi jadwal langsung dari Code.gs
   - Session menu disimpan di CacheService (10 menit)
========================================= */

const TG_CONFIG = {
  SESSION_TTL_SEC: 600,
  DEDUP_TTL_SEC: 120,

  // URL /exec deployment aktif
  DASHBOARD_URL: 'https://script.google.com/macros/s/AKfycbxe7s1spMZTxLctvO2kVzEyA0X-1hP9xFqwCWvinnBID64XC3APnr-Q0X1AfUBGv0Ew/exec',

  // Jika false, DM pribadi ke bot akan ditolak dan bot hanya melayani grup terdaftar
  ALLOW_DM: true,

  // Tampilkan tombol Inventaris IT (Segera Hadir)
  HAS_INVENTORY: true,

  MONTHS: [
    { key: '2026-12', label: 'Desember 2026', short: 'Des 2026', days: 31 },
    { key: '2027-01', label: 'Januari 2027', short: 'Jan 2027', days: 31 },
    { key: '2027-02', label: 'Februari 2027', short: 'Feb 2027', days: 28 },
    { key: '2027-03', label: 'Maret 2027', short: 'Mar 2027', days: 31 },
    { key: '2027-04', label: 'April 2027', short: 'Apr 2027', days: 30 },
    { key: '2027-05', label: 'Mei 2027', short: 'Mei 2027', days: 31 }
  ],

  STATUSES: [
    { code: 'ON', label: 'ON (Masuk)' },
    { code: 'OFF', label: 'OFF (Libur)' },
    { code: 'I', label: 'I (Izin)' },
    { code: 'SB', label: 'SB (Standby)' },
    { code: 'NS', label: 'NS (Malam)' },
    { code: '1', label: '1 (Tambahan)' },
    { code: 'KOSONG', label: 'Kosongkan' }
  ]
};


/* =========================================
   1. SETUP SEKALI SAJA (JALANKAN DARI EDITOR)
========================================= */

/**
 * Jalankan fungsi ini 1x setelah:
 * 1) Mengisi Properti Skrip `TG_BOT_TOKEN` (token dari @BotFather)
 * 2) Deploy ulang Aplikasi web (Versi baru)
 */
function setupTelegramWebhook() {
  const props = PropertiesService.getScriptProperties();
  const token = String(props.getProperty('TG_BOT_TOKEN') || '').trim();
  if (!token) {
    throw new Error('Isi dulu Properti Skrip TG_BOT_TOKEN dari @BotFather!');
  }

  let secret = String(props.getProperty('TG_WEBHOOK_SECRET') || '').trim();
  if (!secret) {
    secret = Utilities.getUuid().replace(/-/g, '');
    props.setProperty('TG_WEBHOOK_SECRET', secret);
  }

  const webAppUrl = String(TG_CONFIG.DASHBOARD_URL || ScriptApp.getService().getUrl() || '').trim();
  if (!webAppUrl || !webAppUrl.endsWith('/exec')) {
    throw new Error('URL /exec belum valid. Pastikan sudah Deploy sebagai Aplikasi web.');
  }

  const webhookUrl = webAppUrl + '?tg_secret=' + encodeURIComponent(secret);

  const whRes = tgApiCall('setWebhook', {
    url: webhookUrl,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: true
  });

  const cmdRes = tgApiCall('setMyCommands', {
    commands: [
      { command: 'menu', description: 'Buka menu utama IT Department' },
      { command: 'log', description: 'Daily Activity (lapor / cek pending)' },
      { command: 'rekap', description: 'Lihat rekap tim bulan ini' },
      { command: 'inventaris', description: 'Menu Inventaris IT (Segera Hadir)' },
      { command: 'id', description: 'Lihat Chat/Group ID & User ID' },
      { command: 'batal', description: 'Batalkan proses menu saat ini' }
    ]
  });

  const info = tgApiCall('getWebhookInfo', {});
  Logger.log('setWebhook: ' + JSON.stringify(whRes));
  Logger.log('setMyCommands: ' + JSON.stringify(cmdRes));
  Logger.log('getWebhookInfo: ' + JSON.stringify(info));

  return {
    success: true,
    webhookSet: whRes,
    commandsSet: cmdRes,
    webhookInfo: info
  };
}

function testTelegramStatus() {
  const me = tgApiCall('getMe', {});
  const info = tgApiCall('getWebhookInfo', {});
  Logger.log('Bot: ' + JSON.stringify(me));
  Logger.log('Webhook: ' + JSON.stringify(info));
  return { me: me, webhook: info };
}

function removeTelegramWebhook() {
  return tgApiCall('deleteWebhook', { drop_pending_updates: false });
}


/* =========================================
   2. ENTRY POINT DARI doPost(e)
========================================= */

function isAuthorizedTelegramRequest(e) {
  const expected = String(
    PropertiesService.getScriptProperties().getProperty('TG_WEBHOOK_SECRET') || ''
  ).trim();
  const actual = String((e && e.parameter && e.parameter.tg_secret) || '').trim();
  return Boolean(expected) && actual === expected;
}

function handleTelegramWebhook(update) {
  try {
    if (!update || typeof update !== 'object') return;

    // Cegah Telegram memproses update yang sama dua kali (retry)
    if (update.update_id !== undefined) {
      const cache = CacheService.getScriptCache();
      const dedupKey = 'tg_upd_' + String(update.update_id);
      if (cache.get(dedupKey)) return;
      cache.put(dedupKey, '1', TG_CONFIG.DEDUP_TTL_SEC);
    }

    if (update.callback_query) {
      tgHandleCallback(update.callback_query);
    } else if (update.message) {
      tgHandleMessage(update.message);
    }
  } catch (err) {
    console.error('Telegram webhook error: ' + (err && err.stack ? err.stack : err));
  }
}


/* =========================================
   3. HELPER TELEGRAM API & CACHE SESSION
========================================= */

function getTgBotToken() {
  return String(
    PropertiesService.getScriptProperties().getProperty('TG_BOT_TOKEN') || ''
  ).trim();
}

function tgApiCall(method, payload) {
  const token = getTgBotToken();
  if (!token) throw new Error('TG_BOT_TOKEN belum diset di Properti Skrip.');

  const resp = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload || {}),
    muteHttpExceptions: true
  });

  const text = resp.getContentText();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (parseErr) {
    throw new Error('Respons Telegram bukan JSON (HTTP ' + resp.getResponseCode() + ')');
  }

  if (!json.ok) {
    console.warn('Telegram ' + method + ' warn: ' + (json.description || text));
  }
  return json;
}

function tgSendMsg(chatId, text, extra) {
  const body = Object.assign({
    chat_id: chatId,
    text: text,
    parse_mode: 'HTML'
  }, extra || {});
  return tgApiCall('sendMessage', body);
}

function tgEditOrSend(chatId, messageId, text, extra) {
  if (messageId) {
    const body = Object.assign({
      chat_id: chatId,
      message_id: messageId,
      text: text,
      parse_mode: 'HTML'
    }, extra || {});
    const res = tgApiCall('editMessageText', body);
    if (res && res.ok) return res;
    if (res && String(res.description || '').includes('message is not modified')) {
      return res;
    }
  }
  return tgSendMsg(chatId, text, extra);
}

function tgSessionKey(chatId, threadId, userId) {
  return 'tg_s_' + chatId + '_' + (threadId || 0) + '_' + userId;
}

function tgGetSession(key) {
  const raw = CacheService.getScriptCache().get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function tgSetSession(key, data) {
  CacheService.getScriptCache().put(key, JSON.stringify(data), TG_CONFIG.SESSION_TTL_SEC);
}

function tgClearSession(key) {
  CacheService.getScriptCache().remove(key);
}

function tgParseCsvProp(propName) {
  return String(PropertiesService.getScriptProperties().getProperty(propName) || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

function tgIsChatAllowed(chatType, chatId) {
  if (chatType === 'group' || chatType === 'supergroup') {
    const allowedGroups = tgParseCsvProp('TG_ALLOWED_GROUPS');
    if (allowedGroups.length === 0) return true;
    return allowedGroups.includes(String(chatId));
  }
  return TG_CONFIG.ALLOW_DM;
}

function tgCanEdit(userId) {
  const allowedEditors = tgParseCsvProp('TG_ALLOWED_EDITORS');
  if (allowedEditors.length === 0) return true;
  return allowedEditors.includes(String(userId));
}

function tgEsc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function tgCurrentMonthKey() {
  const key = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM');
  return TG_CONFIG.MONTHS.some(m => m.key === key) ? key : TG_CONFIG.MONTHS[0].key;
}

function tgParseDays(input, maxDays) {
  const m = String(input || '').trim().match(/^(\d{1,2})(?:\s*-\s*(\d{1,2}))?$/);
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  if (lo < 1 || hi > maxDays) return null;
  const days = [];
  for (let d = lo; d <= hi; d++) days.push(d);
  return days;
}


/* =========================================
   4. MENU & KEYBOARD BUILDERS
========================================= */

function tgMainMenuView() {
  const buttons = [
    [
      { text: '🗓️ Jadwal & Rekap', callback_data: 'nav:jadwal' },
      { text: '📝 Daily Activity', callback_data: 'nav:daily' }
    ]
  ];
  const row2 = [];
  if (TG_CONFIG.HAS_INVENTORY) {
    row2.push({ text: '📦 Inventaris IT', callback_data: 'nav:inventaris' });
  }
  const dashUrl = String(TG_CONFIG.DASHBOARD_URL || ScriptApp.getService().getUrl() || '').trim();
  if (dashUrl) {
    row2.push({ text: '🖥️ Buka Dashboard', url: dashUrl });
  }
  if (row2.length > 0) buttons.push(row2);

  return {
    text:
      '<b>Menu Utama — IT Department</b>\n' +
      'JSI Resort Megamendung\n\n' +
      'Pilih modul di bawah ini:',
    reply_markup: { inline_keyboard: buttons }
  };
}

function tgDailyMenuView() {
  return {
    text:
      '<b>📝 Daily Activity — IT Department</b>\n\n' +
      'Pilih aksi:\n' +
      '<i>(Shortcut: <code>/log</code>)</i>',
    reply_markup: {
      inline_keyboard: [
        [
          { text: '➕ Lapor Aktivitas', callback_data: 'da:new' }
        ],
        [
          { text: '📋 Log Hari Ini', callback_data: 'da:today' },
          { text: '⚠️ Cek Pending', callback_data: 'da:pending' }
        ],
        [
          { text: '⬅️ Menu Utama', callback_data: 'nav:home' }
        ]
      ]
    }
  };
}

function tgDaFormatList(title, items) {
  if (!items || items.length === 0) {
    return '<b>' + tgEsc(title) + '</b>\n\nBelum ada catatan.';
  }
  const maxShow = 12;
  const lines = items.slice(0, maxShow).map(function (it, i) {
    const icon = it.status === 'Selesai' ? '✅' : (it.status === 'Proses' ? '⏳' : '🔴');
    return (i + 1) + '. ' + icon + ' <b>' + tgEsc(it.pic) + '</b> (' + tgEsc(it.date) + (it.id ? ' · ' + tgEsc(it.id) : '') + ')\n' +
      '   [' + tgEsc(it.category) + ' · ' + tgEsc(it.location || '-') + ']\n' +
      '   ' + tgEsc(it.activity) +
      (it.notes ? '\n   <i>Catatan: ' + tgEsc(it.notes) + '</i>' : '') +
      (it.docUrl ? '\n   📎 <a href="' + tgEsc(it.docUrl) + '">Lihat Dokumentasi</a>' : '');
  });
  const more = items.length > maxShow ? '\n\n<i>...dan ' + (items.length - maxShow) + ' lainnya (lihat lengkap di Dashboard).</i>' : '';
  return '<b>' + tgEsc(title) + ' (' + items.length + ')</b>\n\n' + lines.join('\n\n') + more;
}

function tgDaCategories() {
  if (typeof DA_CONFIG !== 'undefined' && Array.isArray(DA_CONFIG.CATEGORIES)) {
    return DA_CONFIG.CATEGORIES;
  }
  return [
    'WiFi / Jaringan', 'PMS / Sistem Hotel', 'POS', 'Printer',
    'CCTV', 'Firewall', 'PC / Laptop / Email', 'Telepon', 'IPTV',
    'Server / Backup', 'Infrastruktur', 'Event / Meeting', 'Lainnya'
  ];
}

function tgDaCategoryKeyboard() {
  const cats = tgDaCategories();
  const rows = [];
  for (let i = 0; i < cats.length; i += 2) {
    const row = [{ text: cats[i], callback_data: 'dacat:' + i }];
    if (cats[i + 1]) row.push({ text: cats[i + 1], callback_data: 'dacat:' + (i + 1) });
    rows.push(row);
  }
  rows.push([{ text: '⬅️ Batal', callback_data: 'nav:daily' }]);
  return { inline_keyboard: rows };
}

function tgDaStatusKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '✅ Selesai', callback_data: 'dast:Selesai' },
        { text: '⏳ Proses', callback_data: 'dast:Proses' },
        { text: '🔴 Pending', callback_data: 'dast:Pending' }
      ],
      [{ text: '❌ Batal', callback_data: 'nav:daily' }]
    ]
  };
}

function tgScheduleMenuView() {
  return {
    text:
      '<b>🗓️ Jadwal &amp; Rekap — IT Department</b>\n\n' +
      'Pilih aksi:\n' +
      '<i>(Atau ketik cepat: <code>/update Adi 25 OFF</code> atau <code>/cek Teguh</code>)</i>',
    reply_markup: {
      inline_keyboard: [
        [
          { text: '✏️ Ubah Jadwal', callback_data: 'sched:update' },
          { text: '📅 Cek Jadwal', callback_data: 'sched:cek' }
        ],
        [
          { text: '📊 Rekap Tim', callback_data: 'sched:rekap' }
        ],
        [
          { text: '⬅️ Menu Utama', callback_data: 'nav:home' }
        ]
      ]
    }
  };
}

function tgInventorySoonView() {
  return {
    text:
      '<b>📦 Inventaris IT</b>\n' +
      '<i>Status: Segera Hadir</i>\n\n' +
      'Nanti di sini akan tersedia:\n' +
      '• Tambah &amp; cari perangkat (PC, laptop, printer, jaringan, CCTV)\n' +
      '• Update lokasi, PIC, dan kondisi aset\n' +
      '• Ringkasan aset dari sheet terpisah',
    reply_markup: {
      inline_keyboard: [
        [{ text: '⬅️ Menu Utama', callback_data: 'nav:home' }]
      ]
    }
  };
}

function tgMonthKeyboard(prefix, backData) {
  const rows = [];
  for (let i = 0; i < TG_CONFIG.MONTHS.length; i += 2) {
    const row = [{ text: TG_CONFIG.MONTHS[i].short, callback_data: prefix + ':' + TG_CONFIG.MONTHS[i].key }];
    if (TG_CONFIG.MONTHS[i + 1]) {
      row.push({ text: TG_CONFIG.MONTHS[i + 1].short, callback_data: prefix + ':' + TG_CONFIG.MONTHS[i + 1].key });
    }
    rows.push(row);
  }
  rows.push([{ text: '⬅️ Kembali', callback_data: backData }]);
  return { inline_keyboard: rows };
}

function tgMembersKeyboard(members, backData) {
  const rows = [];
  for (let i = 0; i < members.length; i += 2) {
    const row = [{ text: members[i].name, callback_data: 'mem:' + members[i].rowNumber }];
    if (members[i + 1]) {
      row.push({ text: members[i + 1].name, callback_data: 'mem:' + members[i + 1].rowNumber });
    }
    rows.push(row);
  }
  rows.push([{ text: '⬅️ Kembali', callback_data: backData }]);
  return { inline_keyboard: rows };
}

function tgStatusKeyboard() {
  const rows = [];
  for (let i = 0; i < TG_CONFIG.STATUSES.length; i += 2) {
    const row = [{ text: TG_CONFIG.STATUSES[i].label, callback_data: 'st:' + TG_CONFIG.STATUSES[i].code }];
    if (TG_CONFIG.STATUSES[i + 1]) {
      row.push({ text: TG_CONFIG.STATUSES[i + 1].label, callback_data: 'st:' + TG_CONFIG.STATUSES[i + 1].code });
    }
    rows.push(row);
  }
  rows.push([{ text: '❌ Batal', callback_data: 'confirm:cancel' }]);
  return { inline_keyboard: rows };
}

function tgConfirmView(pending) {
  const m = TG_CONFIG.MONTHS.find(item => item.key === pending.month);
  const monthLabel = m ? m.label : pending.month;
  return {
    text:
      '<b>Konfirmasi Perubahan Jadwal</b>\n' +
      'Departemen: IT Department\n' +
      '• Anggota: <b>' + tgEsc(pending.name) + '</b>\n' +
      '• Bulan: <b>' + tgEsc(monthLabel) + '</b>\n' +
      '• Tanggal: <b>' + pending.days.join(', ') + '</b>\n' +
      '• Status baru: <b>' + tgEsc(pending.status) + '</b>\n\n' +
      'Simpan perubahan ke Google Sheets?',
    reply_markup: {
      inline_keyboard: [
        [
          { text: '✅ Ya, Ubah', callback_data: 'confirm:yes' },
          { text: '❌ Batal', callback_data: 'confirm:cancel' }
        ]
      ]
    }
  };
}

function tgFormatTeamRecap(data) {
  const s = data.stats || {};
  const lines = (data.memberSummary || []).map(function (m) {
    return '• <b>' + tgEsc(m.name) + '</b>: ON ' + m.totalON +
      ' | OFF ' + m.totalOFF + ' | I ' + m.totalI +
      ' | SB ' + m.totalSB + ' | NS ' + m.totalNS;
  });
  return (
    '<b>📊 Rekap IT Department — ' + tgEsc(data.monthName) + '</b>\n\n' +
    lines.join('\n') + '\n\n' +
    '<b>Total (' + s.totalMembers + ' org):</b> ON ' + s.totalON +
    ' | OFF ' + s.totalOFF + ' | I ' + s.totalI +
    ' | SB ' + s.totalSB + ' | NS ' + s.totalNS
  );
}

function tgFormatMemberRecap(monthName, m) {
  return (
    '<b>📅 Rekap ' + tgEsc(m.name) + ' — ' + tgEsc(monthName) + '</b>\n\n' +
    '• ON (Masuk): <b>' + m.totalON + '</b>\n' +
    '• OFF (Libur): <b>' + m.totalOFF + '</b>\n' +
    '• I (Izin): <b>' + m.totalI + '</b>\n' +
    '• SB (Standby): <b>' + m.totalSB + '</b>\n' +
    '• NS (Shift Malam): <b>' + m.totalNS + '</b>\n' +
    '• 1 / Lainnya: <b>' + m.totalOther + '</b>'
  );
}


/* =========================================
   5. HANDLER TOMBOL (CALLBACK QUERY)
========================================= */

function tgHandleCallback(query) {
  const data = String(query.data || '');
  const msg = query.message;
  if (!msg) return;

  const chatId = msg.chat.id;
  const chatType = msg.chat.type;
  const threadId = msg.message_thread_id || 0;
  const userId = query.from.id;
  const messageId = msg.message_id;
  const sk = tgSessionKey(chatId, threadId, userId);

  tgApiCall('answerCallbackQuery', { callback_query_id: query.id });

  if (!tgIsChatAllowed(chatType, chatId)) {
    return tgSendMsg(chatId, 'Grup ini belum terdaftar. Ketik <code>/id</code> untuk melihat Chat ID.', threadId ? { message_thread_id: threadId } : {});
  }

  if (data === 'nav:home') {
    tgClearSession(sk);
    const v = tgMainMenuView();
    return tgEditOrSend(chatId, messageId, v.text, { reply_markup: v.reply_markup });
  }

  if (data === 'nav:inventaris') {
    tgClearSession(sk);
    const v = tgInventorySoonView();
    return tgEditOrSend(chatId, messageId, v.text, { reply_markup: v.reply_markup });
  }

  if (data === 'nav:jadwal') {
    tgClearSession(sk);
    const v = tgScheduleMenuView();
    return tgEditOrSend(chatId, messageId, v.text, { reply_markup: v.reply_markup });
  }

  if (data === 'nav:daily') {
    tgClearSession(sk);
    const v = tgDailyMenuView();
    return tgEditOrSend(chatId, messageId, v.text, { reply_markup: v.reply_markup });
  }

  if (data === 'da:today' || data === 'da:pending') {
    if (typeof getDailyActivities !== 'function') {
      return tgEditOrSend(chatId, messageId, '❌ File DailyActivity.gs belum terpasang di Apps Script.', {
        reply_markup: { inline_keyboard: [[{ text: '⬅️ Menu Utama', callback_data: 'nav:home' }]] }
      });
    }
    const isToday = data === 'da:today';
    const filters = isToday ? { date: daTodayStr() } : {};
    const res = getDailyActivities(filters);
    if (!res.success) {
      return tgEditOrSend(chatId, messageId, '❌ Gagal: ' + tgEsc(res.message), {
        reply_markup: { inline_keyboard: [[{ text: '⬅️ Kembali', callback_data: 'nav:daily' }]] }
      });
    }
    const list = isToday
      ? res.items
      : res.items.filter(it => it.status === 'Pending' || it.status === 'Proses');
    const title = isToday ? 'Log Daily Activity Hari Ini (' + daTodayStr() + ')' : 'Aktivitas Pending / Proses';
    return tgEditOrSend(chatId, messageId, tgDaFormatList(title, list), {
      reply_markup: {
        inline_keyboard: [
          [
            { text: '➕ Lapor Baru', callback_data: 'da:new' },
            { text: '⬅️ Menu Log', callback_data: 'nav:daily' }
          ]
        ]
      }
    });
  }

  if (data === 'da:new') {
    if (typeof addDailyActivity !== 'function') {
      return tgEditOrSend(chatId, messageId, '❌ File DailyActivity.gs belum terpasang di Apps Script.', {
        reply_markup: { inline_keyboard: [[{ text: '⬅️ Menu Utama', callback_data: 'nav:home' }]] }
      });
    }
    const sched = getScheduleInternal_(tgCurrentMonthKey());
    if (!sched.success || !sched.team || sched.team.length === 0) {
      return tgEditOrSend(chatId, messageId, '❌ Gagal memuat anggota: ' + tgEsc(sched.message || 'kosong'), {
        reply_markup: { inline_keyboard: [[{ text: '⬅️ Kembali', callback_data: 'nav:daily' }]] }
      });
    }
    const members = sched.team.map(m => ({ rowNumber: m.rowNumber, name: m.name }));
    tgSetSession(sk, { step: 'da_pick_pic', members: members });
    const rows = [];
    for (let i = 0; i < members.length; i += 2) {
      const row = [{ text: members[i].name, callback_data: 'dapic:' + members[i].rowNumber }];
      if (members[i + 1]) row.push({ text: members[i + 1].name, callback_data: 'dapic:' + members[i + 1].rowNumber });
      rows.push(row);
    }
    rows.push([{ text: '⬅️ Batal', callback_data: 'nav:daily' }]);
    return tgEditOrSend(chatId, messageId, '<b>📝 Lapor Daily Activity</b>\nPilih nama PIC:', {
      reply_markup: { inline_keyboard: rows }
    });
  }

  if (data.startsWith('dapic:')) {
    const session = tgGetSession(sk);
    if (!session || !Array.isArray(session.members)) {
      return tgEditOrSend(chatId, messageId, 'Sesi sudah berakhir. Buka /log lagi.', {
        reply_markup: { inline_keyboard: [[{ text: '📝 Daily Activity', callback_data: 'nav:daily' }]] }
      });
    }
    const rowNum = Number(data.slice('dapic:'.length));
    const member = session.members.find(m => Number(m.rowNumber) === rowNum);
    if (!member) return;
    tgSetSession(sk, { step: 'da_pick_cat', pic: member.name });
    return tgEditOrSend(
      chatId,
      messageId,
      'IT Support: <b>' + tgEsc(member.name) + '</b>\nPilih kategori pekerjaan:',
      { reply_markup: tgDaCategoryKeyboard() }
    );
  }

  if (data.startsWith('dacat:')) {
    const session = tgGetSession(sk);
    if (!session || !session.pic) {
      return tgEditOrSend(chatId, messageId, 'Sesi sudah berakhir. Buka /log lagi.', {
        reply_markup: { inline_keyboard: [[{ text: '📝 Daily Activity', callback_data: 'nav:daily' }]] }
      });
    }
    const idx = Number(data.slice('dacat:'.length));
    const cats = tgDaCategories();
    const category = cats[idx] || 'Lainnya';
    tgSetSession(sk, { step: 'da_await_text', pic: session.pic, category: category });
    return tgEditOrSend(
      chatId,
      messageId,
      'IT Support: <b>' + tgEsc(session.pic) + '</b>\n' +
      'Kategori: <b>' + tgEsc(category) + '</b>\n\n' +
      'Balas pesan ini dengan detail pekerjaan:\n' +
      'Format: <code>Lokasi | Aktivitas</code>\n' +
      'Contoh: <code>Lobby | Reset AP lt 2 koneksi lambat</code>\n\n' +
      '📷 <i>Boleh sekalian kirim <b>foto / file</b> dengan caption format di atas! Ketik /batal untuk batal.</i>'
    );
  }

  if (data.startsWith('dast:')) {
    const session = tgGetSession(sk);
    if (!session || !session.activity) {
      return tgEditOrSend(chatId, messageId, 'Sesi sudah berakhir. Buka /log lagi.', {
        reply_markup: { inline_keyboard: [[{ text: '📝 Daily Activity', callback_data: 'nav:daily' }]] }
      });
    }
    const status = data.slice('dast:'.length);
    tgClearSession(sk);

    const res = addDailyActivityInternal_({
      pic: session.pic,
      shift: 'Morning',
      type: 'Troubleshooting',
      category: session.category,
      location: session.location || '-',
      department: 'Internal IT',
      activity: session.activity,
      status: status,
      notes: '',
      source: 'Telegram',
      telegramFileId: session.tgFileId || '',
      telegramFileName: session.tgFileName || ''
    }, { username: 'telegram_bot', role: 'telegram' });

    if (!res.success) {
      return tgEditOrSend(chatId, messageId, '❌ Gagal menyimpan: ' + tgEsc(res.message), {
        reply_markup: { inline_keyboard: [[{ text: '⬅️ Menu Log', callback_data: 'nav:daily' }]] }
      });
    }

    const docLine = res.item && res.item.docUrl
      ? '\n• Dokumentasi: <a href="' + tgEsc(res.item.docUrl) + '">📎 Lihat di Drive</a>'
      : '';

    return tgEditOrSend(
      chatId,
      messageId,
      '✅ <b>Daily Activity Tersimpan (' + tgEsc(res.id) + ')</b>\n' +
      '• IT Support: <b>' + tgEsc(session.pic) + '</b>\n' +
      '• Kategori: ' + tgEsc(session.category) + '\n' +
      '• Lokasi: ' + tgEsc(session.location || '-') + '\n' +
      '• Aktivitas: ' + tgEsc(session.activity) + '\n' +
      '• Status: <b>' + tgEsc(status) + '</b>' + docLine,
      {
        reply_markup: {
          inline_keyboard: [
            [
              { text: '➕ Lapor Lagi', callback_data: 'da:new' },
              { text: '📋 Log Hari Ini', callback_data: 'da:today' }
            ],
            [
              { text: '🏠 Menu Utama', callback_data: 'nav:home' }
            ]
          ]
        }
      }
    );
  }

  if (data === 'sched:rekap') {
    return tgEditOrSend(
      chatId,
      messageId,
      '<b>📊 Rekap Tim — IT Department</b>\nPilih periode bulan:',
      { reply_markup: tgMonthKeyboard('rekapm', 'nav:jadwal') }
    );
  }

  if (data.startsWith('rekapm:')) {
    const monthKey = data.slice('rekapm:'.length);
    const sched = getScheduleInternal_(monthKey);
    if (!sched.success) {
      return tgEditOrSend(chatId, messageId, '❌ Gagal: ' + tgEsc(sched.message), {
        reply_markup: { inline_keyboard: [[{ text: '⬅️ Kembali', callback_data: 'nav:jadwal' }]] }
      });
    }
    return tgEditOrSend(chatId, messageId, tgFormatTeamRecap(sched), {
      reply_markup: { inline_keyboard: [[{ text: '⬅️ Menu Jadwal', callback_data: 'nav:jadwal' }]] }
    });
  }

  if (data === 'sched:update' || data === 'sched:cek') {
    const mode = data === 'sched:update' ? 'update' : 'cek';
    if (mode === 'update' && !tgCanEdit(userId)) {
      return tgEditOrSend(chatId, messageId, '⛔ Akun Telegram Anda tidak memiliki izin mengubah jadwal.', {
        reply_markup: { inline_keyboard: [[{ text: '⬅️ Kembali', callback_data: 'nav:jadwal' }]] }
      });
    }
    const sched = getScheduleInternal_(tgCurrentMonthKey());
    if (!sched.success || !sched.team || sched.team.length === 0) {
      return tgEditOrSend(chatId, messageId, '❌ Gagal memuat anggota: ' + tgEsc(sched.message || 'kosong'), {
        reply_markup: { inline_keyboard: [[{ text: '⬅️ Kembali', callback_data: 'nav:jadwal' }]] }
      });
    }
    const members = sched.team.map(m => ({ rowNumber: m.rowNumber, name: m.name }));
    tgSetSession(sk, { step: 'pick_member', mode: mode, members: members });
    const title = mode === 'update' ? 'Pilih anggota yang mau diubah jadwalnya:' : 'Pilih anggota yang mau dicek:';
    return tgEditOrSend(chatId, messageId, '<b>' + title + '</b>', {
      reply_markup: tgMembersKeyboard(members, 'nav:jadwal')
    });
  }

  if (data.startsWith('mem:')) {
    const session = tgGetSession(sk);
    if (!session || !Array.isArray(session.members)) {
      return tgEditOrSend(chatId, messageId, 'Sesi sudah berakhir. Silakan buka /menu lagi.', {
        reply_markup: { inline_keyboard: [[{ text: '🏠 Menu Utama', callback_data: 'nav:home' }]] }
      });
    }
    const rowNum = Number(data.slice('mem:'.length));
    const member = session.members.find(m => Number(m.rowNumber) === rowNum);
    if (!member) return;
    tgSetSession(sk, Object.assign({}, session, { step: 'pick_month', memberName: member.name }));
    return tgEditOrSend(
      chatId,
      messageId,
      'Anggota: <b>' + tgEsc(member.name) + '</b>\nPilih bulan:',
      { reply_markup: tgMonthKeyboard('mon', session.mode === 'update' ? 'sched:update' : 'sched:cek') }
    );
  }

  if (data.startsWith('mon:')) {
    const session = tgGetSession(sk);
    if (!session || !session.memberName) {
      return tgEditOrSend(chatId, messageId, 'Sesi sudah berakhir. Silakan buka /menu lagi.', {
        reply_markup: { inline_keyboard: [[{ text: '🏠 Menu Utama', callback_data: 'nav:home' }]] }
      });
    }
    const monthKey = data.slice('mon:'.length);
    const monthObj = TG_CONFIG.MONTHS.find(m => m.key === monthKey);
    if (!monthObj) return;

    if (session.mode === 'cek') {
      const memberName = session.memberName;
      tgClearSession(sk);
      const sched = getScheduleInternal_(monthKey);
      if (!sched.success) {
        return tgEditOrSend(chatId, messageId, '❌ Gagal: ' + tgEsc(sched.message), {
          reply_markup: { inline_keyboard: [[{ text: '⬅️ Menu Jadwal', callback_data: 'nav:jadwal' }]] }
        });
      }
      const member = findMemberByName(sched, memberName);
      return tgEditOrSend(chatId, messageId, tgFormatMemberRecap(sched.monthName, member), {
        reply_markup: { inline_keyboard: [[{ text: '⬅️ Menu Jadwal', callback_data: 'nav:jadwal' }]] }
      });
    }

    tgSetSession(sk, {
      step: 'await_days',
      mode: 'update',
      memberName: session.memberName,
      monthKey: monthObj.key,
      monthLabel: monthObj.label,
      maxDays: monthObj.days
    });
    return tgEditOrSend(
      chatId,
      messageId,
      'Anggota: <b>' + tgEsc(session.memberName) + '</b>\n' +
      'Bulan: <b>' + tgEsc(monthObj.label) + '</b>\n\n' +
      'Balas pesan ini dengan <b>tanggal</b> (1-' + monthObj.days + '):\n' +
      '• Contoh 1 hari: <code>25</code>\n' +
      '• Contoh rentang: <code>21-23</code>\n' +
      '• Batal: <code>/batal</code>'
    );
  }

  if (data.startsWith('st:')) {
    const session = tgGetSession(sk);
    if (!session || !session.days) {
      return tgEditOrSend(chatId, messageId, 'Sesi sudah berakhir. Silakan buka /menu lagi.', {
        reply_markup: { inline_keyboard: [[{ text: '🏠 Menu Utama', callback_data: 'nav:home' }]] }
      });
    }
    const status = data.slice('st:'.length);
    const pending = {
      name: session.memberName,
      days: session.days,
      status: status,
      month: session.monthKey
    };
    tgSetSession(sk, { step: 'await_confirm', pending: pending });
    const v = tgConfirmView(pending);
    return tgEditOrSend(chatId, messageId, v.text, { reply_markup: v.reply_markup });
  }

  if (data === 'confirm:cancel') {
    tgClearSession(sk);
    return tgEditOrSend(chatId, messageId, '❌ Perubahan dibatalkan.', {
      reply_markup: { inline_keyboard: [[{ text: '🏠 Menu Utama', callback_data: 'nav:home' }]] }
    });
  }

  if (data === 'confirm:yes') {
    const session = tgGetSession(sk);
    if (!session || !session.pending) {
      return tgEditOrSend(chatId, messageId, 'Sesi konfirmasi sudah berakhir. Silakan ulangi dari /menu.', {
        reply_markup: { inline_keyboard: [[{ text: '🏠 Menu Utama', callback_data: 'nav:home' }]] }
      });
    }
    const p = session.pending;
    tgClearSession(sk);

    try {
      const monthKey = resolveMonthKey(p.month);
      const sched = getScheduleInternal_(monthKey);
      if (!sched.success) throw new Error(sched.message);

      const member = findMemberByName(sched, p.name);
      const newStatus = resolveWaStatus(p.status);
      if (!CONFIG.STATUSES.includes(newStatus)) {
        throw new Error('Status "' + p.status + '" tidak dikenal.');
      }

      const details = [];
      for (let i = 0; i < p.days.length; i++) {
        const day = Number(p.days[i]);
        const prev = normalizeStatus(member.shifts[day - 1] || '') || '-';
        const res = updateShiftInternal_(member.rowNumber, day, newStatus, monthKey, { username: 'telegram_bot', role: 'telegram' });
        if (!res.success) throw new Error('Gagal di tanggal ' + day + ': ' + res.message);
        details.push('• Tgl ' + day + ': ' + tgEsc(prev) + ' → <b>' + tgEsc(newStatus || '-') + '</b>');
      }

      return tgEditOrSend(
        chatId,
        messageId,
        '✅ <b>Jadwal ' + tgEsc(member.name) + ' (' + tgEsc(sched.monthName) + ') berhasil diperbarui.</b>\n' +
        details.join('\n'),
        {
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✏️ Ubah Lagi', callback_data: 'sched:update' },
                { text: '🏠 Menu Utama', callback_data: 'nav:home' }
              ]
            ]
          }
        }
      );
    } catch (err) {
      return tgEditOrSend(chatId, messageId, '❌ Gagal: ' + tgEsc(err.message), {
        reply_markup: { inline_keyboard: [[{ text: '⬅️ Menu Jadwal', callback_data: 'nav:jadwal' }]] }
      });
    }
  }
}


/* =========================================
   6. HANDLER PESAN TEKS
========================================= */

function tgHandleMessage(msg) {
  if (!msg) return;
  if (msg.from && msg.from.is_bot) return;

  const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;
  const hasDoc = Boolean(msg.document && msg.document.file_id);
  const msgText = msg.text || msg.caption || '';
  if (!msgText && !hasPhoto && !hasDoc) return;

  const chatId = msg.chat.id;
  const chatType = msg.chat.type;
  const threadId = msg.message_thread_id || 0;
  const userId = msg.from ? msg.from.id : 0;
  const sk = tgSessionKey(chatId, threadId, userId);
  const raw = String(msgText).trim();
  const threadOpt = threadId ? { message_thread_id: threadId } : {};

  let incomingFileId = '';
  let incomingFileName = '';
  if (hasPhoto) {
    incomingFileId = msg.photo[msg.photo.length - 1].file_id;
    incomingFileName = 'foto_' + Date.now() + '.jpg';
  } else if (hasDoc) {
    incomingFileId = msg.document.file_id;
    incomingFileName = msg.document.file_name || ('file_' + Date.now());
  }

  // Hapus @username_bot di akhir perintah grup
  const text = raw.replace(/^(\/[a-zA-Z0-9_]+)@[a-zA-Z0-9_]+/, '$1').trim();

  if (/^\/id$/i.test(text)) {
    return tgSendMsg(
      chatId,
      '<b>ID Telegram:</b>\n' +
      '• Chat / Group ID: <code>' + chatId + '</code>\n' +
      '• User ID Anda: <code>' + userId + '</code>' +
      (threadId ? '\n• Topic ID: <code>' + threadId + '</code>' : ''),
      threadOpt
    );
  }

  if (!tgIsChatAllowed(chatType, chatId)) return;

  if (/^\/(?:batal|cancel)$/i.test(text)) {
    tgClearSession(sk);
    return tgSendMsg(chatId, '❌ Sesi dibatalkan. Ketik /menu untuk mulai lagi.', threadOpt);
  }

  if (/^\/(?:start|menu|help)$/i.test(text)) {
    tgClearSession(sk);
    const v = tgMainMenuView();
    return tgSendMsg(chatId, v.text, Object.assign({}, threadOpt, { reply_markup: v.reply_markup }));
  }

  if (/^\/inventaris$/i.test(text)) {
    const v = tgInventorySoonView();
    return tgSendMsg(chatId, v.text, Object.assign({}, threadOpt, { reply_markup: v.reply_markup }));
  }

  if (/^\/(?:log|activity|daily)$/i.test(text)) {
    tgClearSession(sk);
    const v = tgDailyMenuView();
    return tgSendMsg(chatId, v.text, Object.assign({}, threadOpt, { reply_markup: v.reply_markup }));
  }

  // /rekap [YYYY-MM]
  const rekapMatch = text.match(/^\/rekap(?:\s+(\d{4}-\d{2}))?$/i);
  if (rekapMatch) {
    const monthKey = rekapMatch[1] || tgCurrentMonthKey();
    const sched = getScheduleInternal_(monthKey);
    if (!sched.success) return tgSendMsg(chatId, '❌ Gagal: ' + tgEsc(sched.message), threadOpt);
    return tgSendMsg(chatId, tgFormatTeamRecap(sched), threadOpt);
  }

  // /cek <nama> [YYYY-MM]
  const cekMatch = text.match(/^\/cek\s+([a-zA-Z\s]+?)(?:\s+(\d{4}-\d{2}))?$/i);
  if (cekMatch) {
    const name = cekMatch[1].trim();
    const monthKey = cekMatch[2] || tgCurrentMonthKey();
    try {
      const sched = getScheduleInternal_(monthKey);
      if (!sched.success) throw new Error(sched.message);
      const member = findMemberByName(sched, name);
      return tgSendMsg(chatId, tgFormatMemberRecap(sched.monthName, member), threadOpt);
    } catch (err) {
      return tgSendMsg(chatId, '❌ Gagal: ' + tgEsc(err.message), threadOpt);
    }
  }

  // /update <nama> <tgl|awal-akhir> <status> [YYYY-MM]
  const updateMatch = text.match(
    /^\/update\s+(.+?)\s+(\d{1,2}(?:\s*-\s*\d{1,2})?)\s+(ON|OFF|I|SB|NS|1|-|KOSONG)(?:\s+(\d{4}-\d{2}))?$/i
  );
  if (updateMatch) {
    if (!tgCanEdit(userId)) {
      return tgSendMsg(chatId, '⛔ Akun Telegram Anda tidak memiliki izin mengubah jadwal.', threadOpt);
    }
    const name = updateMatch[1].trim();
    const monthKey = updateMatch[4] || tgCurrentMonthKey();
    const monthObj = TG_CONFIG.MONTHS.find(m => m.key === monthKey);
    if (!monthObj) {
      return tgSendMsg(chatId, 'Bulan <code>' + tgEsc(monthKey) + '</code> tidak terdaftar.', threadOpt);
    }
    const days = tgParseDays(updateMatch[2], monthObj.days);
    if (!days) {
      return tgSendMsg(chatId, 'Tanggal tidak valid untuk ' + tgEsc(monthObj.label) + ' (1-' + monthObj.days + ').', threadOpt);
    }
    const status = updateMatch[3].toUpperCase() === '-' ? 'KOSONG' : updateMatch[3].toUpperCase();
    const pending = { name: name, days: days, status: status, month: monthKey };
    tgSetSession(sk, { step: 'await_confirm', pending: pending });
    const v = tgConfirmView(pending);
    return tgSendMsg(chatId, v.text, Object.assign({}, threadOpt, { reply_markup: v.reply_markup }));
  }

  const session = tgGetSession(sk);

  // Input teks / foto / file saat alur Daily Activity di Telegram
  if (session && session.step === 'da_await_text') {
    const fileId = incomingFileId || session.tgFileId || '';
    const fileName = incomingFileName || session.tgFileName || '';

    if (!text) {
      if (fileId) {
        tgSetSession(sk, Object.assign({}, session, { tgFileId: fileId, tgFileName: fileName }));
        return tgSendMsg(
          chatId,
          '📎 File diterima! Sekarang balas dengan <code>Lokasi | Aktivitas</code>\nContoh: <code>Lobby | Reset AP lt 2</code>',
          threadOpt
        );
      }
      return tgSendMsg(chatId, 'Deskripsi aktivitas tidak boleh kosong. Contoh: <code>Lobby | Reset AP lt 2</code>', threadOpt);
    }

    const parts = text.split('|');
    const location = parts.length >= 2 ? parts[0].trim() : '-';
    const activity = parts.length >= 2 ? parts.slice(1).join('|').trim() : text;
    if (!activity) {
      return tgSendMsg(chatId, 'Deskripsi aktivitas tidak boleh kosong. Contoh: <code>Lobby | Reset AP lt 2</code>', threadOpt);
    }
    tgSetSession(sk, {
      step: 'da_pick_status',
      pic: session.pic,
      category: session.category,
      location: location || '-',
      activity: activity,
      tgFileId: fileId,
      tgFileName: fileName
    });
    return tgSendMsg(
      chatId,
      'IT Support: <b>' + tgEsc(session.pic) + '</b>\n' +
      'Kategori: <b>' + tgEsc(session.category) + '</b>\n' +
      'Lokasi: <b>' + tgEsc(location || '-') + '</b>\n' +
      'Aktivitas: ' + tgEsc(activity) +
      (fileId ? '\n📎 Dokumentasi: <i>terlampir (akan diupload ke Drive)</i>' : '') +
      '\n\nPilih status pekerjaan:',
      Object.assign({}, threadOpt, { reply_markup: tgDaStatusKeyboard() })
    );
  }

  // Input tanggal saat alur tombol menu
  if (session && session.step === 'await_days') {
    const days = tgParseDays(text, session.maxDays || 31);
    if (!days) {
      return tgSendMsg(
        chatId,
        'Format tanggal tidak valid. Ketik angka 1-' + (session.maxDays || 31) + ' atau rentang seperti <code>21-23</code>.',
        threadOpt
      );
    }
    tgSetSession(sk, Object.assign({}, session, { step: 'pick_status', days: days }));
    return tgSendMsg(
      chatId,
      'Anggota: <b>' + tgEsc(session.memberName) + '</b>\n' +
      'Bulan: <b>' + tgEsc(session.monthLabel) + '</b>\n' +
      'Tanggal: <b>' + days.join(', ') + '</b>\n\n' +
      'Pilih status baru:',
      Object.assign({}, threadOpt, { reply_markup: tgStatusKeyboard() })
    );
  }
}
