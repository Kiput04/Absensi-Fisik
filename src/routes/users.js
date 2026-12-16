import { Router } from 'express';
import { all, one, run, insertedId, withTransaction, isAdmin, isSuperAdmin } from '../db.js';
import { hashPassword } from '../security.js';
import { requireRole, removeUpload } from '../middleware.js';
import { revokeAllMobileTokens } from '../mobile-auth.js';

const router = Router();

router.use(requireRole('admin'));

function text(value, max = 100) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function flag(value) {
  return value === true || value === 1 || value === '1' || value === 'true';
}

async function activeSuperCount() {
  const row = await one(
    "SELECT COUNT(*) AS n FROM users WHERE is_superadmin = 1 AND is_active = 1 AND role = 'admin'"
  );
  return Number(row?.n || 0);
}

router.get('/', async (req, res) => {
  const role = String(req.query.role || '');
  const params = [];
  let where = '';
  const filterRole = role === 'superadmin' ? 'admin' : role;
  if (['anggota', 'pembina', 'admin'].includes(filterRole)) {
    where = 'WHERE u.role = ?';
    params.push(filterRole);
  }
  const rows = await all(
    `SELECT u.id, u.username, u.full_name, u.gender, u.role, u.is_superadmin, u.parent_id, u.is_active, u.created_at, u.last_login_at,
            p.full_name AS parent_name
     FROM users u LEFT JOIN users p ON p.id = u.parent_id
     ${where}
     ORDER BY CASE WHEN u.is_superadmin = 1 THEN 0 WHEN u.role = 'admin' THEN 1 WHEN u.role = 'pembina' THEN 2 ELSE 3 END, u.full_name`,
    ...params
  );
  res.json({ users: rows });
});

/** Daftar pengguna yang login hari ini (khusus superadmin). */
router.get('/logins/today', async (req, res) => {
  if (!isSuperAdmin(req.user)) {
    return res.status(403).json({ message: 'Hanya superadmin yang dapat melihat daftar login hari ini.' });
  }
  // Awal hari ini WIB (UTC+7) agar sesuai "hari ini" untuk pengguna Indonesia.
  const now = new Date();
  const wibOffsetMs = 7 * 60 * 60 * 1000;
  const wibNow = new Date(now.getTime() + wibOffsetMs);
  wibNow.setUTCHours(0, 0, 0, 0);
  const since = new Date(wibNow.getTime() - wibOffsetMs);
  const rows = await all(
    `SELECT u.id, u.username, u.full_name, u.role, u.is_superadmin, u.is_active, u.last_login_at, u.last_login_ip, u.last_login_location,
            p.full_name AS parent_name
     FROM users u LEFT JOIN users p ON p.id = u.parent_id
     WHERE u.last_login_at IS NOT NULL AND u.last_login_at >= ?
     ORDER BY u.last_login_at DESC, u.full_name`,
    since.toISOString()
  );
  res.json({ users: rows, since: since.toISOString() });
});

router.post('/', async (req, res) => {
  const uname = text(req.body?.username, 50);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const name = text(req.body?.full_name, 100);
  const gender = req.body?.gender === '' || req.body?.gender === undefined || req.body?.gender === null
    ? null
    : text(req.body.gender, 10);
  const requestedRole = req.body?.role;
  const wantsSuper = flag(req.body?.is_superadmin) || requestedRole === 'superadmin';
  const role = requestedRole === 'superadmin' ? 'admin' : requestedRole;

  if (!uname || !password || !name) {
    return res.status(400).json({ message: 'Username, password, dan nama wajib diisi.' });
  }
  if (password.length < 6) return res.status(400).json({ message: 'Password minimal 6 karakter.' });
  if (!['anggota', 'pembina', 'admin'].includes(role)) {
    return res.status(400).json({ message: 'Peran tidak valid.' });
  }
  if (gender && !['pria', 'wanita'].includes(gender)) {
    return res.status(400).json({ message: 'Jenis kelamin tidak valid.' });
  }
  if (wantsSuper && !isSuperAdmin(req.user)) {
    return res.status(403).json({ message: 'Hanya superadmin yang dapat membuat superadmin.' });
  }
  if (await one('SELECT id FROM users WHERE username = ?', uname)) {
    return res.status(409).json({ message: 'Username sudah digunakan.' });
  }

  let parent = null;
  if (req.body?.parent_id) {
    const parentId = Number(req.body.parent_id);
    if (!Number.isInteger(parentId) || parentId <= 0) {
      return res.status(400).json({ message: 'Pembina tidak valid.' });
    }
    parent = await one("SELECT id FROM users WHERE id = ? AND role = 'pembina' AND is_active = 1", parentId);
    if (!parent) return res.status(400).json({ message: 'Pembina tidak ditemukan.' });
  }
  if (role !== 'anggota' && parent) {
    return res.status(400).json({ message: 'Pembina hanya dapat ditetapkan untuk anggota.' });
  }

  const result = await run(
    `INSERT INTO users (username, password_hash, full_name, gender, role, parent_id, is_superadmin, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
    uname,
    hashPassword(password),
    name,
    gender,
    role,
    parent ? parent.id : null,
    wantsSuper ? 1 : 0
  );

  res.status(201).json({ message: 'Pengguna berhasil ditambahkan.', id: insertedId(result) });
});

router.patch('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const user = await one('SELECT * FROM users WHERE id = ?', id);
  if (!user) return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
  if (isSuperAdmin(user) && !isSuperAdmin(req.user)) {
    return res.status(403).json({ message: 'Hanya superadmin yang dapat mengubah akun superadmin.' });
  }
  if (req.body?.is_superadmin !== undefined && !isSuperAdmin(req.user)) {
    return res.status(403).json({ message: 'Hanya superadmin yang dapat mengubah status superadmin.' });
  }

  const name = req.body?.full_name === undefined ? user.full_name : text(req.body.full_name, 100);
  if (!name) return res.status(400).json({ message: 'Nama tidak boleh kosong.' });
  const gender =
    req.body?.gender === undefined
      ? user.gender
      : req.body.gender === '' || req.body.gender === null
        ? null
        : text(req.body.gender, 10);
  if (gender && !['pria', 'wanita'].includes(gender)) {
    return res.status(400).json({ message: 'Jenis kelamin tidak valid.' });
  }

  let parentValue = user.parent_id;
  if (req.body?.parent_id !== undefined) {
    const raw = req.body.parent_id;
    if (raw === null || raw === '' || raw === 0) {
      parentValue = null;
    } else {
      const parentId = Number(raw);
      if (!Number.isInteger(parentId) || parentId <= 0 || parentId === id) {
        return res.status(400).json({ message: 'Pembina tidak valid.' });
      }
      const parent = await one("SELECT id, parent_id FROM users WHERE id = ? AND role = 'pembina' AND is_active = 1", parentId);
      if (!parent || parent.parent_id === id) {
        return res.status(400).json({ message: 'Pembina tidak ditemukan atau relasi tidak valid.' });
      }
      parentValue = parent.id;
    }
  }
  if (user.role !== 'anggota' && parentValue) {
    return res.status(400).json({ message: 'Pembina hanya dapat ditetapkan untuk anggota.' });
  }

  const active = req.body?.is_active === undefined ? user.is_active : req.body.is_active ? 1 : 0;
  if (!active && user.id === req.user.id) {
    return res.status(400).json({ message: 'Anda tidak dapat menonaktifkan akun sendiri.' });
  }
  if (!active && user.role === 'admin') {
    const activeAdmins = (await one("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND is_active = 1")).n;
    if (activeAdmins <= 1) {
      return res.status(400).json({ message: 'Minimal harus ada satu admin aktif.' });
    }
  }

  const password = req.body?.password;
  if (password !== undefined && password !== '') {
    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ message: 'Password minimal 6 karakter.' });
    }
    // Hanya superadmin yang boleh mengganti password lewat menu kelola akun.
    if (!isSuperAdmin(req.user)) {
      return res.status(403).json({ message: 'Hanya superadmin yang dapat mengganti password pengguna.' });
    }
  }

  const superValue =
    req.body?.is_superadmin === undefined
      ? Number(user.is_superadmin || 0)
      : flag(req.body.is_superadmin)
        ? 1
        : 0;
  // Jangan sampai sistem kehilangan satu-satunya superadmin aktif.
  if (isSuperAdmin(user) && (!superValue || !active) && (await activeSuperCount()) <= 1) {
    return res.status(400).json({ message: 'Minimal harus ada satu superadmin aktif.' });
  }
  const credentialsChanged =
    !active ||
    (typeof password === 'string' && password !== '') ||
    superValue !== Number(user.is_superadmin || 0);
  const increment = credentialsChanged ? ', token_version = token_version + 1' : '';
  if (credentialsChanged) {
    await run('DELETE FROM refresh_sessions WHERE user_id = ?', id);
    await revokeAllMobileTokens(id);
  }

  if (typeof password === 'string' && password !== '') {
    await run(
      `UPDATE users SET full_name = ?, gender = ?, parent_id = ?, is_active = ?, is_superadmin = ?, password_hash = ?${increment} WHERE id = ?`,
      name,
      gender,
      parentValue,
      active,
      superValue,
      hashPassword(password),
      id
    );
  } else {
    await run(
      `UPDATE users SET full_name = ?, gender = ?, parent_id = ?, is_active = ?, is_superadmin = ?${increment} WHERE id = ?`,
      name,
      gender,
      parentValue,
      active,
      superValue,
      id
    );
  }

  res.json({ message: 'Data pengguna berhasil diperbarui.' });
});

/** Hapus akun beserta data terkait. Akun sendiri dan admin terakhir tidak boleh dihapus. */
router.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: 'Akun tidak valid.' });
  }
  const user = await one('SELECT * FROM users WHERE id = ?', id);
  if (!user) return res.status(404).json({ message: 'Akun tidak ditemukan.' });
  if (user.id === req.user.id) {
    return res.status(400).json({ message: 'Anda tidak dapat menghapus akun sendiri.' });
  }
  // Admin hanya mengelola anggota/pembina. Superadmin berada di atas admin.
  if ((isSuperAdmin(user) || user.role === 'admin') && !isSuperAdmin(req.user)) {
    return res.status(403).json({ message: 'Hanya superadmin yang dapat menghapus admin atau superadmin.' });
  }
  if (user.role === 'admin') {
    const activeAdmins = (await one("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND is_active = 1")).n;
    if (activeAdmins <= 1) {
      return res.status(400).json({ message: 'Minimal harus ada satu admin aktif.' });
    }
  }
  if (isSuperAdmin(user) && (await activeSuperCount()) <= 1) {
    return res.status(400).json({ message: 'Minimal harus ada satu superadmin aktif.' });
  }

  const files = new Set();
  for (const row of await all('SELECT proof_path FROM attendance WHERE member_id = ? AND proof_path IS NOT NULL', id)) {
    files.add(row.proof_path);
  }
  for (const row of await all('SELECT file_path FROM training_proofs WHERE uploaded_by = ?', id)) {
    files.add(row.file_path);
  }

  await withTransaction(async () => {
    // Lepaskan referensi sebelum menghapus agar foreign key tidak menghalangi.
    await run('UPDATE sessions SET created_by = ? WHERE created_by = ?', req.user.id, id);
    await run('UPDATE attendance SET recorded_by = ? WHERE recorded_by = ?', req.user.id, id);
    await run('UPDATE attendance SET declined_by = ? WHERE declined_by = ?', req.user.id, id);
    await run('UPDATE training_proofs SET uploaded_by = ? WHERE uploaded_by = ?', req.user.id, id);
    await run('DELETE FROM users WHERE id = ?', id);
  });

  for (const file of files) await removeUpload(file);
  res.json({ message: `Akun ${user.full_name} beserta datanya berhasil dihapus.` });
});

export default router;
