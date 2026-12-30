import { all, one, isAdmin } from './db.js';

/** Ambil sesi atau kirim 404. */
export async function getSession(id, res) {
  if (!Number.isInteger(id) || id <= 0) {
    res.status(404).json({ message: 'Sesi latihan tidak ditemukan.' });
    return null;
  }
  const session = await one('SELECT * FROM sessions WHERE id = ?', id);
  if (!session) {
    res.status(404).json({ message: 'Sesi latihan tidak ditemukan.' });
    return null;
  }
  return session;
}

/** Semua peran boleh melihat daftar sesi; baris absensinya yang dibatasi sesuai hak akses. */
export async function visibleSessions(_user) {
  return await all(`SELECT * FROM sessions ORDER BY session_date DESC, id DESC`);
}

/** Baris absensi yang boleh dilihat user untuk sebuah sesi. */
export async function visibleAttendance(sessionId, user) {
  if (isAdmin(user)) {
    return await all(
      `SELECT a.*, u.full_name AS member_name, u.username,
              p.full_name AS parent_name
       FROM attendance a JOIN users u ON u.id = a.member_id
       LEFT JOIN users p ON p.id = u.parent_id
       WHERE a.session_id = ? ORDER BY u.full_name`,
      sessionId
    );
  }
  if (user.role === 'anggota') {
    return await all(
      `SELECT a.*, u.full_name AS member_name, u.username
       FROM attendance a JOIN users u ON u.id = a.member_id
       WHERE a.session_id = ? AND a.member_id = ?`,
      sessionId,
      user.id
    );
  }
  return await all(
    `SELECT a.*, u.full_name AS member_name, u.username
     FROM attendance a JOIN users u ON u.id = a.member_id
     WHERE a.session_id = ? AND u.parent_id = ? AND u.is_active = 1 ORDER BY u.full_name`,
    sessionId,
    user.id
  );
}

export async function isMyChild(user, memberId) {
  if (user.role !== 'pembina') return false;
  return Boolean(
    await one(
      "SELECT id FROM users WHERE id = ? AND role = 'anggota' AND parent_id = ? AND is_active = 1",
      memberId,
      user.id
    )
  );
}

/** Rekap kehadiran. Sesi yang belum selesai tidak dihitung. */
export async function summaryFor(memberId) {
  // Sesi yang wajib diikuti anggota = sesi selesai pada/ setelah tanggal akun dibuat.
  const total = (
    await one(
      `SELECT COUNT(*) AS n
       FROM sessions s JOIN users u ON u.id = ?
       WHERE s.status = 'closed' AND s.session_date >= date(u.created_at)`,
      memberId
    )
  ).n;
  const byStatus = { hadir: 0, izin: 0, sakit: 0, alfa: 0 };
  const statusRows = await all(
    `SELECT a.status, COUNT(*) AS n
     FROM sessions s JOIN users u ON u.id = ?
     LEFT JOIN attendance a ON a.session_id = s.id AND a.member_id = u.id
     WHERE s.status = 'closed' AND s.session_date >= date(u.created_at)
     GROUP BY a.status`,
    memberId
  );
  for (const row of statusRows) {
    if (row.status && row.status in byStatus) byStatus[row.status] = row.n;
  }
  // Sesi selesai yang tidak memiliki catatan absensi dihitung sebagai alfa.
  byStatus.alfa = Math.max(0, total - byStatus.hadir - byStatus.izin - byStatus.sakit);
  const percentage = total === 0 ? 0 : Math.round((byStatus.hadir / total) * 1000) / 10;

  const history = await all(
    `SELECT s.id, s.title, s.session_date, s.start_time, s.end_time, s.status AS session_status,
            COALESCE(a.status, 'alfa') AS status, a.note, a.recorded_at,
            a.id AS attendance_id, a.declined_at
     FROM sessions s JOIN users u ON u.id = ?
     LEFT JOIN attendance a ON a.session_id = s.id AND a.member_id = u.id
     WHERE s.status = 'closed' AND s.session_date >= date(u.created_at)
     ORDER BY s.session_date DESC, s.id DESC`,
    memberId
  );

  return { total, percentage, ...byStatus, history };
}
