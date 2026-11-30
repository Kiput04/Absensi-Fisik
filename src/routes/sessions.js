import { Router } from 'express';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import QRCode from 'qrcode';
import { all, one, run, insertedId, withTransaction, isAdmin } from '../db.js';
import {
  requireAuth,
  requireRole,
  uploadExcusePhoto,
  handleUploadError,
  saveUpload,
  removeUpload,
} from '../middleware.js';
import { getSession, visibleSessions, visibleAttendance, visibleTrainingProofs } from '../helpers.js';
import { PORT, PUBLIC_ORIGIN } from '../config.js';

const router = Router();

async function sessionCounts(sessionId) {
  const row = await one(
    `SELECT
       SUM(status = 'hadir') AS hadir,
       SUM(status = 'izin')  AS izin,
       SUM(status = 'sakit') AS sakit,
       SUM(status = 'alfa')  AS alfa
     FROM attendance WHERE session_id = ?`,
    sessionId
  );
  // Postgres mengembalikan BIGINT sebagai string; paksa ke number supaya
  // penjumlahan di frontend tidak berubah menjadi konkatenasi teks.
  const hadir = Number(row.hadir || 0);
  const izin = Number(row.izin || 0);
  const sakit = Number(row.sakit || 0);
  const alfa = Number(row.alfa || 0);
  // Denominator memakai anggota yang tercatat di sesi itu, bukan jumlah anggota
  // aktif saat ini (anggota baru tidak boleh mengubah rekap sesi lama).
  const totalMembers = hadir + izin + sakit + alfa;
  return {
    hadir,
    izin,
    sakit,
    alfa,
    total_members: totalMembers,
    attendance_rate: totalMembers ? Math.round((hadir / totalMembers) * 1000) / 10 : null,
  };
}

async function withCounts(session) {
  return { ...session, counts: await sessionCounts(session.id) };
}

function assertOpen(session, res) {
  if (session.status === 'open') return true;
  res.status(409).json({ message: 'Sesi sudah ditutup. Rekap kehadiran tidak dapat diubah.' });
  return false;
}

function positiveId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Alamat IP LAN pertama yang bukan adapter virtual/APIPA. */
function lanAddress() {
  const candidates = [];
  for (const [name, entries] of Object.entries(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (entry.address.startsWith('169.254.')) continue;
      candidates.push({
        address: entry.address,
        virtual: /(vmware|virtual|vbox|hyper-v|docker|wsl|loopback)/i.test(name),
      });
    }
  }
  return candidates.find((item) => !item.virtual)?.address || candidates[0]?.address || null;
}

/** Alamat yang ditaruh di QR. Localhost diganti IP LAN agar bisa dibuka ponsel. */
function qrOrigin(req) {
  if (PUBLIC_ORIGIN) return PUBLIC_ORIGIN;
  const hostHeader = req.get('host') || `localhost:${PORT}`;
  const hostname = hostHeader.split(':')[0].replace(/^\[|\]$/g, '').toLowerCase();
  if (['localhost', '127.0.0.1', '::1'].includes(hostname)) {
    const ip = lanAddress();
    if (ip) return `http://${ip}:${PORT}`;
  }
  return `${req.protocol}://${hostHeader}`;
}

/** Daftar sesi. */
router.get('/', requireAuth, async (req, res) => {
  const sessions = [];
  for (const session of await visibleSessions(req.user)) {
    const item = await withCounts(session);
    if (!isAdmin(req.user)) item.attendance = await visibleAttendance(session.id, req.user);
    sessions.push(item);
  }
  res.json({ sessions });
});

/** Anggota memasukkan token QR secara manual: cari sesi yang cocok. */
router.get('/resolve', requireRole('anggota'), async (req, res) => {
  const token = String(req.query.token || '').trim();
  if (!token) return res.status(400).json({ message: 'Token QR wajib diisi.' });
  const session = await one(
    `SELECT id, title, session_date, start_time, status FROM sessions WHERE qr_token = ?`,
    token
  );
  if (!session) return res.status(404).json({ message: 'Token QR tidak ditemukan.' });
  res.json({ session });
});

/** Detail sesi: data sesi, daftar absensi sesuai hak akses, dan foto bukti latihan. */
router.get('/:id', requireAuth, async (req, res) => {
  const session = await getSession(Number(req.params.id), res);
  if (!session) return;

  const result = await withCounts(session);
  result.attendance = await visibleAttendance(session.id, req.user);
  result.proofs = await visibleTrainingProofs(session.id, req.user);
  res.json({ session: result });
});

/** Admin membuat sesi baru; QR token unik untuk sesi ini. */
router.post('/', requireRole('admin'), async (req, res) => {
  const { title, session_date, start_time, end_time } = req.body || {};
  const name = typeof title === 'string' ? title.trim().slice(0, 100) : '';
  const date = typeof session_date === 'string' ? session_date.trim() : '';

  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
  if (!name || !validDate) {
    return res.status(400).json({ message: 'Judul dan tanggal sesi wajib diisi (format tanggal YYYY-MM-DD yang valid).' });
  }
  const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
  for (const time of [start_time, end_time]) {
    if (time && !timePattern.test(String(time))) {
      return res.status(400).json({ message: 'Format jam harus HH:MM (00:00–23:59).' });
    }
  }
  if (start_time && end_time && start_time >= end_time) {
    return res.status(400).json({ message: 'Jam selesai harus setelah jam mulai.' });
  }

  const result = await run(
    `INSERT INTO sessions (title, session_date, start_time, end_time, qr_token, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    name,
    date,
    start_time || null,
    end_time || null,
    crypto.randomBytes(20).toString('hex'),
    req.user.id
  );

  res.status(201).json({ message: 'Sesi latihan berhasil dibuat.', id: insertedId(result) });
});

/** Ganti QR token (QR lama otomatis tidak berlaku). */
router.post('/:id/regenerate-qr', requireRole('admin'), async (req, res) => {
  const session = await getSession(Number(req.params.id), res);
  if (!session) return;
  if (session.status === 'closed') {
    return res.status(400).json({ message: 'Sesi sudah selesai, QR tidak dapat diperbarui.' });
  }

  await run(
    'UPDATE sessions SET qr_token = ?, token_version = token_version + 1 WHERE id = ?',
    crypto.randomBytes(20).toString('hex'),
    session.id
  );
  res.json({ message: 'QR berhasil diperbarui. QR lama sudah tidak berlaku.' });
});

/** Gambar QR berisi alamat absen dengan token sesi. */
router.get('/:id/qr', requireRole('admin'), async (req, res) => {
  const session = await getSession(Number(req.params.id), res);
  if (!session) return;

  const origin = qrOrigin(req);
  const url = `${origin}/absen.html?session=${session.id}&token=${session.qr_token}`;
  const dataUrl = await QRCode.toDataURL(url, {
    width: 420,
    margin: 2,
    errorCorrectionLevel: 'Q',
    color: { dark: '#0f172a', light: '#ffffff' },
  });
  res.json({ dataUrl, url, origin, token: session.qr_token, version: session.token_version });
});

/** Tutup sesi. Admin wajib mengunggah minimal satu foto bukti latihan. */
router.post('/:id/close', requireRole('admin'), async (req, res) => {
  const session = await getSession(Number(req.params.id), res);
  if (!session) return;
  if (session.status === 'closed') return res.status(400).json({ message: 'Sesi sudah ditutup.' });

  const proofCount = (await one('SELECT COUNT(*) AS n FROM training_proofs WHERE session_id = ?', session.id)).n;
  if (proofCount === 0) {
    return res
      .status(400)
      .json({ message: 'Unggah minimal 1 foto bukti latihan terlebih dahulu sebelum menutup sesi.' });
  }

  await run("UPDATE sessions SET status = 'closed', closed_at = datetime('now') WHERE id = ?", session.id);
  res.json({ message: 'Sesi ditutup dan rekap kehadiran diperbarui.' });
});

/** Admin menghapus sesi beserta absen, foto bukti, dan berkasnya. */
router.delete('/:id', requireRole('admin'), async (req, res) => {
  const session = await getSession(Number(req.params.id), res);
  if (!session) return;

  const files = [
    ...(await all('SELECT proof_path AS path FROM attendance WHERE session_id = ? AND proof_path IS NOT NULL', session.id)),
    ...(await all('SELECT file_path AS path FROM training_proofs WHERE session_id = ?', session.id)),
  ]
    .map((row) => row.path)
    .filter(Boolean);

  await withTransaction(async () => {
    // Attendance, training_proofs, dan tujuan pembina ikut terhapus via ON DELETE CASCADE.
    await run('DELETE FROM sessions WHERE id = ?', session.id);
  });

  for (const file of files) await removeUpload(file);
  res.json({ message: 'Sesi latihan, absen, dan foto buktinya berhasil dihapus.' });
});

/** Anggota absen hadir memakai token dari QR. */
router.post('/:id/check-in', requireRole('anggota'), async (req, res) => {
  const session = await getSession(Number(req.params.id), res);
  if (!session || !assertOpen(session, res)) return;

  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!token || token !== session.qr_token) {
    return res.status(400).json({ message: 'QR tidak valid atau sudah kedaluwarsa. Minta QR terbaru dari admin.' });
  }

  const existing = await one('SELECT * FROM attendance WHERE session_id = ? AND member_id = ?', session.id, req.user.id);
  if (existing?.declined_at) {
    return res.status(403).json({ message: 'Absen Anda ditolak admin. Silakan hubungi admin.' });
  }
  if (existing?.source === 'admin' && existing.status !== 'hadir') {
    return res.status(403).json({ message: 'Status ditetapkan admin. Hubungi admin untuk mengubahnya.' });
  }
  if (existing?.status === 'hadir') return res.json({ message: 'Anda sudah tercatat hadir pada sesi ini.' });

  if (existing?.proof_path) await removeUpload(existing.proof_path);
  // UPSERT mencegah error UNIQUE bila tombol ditekan dua kali / dua perangkat bersamaan.
  await run(
    `INSERT INTO attendance (session_id, member_id, status, source, note, proof_path, recorded_by)
     VALUES (?, ?, 'hadir', 'self', NULL, NULL, ?)
     ON CONFLICT(session_id, member_id) DO UPDATE SET
       status = 'hadir', source = 'self', note = NULL, proof_path = NULL,
       recorded_by = excluded.recorded_by, recorded_at = datetime('now')`,
    session.id,
    req.user.id,
    req.user.id
  );

  res.json({ message: `Absen hadir tercatat: ${session.title}.` });
});

/** Anggota mengajukan izin/sakit, opsional disertai foto bukti. */
router.post('/:id/excuse', requireRole('anggota'), uploadExcusePhoto, async (req, res) => {
  const cleanupFile = async () => {
    if (req.file) await removeUpload(req.file.filename);
  };
  const fail = async (status, message) => {
    await cleanupFile();
    return res.status(status).json({ message });
  };

  const session = await getSession(Number(req.params.id), res);
  if (!session) return cleanupFile();
  if (session.status === 'closed') return fail(409, 'Sesi sudah ditutup.');

  const status = typeof req.body?.status === 'string' ? req.body.status : '';
  if (!['izin', 'sakit'].includes(status)) return fail(400, 'Jenis keterangan harus izin atau sakit.');

  const existing = await one('SELECT * FROM attendance WHERE session_id = ? AND member_id = ?', session.id, req.user.id);
  if (existing?.declined_at) return fail(403, 'Absen Anda ditolak admin. Silakan hubungi admin.');
  if (existing?.status === 'hadir') return fail(400, 'Anda sudah tercatat hadir pada sesi ini.');

  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : null;
  // Browser mengirim field file kosong walaupun tidak ada foto dipilih.
  const uploaded = req.file && req.file.size > 0 ? req.file : null;
  if (req.file && !uploaded) await removeUpload(req.file.filename);

  if (uploaded && existing?.proof_path && existing.proof_path !== uploaded.filename) {
    await removeUpload(existing.proof_path);
  }
  const proofPath = uploaded ? uploaded.filename : existing?.proof_path || null;
  if (uploaded) await saveUpload(uploaded.filename);

  await run(
    `INSERT INTO attendance (session_id, member_id, status, source, note, proof_path, recorded_by)
     VALUES (?, ?, ?, 'self', ?, ?, ?)
     ON CONFLICT(session_id, member_id) DO UPDATE SET
       status = excluded.status, source = 'self', note = excluded.note,
       proof_path = excluded.proof_path, recorded_by = excluded.recorded_by,
       recorded_at = datetime('now'), declined_at = NULL, declined_by = NULL`,
    session.id,
    req.user.id,
    status,
    note,
    proofPath,
    req.user.id
  );

  res.json({ message: `Keterangan ${status} berhasil dikirim. Menunggu pemeriksaan admin.` });
});

/** Admin mencatat kehadiran/keterangan secara manual. */
router.post('/:id/manual', requireRole('admin'), async (req, res) => {
  const session = await getSession(Number(req.params.id), res);
  if (!session || !assertOpen(session, res)) return;

  const memberId = positiveId(req.body?.member_id);
  if (!memberId) return res.status(400).json({ message: 'Anggota wajib dipilih.' });
  const status = typeof req.body?.status === 'string' ? req.body.status : 'hadir';
  if (!['hadir', 'izin', 'sakit', 'alfa'].includes(status)) {
    return res.status(400).json({ message: 'Status tidak valid.' });
  }
  const member = await one("SELECT id FROM users WHERE id = ? AND role = 'anggota' AND is_active = 1", memberId);
  if (!member) return res.status(404).json({ message: 'Anggota tidak ditemukan.' });

  const existing = await one('SELECT * FROM attendance WHERE session_id = ? AND member_id = ?', session.id, memberId);
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : null;
  const keepProof = status !== 'hadir';
  const finalNote = note || (keepProof ? existing?.note || null : null);
  const finalProof = keepProof ? existing?.proof_path || null : null;
  if (!keepProof && existing?.proof_path) await removeUpload(existing.proof_path);

  await run(
    `INSERT INTO attendance (session_id, member_id, status, source, note, proof_path, recorded_by)
     VALUES (?, ?, ?, 'admin', ?, ?, ?)
     ON CONFLICT(session_id, member_id) DO UPDATE SET
       status = excluded.status, source = 'admin', note = excluded.note,
       proof_path = excluded.proof_path, recorded_by = excluded.recorded_by,
       recorded_at = datetime('now'), declined_at = NULL, declined_by = NULL`,
    session.id,
    memberId,
    status,
    finalNote,
    finalProof,
    req.user.id
  );

  res.json({ message: `Absensi ${status} untuk anggota berhasil dicatat.` });
});

/** Admin menolak absen anggota (dianggap tidak hadir / alfa). */
router.post('/:id/decline', requireRole('admin'), async (req, res) => {
  const session = await getSession(Number(req.params.id), res);
  if (!session || !assertOpen(session, res)) return;

  const memberId = positiveId(req.body?.member_id);
  if (!memberId) return res.status(400).json({ message: 'Anggota wajib dipilih.' });
  const member = await one("SELECT id FROM users WHERE id = ? AND role = 'anggota' AND is_active = 1", memberId);
  if (!member) return res.status(404).json({ message: 'Anggota tidak ditemukan.' });

  const existing = await one('SELECT proof_path FROM attendance WHERE session_id = ? AND member_id = ?', session.id, memberId);
  await run(
    `INSERT INTO attendance (session_id, member_id, status, source, proof_path, recorded_by, declined_at, declined_by)
     VALUES (?, ?, 'alfa', 'admin', ?, ?, datetime('now'), ?)
     ON CONFLICT(session_id, member_id) DO UPDATE SET
       status = 'alfa', proof_path = excluded.proof_path,
       declined_at = datetime('now'), declined_by = excluded.declined_by`,
    session.id,
    memberId,
    existing?.proof_path || null,
    req.user.id,
    req.user.id
  );

  res.json({ message: 'Absen ditolak. Anggota ditandakan alfa pada sesi ini.' });
});

router.use(handleUploadError);

export default router;
