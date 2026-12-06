import { Router } from 'express';
import { all, one, run, insertedId, isAdmin } from '../db.js';
import { requireAuth, requireRole } from '../middleware.js';
import { ITEMS, GENDERS, scoreEvaluation, kategori } from '../samapta.js';

const router = Router();

function positiveId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function text(value, max = 200) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function num(value) {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return NaN;
  return n;
}

function decorate(row) {
  const scores = scoreEvaluation(row);
  return { ...row, scores, kategori: kategori(scores.total) };
}

async function visibleMemberIds(user) {
  if (isAdmin(user)) return null; // null = all
  if (user.role === 'pembina') {
    const rows = await all("SELECT id FROM users WHERE role = 'anggota' AND parent_id = ?", user.id);
    return new Set(rows.map((r) => r.id));
  }
  if (user.role === 'anggota') return new Set([user.id]);
  return new Set();
}

router.get('/meta', requireAuth, (_req, res) => {
  res.json({
    genders: GENDERS,
    items: ITEMS,
    note: 'Penilaian mengacu tabel penerimaan Polri (tanpa usia), dibedakan jenis kelamin.',
  });
});

/** List evaluasi. Admin: semua; pembina: anak; anggota: diri sendiri. */
router.get('/', requireAuth, async (req, res) => {
  const memberId = req.query.member_id ? positiveId(req.query.member_id) : null;
  if (req.query.member_id && !memberId) return res.status(400).json({ message: 'Anggota tidak valid.' });

  const allowed = await visibleMemberIds(req.user);
  if (memberId && allowed && !allowed.has(memberId)) {
    return res.status(403).json({ message: 'Akses ditolak.' });
  }

  const params = [];
  let where = '';
  if (memberId) {
    where = 'WHERE e.member_id = ?';
    params.push(memberId);
  } else if (allowed) {
    const ids = [...allowed];
    if (ids.length === 0) return res.json({ evaluations: [] });
    where = `WHERE e.member_id IN (${ids.map(() => '?').join(',')})`;
    params.push(...ids);
  }

  const rows = await all(
    `SELECT e.*, u.full_name AS member_name, u.gender AS member_gender,
            ev.full_name AS evaluator_name
     FROM evaluations e
     JOIN users u ON u.id = e.member_id
     LEFT JOIN users ev ON ev.id = e.evaluator_id
     ${where}
     ORDER BY e.eval_date DESC, e.id DESC`,
    ...params
  );
  res.json({ evaluations: rows.map(decorate) });
});

router.post('/', requireRole('admin'), async (req, res) => {
  const memberId = positiveId(req.body?.member_id);
  const member = memberId
    ? await one("SELECT id, full_name, gender FROM users WHERE id = ? AND role = 'anggota' AND is_active = 1", memberId)
    : null;
  if (!member) return res.status(400).json({ message: 'Pilih anggota yang valid.' });

  const gender = GENDERS.includes(req.body?.gender) ? req.body.gender : member.gender;
  if (!GENDERS.includes(gender)) {
    return res.status(400).json({ message: 'Jenis kelamin anggota belum diatur. Pilih pria/wanita.' });
  }

  const evalDate = text(req.body?.eval_date, 10) || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(evalDate)) return res.status(400).json({ message: 'Tanggal tidak valid.' });

  const data = {};
  for (const item of ITEMS) {
    const v = num(req.body?.[item.key]);
    if (Number.isNaN(v)) return res.status(400).json({ message: `Nilai ${item.label} tidak valid.` });
    data[item.key] = v;
  }
  if (Object.values(data).every((v) => v === null)) {
    return res.status(400).json({ message: 'Isi minimal satu hasil tes.' });
  }

  const note = text(req.body?.note, 300) || null;
  const result = await run(
    `INSERT INTO evaluations (member_id, evaluator_id, gender, eval_date, lari_meter, pull_up, sit_up, push_up, shuttle_run, renang_detik, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    member.id, req.user.id, gender, evalDate,
    data.lari_meter, data.pull_up, data.sit_up, data.push_up, data.shuttle_run, data.renang_detik, note
  );
  const row = await one(
    `SELECT e.*, u.full_name AS member_name, ev.full_name AS evaluator_name
     FROM evaluations e JOIN users u ON u.id = e.member_id LEFT JOIN users ev ON ev.id = e.evaluator_id
     WHERE e.id = ?`,
    insertedId(result)
  );
  res.status(201).json({ message: 'Evaluasi samapta berhasil disimpan.', evaluation: decorate(row) });
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
  const id = positiveId(req.params.id);
  if (!id) return res.status(400).json({ message: 'Data tidak valid.' });
  const row = await one('SELECT id FROM evaluations WHERE id = ?', id);
  if (!row) return res.status(404).json({ message: 'Evaluasi tidak ditemukan.' });
  await run('DELETE FROM evaluations WHERE id = ?', id);
  res.json({ message: 'Evaluasi dihapus.' });
});

export default router;
