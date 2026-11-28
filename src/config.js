import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const ROOT = path.resolve(here, '..');
export const PUBLIC_DIR = path.join(ROOT, 'public');
export const DATA_DIR = path.join(ROOT, 'data');
export const UPLOAD_DIR = path.join(ROOT, 'uploads');

const portValue = Number(process.env.PORT || 3000);
export const PORT = Number.isInteger(portValue) && portValue > 0 && portValue <= 65535 ? portValue : 3000;
if (PORT !== portValue) console.warn('PORT tidak valid, memakai 3000.');

// Jika diisi (mis. http://192.168.1.10:3000), URL di dalam QR memakai alamat ini
// sehingga tetap bisa dibuka dari ponsel anggota.
let publicOrigin = process.env.PUBLIC_ORIGIN?.replace(/\/$/, '') || null;
if (publicOrigin) {
  try {
    const parsed = new URL(publicOrigin);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('protokol tidak didukung');
    publicOrigin = parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/$/, ''));
  } catch {
    console.warn('PUBLIC_ORIGIN tidak valid, URL QR memakai alamat host permintaan.');
    publicOrigin = null;
  }
}
export const PUBLIC_ORIGIN = publicOrigin;
export const DB_PATH = path.join(DATA_DIR, 'absensi.db');
export const MAX_PHOTO_SIZE = 3 * 1024 * 1024; // 3 MB per foto
export const MAX_PHOTOS_PER_UPLOAD = 10;
export const SESSION_DAYS = 30;

for (const dir of [DATA_DIR, UPLOAD_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

// Kunci rahasia untuk menandatangani cookie sesi. Disimpan agar login tidak
// ter-logout saat server direstart. Bisa ditimpa lewat environment variable.
const secretEnv = process.env.SESSION_SECRET;
const secretFile = path.join(DATA_DIR, 'secret.key');
let secret;

if (secretEnv) {
  secret = secretEnv;
  if (secret.length < 32) console.warn('SESSION_SECRET terlalu pendek; gunakan minimal 32 karakter.');
} else {
  let stored = '';
  if (fs.existsSync(secretFile)) {
    try {
      stored = fs.readFileSync(secretFile, 'utf8').trim();
    } catch {
      stored = '';
    }
  }
  if (stored.length < 32) {
    stored = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, stored, { mode: 0o600 });
  }
  secret = stored;
}

export const SESSION_SECRET = secret;
