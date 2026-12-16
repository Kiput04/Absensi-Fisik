import crypto from 'node:crypto';
import { Router } from 'express';
import { all, one, run, insertedId, isAdmin, isSuperAdmin } from '../db.js';
import { neonAuthConfigured, signUpEmail, signInEmail } from '../neon-auth.js';
import {
  hashPassword,
  verifyPassword,
  parseCookies,
  setSessionCookie,
  clearSessionCookie,
  REFRESH_COOKIE_NAME,
  setRefreshCookie,
  clearRefreshCookie,
} from '../security.js';
import { requireAuth, revokeSessionToken } from '../middleware.js';
import {
  issueMobileTokens,
  refreshMobileTokens,
  revokeMobileToken,
  revokeAllMobileTokens,
  normalizeDeviceId,
} from '../mobile-auth.js';

const router = Router();

function parseClientLocation(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const lat = Number(raw.lat);
  const lon = Number(raw.lon);
  const accuracy = raw.accuracy === undefined || raw.accuracy === null ? null : Number(raw.accuracy);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  if (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100000)) return null;
  return { lat, lon, accuracy };
}

async function reverseGeocode(lat, lon) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 1800);
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=18&addressdetails=1`;
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'absensi-fisik/1.0 (login location)', 'Accept-Language': 'id' },
    });
    clearTimeout(t);
    if (!r.ok) return null;
    const d = await r.json().catch(() => ({}));
    const a = d.address || {};
    const place = [
      a.road || a.neighbourhood || a.hamlet || a.village || a.suburb || '',
      a.city_district || a.municipality || a.town || a.city || a.county || '',
      a.state || '',
      a.country || '',
    ].map((v) => String(v || '').trim()).filter(Boolean);
    const uniq = [...new Set(place)];
    return uniq.join(', ').slice(0, 160) || String(d.display_name || '').slice(0, 160) || null;
  } catch {
    return null;
  }
}

async function getLoginLocation(req, ip, clientLocation) {
  const norm = (v) => { try { return decodeURIComponent(String(v || '').trim()); } catch { return String(v || '').trim(); } };
  const pick = (...vals) => vals.map(norm).find(Boolean) || '';

  // 1) GPS from browser (most specific, only when user allowed)
  const gps = parseClientLocation(clientLocation);
  if (gps) {
    const place = await reverseGeocode(gps.lat, gps.lon);
    const coord = `${gps.lat.toFixed(6)},${gps.lon.toFixed(6)}`;
    const acc = gps.accuracy !== null ? ` ±${Math.round(gps.accuracy)}m` : '';
    const detail = [place || 'Lokasi GPS', `(${coord}${acc})`].filter(Boolean).join(' | ');
    return detail.slice(0, 200);
  }

  // 2) Geo headers from platform (Vercel/Cloudflare)
  const city = pick(req.get('x-vercel-ip-city'), req.get('cf-ipcity'));
  const region = pick(req.get('x-vercel-ip-country-region'), req.get('cf-region'), req.get('cf-region-code'));
  const country = pick(req.get('x-vercel-ip-country'), req.get('cf-ipcountry'));
  const lat = pick(req.get('x-vercel-ip-latitude'));
  const lon = pick(req.get('x-vercel-ip-longitude'));
  const timezone = pick(req.get('x-vercel-ip-timezone'));

  let place = [...new Set([city, region, country].filter(Boolean))].join(', ');
  let coord = (lat && lon) ? `${lat},${lon}` : '';
  let tz = timezone;

  // 3) Fallback / enrich via IP lookup when header info is missing
  const cleanIp = String(ip || '').split(',')[0].trim();
  const isPrivate = !cleanIp || cleanIp === '-' || cleanIp === '::1' || cleanIp === '127.0.0.1' || cleanIp.startsWith('10.') || cleanIp.startsWith('192.168.') || cleanIp.startsWith('172.');
  if (!isPrivate && (!place || !coord)) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 1500);
      const r = await fetch(`https://ipapi.co/${encodeURIComponent(cleanIp)}/json/`, { signal: ctrl.signal, headers: { 'User-Agent': 'absensi-fisik/1.0' } });
      clearTimeout(t);
      if (r.ok) {
        const d = await r.json().catch(() => ({}));
        if (!place) place = [...new Set([d.city, d.region, d.country_name].map((v) => String(v || '').trim()).filter(Boolean))].join(', ');
        if (!coord && d.latitude && d.longitude) coord = `${d.latitude},${d.longitude}`;
        if (!tz && d.timezone) tz = String(d.timezone).trim();
      }
    } catch {
      // ignore lookup failure
    }
  }

  if (!place && !coord) return null;
  const detail = [place || null, tz ? `TZ ${tz}` : null, coord ? `(${coord})` : null].filter(Boolean).join(' | ');
  return detail.slice(0, 200) || null;
}

const TURNSTILE_SECRET = String(process.env.TURNSTILE_SECRET_KEY || '').trim();
const TURNSTILE_SITE_KEY = String(process.env.TURNSTILE_SITE_KEY || '').trim();
const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const isTurnstileEnabled = () => Boolean(TURNSTILE_SECRET && TURNSTILE_SITE_KEY);

async function verifyTurnstile(token, req) {
  if (!isTurnstileEnabled()) return { ok: true, skipped: true };
  if (!token) return { ok: false, message: 'Verifikasi keamanan wajib diselesaikan.' };
  try {
    const body = new URLSearchParams({
      secret: TURNSTILE_SECRET,
      response: token,
      remoteip: String(req.ip || ''),
    });
    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      return { ok: false, message: 'Verifikasi keamanan gagal. Coba lagi.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: 'Verifikasi keamanan tidak dapat diproses. Coba lagi.' };
  }
}

router.get('/login-config', (_req, res) => {
  res.json({
    turnstileEnabled: isTurnstileEnabled(),
    turnstileSiteKey: isTurnstileEnabled() ? TURNSTILE_SITE_KEY : null,
  });
});

const REFRESH_DAYS = 90;
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

async function issueRefresh(res, user) {
  const token = crypto.randomBytes(32).toString('base64url');
  await run(
    'INSERT INTO refresh_sessions (token_hash, user_id, ver, exp) VALUES (?, ?, ?, ?)',
    hashToken(token),
    user.id,
    user.token_version || 0,
    Date.now() + REFRESH_DAYS * 24 * 60 * 60 * 1000
  );
  setRefreshCookie(res, token);
}

async function revokeRefresh(req, res) {
  const token = parseCookies(req.headers.cookie)[REFRESH_COOKIE_NAME];
  if (token) await run('DELETE FROM refresh_sessions WHERE token_hash = ?', hashToken(token));
  clearRefreshCookie(res);
}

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

/** Verifikasi kredensial dipakai web dan aplikasi mobile. */
async function authenticate(username, password, key, req) {
  if (isRateLimited(key)) return { rateLimited: true };
  const byEmail = username.includes('@');
  const user = await one(
    byEmail ? 'SELECT * FROM users WHERE lower(email) = lower(?)' : 'SELECT * FROM users WHERE username = ?',
    username
  );
  let valid = verifyPassword(password, user?.password_hash || DUMMY_HASH);
  // Akun yang daftar lewat Neon Auth menyimpan passwordnya di Neon, bukan di sini.
  if (!valid && user?.neon_user_id && user.email && neonAuthConfigured()) {
    try {
      await signInEmail({ email: user.email, password }, req);
      valid = true;
    } catch {
      valid = false;
    }
  }
  if (!user || !user.is_active || !valid) {
    recordFailure(key);
    return {};
  }
  failedLogins.delete(key);
  return { user };
}

router.post('/login', async (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const turnstileToken = typeof req.body?.turnstileToken === 'string' ? req.body.turnstileToken.trim() : '';
  if (!username || !password) {
    return res.status(400).json({ message: 'Username dan password wajib diisi.' });
  }

  const captcha = await verifyTurnstile(turnstileToken, req);
  if (!captcha.ok) {
    return res.status(400).json({ message: captcha.message });
  }

  const key = `web:${req.ip || '-'}:${username.toLowerCase()}`;
  const { user, rateLimited } = await authenticate(username, password, key, req);
  if (rateLimited) {
    return res.status(429).json({ message: 'Terlalu banyak percobaan login. Coba lagi setelah 15 menit.' });
  }
  if (!user) {
    return res.status(401).json({ message: 'Username atau password salah.' });
  }

  const loginIp = String(req.ip || req.get('x-forwarded-for') || '-').slice(0, 100);
  const clientLocation = req.body?.client_location;
  const loginLocation = await getLoginLocation(req, loginIp, clientLocation);
  await run("UPDATE users SET last_login_at = ?, last_login_ip = ?, last_login_location = ? WHERE id = ?", new Date().toISOString(), loginIp, loginLocation, user.id);
  user.last_login_at = new Date().toISOString();
  user.last_login_ip = loginIp;
  user.last_login_location = loginLocation;
  setSessionCookie(res, user);
  await issueRefresh(res, user);
  res.json({ user: publicUser(user) });
});

/** Data user yang aman dikirim ke browser. */
function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email || null,
    full_name: user.full_name,
    gender: user.gender || null,
    role: user.role,
    is_superadmin: isSuperAdmin(user),
    parent_id: user.parent_id,
  };
}

/**
 * Daftar memakai Neon Auth (Managed Better Auth). Identitas disimpan di Neon,
 * sedangkan profil & peran aplikasi disimpan di tabel users lokal/Neon DB.
 */
async function registerWithNeon(req) {
  if (!neonAuthConfigured()) {
    const error = new Error('Pendaftaran email belum tersedia.');
    error.status = 503;
    throw error;
  }

  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const fullName = String(req.body?.full_name || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const error = new Error('Alamat email tidak valid.');
    error.status = 400;
    throw error;
  }
  if (password.length < 8) {
    const error = new Error('Password minimal 8 karakter.');
    error.status = 400;
    throw error;
  }

  const key = `signup:${req.ip || '-'}:${email}`;
  if (isRateLimited(key)) {
    const error = new Error('Terlalu banyak percobaan daftar. Coba lagi setelah 15 menit.');
    error.status = 429;
    throw error;
  }

  let neon;
  try {
    neon = await signUpEmail({ email, password, name: fullName || email.split('@')[0] }, req);
  } catch (error) {
    recordFailure(key);
    if (/already exists|terdaftar/i.test(error.message)) {
      const duplicate = new Error('Email sudah terdaftar. Silakan masuk.');
      duplicate.status = 400;
      throw duplicate;
    }
    throw error;
  }

  const neonId = neon.user?.id || null;
  const existing = await one(
    'SELECT * FROM users WHERE lower(email) = lower(?) OR neon_user_id = ?',
    email,
    neonId || ''
  );
  if (existing) return { user: existing, created: false };

  // Username tetap unik karena dipakai fitur login lama.
  let username = email;
  if (await one('SELECT id FROM users WHERE username = ?', username)) {
    username = `${email.split('@')[0]}-${crypto.randomBytes(4).toString('hex')}`;
  }

  const result = await run(
    `INSERT INTO users (username, password_hash, full_name, role, email, neon_user_id, is_active)
     VALUES (?, ?, ?, 'anggota', ?, ?, 1)`,
    username,
    hashPassword(crypto.randomBytes(32).toString('hex')),
    fullName || neon.user?.name || email.split('@')[0],
    email,
    neonId
  );
  const user = await one('SELECT * FROM users WHERE id = ?', insertedId(result));
  return { user, created: true };
}

async function handleSignupError(res, error) {
  if (error.status) return res.status(error.status).json({ message: error.message });
  return res.status(502).json({ message: 'Pendaftaran gagal. Silakan coba lagi.' });
}

function disabledSignup(_req, res) {
  return res.status(403).json({
    message: 'Pendaftaran mandiri dinonaktifkan. Minta admin atau superadmin membuat akun Anda.',
  });
}

// Pendaftaran mandiri dimatikan: akun dibuat oleh admin/superadmin.
router.get('/signup', disabledSignup);
router.post('/signup', disabledSignup);
router.post('/mobile/signup', disabledSignup);

/** Login untuk aplikasi native iOS/Android: token Bearer + refresh token. */
router.post('/mobile/login', async (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!username || !password) {
    return res.status(400).json({ message: 'Username dan password wajib diisi.' });
  }

  const key = `mobile:${req.ip || '-'}:${username.toLowerCase()}`;
  const { user, rateLimited } = await authenticate(username, password, key, req);
  if (rateLimited) {
    return res.status(429).json({ message: 'Terlalu banyak percobaan login. Coba lagi setelah 15 menit.' });
  }
  if (!user) {
    return res.status(401).json({ message: 'Username atau password salah.' });
  }

  const loginIp = String(req.ip || req.get('x-forwarded-for') || '-').slice(0, 100);
  const clientLocation = req.body?.client_location;
  const loginLocation = await getLoginLocation(req, loginIp, clientLocation);
  await run("UPDATE users SET last_login_at = ?, last_login_ip = ?, last_login_location = ? WHERE id = ?", new Date().toISOString(), loginIp, loginLocation, user.id);
  user.last_login_at = new Date().toISOString();
  user.last_login_ip = loginIp;
  user.last_login_location = loginLocation;
  const deviceId = normalizeDeviceId(req.get('x-device-id'));
  res.set('Cache-Control', 'no-store');
  res.json(await issueMobileTokens(user, deviceId));
});

/** Putar refresh token mobile. Device ID harus sama dengan saat login. */
router.post('/mobile/refresh', async (req, res) => {
  const refreshToken = typeof req.body?.refresh_token === 'string' ? req.body.refresh_token.trim() : '';
  if (!refreshToken) return res.status(400).json({ message: 'Refresh token wajib diisi.' });

  const deviceId = normalizeDeviceId(req.get('x-device-id') || req.body?.device_id);
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await refreshMobileTokens(refreshToken, deviceId));
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    throw error;
  }
});

/** Cabut token perangkat yang sedang dipakai aplikasi mobile. */
router.post('/mobile/logout', requireAuth, async (req, res) => {
  if (req.apiToken) await revokeMobileToken(req.apiToken.token, req.apiToken.deviceId);
  res.json({ ok: true });
});

/** Perbarui sesi dari cookie cadangan tanpa meminta username/password. */
router.post('/refresh', async (req, res) => {
  const token = parseCookies(req.headers.cookie)[REFRESH_COOKIE_NAME];
  if (!token) return res.status(401).json({ message: 'Sesi tidak ditemukan.' });

  const hash = hashToken(token);
  const row = await one('SELECT * FROM refresh_sessions WHERE token_hash = ?', hash);
  if (!row || row.exp < Date.now()) {
    if (row) await run('DELETE FROM refresh_sessions WHERE token_hash = ?', hash);
    clearRefreshCookie(res);
    return res.status(401).json({ message: 'Sesi tidak ditemukan.' });
  }

  const user = await one('SELECT * FROM users WHERE id = ?', row.user_id);
  // Ganti password / nonaktifkan akun tetap memutus sesi lama.
  if (!user || !user.is_active || Number(user.token_version || 0) !== Number(row.ver || 0)) {
    await run('DELETE FROM refresh_sessions WHERE token_hash = ?', hash);
    clearRefreshCookie(res);
    return res.status(401).json({ message: 'Sesi tidak ditemukan.' });
  }

  await run('DELETE FROM refresh_sessions WHERE token_hash = ?', hash);
  const loginIp = String(req.ip || req.get('x-forwarded-for') || '-').slice(0, 100);
  const clientLocation = req.body?.client_location;
  const loginLocation = await getLoginLocation(req, loginIp, clientLocation);
  await run("UPDATE users SET last_login_at = ?, last_login_ip = ?, last_login_location = ? WHERE id = ?", new Date().toISOString(), loginIp, loginLocation, user.id);
  user.last_login_at = new Date().toISOString();
  user.last_login_ip = loginIp;
  user.last_login_location = loginLocation;
  setSessionCookie(res, user);
  await issueRefresh(res, user);
  res.json({ user: publicUser(user) });
});

router.post('/logout', requireAuth, async (req, res) => {
  // Hanya perangkat/tab ini yang logout; tab lain tidak ikut terlempar.
  await revokeSessionToken(req.sessionPayload);
  await revokeRefresh(req, res);
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.post('/change-password', requireAuth, async (req, res) => {
  const current = req.body?.current_password;
  const next = req.body?.new_password;
  if (typeof current !== 'string' || typeof next !== 'string' || next.length < 6) {
    return res.status(400).json({ message: 'Password baru minimal 6 karakter.' });
  }

  const row = await one('SELECT password_hash FROM users WHERE id = ?', req.user.id);
  if (!row) return res.status(401).json({ message: 'Akun tidak ditemukan. Silakan login ulang.' });
  if (!verifyPassword(current, row.password_hash)) {
    return res.status(400).json({ message: 'Password lama tidak sesuai.' });
  }

  await run('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', hashPassword(next), req.user.id);
  await run('DELETE FROM refresh_sessions WHERE user_id = ?', req.user.id);
  await revokeAllMobileTokens(req.user.id);
  clearSessionCookie(res);
  clearRefreshCookie(res);
  res.json({ message: 'Password berhasil diubah. Silakan login kembali.', relogin: true });
});

// Dipakai halaman admin untuk mengisi daftar pembina/anggota via select.
router.get('/users', requireAuth, async (req, res) => {
  if (!['admin', 'pembina'].includes(req.user.role) && !isAdmin(req.user)) {
    return res.status(403).json({ message: 'Akses ditolak.' });
  }
  const rows =
    isAdmin(req.user)
      ? await all("SELECT id, full_name, role, parent_id FROM users WHERE is_active = 1 ORDER BY role, full_name")
      : await all(
          "SELECT id, full_name, role, parent_id FROM users WHERE is_active = 1 AND (id = ? OR parent_id = ?) ORDER BY full_name",
          req.user.id,
          req.user.id
        );
  res.json({ users: rows });
});

export default router;
