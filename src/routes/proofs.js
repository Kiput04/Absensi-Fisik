import { Router } from 'express';
import path from 'node:path';
import { one, all, run, withTransaction } from '../db.js';
import {
  requireAuth,
  requireRole,
  uploadTrainingPhotos,
  handleUploadError,
  saveUpload,
  removeUpload,
  readUpload,
} from '../middleware.js';
import { getSession, canViewTrainingProof, canViewExcuseProof } from '../helpers.js';

const router = Router();

const MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
};

async function sendImage(res, filename) {
  const safeName = path.basename(filename || '');
  const buffer = await readUpload(safeName);
  if (!buffer) return res.status(404).json({ message: 'File foto tidak ditemukan.' });
  const type = MIME[path.extname(safeName).toLowerCase()] || 'application/octet-stream';
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Content-Disposition', 'inline');
  res.type(type);
  res.send(buffer);
}

/** Normalisasi daftar id pembina dari FormData (field berulang, JSON, atau `"1,2"`). */
function pembinaIdsFrom(value) {
  const raw = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
  const ids = [];
  for (const item of raw) {
    let parts = [item];
    if (typeof item === 'string' && item.trim().startsWith('[')) {
      try {
        parts = JSON.parse(item);
      } catch {
        parts = [item];
      }
    }
    for (const part of Array.isArray(parts) ? parts : [parts]) {
      for (const chunk of String(part).split(',')) {
        const id = Number(chunk.trim());
        if (Number.isInteger(id) && id > 0 && !ids.includes(id)) ids.push(id);
      }
    }
  }
  return ids;
}

async function validPembina(ids) {
  if (ids.length === 0) return true;
  const placeholders = ids.map(() => '?').join(',');
  const rows = await all(
    `SELECT id FROM users WHERE id IN (${placeholders}) AND role = 'pembina' AND is_active = 1`,
    ...ids
  );
  return rows.length === ids.length;
}

async function saveProofPembina(proofId, pembinaIds) {
  await run('DELETE FROM training_proof_pembina WHERE proof_id = ?', proofId);
  for (const pembinaId of pembinaIds) {
    await run('INSERT INTO training_proof_pembina (proof_id, pembina_id) VALUES (?, ?)', proofId, pembinaId);
  }
}

/** Admin mengunggah satu atau beberapa foto bukti latihan. */
router.post('/training/:sessionId', requireRole('admin'), uploadTrainingPhotos, async (req, res) => {
  const cleanupFiles = async () => {
    for (const file of req.files || []) await removeUpload(file.filename);
  };
  const fail = async (status, message) => {
    await cleanupFiles();
    return res.status(status).json({ message });
  };

  const session = await getSession(Number(req.params.sessionId), res);
  if (!session) return cleanupFiles();
  if (session.status === 'closed') return fail(409, 'Sesi sudah ditutup. Foto bukti tidak dapat ditambahkan.');
  if (!req.files || req.files.length === 0) return fail(400, 'Pilih minimal satu foto.');

  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : null;
  const pembinaIds = pembinaIdsFrom(req.body?.pembina_ids);
  if (!(await validPembina(pembinaIds))) {
    return fail(400, 'Pembina tujuan tidak valid. Pilih pembina yang masih aktif.');
  }

  try {
    await withTransaction(async () => {
      for (const file of req.files) {
        await saveUpload(file.filename);
        const result = await run(
          `INSERT INTO training_proofs (session_id, uploaded_by, file_path, file_size, note)
           VALUES (?, ?, ?, ?, ?)`,
          session.id,
          req.user.id,
          file.filename,
          file.size,
          note
        );
        await saveProofPembina(Number(result.lastInsertRowid), pembinaIds);
      }
    });
  } catch (error) {
    await cleanupFiles();
    throw error;
  }

  res.status(201).json({
    message: `${req.files.length} foto bukti latihan berhasil diunggah.`,
    count: req.files.length,
    pembina_ids: pembinaIds,
  });
});

/** Admin mengubah pembina tujuan foto yang sudah diunggah (termasuk sesi tertutup). */
router.patch('/training/:id/pembina', requireRole('admin'), async (req, res) => {
  const proof = await one('SELECT id FROM training_proofs WHERE id = ?', Number(req.params.id));
  if (!proof) return res.status(404).json({ message: 'Foto tidak ditemukan.' });

  const pembinaIds = pembinaIdsFrom(req.body?.pembina_ids);
  if (!(await validPembina(pembinaIds))) {
    return res.status(400).json({ message: 'Pembina tujuan tidak valid. Pilih pembina yang masih aktif.' });
  }

  await withTransaction(async () => {
    await saveProofPembina(proof.id, pembinaIds);
  });

  res.json({
    message: pembinaIds.length
      ? `Foto ditujukan untuk ${pembinaIds.length} pembina.`
      : 'Tujuan foto dihapus.',
    pembina_ids: pembinaIds,
  });
});

router.delete('/training/:id', requireRole('admin'), async (req, res) => {
  const proof = await one('SELECT * FROM training_proofs WHERE id = ?', Number(req.params.id));
  if (!proof) return res.status(404).json({ message: 'Foto tidak ditemukan.' });

  const session = await one('SELECT status FROM sessions WHERE id = ?', proof.session_id);
  const count = (await one('SELECT COUNT(*) AS n FROM training_proofs WHERE session_id = ?', proof.session_id)).n;
  if (session?.status === 'closed' && count <= 1) {
    return res.status(409).json({ message: 'Sesi sudah ditutup dan foto ini adalah satu-satunya bukti.' });
  }

  await run('DELETE FROM training_proofs WHERE id = ?', proof.id);
  await removeUpload(proof.file_path);
  res.json({ message: 'Foto bukti dihapus.' });
});

/** Unduh/lihat foto bukti latihan. */
router.get('/files/training/:id', requireAuth, async (req, res) => {
  const proof = await one('SELECT * FROM training_proofs WHERE id = ?', Number(req.params.id));
  if (!proof) return res.status(404).json({ message: 'Foto tidak ditemukan.' });
  if (!(await canViewTrainingProof(proof, req.user))) {
    return res.status(403).json({ message: 'Anda tidak memiliki akses ke foto ini.' });
  }
  await sendImage(res, proof.file_path);
});

/** Unduh/lihat foto bukti izin/sakit. */
router.get('/files/excuse/:attendanceId', requireAuth, async (req, res) => {
  const attendance = await one('SELECT * FROM attendance WHERE id = ?', Number(req.params.attendanceId));
  if (!attendance) return res.status(404).json({ message: 'Data absensi tidak ditemukan.' });
  if (!attendance.proof_path) return res.status(404).json({ message: 'Foto bukti tidak tersedia.' });
  if (!(await canViewExcuseProof(attendance, req.user))) {
    return res.status(403).json({ message: 'Anda tidak memiliki akses ke foto ini.' });
  }
  await sendImage(res, attendance.proof_path);
});

router.use(handleUploadError);

export default router;
