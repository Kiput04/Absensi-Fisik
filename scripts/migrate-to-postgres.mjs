/**
 * Migrasi sekali jalan dari SQLite lokal (data/absensi.db + uploads/) ke
 * Postgres (Vercel Postgres / Neon).
 *
 * Cara pakai:
 *   $env:DATABASE_URL="postgres://..."
 *   node scripts/migrate-to-postgres.mjs
 *
 * Set MIGRATE_FORCE=1 untuk menimpa data Postgres yang sudah ada.
 */

process.env.SKIP_ADMIN_SEED = '1';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { ROOT } from '../src/config.js';
import { DB_DRIVER, one, run, withTransaction } from '../src/db.js';

if (DB_DRIVER !== 'postgres') {
  throw new Error('Set DATABASE_URL (atau POSTGRES_URL) sebelum menjalankan migrasi.');
}

const localDbPath = path.join(ROOT, 'data', 'absensi.db');
const localUploadDir = path.join(ROOT, 'uploads');
if (!fs.existsSync(localDbPath)) {
  throw new Error(`Database lokal tidak ditemukan: ${localDbPath}`);
}

const localDb = new DatabaseSync(localDbPath, { readOnly: true });
const existing = await one('SELECT COUNT(*) AS n FROM users');
if (Number(existing.n) > 0 && process.env.MIGRATE_FORCE !== '1') {
  localDb.close();
  throw new Error('Database Postgres sudah berisi data. Set MIGRATE_FORCE=1 jika ingin menimpanya.');
}

const hasTokenVersion = localDb
  .prepare('PRAGMA table_info(users)')
  .all()
  .some((column) => column.name === 'token_version');

const tables = [
  {
    name: 'users',
    columns: [
      'id',
      'username',
      'password_hash',
      'full_name',
      'role',
      'parent_id',
      'is_active',
      ...(hasTokenVersion ? ['token_version'] : []),
      'created_at',
    ],
  },
  {
    name: 'sessions',
    columns: [
      'id',
      'title',
      'session_date',
      'start_time',
      'end_time',
      'qr_token',
      'token_version',
      'status',
      'created_by',
      'created_at',
      'closed_at',
    ],
  },
  {
    name: 'attendance',
    columns: [
      'id',
      'session_id',
      'member_id',
      'status',
      'source',
      'note',
      'proof_path',
      'recorded_by',
      'recorded_at',
      'declined_at',
      'declined_by',
    ],
  },
  {
    name: 'training_proofs',
    columns: ['id', 'session_id', 'uploaded_by', 'file_path', 'file_size', 'note', 'uploaded_at'],
  },
  { name: 'training_proof_pembina', columns: ['proof_id', 'pembina_id'] },
  { name: 'revoked_sessions', columns: ['jti', 'exp'] },
  { name: 'refresh_sessions', columns: ['token_hash', 'user_id', 'ver', 'exp'] },
];

const MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
};

const summary = {};

await withTransaction(async () => {
  await run('TRUNCATE TABLE training_proof_pembina, training_proofs, attendance, sessions, refresh_sessions, revoked_sessions, api_tokens, users, photos RESTART IDENTITY CASCADE');

  for (const { name, columns } of tables) {
    const rows = localDb.prepare(`SELECT ${columns.join(', ')} FROM ${name}`).all();
    const placeholders = columns.map(() => '?').join(', ');
    for (const row of rows) {
      await run(`INSERT INTO ${name} (${columns.join(', ')}) VALUES (${placeholders})`, ...columns.map((c) => row[c] ?? null));
    }
    summary[name] = rows.length;
  }

  const files = fs.existsSync(localUploadDir)
    ? fs.readdirSync(localUploadDir).filter((name) => name !== '.gitkeep' && fs.statSync(path.join(localUploadDir, name)).isFile())
    : [];
  for (const filename of files) {
    const mime = MIME[path.extname(filename).toLowerCase()] || 'application/octet-stream';
    const data = fs.readFileSync(path.join(localUploadDir, filename));
    await run('INSERT INTO photos (filename, mime, data) VALUES (?, ?, ?)', filename, mime, data);
  }
  summary.photos = files.length;

  for (const table of ['users', 'sessions', 'attendance', 'training_proofs']) {
    await run(
      `SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 1), (SELECT COUNT(*) FROM ${table}) > 0)`
    );
  }
});

localDb.close();
console.log('Migrasi selesai:');
console.log(JSON.stringify(summary, null, 2));
process.exit(0);
