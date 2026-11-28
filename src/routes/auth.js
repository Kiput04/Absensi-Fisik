import { Router } from 'express';
import { all, one, run } from '../db.js';
import { COOKIE_NAME, createSessionToken, hashPassword, verifyPassword } from '../security.js';
import { requireAuth } from '../middleware.js';
import { SESSION_DAYS, PUBLIC_ORIGIN } from '../config.js';

const router = Router();

const secureCookie =
  process.env.COOKIE_SECURE === 'true' ||
  process.env.NODE_ENV === 'production' ||
  String(PUBLIC_ORIGIN || '').startsWith('https:');

const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: secureCookie,
  maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  path: '/',
};

// Hash tiruan agar waktu verifikasi tidak membocorkan keberadaan username.
const DUMMY_HASH = hashPassword('pengguna-tidak-ada');
const failedLogins = new Map();
const MAX_FAILS = 5;
const FAIL_WINDOW = 15 * 60 * 1000;

function isRateLimited(key) {
  const entry = failedLogins.get(key);
  if (!entry) return false;
  if (Date.now() - entry.first > FAIL_WINDOW) {
    failedLogins.delete(key);
    return false;
  }
  return entry.count >= MAX_FAILS;
}

function recordFailure(key) {
  const entry = failedLogins.get(key);
  if (!entry || Date.now() - entry.first > FAIL_WINDOW) {
    failedLogins.set(key, { first: Date.now(), count: 1 });
  } else {
    entry.count += 1;
  }
}

router.post('/login', (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!username || !password) {
    return res.status(400).json({ message: 'Username dan password wajib diisi.' });
  }

  const key = `${req.ip || '-'}:${username.toLowerCase()}`;
  if (isRateLimited(key)) {
    return res.status(429).json({ message: 'Terlalu banyak percobaan login. Coba lagi setelah 15 menit.' });
  }

  const user = one('SELECT * FROM users WHERE username = ?', username);
  const valid = verifyPassword(password, user?.password_hash || DUMMY_HASH);
  if (!user || !user.is_active || !valid) {
    recordFailure(key);
    return res.status(401).json({ message: 'Username atau password salah.' });
  }

  failedLogins.delete(key);
  res.cookie(COOKIE_NAME, createSessionToken(user.id, user.token_version || 0), cookieOptions);
  res.json({
    user: {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      role: user.role,
      parent_id: user.parent_id,
    },
  });
});

router.post('/logout', requireAuth, (req, res) => {
  // Cabut semua token lama milik pengguna yang sedang logout.
  run('UPDATE users SET token_version = token_version + 1 WHERE id = ?', req.user.id);
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.post('/change-password', requireAuth, (req, res) => {
  const current = req.body?.current_password;
  const next = req.body?.new_password;
  if (typeof current !== 'string' || typeof next !== 'string' || next.length < 6) {
    return res.status(400).json({ message: 'Password baru minimal 6 karakter.' });
  }

  const row = one('SELECT password_hash FROM users WHERE id = ?', req.user.id);
  if (!row) return res.status(401).json({ message: 'Akun tidak ditemukan. Silakan login ulang.' });
  if (!verifyPassword(current, row.password_hash)) {
    return res.status(400).json({ message: 'Password lama tidak sesuai.' });
  }

  run('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', hashPassword(next), req.user.id);
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ message: 'Password berhasil diubah. Silakan login kembali.', relogin: true });
});

// Dipakai halaman admin untuk mengisi daftar pembina/anggota via select.
router.get('/users', requireAuth, (req, res) => {
  if (!['admin', 'pembina'].includes(req.user.role)) {
    return res.status(403).json({ message: 'Akses ditolak.' });
  }
  const rows =
    req.user.role === 'admin'
      ? all("SELECT id, full_name, role, parent_id FROM users WHERE is_active = 1 ORDER BY role, full_name")
      : all(
          "SELECT id, full_name, role, parent_id FROM users WHERE is_active = 1 AND (id = ? OR parent_id = ?) ORDER BY full_name",
          req.user.id,
          req.user.id
        );
  res.json({ users: rows });
});

export default router;
