/* =========================================
   AUTH, RBAC & AUDIT LOG
   Simpan file ini di Apps Script sebagai: Auth.gs

   Catatan:
   - Role web app:
     * umum (tanpa login): hanya lihat di layar (IT On Duty hari ini,
              Daily Activity, Inventaris IT)
     * admin (lintas departemen): lihat IT On Duty hari ini, kelola
              Inventaris IT & Daily Activity (tambah, edit, hapus);
              tidak bisa lihat Jadwal & Rekap IT atau export laporan
     * super_admin (Tim IT): akses penuh (Jadwal & Rekap lengkap, edit jadwal,
              export laporan, kelola anggota tim, akun login, dan audit log)
   - Jalankan setupInitialSuperAdmin() satu kali di editor
     Apps Script untuk membuat akun Super Admin pertama.
     (Opsional: set INIT_ADMIN_USERNAME, INIT_ADMIN_PASSWORD,
      INIT_ADMIN_NAME di Project Settings > Script Properties.)
========================================= */

const AUTH_CONFIG = {
  USERS_SHEET: 'Users',
  AUDIT_SHEET: 'AuditLog',
  SESSION_PREFIX: 'it_auth_sess_',
  FAIL_PREFIX: 'it_auth_fail_',
  SESSION_TTL_SECONDS: 21600, // 6 jam (batas maksimal CacheService)
  MAX_LOGIN_ATTEMPTS: 5,
  LOCKOUT_SECONDS: 300, // 5 menit
  HASH_ROUNDS: 200,
  VALID_ROLES: ['admin', 'super_admin'],
  USERS_HEADERS: [
    'Username',
    'PasswordHash',
    'Salt',
    'FullName',
    'Role',
    'Active',
    'CreatedAt',
    'LastLogin',
    'UpdatedAt'
  ],
  AUDIT_HEADERS: [
    'Timestamp',
    'Username',
    'Role',
    'Action',
    'Target',
    'Detail'
  ]
};


/* =========================================
   INTERNAL HELPERS (TIDAK BISA DIPANGGIL CLIENT)
========================================= */

function authNowStr_() {
  const tz = (typeof CONFIG !== 'undefined' && CONFIG.TIMEZONE) ? CONFIG.TIMEZONE : 'Asia/Jakarta';
  return Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm:ss');
}

function authBytesToHex_(bytes) {
  return bytes.map(function (b) {
    const v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function authGetPepper_() {
  const props = PropertiesService.getScriptProperties();
  let pepper = String(props.getProperty('AUTH_PEPPER') || '').trim();
  if (!pepper) {
    pepper = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('AUTH_PEPPER', pepper);
  }
  return pepper;
}

function authGenerateSalt_() {
  return Utilities.getUuid().replace(/-/g, '');
}

function authHashPassword_(password, salt) {
  const pepper = authGetPepper_();
  let digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(salt) + ':' + String(password) + ':' + pepper,
    Utilities.Charset.UTF_8
  );
  for (let i = 1; i < AUTH_CONFIG.HASH_ROUNDS; i++) {
    digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, digest);
  }
  return authBytesToHex_(digest);
}

function authSafeEqual_(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function authNormalizeUsername_(raw) {
  return String(raw == null ? '' : raw).trim().toLowerCase();
}

function authRoleLabel_(role) {
  if (role === 'super_admin') return 'Super Admin';
  if (role === 'admin') return 'Admin';
  return 'Umum';
}

function authGeneratePassword_(length) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
  const len = Math.max(12, Number(length) || 14);
  const seed = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    Utilities.getUuid() + ':' + new Date().getTime() + ':' + Utilities.getUuid(),
    Utilities.Charset.UTF_8
  );
  let out = '';
  for (let i = 0; i < len; i++) {
    const b = seed[i % seed.length];
    const idx = ((b < 0 ? b + 256 : b) + i * 31) % chars.length;
    out += chars.charAt(idx);
  }
  return out;
}

function authEnsureUsersSheet_() {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(AUTH_CONFIG.USERS_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(AUTH_CONFIG.USERS_SHEET);
    sheet.getRange(1, 1, 1, AUTH_CONFIG.USERS_HEADERS.length)
      .setValues([AUTH_CONFIG.USERS_HEADERS])
      .setFontWeight('bold')
      .setBackground('#1e3a5f')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    sheet.autoResizeColumns(1, AUTH_CONFIG.USERS_HEADERS.length);
  }
  return sheet;
}

function authEnsureAuditSheet_() {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(AUTH_CONFIG.AUDIT_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(AUTH_CONFIG.AUDIT_SHEET);
    sheet.getRange(1, 1, 1, AUTH_CONFIG.AUDIT_HEADERS.length)
      .setValues([AUTH_CONFIG.AUDIT_HEADERS])
      .setFontWeight('bold')
      .setBackground('#1e3a5f')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    sheet.autoResizeColumns(1, AUTH_CONFIG.AUDIT_HEADERS.length);
  }
  return sheet;
}

function authParseUserRow_(row, rowNumber) {
  const activeRaw = String(row[5] == null ? '' : row[5]).trim().toLowerCase();
  const isActive = activeRaw === 'true' || activeRaw === '1' || activeRaw === 'yes' || activeRaw === 'aktif' || row[5] === true;
  return {
    rowNumber: rowNumber,
    username: authNormalizeUsername_(row[0]),
    passwordHash: String(row[1] || ''),
    salt: String(row[2] || ''),
    fullName: String(row[3] || '').trim(),
    role: String(row[4] || '').trim().toLowerCase(),
    active: isActive,
    createdAt: row[6] instanceof Date ? authFormatCellDate_(row[6]) : String(row[6] || ''),
    lastLogin: row[7] instanceof Date ? authFormatCellDate_(row[7]) : String(row[7] || ''),
    updatedAt: row[8] instanceof Date ? authFormatCellDate_(row[8]) : String(row[8] || '')
  };
}

function authFormatCellDate_(d) {
  const tz = (typeof CONFIG !== 'undefined' && CONFIG.TIMEZONE) ? CONFIG.TIMEZONE : 'Asia/Jakarta';
  return Utilities.formatDate(d, tz, 'yyyy-MM-dd HH:mm:ss');
}

function authGetAllUserRecords_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, AUTH_CONFIG.USERS_HEADERS.length).getValues();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const rec = authParseUserRow_(rows[i], i + 2);
    if (rec.username) out.push(rec);
  }
  return out;
}

function authFindUserByUsername_(sheet, username) {
  const target = authNormalizeUsername_(username);
  if (!target) return null;
  const users = authGetAllUserRecords_(sheet);
  for (let i = 0; i < users.length; i++) {
    if (users[i].username === target) return users[i];
  }
  return null;
}

function authLog_(actor, action, target, detail) {
  try {
    const sheet = authEnsureAuditSheet_();
    const username = actor && actor.username ? String(actor.username) : 'system';
    const role = actor && actor.role ? String(actor.role) : '-';
    sheet.appendRow([
      authNowStr_(),
      username,
      role,
      String(action || '-').slice(0, 80),
      String(target || '-').slice(0, 120),
      String(detail || '').slice(0, 400)
    ]);
  } catch (e) {
    console.warn('Audit log skipped: ' + (e && e.message ? e.message : e));
  }
}

function authReadSession_(token) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken || cleanToken.length < 24) return null;
  try {
    const raw = CacheService.getScriptCache().get(AUTH_CONFIG.SESSION_PREFIX + cleanToken);
    if (!raw) return null;
    const sess = JSON.parse(raw);
    if (!sess || !sess.username || AUTH_CONFIG.VALID_ROLES.indexOf(sess.role) === -1) {
      return null;
    }
    return sess;
  } catch (e) {
    return null;
  }
}

function requireAuth_(token, allowedRoles) {
  const sess = authReadSession_(token);
  if (!sess) {
    const err = new Error('Sesi login tidak valid atau telah berakhir. Silakan masuk terlebih dahulu.');
    err.authCode = 'AUTH_REQUIRED';
    throw err;
  }
  const roles = Array.isArray(allowedRoles) && allowedRoles.length > 0
    ? allowedRoles
    : AUTH_CONFIG.VALID_ROLES;
  if (roles.indexOf(sess.role) === -1) {
    const err = new Error('Akses ditolak. Fitur ini khusus untuk ' + roles.map(authRoleLabel_).join(' / ') + '.');
    err.authCode = 'FORBIDDEN';
    throw err;
  }
  return sess;
}

function authErrorResponse_(error) {
  const code = error && error.authCode ? error.authCode : '';
  return {
    success: false,
    authError: code === 'AUTH_REQUIRED' || code === 'FORBIDDEN',
    code: code || 'ERROR',
    message: error && error.message ? error.message : 'Terjadi kesalahan.'
  };
}


/* =========================================
   BOOTSTRAP AKUN SUPER ADMIN PERTAMA
   (Jalankan sekali dari Apps Script Editor)
========================================= */

function setupInitialSuperAdmin() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = authEnsureUsersSheet_();
    authEnsureAuditSheet_();

    const existing = authGetAllUserRecords_(sheet);
    const hasSuperAdmin = existing.some(function (u) {
      return u.role === 'super_admin' && u.active;
    });

    if (hasSuperAdmin) {
      Logger.log('Akun Super Admin aktif sudah ada. Tidak ada perubahan dilakukan.');
      return {
        success: true,
        message: 'Akun Super Admin aktif sudah tersedia.'
      };
    }

    const props = PropertiesService.getScriptProperties();
    const rawUsername = props.getProperty('INIT_ADMIN_USERNAME') || 'superadmin';
    const username = authNormalizeUsername_(rawUsername);
    const fullName = String(props.getProperty('INIT_ADMIN_NAME') || 'Super Admin IT').trim();
    let password = String(props.getProperty('INIT_ADMIN_PASSWORD') || '');
    let generated = false;

    if (!password || password.length < 6) {
      password = authGeneratePassword_(14);
      generated = true;
    }

    if (authFindUserByUsername_(sheet, username)) {
      throw new Error('Username "' + username + '" sudah ada di sheet Users.');
    }

    const salt = authGenerateSalt_();
    const hash = authHashPassword_(password, salt);
    const now = authNowStr_();

    sheet.appendRow([
      username,
      hash,
      salt,
      fullName,
      'super_admin',
      true,
      now,
      '',
      now
    ]);
    SpreadsheetApp.flush();

    authLog_({ username: 'system', role: 'system' }, 'INIT_SUPER_ADMIN', username, 'Akun Super Admin awal dibuat.');

    Logger.log('=== AKUN SUPER ADMIN BERHASIL DIBUAT ===');
    Logger.log('Username : ' + username);
    if (generated) {
      Logger.log('Password : ' + password);
      Logger.log('PENTING  : Segera login dan ganti password ini, lalu hapus log bila perlu.');
    } else {
      Logger.log('Password : (menggunakan INIT_ADMIN_PASSWORD dari Script Properties)');
    }

    return {
      success: true,
      username: username,
      generatedPassword: generated,
      message: 'Super Admin "' + username + '" berhasil dibuat. Cek Execution Log untuk detail.'
    };
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}


/* =========================================
   LOGIN, LOGOUT, SESSION & GANTI PASSWORD
========================================= */

function loginUser(username, password) {
  try {
    const cleanUser = authNormalizeUsername_(username);
    const rawPass = String(password == null ? '' : password);

    if (!cleanUser || !rawPass) {
      return { success: false, message: 'Username dan password wajib diisi.' };
    }

    const cache = CacheService.getScriptCache();
    const failKey = AUTH_CONFIG.FAIL_PREFIX + cleanUser;
    const failCount = Number(cache.get(failKey) || 0);
    if (failCount >= AUTH_CONFIG.MAX_LOGIN_ATTEMPTS) {
      return {
        success: false,
        message: 'Terlalu banyak percobaan gagal. Silakan coba lagi dalam 5 menit.'
      };
    }

    const sheet = authEnsureUsersSheet_();
    const users = authGetAllUserRecords_(sheet);
    if (users.length === 0) {
      return {
        success: false,
        message: 'Belum ada akun terdaftar. Jalankan fungsi setupInitialSuperAdmin() di editor Apps Script terlebih dahulu.'
      };
    }

    const user = users.find(function (u) { return u.username === cleanUser; });
    if (!user || !user.active) {
      cache.put(failKey, String(failCount + 1), AUTH_CONFIG.LOCKOUT_SECONDS);
      authLog_({ username: cleanUser, role: '-' }, 'LOGIN_FAILED', cleanUser, user ? 'Akun nonaktif.' : 'Username tidak ditemukan.');
      return { success: false, message: 'Username atau password salah.' };
    }

    const expectedHash = authHashPassword_(rawPass, user.salt);
    if (!authSafeEqual_(expectedHash, user.passwordHash)) {
      cache.put(failKey, String(failCount + 1), AUTH_CONFIG.LOCKOUT_SECONDS);
      authLog_({ username: cleanUser, role: user.role }, 'LOGIN_FAILED', cleanUser, 'Password tidak sesuai.');
      return { success: false, message: 'Username atau password salah.' };
    }

    if (AUTH_CONFIG.VALID_ROLES.indexOf(user.role) === -1) {
      return { success: false, message: 'Role akun tidak valid. Hubungi Super Admin.' };
    }

    cache.remove(failKey);

    const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    const now = authNowStr_();
    const sessionData = {
      username: user.username,
      fullName: user.fullName || user.username,
      role: user.role,
      loginAt: now
    };

    cache.put(
      AUTH_CONFIG.SESSION_PREFIX + token,
      JSON.stringify(sessionData),
      AUTH_CONFIG.SESSION_TTL_SECONDS
    );

    sheet.getRange(user.rowNumber, 8).setValue(now);
    authLog_(sessionData, 'LOGIN', user.username, 'Berhasil masuk sebagai ' + authRoleLabel_(user.role) + '.');

    return {
      success: true,
      token: token,
      expiresIn: AUTH_CONFIG.SESSION_TTL_SECONDS,
      user: {
        username: sessionData.username,
        fullName: sessionData.fullName,
        role: sessionData.role
      },
      message: 'Selamat datang, ' + sessionData.fullName + ' (' + authRoleLabel_(sessionData.role) + ').'
    };
  } catch (error) {
    return {
      success: false,
      message: error && error.message ? error.message : 'Gagal memproses login.'
    };
  }
}

function logoutUser(token) {
  try {
    const cleanToken = String(token || '').trim();
    if (cleanToken) {
      const sess = authReadSession_(cleanToken);
      CacheService.getScriptCache().remove(AUTH_CONFIG.SESSION_PREFIX + cleanToken);
      if (sess) {
        authLog_(sess, 'LOGOUT', sess.username, 'Keluar dari sesi.');
      }
    }
    return { success: true, message: 'Anda telah keluar.' };
  } catch (error) {
    return { success: true, message: 'Sesi lokal dibersihkan.' };
  }
}

function validateSession(token) {
  const sess = authReadSession_(token);
  if (!sess) {
    return { success: true, authenticated: false, user: null };
  }
  // Verifikasi ulang akun masih aktif dan role terbaru dari sheet
  try {
    const sheet = authEnsureUsersSheet_();
    const user = authFindUserByUsername_(sheet, sess.username);
    if (!user || !user.active || AUTH_CONFIG.VALID_ROLES.indexOf(user.role) === -1) {
      CacheService.getScriptCache().remove(AUTH_CONFIG.SESSION_PREFIX + String(token || '').trim());
      return { success: true, authenticated: false, user: null };
    }
    const updated = {
      username: user.username,
      fullName: user.fullName || user.username,
      role: user.role,
      loginAt: sess.loginAt
    };
    CacheService.getScriptCache().put(
      AUTH_CONFIG.SESSION_PREFIX + String(token || '').trim(),
      JSON.stringify(updated),
      AUTH_CONFIG.SESSION_TTL_SECONDS
    );
    return {
      success: true,
      authenticated: true,
      user: {
        username: updated.username,
        fullName: updated.fullName,
        role: updated.role
      }
    };
  } catch (e) {
    return {
      success: true,
      authenticated: true,
      user: {
        username: sess.username,
        fullName: sess.fullName,
        role: sess.role
      }
    };
  }
}

function changeOwnPassword(token, oldPassword, newPassword) {
  const lock = LockService.getScriptLock();
  try {
    const sess = requireAuth_(token, ['admin', 'super_admin']);
    const oldPass = String(oldPassword == null ? '' : oldPassword);
    const newPass = String(newPassword == null ? '' : newPassword);

    if (!oldPass || !newPass) {
      throw new Error('Password lama dan password baru wajib diisi.');
    }
    if (newPass.length < 6) {
      throw new Error('Password baru minimal 6 karakter.');
    }
    if (newPass === oldPass) {
      throw new Error('Password baru harus berbeda dari password lama.');
    }

    lock.waitLock(10000);
    const sheet = authEnsureUsersSheet_();
    const user = authFindUserByUsername_(sheet, sess.username);
    if (!user) throw new Error('Akun tidak ditemukan.');

    if (!authSafeEqual_(authHashPassword_(oldPass, user.salt), user.passwordHash)) {
      throw new Error('Password lama tidak sesuai.');
    }

    const newSalt = authGenerateSalt_();
    const newHash = authHashPassword_(newPass, newSalt);
    const now = authNowStr_();

    sheet.getRange(user.rowNumber, 2, 1, 2).setValues([[newHash, newSalt]]);
    sheet.getRange(user.rowNumber, 9).setValue(now);
    SpreadsheetApp.flush();

    authLog_(sess, 'CHANGE_PASSWORD', sess.username, 'Mengubah password sendiri.');
    return { success: true, message: 'Password berhasil diperbarui.' };
  } catch (error) {
    return authErrorResponse_(error);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}


/* =========================================
   MANAJEMEN AKUN & AUDIT LOG (SUPER ADMIN)
========================================= */

function getUsersList(token) {
  try {
    requireAuth_(token, ['super_admin']);
    const sheet = authEnsureUsersSheet_();
    const users = authGetAllUserRecords_(sheet).map(function (u) {
      return {
        username: u.username,
        fullName: u.fullName,
        role: u.role,
        active: u.active,
        createdAt: u.createdAt,
        lastLogin: u.lastLogin,
        updatedAt: u.updatedAt
      };
    });
    return { success: true, users: users };
  } catch (error) {
    return authErrorResponse_(error);
  }
}

function createUserAccount(token, payload) {
  const lock = LockService.getScriptLock();
  try {
    const sess = requireAuth_(token, ['super_admin']);
    const p = payload || {};
    const username = authNormalizeUsername_(p.username);
    const fullName = String(p.fullName || '').trim();
    const password = String(p.password == null ? '' : p.password);
    const role = String(p.role || 'admin').trim().toLowerCase();

    if (!username) {
      throw new Error('Username wajib diisi.');
    }
    if (!fullName) {
      throw new Error('Nama lengkap wajib diisi.');
    }
    if (password.length < 6) {
      throw new Error('Password minimal 6 karakter.');
    }
    if (AUTH_CONFIG.VALID_ROLES.indexOf(role) === -1) {
      throw new Error('Role tidak valid.');
    }

    lock.waitLock(10000);
    const sheet = authEnsureUsersSheet_();
    if (authFindUserByUsername_(sheet, username)) {
      throw new Error('Username "' + username + '" sudah terdaftar.');
    }

    const salt = authGenerateSalt_();
    const hash = authHashPassword_(password, salt);
    const now = authNowStr_();

    sheet.appendRow([
      username,
      hash,
      salt,
      fullName,
      role,
      true,
      now,
      '',
      now
    ]);
    SpreadsheetApp.flush();

    authLog_(sess, 'CREATE_USER', username, 'Membuat akun ' + fullName + ' (' + authRoleLabel_(role) + ').');
    return {
      success: true,
      message: 'Akun "' + username + '" (' + authRoleLabel_(role) + ') berhasil dibuat.'
    };
  } catch (error) {
    return authErrorResponse_(error);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function updateUserAccount(token, payload) {
  const lock = LockService.getScriptLock();
  try {
    const sess = requireAuth_(token, ['super_admin']);
    const p = payload || {};
    const username = authNormalizeUsername_(p.username);
    if (!username) throw new Error('Username tidak valid.');

    lock.waitLock(10000);
    const sheet = authEnsureUsersSheet_();
    const allUsers = authGetAllUserRecords_(sheet);
    const target = allUsers.find(function (u) { return u.username === username; });
    if (!target) throw new Error('Akun "' + username + '" tidak ditemukan.');

    const fullName = String(p.fullName != null ? p.fullName : target.fullName).trim();
    const role = String(p.role != null ? p.role : target.role).trim().toLowerCase();
    const active = p.active != null ? Boolean(p.active) : target.active;
    const newPassword = String(p.newPassword == null ? '' : p.newPassword);

    if (!fullName) throw new Error('Nama lengkap wajib diisi.');
    if (AUTH_CONFIG.VALID_ROLES.indexOf(role) === -1) throw new Error('Role tidak valid.');
    if (newPassword && newPassword.length < 6) {
      throw new Error('Password baru minimal 6 karakter.');
    }

    if (username === sess.username && !active) {
      throw new Error('Tidak dapat menonaktifkan akun yang sedang dipakai.');
    }

    const activeSuperAdminsAfter = allUsers.filter(function (u) {
      if (u.username === username) return role === 'super_admin' && active;
      return u.role === 'super_admin' && u.active;
    }).length;
    if (activeSuperAdminsAfter === 0) {
      throw new Error('Minimal harus ada 1 akun Super Admin yang aktif.');
    }

    const now = authNowStr_();
    sheet.getRange(target.rowNumber, 4, 1, 3).setValues([[fullName, role, active]]);
    if (newPassword) {
      const salt = authGenerateSalt_();
      const hash = authHashPassword_(newPassword, salt);
      sheet.getRange(target.rowNumber, 2, 1, 2).setValues([[hash, salt]]);
    }
    sheet.getRange(target.rowNumber, 9).setValue(now);
    SpreadsheetApp.flush();

    const details = [
      'Nama: ' + fullName,
      'Role: ' + authRoleLabel_(role),
      'Status: ' + (active ? 'Aktif' : 'Nonaktif')
    ];
    if (newPassword) details.push('Password direset');
    authLog_(sess, 'UPDATE_USER', username, details.join(' | '));

    return {
      success: true,
      message: 'Akun "' + username + '" berhasil diperbarui.'
    };
  } catch (error) {
    return authErrorResponse_(error);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function deleteUserAccount(token, targetUsername) {
  const lock = LockService.getScriptLock();
  try {
    const sess = requireAuth_(token, ['super_admin']);
    const username = authNormalizeUsername_(targetUsername);
    if (!username) throw new Error('Username tidak valid.');
    if (username === sess.username) {
      throw new Error('Tidak dapat menghapus akun yang sedang dipakai.');
    }

    lock.waitLock(10000);
    const sheet = authEnsureUsersSheet_();
    const allUsers = authGetAllUserRecords_(sheet);
    const target = allUsers.find(function (u) { return u.username === username; });
    if (!target) throw new Error('Akun "' + username + '" tidak ditemukan.');

    if (target.role === 'super_admin' && target.active) {
      const otherSuperAdmins = allUsers.filter(function (u) {
        return u.username !== username && u.role === 'super_admin' && u.active;
      }).length;
      if (otherSuperAdmins === 0) {
        throw new Error('Minimal harus tersisa 1 akun Super Admin yang aktif.');
      }
    }

    sheet.deleteRow(target.rowNumber);
    SpreadsheetApp.flush();

    authLog_(sess, 'DELETE_USER', username, 'Menghapus akun ' + target.fullName + ' (' + authRoleLabel_(target.role) + ').');
    return {
      success: true,
      message: 'Akun "' + username + '" berhasil dihapus.'
    };
  } catch (error) {
    return authErrorResponse_(error);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function getAuditLogs(token, limit) {
  try {
    requireAuth_(token, ['super_admin']);
    const sheet = authEnsureAuditSheet_();
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) {
      return { success: true, logs: [] };
    }
    const maxItems = Math.min(300, Math.max(10, Number(limit) || 100));
    const totalRows = lastRow - 1;
    const startRow = Math.max(2, lastRow - maxItems + 1);
    const count = lastRow - startRow + 1;
    const values = sheet.getRange(startRow, 1, count, AUTH_CONFIG.AUDIT_HEADERS.length).getValues();

    const logs = values.map(function (r) {
      return {
        timestamp: r[0] instanceof Date ? authFormatCellDate_(r[0]) : String(r[0] || ''),
        username: String(r[1] || ''),
        role: String(r[2] || ''),
        action: String(r[3] || ''),
        target: String(r[4] || ''),
        detail: String(r[5] || '')
      };
    }).reverse();

    return {
      success: true,
      total: totalRows,
      logs: logs
    };
  } catch (error) {
    return authErrorResponse_(error);
  }
}
