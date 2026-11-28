import crypto from 'node:crypto';
import { SESSION_SECRET, SESSION_DAYS, PUBLIC_ORIGIN } from './config.js';

/** Hash password memakai scrypt (bawaan Node, tanpa dependensi tambahan). */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (typeof stored !== 'string' || !stored.includes(':')) return false;
  const [salt, expected] = stored.split(':');
  const actual = crypto.scryptSync(String(password), salt, 64);
  const expectedBuffer = Buffer.from(expected, 'hex');
  if (actual.length !== expectedBuffer.length) return false;
  return crypto.timingSafeEqual(actual, expectedBuffer);
}

function base64url(input) {
  return Buffer.from(input).toString('base64url');
}

function fromBase64url(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function sign(data) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
}

/** Cookie sesi berisi payload bertanda tangan HMAC (tidak bisa dimodifikasi user). */
export function createSessionToken(userId, tokenVersion = 0, jti = crypto.randomBytes(16).toString('hex')) {
  const now = Date.now();
  const payload = base64url(
    JSON.stringify({
      uid: userId,
      ver: tokenVersion,
      jti,
      iat: now,
      exp: now + SESSION_DAYS * 24 * 60 * 60 * 1000,
    })
  );
  return `${payload}.${sign(payload)}`;
}

export function readSessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, signature] = token.split('.');
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const data = JSON.parse(fromBase64url(payload));
    if (!data.uid || !data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

export function parseCookies(header = '') {
  const result = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      // Cookie tidak valid tetap dibaca apa adanya agar tidak menyebabkan 500.
      result[key] = value;
    }
  }
  return result;
}

export const COOKIE_NAME = 'absensi_session';

const secureCookie =
  process.env.COOKIE_SECURE === 'true' ||
  process.env.NODE_ENV === 'production' ||
  String(PUBLIC_ORIGIN || '').startsWith('https:');

const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: secureCookie,
  path: '/',
};

/** Pasang cookie sesi. `jti` dipertahankan saat perpanjangan agar logout perangkat tetap konsisten. */
export function setSessionCookie(res, user, jti) {
  res.cookie(
    COOKIE_NAME,
    createSessionToken(user.id, user.token_version || 0, jti),
    { ...cookieOptions, maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000 }
  );
}

export function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, cookieOptions);
}

export const REFRESH_COOKIE_NAME = 'absensi_refresh';

export function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    ...cookieOptions,
    maxAge: 90 * 24 * 60 * 60 * 1000,
  });
}

export function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, cookieOptions);
}
