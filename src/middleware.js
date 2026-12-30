import { readApiToken } from './mobile-auth.js';
import { COOKIE_NAME, parseCookies, readSessionToken, setSessionCookie } from './security.js';
import { all, one, run, isAdmin, isSuperAdmin } from './db.js';

export async function attachUser(req, res, next) {
  req.user = null;
  req.sessionPayload = null;
  req.apiToken = null;
  try {
    // Aplikasi native iOS/Android memakai Authorization: Bearer <access_token>.
    const authorization = String(req.headers.authorization || '');
    if (/^Bearer\s+/i.test(authorization)) {
      const session = await readApiToken(authorization.replace(/^Bearer\s+/i, '').trim());
      if (session) {
        req.user = session.user;
        req.apiToken = session;
        req.deviceId = session.deviceId;
        return next();
      }
    }

    const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
    const payload = readSessionToken(token);
    if (!payload) return next();

    const user = await one(
      `SELECT id, username, full_name, gender, role, parent_id, is_active, is_superadmin, token_version
       FROM users WHERE id = ?`,
      payload.uid
    );
    // Token lama otomatis tidak berlaku setelah password diubah / logout perangkat.
    const revoked = payload.jti ? await one('SELECT jti FROM revoked_sessions WHERE jti = ?', payload.jti) : null;
    if (user && user.is_active && !revoked && Number(payload.ver || 0) === Number(user.token_version || 0)) {
      req.user = user;
      req.sessionPayload = payload;
      // Perpanjang sekali sehari (bukan tiap request) agar tidak ada perlombaan
      // Set-Cookie saat banyak request API/static dikirim bersamaan.
      const age = Date.now() - Number(payload.iat || 0);
      if (req.path.startsWith('/api/') && age > 24 * 60 * 60 * 1000) {
        setSessionCookie(res, user, payload.jti);
      }
    }
  } catch (error) {
    console.warn('Sesi tidak valid:', error.message);
  }
  next();
}

/** Cabut hanya token yang dipakai saat ini, bukan semua perangkat. */
export async function revokeSessionToken(payload) {
  if (!payload?.jti) return;
  await run(
    `INSERT INTO revoked_sessions (jti, exp) VALUES (?, ?)
     ON CONFLICT (jti) DO UPDATE SET exp = EXCLUDED.exp`,
    payload.jti,
    Number(payload.exp) || Date.now()
  );
  await run('DELETE FROM revoked_sessions WHERE exp < ?', Date.now());
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ message: 'Silakan login terlebih dahulu.' });
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'Silakan login terlebih dahulu.' });
    const allowed =
      roles.includes(req.user.role) ||
      (roles.includes('admin') && isAdmin(req.user)) ||
      (roles.includes('superadmin') && isSuperAdmin(req.user));
    if (!allowed) {
      return res.status(403).json({ message: 'Akses ditolak untuk peran Anda.' });
    }
    next();
  };
}

/** Daftar anggota yang menjadi tanggungan seorang pembina. */
export async function childrenOf(parentId) {
  return await all(
    `SELECT id, username, full_name, role, parent_id FROM users
     WHERE parent_id = ? AND role = 'anggota' AND is_active = 1 ORDER BY full_name`,
    parentId
  );
}

export function errorHandler(err, _req, res, next) {
  if (res.headersSent) return next(err);

  const status = Number(err.status || err.statusCode);
  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({ message: 'Format data JSON tidak valid.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Ukuran data terlalu besar.' });
  }
  if (status >= 400 && status < 500) {
    return res.status(status).json({ message: err.message || 'Permintaan tidak valid.' });
  }
  const errorCode = String(err.code || '');
  if (errorCode.startsWith('SQLITE_CONSTRAINT') || ['23505', '23503', '23514'].includes(errorCode)) {
    return res.status(409).json({ message: 'Data berubah bersamaan. Silakan muat ulang halaman dan coba lagi.' });
  }

  console.error(err);
  res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
}
