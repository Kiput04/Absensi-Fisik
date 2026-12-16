import fs from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import { DB_PATH, DATA_DIR } from './config.js';
import { hashPassword } from './security.js';

const connectionString =
  process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_URL_NON_POOLING;

export const DB_DRIVER = connectionString ? 'postgres' : 'sqlite';

// Menyimpan client transaksi agar one/all/run otomatis memakai koneksi yang
// sama di dalam withTransaction(), tanpa perlu mengubah tiap query.
const transactionStore = new AsyncLocalStorage();

let sqliteDb;
let pool;

if (DB_DRIVER === 'postgres') {
  const local = /localhost|127\.0\.0\.1/.test(connectionString);
  pool = new pg.Pool({
    connectionString,
    ssl: local ? undefined : { rejectUnauthorized: false },
    max: process.env.VERCEL ? 3 : 10,
    idleTimeoutMillis: 10000,
  });
} else {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const { DatabaseSync } = await import('node:sqlite');
  sqliteDb = new DatabaseSync(DB_PATH);
}

const SQLITE_SCHEMA = `
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name     TEXT NOT NULL,
    gender        TEXT CHECK (gender IN ('pria', 'wanita')),
    role          TEXT NOT NULL CHECK (role IN ('admin', 'anggota', 'pembina')),
    parent_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
    email         TEXT,
    neon_user_id  TEXT,
    is_superadmin INTEGER NOT NULL DEFAULT 0,
    is_active     INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS revoked_sessions (
    jti TEXT PRIMARY KEY,
    exp INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS refresh_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ver        INTEGER NOT NULL,
    exp        INTEGER NOT NULL
  );

  -- Token untuk aplikasi native iOS/Android (disimpan dalam bentuk hash).
  CREATE TABLE IF NOT EXISTS api_tokens (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash   TEXT NOT NULL UNIQUE,
    refresh_hash TEXT NOT NULL UNIQUE,
    user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id    TEXT NOT NULL,
    ver          INTEGER NOT NULL,
    access_exp   INTEGER NOT NULL,
    refresh_exp  INTEGER NOT NULL,
    created_at   TEXT NOT NULL DEFAULT (datetime('now')),
    last_used_at TEXT
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    title         TEXT NOT NULL,
    session_date  TEXT NOT NULL,
    start_time    TEXT,
    end_time      TEXT,
    qr_token      TEXT NOT NULL UNIQUE,
    token_version INTEGER NOT NULL DEFAULT 1,
    status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    created_by    INTEGER NOT NULL REFERENCES users(id),
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    closed_at     TEXT
  );

  CREATE TABLE IF NOT EXISTS attendance (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id   INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    member_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status       TEXT NOT NULL CHECK (status IN ('hadir', 'izin', 'sakit', 'alfa')),
    source       TEXT NOT NULL DEFAULT 'self' CHECK (source IN ('self', 'admin')),
    note         TEXT,
    proof_path   TEXT,
    recorded_by  INTEGER REFERENCES users(id),
    recorded_at  TEXT NOT NULL DEFAULT (datetime('now')),
    declined_at  TEXT,
    declined_by  INTEGER REFERENCES users(id),
    UNIQUE (session_id, member_id)
  );

  CREATE TABLE IF NOT EXISTS training_proofs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id  INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    uploaded_by INTEGER NOT NULL REFERENCES users(id),
    file_path   TEXT NOT NULL,
    file_size   INTEGER NOT NULL,
    note        TEXT,
    uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS training_proof_pembina (
    proof_id   INTEGER NOT NULL REFERENCES training_proofs(id) ON DELETE CASCADE,
    pembina_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (proof_id, pembina_id)
  );

  -- Evaluasi samapta jasmani (penerimaan Polri). Nilai dihitung dari tabel, bukan usia.
  CREATE TABLE IF NOT EXISTS evaluations (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    evaluator_id INTEGER NOT NULL REFERENCES users(id),
    gender       TEXT NOT NULL CHECK (gender IN ('pria', 'wanita')),
    eval_date    TEXT NOT NULL,
    lari_meter   INTEGER,
    pull_up      INTEGER,
    sit_up       INTEGER,
    push_up      INTEGER,
    shuttle_run  REAL,
    renang_detik REAL,
    note         TEXT,
    created_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_attendance_session ON attendance(session_id);
  CREATE INDEX IF NOT EXISTS idx_attendance_member ON attendance(member_id);
  CREATE INDEX IF NOT EXISTS idx_proofs_session ON training_proofs(session_id);
  CREATE INDEX IF NOT EXISTS idx_proof_pembina ON training_proof_pembina(pembina_id);
  CREATE INDEX IF NOT EXISTS idx_users_parent ON users(parent_id);
  CREATE INDEX IF NOT EXISTS idx_api_tokens_user ON api_tokens(user_id);
  CREATE INDEX IF NOT EXISTS idx_eval_member ON evaluations(member_id);
  CREATE INDEX IF NOT EXISTS idx_eval_date ON evaluations(eval_date);
`;

const POSTGRES_SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id            SERIAL PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name     TEXT NOT NULL,
    gender        TEXT CHECK (gender IN ('pria', 'wanita')),
    role          TEXT NOT NULL CHECK (role IN ('admin', 'anggota', 'pembina')),
    parent_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
    email         TEXT,
    neon_user_id  TEXT,
    is_superadmin INTEGER NOT NULL DEFAULT 0,
    is_active     INTEGER NOT NULL DEFAULT 1,
    token_version INTEGER NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS neon_user_id TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS is_superadmin INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS gender TEXT;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email IS NOT NULL;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_neon ON users(neon_user_id) WHERE neon_user_id IS NOT NULL;

  CREATE TABLE IF NOT EXISTS revoked_sessions (
    jti TEXT PRIMARY KEY,
    exp BIGINT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS refresh_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ver        INTEGER NOT NULL,
    exp        BIGINT NOT NULL
  );

  -- Token untuk aplikasi native iOS/Android (disimpan dalam bentuk hash).
  CREATE TABLE IF NOT EXISTS api_tokens (
    id           SERIAL PRIMARY KEY,
    token_hash   TEXT NOT NULL UNIQUE,
    refresh_hash TEXT NOT NULL UNIQUE,
    user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id    TEXT NOT NULL,
    ver          INTEGER NOT NULL,
    access_exp   BIGINT NOT NULL,
    refresh_exp  BIGINT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_used_at TIMESTAMPTZ
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id            SERIAL PRIMARY KEY,
    title         TEXT NOT NULL,
    session_date  TEXT NOT NULL,
    start_time    TEXT,
    end_time      TEXT,
    qr_token      TEXT NOT NULL UNIQUE,
    token_version INTEGER NOT NULL DEFAULT 1,
    status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    created_by    INTEGER NOT NULL REFERENCES users(id),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at     TIMESTAMPTZ
  );

  CREATE TABLE IF NOT EXISTS attendance (
    id           SERIAL PRIMARY KEY,
    session_id   INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    member_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status       TEXT NOT NULL CHECK (status IN ('hadir', 'izin', 'sakit', 'alfa')),
    source       TEXT NOT NULL DEFAULT 'self' CHECK (source IN ('self', 'admin')),
    note         TEXT,
    proof_path   TEXT,
    recorded_by  INTEGER REFERENCES users(id),
    recorded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    declined_at  TIMESTAMPTZ,
    declined_by  INTEGER REFERENCES users(id),
    UNIQUE (session_id, member_id)
  );

  CREATE TABLE IF NOT EXISTS training_proofs (
    id          SERIAL PRIMARY KEY,
    session_id  INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    uploaded_by INTEGER NOT NULL REFERENCES users(id),
    file_path   TEXT NOT NULL,
    file_size   INTEGER NOT NULL,
    note        TEXT,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS training_proof_pembina (
    proof_id   INTEGER NOT NULL REFERENCES training_proofs(id) ON DELETE CASCADE,
    pembina_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (proof_id, pembina_id)
  );

  -- Evaluasi samapta jasmani (penerimaan Polri). Nilai dihitung dari tabel, bukan usia.
  CREATE TABLE IF NOT EXISTS evaluations (
    id           SERIAL PRIMARY KEY,
    member_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    evaluator_id INTEGER NOT NULL REFERENCES users(id),
    gender       TEXT NOT NULL CHECK (gender IN ('pria', 'wanita')),
    eval_date    TEXT NOT NULL,
    lari_meter   INTEGER,
    pull_up      INTEGER,
    sit_up       INTEGER,
    push_up      INTEGER,
    shuttle_run  DOUBLE PRECISION,
    renang_detik DOUBLE PRECISION,
    note         TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  -- Foto disimpan sebagai BYTEA agar tetap awet di serverless.
  CREATE TABLE IF NOT EXISTS photos (
    filename    TEXT PRIMARY KEY,
    mime        TEXT NOT NULL,
    data        BYTEA NOT NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_attendance_session ON attendance(session_id);
  CREATE INDEX IF NOT EXISTS idx_attendance_member ON attendance(member_id);
  CREATE INDEX IF NOT EXISTS idx_proofs_session ON training_proofs(session_id);
  CREATE INDEX IF NOT EXISTS idx_proof_pembina ON training_proof_pembina(pembina_id);
  CREATE INDEX IF NOT EXISTS idx_users_parent ON users(parent_id);
  CREATE INDEX IF NOT EXISTS idx_api_tokens_user ON api_tokens(user_id);
`;

/** Ubah placeholder `?` menjadi `$1, $2, ...` dan beberapa fungsi SQLite ke Postgres. */
function toPostgres(sql, params) {
  let index = 0;
  let text = '';
  let quoted = false;

  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i];
    if (char === "'") {
      if (quoted && sql[i + 1] === "'") {
        text += "''";
        i += 1;
        continue;
      }
      quoted = !quoted;
      text += char;
      continue;
    }
    if (!quoted && char === '?') {
      index += 1;
      text += `$${index}`;
      continue;
    }
    text += char;
  }

  text = text
    .replace(/\bdatetime\('now'\)/g, 'NOW()')
    .replace(/date\(u\.created_at\)/g, "TO_CHAR(u.created_at, 'YYYY-MM-DD')")
    .replace(/SUM\((\w+)\s*=\s*'([^']+)'\)/g, "SUM(CASE WHEN $1 = '$2' THEN 1 ELSE 0 END)")
    .replace(
      /INSERT OR REPLACE INTO revoked_sessions \(jti, exp\) VALUES \(\$1, \$2\)/g,
      'INSERT INTO revoked_sessions (jti, exp) VALUES ($1, $2) ON CONFLICT (jti) DO UPDATE SET exp = EXCLUDED.exp'
    )
    .replace(/\bINSERT OR REPLACE INTO\b/g, 'INSERT INTO')
    .replace(/\bINSERT OR IGNORE INTO\b/g, 'INSERT INTO');

  return { text, values: params };
}

const ID_TABLES = new Set(['users', 'sessions', 'attendance', 'training_proofs', 'evaluations']);

function executor() {
  return transactionStore.getStore() || pool;
}

export async function one(sql, ...params) {
  if (DB_DRIVER === 'sqlite') return sqliteDb.prepare(sql).get(...params) || undefined;
  const { text, values } = toPostgres(sql, params);
  const result = await executor().query(text, values);
  return result.rows[0] || undefined;
}

export async function all(sql, ...params) {
  if (DB_DRIVER === 'sqlite') return sqliteDb.prepare(sql).all(...params);
  const { text, values } = toPostgres(sql, params);
  const result = await executor().query(text, values);
  return result.rows;
}

export async function run(sql, ...params) {
  if (DB_DRIVER === 'sqlite') {
    const result = sqliteDb.prepare(sql).run(...params);
    return { lastInsertRowid: result.lastInsertRowid, rowCount: result.changes };
  }

  let { text, values } = toPostgres(sql, params);
  const table = text.match(/^\s*INSERT\s+INTO\s+(\w+)/i)?.[1];
  if (table && ID_TABLES.has(table) && !/\bRETURNING\b/i.test(text)) {
    text += ' RETURNING id';
  }
  const result = await executor().query(text, values);
  return {
    lastInsertRowid: result.rows?.[0]?.id,
    rowCount: result.rowCount,
    rows: result.rows,
  };
}

export function insertedId(result) {
  return Number(result.lastInsertRowid);
}

/** Admin dan superadmin punya hak yang sama, kecuali hak mengelola admin. */
export function isAdmin(user) {
  return Boolean(user && (user.is_superadmin || user.role === 'admin' || user.role === 'superadmin'));
}

export function isSuperAdmin(user) {
  return Boolean(user && (user.is_superadmin || user.role === 'superadmin'));
}

export async function withTransaction(callback) {
  if (DB_DRIVER === 'sqlite') {
    sqliteDb.exec('BEGIN');
    try {
      const value = await callback();
      sqliteDb.exec('COMMIT');
      return value;
    } catch (error) {
      try {
        sqliteDb.exec('ROLLBACK');
      } catch {
        // abaikan bila transaksi sudah selesai
      }
      throw error;
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const value = await transactionStore.run(client, () => callback());
    await client.query('COMMIT');
    return value;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // abaikan bila transaksi sudah selesai
    }
    throw error;
  } finally {
    client.release();
  }
}

async function initialize() {
  if (DB_DRIVER === 'postgres') {
    await pool.query(POSTGRES_SCHEMA);
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TEXT");
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_ip TEXT");
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_location TEXT");
  } else {
    sqliteDb.exec(SQLITE_SCHEMA);

    // Migrasi dari penandaan berbasis anak ke penandaan berbasis pembina.
    if (await one("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'training_proof_members'")) {
      sqliteDb.exec(`
        INSERT OR IGNORE INTO training_proof_pembina (proof_id, pembina_id)
        SELECT tpm.proof_id, u.parent_id
        FROM training_proof_members tpm JOIN users u ON u.id = tpm.member_id
        WHERE u.parent_id IS NOT NULL;
        DROP TABLE training_proof_members;
      `);
    }

    const userColumns = sqliteDb.prepare('PRAGMA table_info(users)').all().map((column) => column.name);
    if (!userColumns.includes('token_version')) {
      sqliteDb.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0');
    }
    if (!userColumns.includes('email')) sqliteDb.exec('ALTER TABLE users ADD COLUMN email TEXT');
    if (!userColumns.includes('neon_user_id')) sqliteDb.exec('ALTER TABLE users ADD COLUMN neon_user_id TEXT');
    if (!userColumns.includes('is_superadmin')) {
      sqliteDb.exec('ALTER TABLE users ADD COLUMN is_superadmin INTEGER NOT NULL DEFAULT 0');
    }
    if (!userColumns.includes('gender')) {
      sqliteDb.exec("ALTER TABLE users ADD COLUMN gender TEXT CHECK (gender IN ('pria', 'wanita'))");
    }
    if (!userColumns.includes('last_login_at')) {
      sqliteDb.exec("ALTER TABLE users ADD COLUMN last_login_at TEXT");
    }
    if (!userColumns.includes('last_login_ip')) {
      sqliteDb.exec("ALTER TABLE users ADD COLUMN last_login_ip TEXT");
    }
    if (!userColumns.includes('last_login_location')) {
      sqliteDb.exec("ALTER TABLE users ADD COLUMN last_login_location TEXT");
    }
    sqliteDb.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email IS NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_neon ON users(neon_user_id) WHERE neon_user_id IS NOT NULL;
    `);
  }

  const adminCount = (await one("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND is_active = 1")).n;
  if (process.env.SKIP_ADMIN_SEED !== '1' && Number(adminCount) === 0) {
    await run(
      `INSERT INTO users (username, password_hash, full_name, role, is_active)
       VALUES (?, ?, ?, 'admin', 1)`,
      'admin',
      hashPassword('admin123'),
      'Administrator'
    );
    console.log('Akun admin awal dibuat: username=admin password=admin123');
  }
}

await initialize();

