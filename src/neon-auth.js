import { PUBLIC_ORIGIN } from './config.js';

/**
 * Jembatan ke Neon Auth (Managed Better Auth). Semua request butuh header Origin
 * yang terdaftar sebagai trusted domain di branch Neon.
 */
const BASE_URL = process.env.NEON_AUTH_BASE_URL?.replace(/\/$/, '') || '';

export function neonAuthConfigured() {
  return Boolean(BASE_URL);
}

/** Origin dipakai ulang untuk callbackURL dan header Origin Neon Auth. */
export function authOrigin(req) {
  if (PUBLIC_ORIGIN) return PUBLIC_ORIGIN;
  if (process.env.NEON_AUTH_ORIGIN) return process.env.NEON_AUTH_ORIGIN.replace(/\/$/, '');
  const host = req?.get?.('host');
  if (!host) return 'https://absensi-fisik.vercel.app';
  const forwarded = String(req.get('x-forwarded-proto') || '').split(',')[0].trim();
  const local = /^(localhost|127\.0\.0\.1)(:|$)/i.test(host);
  const proto = forwarded || (req.secure ? 'https' : local ? 'http' : 'https');
  return `${proto}://${host}`;
}

function friendlyError(data, res) {
  const message = String(data?.message || data?.error?.message || 'Permintaan auth gagal.');
  const error = new Error(message);
  error.status = res.ok ? 400 : res.status >= 500 ? 502 : 400;
  error.code = data?.code || data?.error?.code;
  return error;
}

async function post(path, body, req) {
  if (!neonAuthConfigured()) {
    const error = new Error('Pendaftaran email belum tersedia.');
    error.status = 503;
    throw error;
  }
  const origin = authOrigin(req);
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Origin: origin },
    body: JSON.stringify({ ...body, callbackURL: origin }),
  });
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok || data.error) {
    const failure = friendlyError(data, response);
    failure.message += ` (origin=${origin})`;
    throw failure;
  }
  return data;
}

/** Buat identitas baru di Neon Auth. Mengembalikan token sesi Neon + user. */
export function signUpEmail(input, req) {
  return post('/sign-up/email', input, req);
}

/** Verifikasi email/password milik Neon Auth (dipakai saat login). */
export function signInEmail(input, req) {
  return post('/sign-in/email', input, req);
}
