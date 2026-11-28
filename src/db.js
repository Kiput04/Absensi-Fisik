import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DB_PATH, DATA_DIR } from './config.js';
import { hashPassword } from './security.js';

fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name     TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('admin', 'anggota', 'pembina')),
    parent_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
    is_active     INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Logout hanya mencabut token perangkat/tab yang bersangkutan.
  CREATE TABLE IF NOT EXISTS revoked_sessions (
    jti TEXT PRIMARY KEY,
    exp INTEGER NOT NULL
  );

  -- Token cadangan agar refresh halaman tidak perlu login ulang bila cookie sesi habis.
  CREATE TABLE IF NOT EXISTS refresh_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ver        INTEGER NOT NULL,
    exp        INTEGER NOT NULL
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

  -- Foto latihan ditujukan langsung ke pembina tertentu (mis. Baskoro atau Agus).
  CREATE TABLE IF NOT EXISTS training_proof_pembina (
    proof_id   INTEGER NOT NULL REFERENCES training_proofs(id) ON DELETE CASCADE,
    pembina_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (proof_id, pembina_id)
  );

  CREATE INDEX IF NOT EXISTS idx_attendance_session ON attendance(session_id);
  CREATE INDEX IF NOT EXISTS idx_attendance_member ON attendance(member_id);
  CREATE INDEX IF NOT EXISTS idx_proofs_session ON training_proofs(session_id);
  CREATE INDEX IF NOT EXISTS idx_proof_pembina ON training_proof_pembina(pembina_id);
  CREATE INDEX IF NOT EXISTS idx_users_parent ON users(parent_id);
`);

// Migrasi dari penandaan berbasis anak ke penandaan berbasis pembina.
if (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'training_proof_members'").get()) {
  db.exec(`
    INSERT OR IGNORE INTO training_proof_pembina (proof_id, pembina_id)
    SELECT tpm.proof_id, u.parent_id
    FROM training_proof_members tpm JOIN users u ON u.id = tpm.member_id
    WHERE u.parent_id IS NOT NULL;
    DROP TABLE training_proof_members;
  `);
}

// Migrasi ringan: versi token untuk mencabut sesi lama saat password diubah.
const userColumns = db.prepare('PRAGMA table_info(users)').all().map((column) => column.name);
if (!userColumns.includes('token_version')) {
  db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0');
}

// Akun admin awal. Ganti password setelah login pertama.
const adminCount = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND is_active = 1").get().n;
if (adminCount === 0) {
  db.prepare(
    `INSERT INTO users (username, password_hash, full_name, role, is_active)
     VALUES (?, ?, ?, 'admin', 1)`
  ).run('admin', hashPassword('admin123'), 'Administrator');
  console.log('Akun admin awal dibuat: username=admin password=admin123');
}

export function one(sql, ...params) {
  return db.prepare(sql).get(...params);
}

export function all(sql, ...params) {
  return db.prepare(sql).all(...params);
}

export function run(sql, ...params) {
  return db.prepare(sql).run(...params);
}

export function insertedId(result) {
  return Number(result.lastInsertRowid);
}
