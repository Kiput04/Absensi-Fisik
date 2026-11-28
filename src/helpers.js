import { all, one } from './db.js';

/** Ambil sesi atau kirim 404. */
export function getSession(id, res) {
  if (!Number.isInteger(id) || id <= 0) {
    res.status(404).json({ message: 'Sesi latihan tidak ditemukan.' });
    return null;
  }
  const session = one('SELECT * FROM sessions WHERE id = ?', id);
  if (!session) {
    res.status(404).json({ message: 'Sesi latihan tidak ditemukan.' });
    return null;
  }
  return session;
}

/** Semua peran boleh melihat daftar sesi; baris absensinya yang dibatasi sesuai hak akses. */
export function visibleSessions(_user) {
  return all(`SELECT * FROM sessions ORDER BY session_date DESC, id DESC`);
}

/** Baris absensi yang boleh dilihat user untuk sebuah sesi. */
export function visibleAttendance(sessionId, user) {
  if (user.role === 'admin') {
    return all(
      `SELECT a.*, u.full_name AS member_name, u.username,
              p.full_name AS parent_name
       FROM attendance a JOIN users u ON u.id = a.member_id
       LEFT JOIN users p ON p.id = u.parent_id
       WHERE a.session_id = ? ORDER BY u.full_name`,
      sessionId
    );
  }
  if (user.role === 'anggota') {
    return all(
      `SELECT a.*, u.full_name AS member_name, u.username
       FROM attendance a JOIN users u ON u.id = a.member_id
       WHERE a.session_id = ? AND a.member_id = ?`,
      sessionId,
      user.id
    );
  }
  return all(
    `SELECT a.*, u.full_name AS member_name, u.username
     FROM attendance a JOIN users u ON u.id = a.member_id
     WHERE a.session_id = ? AND u.parent_id = ? AND u.is_active = 1 ORDER BY u.full_name`,
    sessionId,
    user.id
  );
}

export function isMyChild(user, memberId) {
  if (user.role !== 'pembina') return false;
  return Boolean(
    one(
      "SELECT id FROM users WHERE id = ? AND role = 'anggota' AND parent_id = ? AND is_active = 1",
      memberId,
      user.id
    )
  );
}

/** Rekap kehadiran. Sesi yang belum selesai tidak dihitung. */
export function summaryFor(memberId) {
  // Sesi yang wajib diikuti anggota = sesi selesai pada/ setelah tanggal akun dibuat.
  const total = one(
    `SELECT COUNT(*) AS n
     FROM sessions s JOIN users u ON u.id = ?
     WHERE s.status = 'closed' AND s.session_date >= date(u.created_at)`,
    memberId
  ).n;
  const byStatus = { hadir: 0, izin: 0, sakit: 0, alfa: 0 };
  for (const row of all(
    `SELECT a.status, COUNT(*) AS n
     FROM sessions s JOIN users u ON u.id = ?
     LEFT JOIN attendance a ON a.session_id = s.id AND a.member_id = u.id
     WHERE s.status = 'closed' AND s.session_date >= date(u.created_at)
     GROUP BY a.status`,
    memberId
  )) {
    if (row.status && row.status in byStatus) byStatus[row.status] = row.n;
  }
  // Sesi selesai yang tidak memiliki catatan absensi dihitung sebagai alfa.
  byStatus.alfa = Math.max(0, total - byStatus.hadir - byStatus.izin - byStatus.sakit);
  const percentage = total === 0 ? 0 : Math.round((byStatus.hadir / total) * 1000) / 10;

  const history = all(
    `SELECT s.id, s.title, s.session_date, s.start_time, s.end_time, s.status AS session_status,
            COALESCE(a.status, 'alfa') AS status, a.note, a.proof_path, a.recorded_at,
            a.id AS attendance_id, a.declined_at
     FROM sessions s JOIN users u ON u.id = ?
     LEFT JOIN attendance a ON a.session_id = s.id AND a.member_id = u.id
     WHERE s.status = 'closed' AND s.session_date >= date(u.created_at)
     ORDER BY s.session_date DESC, s.id DESC`,
    memberId
  );

  return { total, percentage, ...byStatus, history };
}

/** Bolehkah user melihat foto bukti latihan dari sesi ini?
 *  Admin & pembina boleh melihat semua dokumentasi; anggota hanya sesi yang dihadirinya. */
export function canViewTrainingProofs(sessionId, user) {
  if (user.role === 'admin' || user.role === 'pembina') return true;
  return Boolean(
    one("SELECT id FROM attendance WHERE session_id = ? AND member_id = ? AND status = 'hadir'", sessionId, user.id)
  );
}

/** Bolehkah user melihat foto bukti ketidakhadiran ini? */
export function canViewExcuseProof(attendance, user) {
  if (user.role === 'admin') return true;
  if (user.role === 'anggota') return attendance.member_id === user.id;
  return isMyChild(user, attendance.member_id);
}
