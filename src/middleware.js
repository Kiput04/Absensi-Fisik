import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import multer from 'multer';
import * as database from './db.js';
import { readApiToken } from './mobile-auth.js';
import { COOKIE_NAME, parseCookies, readSessionToken, setSessionCookie } from './security.js';
import { MAX_PHOTO_SIZE, MAX_PHOTOS_PER_UPLOAD, UPLOAD_DIR } from './config.js';

const { all, one, run } = database;

/** Mode penyimpanan foto mengikuti mode database yang dipakai db.js. */
function postgresMode() {
  return database.DB_DRIVER === 'postgres';
}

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
      (roles.includes('admin') && database.isAdmin(req.user)) ||
      (roles.includes('superadmin') && database.isSuperAdmin(req.user));
    if (!allowed) {
      return res.status(403).json({ message: 'Akses ditolak untuk peran Anda.' });
    }
    next();
  };
}

const MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/heic': '.heic',
  'image/heif': '.heif',
};

const EXT_MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    // Ekstensi diambil dari MIME-type, bukan nama file asli, agar file berbahaya
    // tidak tersimpan dengan ekstensi .exe/.html.
    const ext = MIME_EXT[file.mimetype] || path.extname(file.originalname).toLowerCase() || '.jpg';
    const safeExt = /^\.[a-z0-9]{2,5}$/.test(ext) ? ext : '.jpg';
    const prefix = file.fieldname === 'photos' ? 'latihan' : 'izin';
    cb(null, `${prefix}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`);
  },
});

function imageFilter(_req, file, cb) {
  if (!/^image\//.test(file.mimetype)) {
    return cb(new Error('File harus berupa gambar (foto).'));
  }
  cb(null, true);
}

const uploader = multer({
  storage,
  fileFilter: imageFilter,
  limits: { fileSize: MAX_PHOTO_SIZE, files: MAX_PHOTOS_PER_UPLOAD },
});

/** Upload 1 foto bukti izin/sakit. */
export const uploadExcusePhoto = uploader.single('proof');

/** Upload beberapa foto bukti latihan (maks. 10 foto, tiap foto maks. 3 MB). */
export const uploadTrainingPhotos = uploader.array('photos', MAX_PHOTOS_PER_UPLOAD);

/** Terjemahkan error multer menjadi respons API yang mudah dipahami. */
export function handleUploadError(err, _req, res, next) {
  if (!err) return next();
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      message: `Ukuran foto melebihi batas ${(MAX_PHOTO_SIZE / (1024 * 1024)).toFixed(0)} MB per foto.`,
    });
  }
  if (err.code === 'LIMIT_FILE_COUNT') {
    return res.status(400).json({ message: `Maksimal ${MAX_PHOTOS_PER_UPLOAD} foto per pengiriman.` });
  }
  if (err.code === 'LIMIT_UNEXPECTED_FILE') {
    return res.status(400).json({ message: 'Field upload foto tidak sesuai. Gunakan field yang disediakan aplikasi.' });
  }
  if (err instanceof Error && /gambar/.test(err.message)) {
    return res.status(400).json({ message: err.message });
  }
  next(err);
}

/** Cek tanda tangan file agar Mimé-type palsu tidak diterima. */
function isRealImage(buffer, mime) {
  if (mime === 'image/png') {
    return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mime === 'image/jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mime === 'image/gif') return buffer.subarray(0, 4).toString('ascii') === 'GIF8';
  if (mime === 'image/webp') {
    return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (mime === 'image/heic' || mime === 'image/heif') return buffer.subarray(4, 8).toString('ascii') === 'ftyp';
  return false;
}

/** Pindahkan foto yang sudah diunggah ke penyimpanan Postgres (hapus file tmp). */
export async function saveUpload(filename) {
  if (!filename) return;
  const safeName = path.basename(filename);
  const absolute = path.join(UPLOAD_DIR, safeName);
  const data = await fs.promises.readFile(absolute);
  const mime = EXT_MIME[path.extname(safeName).toLowerCase()] || 'application/octet-stream';
  if (!isRealImage(data, mime)) {
    throw Object.assign(new Error('File harus berupa gambar yang valid.'), { status: 400 });
  }
  if (!postgresMode()) return;

  try {
    await run(
      `INSERT INTO photos (filename, mime, data) VALUES (?, ?, ?)
       ON CONFLICT (filename) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data`,
      safeName,
      mime,
      data
    );
  } finally {
    try {
      await fs.promises.unlink(absolute);
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('Gagal menghapus file foto sementara:', error.message);
    }
  }
}

/** Baca foto dari Postgres atau dari disk (SQLite). */
export async function readUpload(filename) {
  if (!filename) return null;
  const safeName = path.basename(filename);
  if (postgresMode()) {
    const row = await one('SELECT data FROM photos WHERE filename = ?', safeName);
    return row?.data ?? null;
  }
  try {
    return await fs.promises.readFile(path.join(UPLOAD_DIR, safeName));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

/** Hapus foto yang gagal dipakai (file yatim). Aman bila sudah tidak ada. */
export async function removeUpload(filename) {
  if (!filename) return;
  const safeName = path.basename(filename);
  if (postgresMode()) {
    await run('DELETE FROM photos WHERE filename = ?', safeName);
  }
  try {
    await fs.promises.unlink(path.join(UPLOAD_DIR, safeName));
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Gagal menghapus file foto:', error.message);
  }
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
