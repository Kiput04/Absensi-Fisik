import crypto from 'node:crypto';
import { one, run } from './db.js';

const ACCESS_MS = 15 * 60 * 1000; // 15 menit
const REFRESH_MS = 90 * 24 * 60 * 60 * 1000; // 90 hari

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
const randomToken = () => crypto.randomBytes(32).toString('base64url');

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

/** Device ID dikirim aplikasi lewat header X-Device-Id. */
export function normalizeDeviceId(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return crypto.randomUUID();
  if (!/^[A-Za-z0-9._:-]{8,128}$/.test(raw)) fail(400, 'Device ID tidak valid.');
  return raw;
}

/** Terbitkan pasangan access + refresh token untuk satu perangkat. */
export async function issueMobileTokens(user, deviceId) {
  const accessToken = randomToken();
  const refreshToken = randomToken();
  const now = Date.now();
  await run(
    `INSERT INTO api_tokens (token_hash, refresh_hash, user_id, device_id, ver, access_exp, refresh_exp)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    hashToken(accessToken),
    hashToken(refreshToken),
    user.id,
    deviceId,
    user.token_version || 0,
    now + ACCESS_MS,
    now + REFRESH_MS
  );
  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: 'Bearer',
    expires_in: Math.floor(ACCESS_MS / 1000),
    device_id: deviceId,
    user: {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      role: user.role,
      is_superadmin: Boolean(user.is_superadmin),
      parent_id: user.parent_id,
    },
  };
}

/** Validasi access token Bearer; dipakai attachUser. */
export async function readApiToken(token) {
  if (!token || typeof token !== 'string' || token.length > 512) return null;
  const row = await one(
    `SELECT t.id AS token_id, t.device_id, t.ver, t.access_exp,
            u.id AS uid, u.username, u.full_name, u.role, u.parent_id, u.is_active, u.is_superadmin, u.token_version
     FROM api_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = ?`,
    hashToken(token)
  );
  if (!row || Number(row.access_exp) <= Date.now()) return null;
  if (!row.is_active || Number(row.ver || 0) !== Number(row.token_version || 0)) return null;

  await run('UPDATE api_tokens SET last_used_at = datetime(\'now\') WHERE id = ?', row.token_id);
  return {
    token,
    tokenId: row.token_id,
    deviceId: row.device_id,
    user: {
      id: row.uid,
      username: row.username,
      full_name: row.full_name,
      role: row.role,
      is_superadmin: Boolean(row.is_superadmin),
      parent_id: row.parent_id,
    },
  };
}

/** Putar refresh token. Pemakaian ulang/perangkat beda mencabut semua token user. */
export async function refreshMobileTokens(refreshToken, deviceId) {
  if (!refreshToken || typeof refreshToken !== 'string') fail(401, 'Sesi tidak ditemukan.');
  const row = await one(
    `SELECT t.id AS token_id, t.user_id, t.device_id, t.ver, t.refresh_exp,
            u.id AS uid, u.username, u.full_name, u.role, u.parent_id, u.is_active, u.is_superadmin, u.token_version
     FROM api_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.refresh_hash = ?`,
    hashToken(refreshToken)
  );

  if (!row || Number(row.refresh_exp) <= Date.now()) {
    if (row) await run('DELETE FROM api_tokens WHERE id = ?', row.token_id);
    fail(401, 'Sesi tidak ditemukan.');
  }
  if (row.device_id !== deviceId) {
    await revokeAllMobileTokens(row.user_id);
    fail(401, 'Perangkat tidak cocok. Semua sesi mobile dicabut demi keamanan.');
  }
  if (!row.is_active || Number(row.ver || 0) !== Number(row.token_version || 0)) {
    await run('DELETE FROM api_tokens WHERE id = ?', row.token_id);
    fail(401, 'Sesi tidak ditemukan.');
  }

  await run('DELETE FROM api_tokens WHERE id = ?', row.token_id);
  return issueMobileTokens(
    {
      id: row.uid,
      username: row.username,
      full_name: row.full_name,
      role: row.role,
      is_superadmin: Boolean(row.is_superadmin),
      parent_id: row.parent_id,
      token_version: row.token_version,
    },
    row.device_id
  );
}

/** Cabut token perangkat yang sedang dipakai. */
export async function revokeMobileToken(token, deviceId) {
  if (!token || typeof token !== 'string') return;
  await run('DELETE FROM api_tokens WHERE token_hash = ? AND device_id = ?', hashToken(token), deviceId);
}

/** Cabut semua sesi mobile (dipakai saat password/akses akun berubah). */
export async function revokeAllMobileTokens(userId) {
  await run('DELETE FROM api_tokens WHERE user_id = ?', userId);
}
