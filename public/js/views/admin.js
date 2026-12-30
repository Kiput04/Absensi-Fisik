import {
  api,
  escapeHtml,
  formatDate,
  formatTime,
  formatDateTime,
  roleLabel,
  statusBadge,
  showToast,
  emptyState,
} from '../core.js';

let selectedSessionId = null;
let lastSelectedId = null;
let attendanceFilter = 'all';
let sessionsSeq = 0;
let detailSeq = 0;

function today() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const REPORT_GREETINGS = ['pagi', 'siang', 'sore', 'petang', 'malam'];

/** Sapaan awal mengikuti waktu WIB; bisa diganti manual di panel laporan. */
function greetingWib() {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', hour12: false }).format(new Date())
  );
  if (hour >= 4 && hour < 11) return 'pagi';
  if (hour >= 11 && hour < 15) return 'siang';
  if (hour >= 15 && hour < 17) return 'sore';
  if (hour >= 17 && hour < 19) return 'petang';
  return 'malam';
}

let reportGreeting = greetingWib();

function reportDate(value) {
  const [y, m, d] = String(value || '').split('-').map(Number);
  if (!y || !m || !d) return String(value || '-');
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function shortName(fullName) {
  return String(fullName || '').trim().split(/\s+/)[0].toLowerCase();
}

export function buildAttendanceReport(session, members, attendanceMap, greeting = reportGreeting) {
  const hadir = [];
  const tidakHadir = [];
  for (const member of members) {
    const row = attendanceMap.get(member.id);
    const name = shortName(member.full_name);
    if (row?.status === 'hadir') {
      hadir.push(name);
    } else {
      const note = String(row?.note || '').trim() || 'tanpa keterangan';
      tidakHadir.push(`${name} - ${note}`);
    }
  }
  return [
    `Selamat "${greeting}" Pakde, Latihan "${session.title}", *${reportDate(session.session_date)}*`,
    ...hadir.map((name, index) => `${index + 1}. ${name}`),
    '',
    'yang tidak hadir :',
    ...tidakHadir.map((line, index) => `${index + 1}. ${line}`),
  ].join('\n');
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback ke execCommand bila clipboard API ditolak browser.
    }
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

export async function renderDashboard(container, currentUser) {
  const [{ sessions }, { users }] = await Promise.all([api('/sessions'), api('/users')]);
  const members = users.filter((user) => user.role === 'anggota' && user.is_active);
  const closed = sessions.filter((session) => session.status === 'closed');
  // Rata-rata dihitung dari persentase tiap sesi yang sudah ditutup dan punya
  // catatan absen. Sesi tanpa catatan tidak dimasukkan (tidak ada data).
  const withData = closed.filter((session) => Number(session.counts?.total_members || 0) > 0);
  const average = withData.length
    ? Math.round(
        (withData.reduce((sum, session) => sum + Number(session.counts.attendance_rate || 0), 0) /
          withData.length) *
          10
      ) / 10
    : 0;

  container.innerHTML = `
    <div class="page-head"><div><h2>Ringkasan</h2><p class="muted">Selamat datang kembali, ${escapeHtml(roleLabel(currentUser))}.</p></div></div>
    <div class="stats-grid">
      <div class="stat-card"><span class="stat-label">Anggota terdaftar</span><strong>${members.length}</strong></div>
      <div class="stat-card"><span class="stat-label">Pembina terdaftar</span><strong>${users.filter((u) => u.role === 'pembina').length}</strong></div>
      <div class="stat-card"><span class="stat-label">Total sesi</span><strong>${sessions.length}</strong></div>
      <div class="stat-card"><span class="stat-label">Sesi berlangsung</span><strong>${sessions.filter((s) => s.status === 'open').length}</strong></div>
      <div class="stat-card accent"><span class="stat-label">Rata-rata kehadiran</span><strong>${average}%</strong></div>
    </div>
    <div class="card">
      <div class="card-head"><h3>Sesi terbaru</h3><button class="btn btn-sm" data-goto="sessions">Kelola sesi →</button></div>
      ${
        sessions.length === 0
          ? emptyState('Belum ada sesi latihan. Buat sesi pertama Anda.')
          : `<div class="table-wrap"><table>
              <thead><tr><th>Sesi</th><th>Tanggal</th><th>Status</th><th>Hadir</th><th>Izin/Sakit</th><th>Alfa</th></tr></thead>
              <tbody>${sessions
                .slice(0, 6)
                .map(
                  (s) => `<tr>
                    <td>${escapeHtml(s.title)}</td>
                    <td>${formatDate(s.session_date)} ${formatTime(s.start_time)}</td>
                    <td><span class="badge badge-${s.status === 'closed' ? 'sakit' : 'hadir'}">${
                      s.status === 'closed' ? 'Selesai' : 'Berlangsung'
                    }</span></td>
                    <td>${s.counts?.hadir || 0}/${s.counts?.total_members || 0}</td>
                    <td>${(s.counts?.izin || 0) + (s.counts?.sakit || 0)}</td>
                    <td>${s.counts?.alfa || 0}</td>
                  </tr>`
                )
                .join('')}</tbody></table></div>`
      }
    </div>`;

  container.querySelector('[data-goto="sessions"]')?.addEventListener('click', () => {
    document.querySelector('[data-view="sessions"]').click();
  });
}

export async function renderSessions(container) {
  const seq = ++sessionsSeq;
  const [{ sessions }, { users }] = await Promise.all([api('/sessions'), api('/users')]);
  if (seq !== sessionsSeq || !container.isConnected) return;
  const members = users.filter((user) => user.role === 'anggota' && user.is_active);
  if (!selectedSessionId || !sessions.some((s) => s.id === selectedSessionId)) {
    selectedSessionId = sessions[0]?.id || null;
  }
  // Filter kehadiran tidak boleh terbawa ke sesi lain.
  if (selectedSessionId !== lastSelectedId) {
    attendanceFilter = 'all';
    lastSelectedId = selectedSessionId;
  }

  container.innerHTML = `
    <div class="page-head"><div><h2>Sesi Latihan</h2><p class="muted">Buat sesi, kelola QR absen, dan salin laporan kehadiran.</p></div></div>
    <div class="two-col">
      <div class="col-left">
        <div class="card">
          <h3>Buat sesi baru</h3>
          <form id="session-form">
            <label for="title">Judul sesi</label>
            <input id="title" name="title" placeholder="Contoh: Latihan Pagi" required />
            <label for="session_date">Tanggal</label>
            <input id="session_date" name="session_date" type="date" value="${today()}" required />
            <div class="form-row">
              <div><label for="start_time">Jam mulai</label><input id="start_time" name="start_time" type="time" /></div>
              <div><label for="end_time">Jam selesai</label><input id="end_time" name="end_time" type="time" /></div>
            </div>
            <button class="btn btn-primary btn-block" type="submit">+ Buat Sesi &amp; QR</button>
          </form>
        </div>
        <div class="card">
          <h3>Daftar sesi</h3>
          <div id="session-list" class="list">
            ${
              sessions.length === 0
                ? emptyState('Belum ada sesi.')
                : sessions
                    .map(
                      (s) => `
                    <div class="list-item ${s.id === selectedSessionId ? 'selected' : ''}" role="button" tabindex="0" data-session="${s.id}">
                      <span class="list-item-main"><strong>${escapeHtml(s.title)}</strong>
                        <small>${formatDate(s.session_date)} ${formatTime(s.start_time)}</small></span>
                      <span class="list-item-side">
                        <span class="badge badge-${s.status === 'closed' ? 'sakit' : 'hadir'}">${
                          s.status === 'closed' ? 'Selesai' : 'Buka'
                        }</span>
                        <small>${s.counts?.hadir || 0}/${s.counts?.total_members || 0} hadir</small>
                        <button class="btn btn-sm btn-danger" type="button" data-delete-session="${s.id}">Hapus</button>
                      </span>
                    </div>`
                    )
                    .join('')
            }
          </div>
        </div>
      </div>
      <div id="detail-panel" class="col-right"></div>
    </div>`;

  container.querySelector('#session-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    try {
      const data = await api('/sessions', {
        method: 'POST',
        body: {
          title: form.title.value.trim(),
          session_date: form.session_date.value,
          start_time: form.start_time.value,
          end_time: form.end_time.value,
        },
      });
      selectedSessionId = data.id;
      showToast(data.message);
      await renderSessions(container);
    } catch (error) {
      showToast(error.message);
    }
  });

  container.querySelectorAll('[data-session]').forEach((item) => {
    const select = async () => {
      selectedSessionId = Number(item.dataset.session);
      attendanceFilter = 'all';
      const detail = container.querySelector('#detail-panel');
      if (detail) detail.innerHTML = '<div class="loading">Menunggu sesi…</div>';
      await renderSessions(container).catch((error) => {
        if (error.status !== 401) showToast('Menunggu sesi. Silakan coba lagi.');
      });
    };
    item.addEventListener('click', (event) => {
      if (!event.target.closest('[data-delete-session]')) select();
    });
    item.addEventListener('keydown', (event) => {
      if ((event.key === 'Enter' || event.key === ' ') && !event.target.closest('[data-delete-session]')) {
        event.preventDefault();
        select();
      }
    });
  });

  container.querySelectorAll('[data-delete-session]').forEach((button) => {
    button.addEventListener('click', async (event) => {
      event.stopPropagation();
      const id = Number(button.dataset.deleteSession);
      if (!window.confirm('Hapus sesi ini beserta seluruh absennya?')) return;
      try {
        const data = await api(`/sessions/${id}`, { method: 'DELETE' });
        showToast(data.message);
        if (selectedSessionId === id) selectedSessionId = null;
        await renderSessions(container).catch((error) => {
          if (error.status !== 401) showToast('Menunggu sesi. Silakan coba lagi.');
        });
      } catch (error) {
        showToast(error.message);
      }
    });
  });

  if (selectedSessionId) {
    await renderDetail(container, selectedSessionId, members).catch((error) => {
      if (error.status !== 401) showToast('Menunggu sesi. Silakan coba lagi.');
    });
  }
  else container.querySelector('#detail-panel').innerHTML = emptyState('Pilih atau buat sesi terlebih dahulu.');
}

async function renderDetail(container, sessionId, members) {
  const seq = ++detailSeq;
  const panel = container.querySelector('#detail-panel');
  if (!panel?.isConnected) return;
  panel.innerHTML = '<div class="loading">Menunggu sesi…</div>';

  const [{ session }, qr] = await Promise.all([
    api(`/sessions/${sessionId}`),
    api(`/sessions/${sessionId}/qr`),
  ]);
  if (seq !== detailSeq || !panel.isConnected || sessionId !== selectedSessionId) return;
  const attendanceMap = new Map(session.attendance.map((row) => [row.member_id, row]));
  const filtered = members.filter((member) => {
    if (attendanceFilter === 'missing') return !attendanceMap.has(member.id) || attendanceMap.get(member.id).status !== 'hadir';
    if (attendanceFilter === 'hadir') return attendanceMap.get(member.id)?.status === 'hadir';
    return true;
  });

  const reportText = buildAttendanceReport(session, members, attendanceMap, reportGreeting);

  panel.innerHTML = `
    <div class="card">
      <div class="card-head">
        <h3>Rekap Laporan</h3>
        <div class="btn-row compact">
          <select id="report-greeting" class="select-sm" aria-label="Sapaan laporan">
            ${REPORT_GREETINGS.map(
              (g) => `<option value="${g}" ${g === reportGreeting ? 'selected' : ''}>${g}</option>`
            ).join('')}
          </select>
          <button class="btn btn-sm btn-primary" type="button" id="copy-report-btn">📋 Salin Laporan</button>
        </div>
      </div>
      <pre id="report-preview" class="report-preview">${escapeHtml(reportText)}</pre>
    </div>

    <div class="card">
      <div class="card-head">
        <div><h3>${escapeHtml(session.title)}</h3>
          <p class="muted">${formatDate(session.session_date)} • ${formatTime(session.start_time) || '-'} – ${
            formatTime(session.end_time) || '-'
          }</p></div>
        <span class="badge badge-${session.status === 'closed' ? 'sakit' : 'hadir'}">${
          session.status === 'closed' ? 'Selesai' : 'Berlangsung'
        }</span>
      </div>

      <div class="qr-box">
        <img src="${qr.dataUrl}" alt="QR absensi sesi ${escapeHtml(session.title)}" />
        <div class="qr-info">
          <strong>QR Absen (versi ${qr.version})</strong>
          <p class="hint">QR berubah setiap sesi. Jika QR bocor, klik tombol perbarui.</p>
          <p class="hint">Alamat QR: <strong>${escapeHtml(qr.origin)}</strong></p>
          <code class="token">${escapeHtml(qr.token.slice(0, 16))}…</code>
          <div class="btn-row">
            <button class="btn btn-sm" id="regenerate-btn" ${session.status === 'closed' ? 'disabled' : ''}>⟳ Perbarui QR</button>
            <button class="btn btn-sm btn-success" id="close-btn" ${session.status === 'closed' ? 'disabled' : ''}>✔ Tutup Sesi</button>
          </div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <h3>Kehadiran anggota</h3>
        <select id="attendance-filter" class="select-sm">
          <option value="all" ${attendanceFilter === 'all' ? 'selected' : ''}>Semua</option>
          <option value="hadir" ${attendanceFilter === 'hadir' ? 'selected' : ''}>Hanya hadir</option>
          <option value="missing" ${attendanceFilter === 'missing' ? 'selected' : ''}>Belum hadir / tidak hadir</option>
        </select>
      </div>
      ${
        filtered.length === 0
          ? emptyState('Tidak ada anggota yang cocok.')
          : `<div class="table-wrap"><table>
              <thead><tr><th>Anggota</th><th>Status</th><th>Waktu</th><th>Keterangan</th><th>Aksi</th></tr></thead>
              <tbody>${filtered
                .map((member) => {
                  const row = attendanceMap.get(member.id);
                  const status = row?.status || '-';
                  return `<tr>
                    <td><strong>${escapeHtml(member.full_name)}</strong><br><small>${escapeHtml(
                      member.parent_name ? `Pembina: ${member.parent_name}` : 'Tanpa pembina'
                    )}</small></td>
                    <td>${statusBadge(status)}${row?.declined_at ? '<br><small class="muted">Ditolak admin</small>' : ''}</td>
                    <td>${row ? formatDateTime(row.recorded_at) : '-'}</td>
                    <td><input type="text" class="input-sm" data-note="${member.id}" value="${escapeHtml(
                      row?.note || ''
                    )}" maxlength="500" placeholder="Wajib untuk izin/sakit" /></td>
                    <td>
                      <div class="btn-row compact">
                        <select class="select-sm" data-status="${member.id}">
                          ${['hadir', 'izin', 'sakit', 'alfa']
                            .map(
                              (s) => `<option value="${s}" ${s === status ? 'selected' : ''}>${s}</option>`
                            )
                            .join('')}
                        </select>
                        <button class="btn btn-sm" data-save="${member.id}">Simpan</button>
                        ${status === 'hadir' ? `<button class="btn btn-sm btn-danger" data-decline="${member.id}">Tolak</button>` : ''}
                      </div>
                    </td>
                  </tr>`;
                })
                .join('')}</tbody></table></div>`
      }
    </div>`;

  panel.querySelector('#regenerate-btn')?.addEventListener('click', async () => {
    try {
      const data = await api(`/sessions/${sessionId}/regenerate-qr`, { method: 'POST' });
      showToast(data.message);
      await renderDetail(container, sessionId, members).catch((error) => showToast(error.message));
    } catch (error) {
      showToast(error.message);
    }
  });

  panel.querySelector('#close-btn')?.addEventListener('click', async () => {
    if (!window.confirm('Tutup sesi ini? Rekap kehadiran akan dikunci.')) return;
    try {
      const data = await api(`/sessions/${sessionId}/close`, { method: 'POST' });
      showToast(data.message);
      await renderSessions(container).catch((error) => {
        if (error.status !== 401) showToast('Menunggu sesi. Silakan coba lagi.');
      });
    } catch (error) {
      showToast(error.message);
    }
  });

  panel.querySelector('#attendance-filter').addEventListener('change', async (event) => {
    attendanceFilter = event.target.value;
    await renderDetail(container, sessionId, members).catch((error) => showToast(error.message));
  });

  panel.querySelector('#report-greeting').addEventListener('change', (event) => {
    reportGreeting = event.target.value;
    const preview = panel.querySelector('#report-preview');
    if (preview) preview.textContent = buildAttendanceReport(session, members, attendanceMap, reportGreeting);
  });

  panel.querySelector('#copy-report-btn').addEventListener('click', async () => {
    const report = panel.querySelector('#report-preview').textContent;
    if (await copyText(report)) {
      showToast('Laporan berhasil disalin. Tinggal tempel ke WhatsApp.');
    } else {
      window.prompt('Salin laporan di bawah ini:', report);
    }
  });

  panel.querySelectorAll('[data-save]').forEach((button) => {
    button.addEventListener('click', async () => {
      const memberId = button.dataset.save;
      const status = panel.querySelector(`[data-status="${memberId}"]`).value;
      const noteInput = panel.querySelector(`[data-note="${memberId}"]`);
      const note = noteInput.value.trim();
      if (['izin', 'sakit'].includes(status) && !note) {
        showToast('Keterangan wajib diisi untuk status izin/sakit.', 'error');
        noteInput.focus();
        return;
      }
      try {
        const data = await api(`/sessions/${sessionId}/manual`, {
          method: 'POST',
          body: { member_id: Number(memberId), status, note },
        });
        showToast(data.message);
        await renderDetail(container, sessionId, members).catch((error) => showToast(error.message));
      } catch (error) {
        showToast(error.message);
      }
    });
  });

  panel.querySelectorAll('[data-decline]').forEach((button) => {
    button.addEventListener('click', async () => {
      if (!window.confirm('Tolak absen ini dan tandakan anggota sebagai alfa?')) return;
      try {
        const data = await api(`/sessions/${sessionId}/decline`, {
          method: 'POST',
          body: { member_id: Number(button.dataset.decline) },
        });
        showToast(data.message);
        await renderDetail(container, sessionId, members).catch((error) => showToast(error.message));
      } catch (error) {
        showToast(error.message);
      }
    });
  });

}

export async function renderUsers(container, currentUser) {
  const [{ users }, loginTodayData] = await Promise.all([
    api('/users'),
    currentUser?.is_superadmin
      ? api('/users/logins/today').catch(() => ({ users: [], since: null }))
      : Promise.resolve(null),
  ]);
  const pembina = users.filter((user) => user.role === 'pembina');
  const canManageAdmins = Boolean(currentUser?.is_superadmin);
  const roleOf = (user) => (user.is_superadmin ? 'superadmin' : user.role);
  const todayLogins = loginTodayData?.users || [];

  container.innerHTML = `
    <div class="page-head"><div><h2>Anggota &amp; Pembina</h2><p class="muted">Kelola akun dan hubungan anggota dengan pembina.</p></div></div>
    <div class="two-col">
      <div class="col-left">
        <div class="card">
          <h3>Tambah akun</h3>
          <form id="user-form">
            <label for="role">Peran</label>
            <select id="role" name="role">
              <option value="anggota">Anggota (siswa)</option>
              <option value="pembina">Pembina (orang tua)</option>
              ${canManageAdmins ? '<option value="admin">Admin</option><option value="superadmin">Superadmin</option>' : ''}
            </select>
            <label for="full_name">Nama lengkap</label>
            <input id="full_name" name="full_name" required />
            <label for="username">Username</label>
            <input id="username" name="username" required />
            <label for="password">Password (minimal 6 karakter)</label>
            <input id="password" name="password" type="password" minlength="6" required />
            <div id="gender-field">
              <label for="gender">Jenis kelamin (untuk evaluasi samapta)</label>
              <select id="gender" name="gender">
                <option value="">- Belum diisi -</option>
                <option value="pria">Pria</option>
                <option value="wanita">Wanita</option>
              </select>
            </div>
            <div id="parent-field">
              <label for="parent_id">Pembina / orang tua</label>
              <select id="parent_id" name="parent_id">
                <option value="">- Belum ditentukan -</option>
                ${pembina.map((p) => `<option value="${p.id}">${escapeHtml(p.full_name)}</option>`).join('')}
              </select>
            </div>
            <button class="btn btn-primary btn-block" type="submit">+ Tambah Akun</button>
          </form>
        </div>
      </div>
      <div class="col-right">
        <div class="card">
          <h3>Daftar akun</h3>
          <div class="table-wrap"><table>
            <thead><tr><th>Nama</th><th>Username</th><th>Peran</th><th>Pembina</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>${users
              .map(
                (user) => `<tr>
                  <td><strong>${escapeHtml(user.full_name)}</strong></td>
                  <td>${escapeHtml(user.username)}</td>
                  <td><span class="badge badge-${roleOf(user)}">${escapeHtml(roleOf(user))}</span></td>
                  <td>${escapeHtml(user.parent_name || '-')}</td>
                  <td>${user.is_active ? '<span class="badge badge-hadir">Aktif</span>' : '<span class="badge badge-alfa">Nonaktif</span>'}</td>
                  <td><button class="btn btn-sm" data-edit="${user.id}">Ubah</button></td>
                </tr>`
              )
              .join('')}</tbody></table></div>
        </div>
      </div>
    </div>

    ${canManageAdmins ? `
    <div class="card" style="margin-top:14px;">
      <div class="card-head">
        <div>
          <h3>Login Hari Ini</h3>
          <p class="muted">Daftar pengguna yang berhasil login pada hari ini (WIB).</p>
        </div>
        <span class="badge badge-hadir">${todayLogins.length} pengguna</span>
      </div>
      ${todayLogins.length === 0
        ? emptyState('Belum ada pengguna yang login hari ini.')
        : `<div class="table-wrap"><table>
            <thead><tr><th>Nama</th><th>Username</th><th>Peran</th><th>Waktu login terakhir</th><th>IP Address</th><th>Lokasi</th></tr></thead>
            <tbody>${todayLogins.map((u) => {
              const loc = String(u.last_login_location || '').trim();
              const m = loc.match(/\((-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\)/);
              const locHtml = loc
                ? `${escapeHtml(loc)}${m ? `<br><a class="muted" href="https://www.google.com/maps?q=${encodeURIComponent(m[1] + ',' + m[2])}" target="_blank" rel="noopener">Lihat peta</a>` : ''}`
                : '<span class="muted">-</span>';
              return `<tr>
              <td><strong>${escapeHtml(u.full_name)}</strong></td>
              <td>${escapeHtml(u.username)}</td>
              <td><span class="badge badge-${roleOf(u)}">${escapeHtml(roleOf(u))}</span></td>
              <td>${formatDateTime(u.last_login_at)}</td>
              <td>${escapeHtml(u.last_login_ip || '-')}</td>
              <td>${locHtml}</td>
            </tr>`;
            }).join('')}</tbody>
          </table></div>`}
    </div>` : ''}

    <div id="edit-box"></div>`;

  const roleSelect = container.querySelector('#role');
  const toggleParent = () => {
    const isAnggota = roleSelect.value === 'anggota';
    container.querySelector('#parent-field').classList.toggle('hidden', !isAnggota);
    container.querySelector('#gender-field').classList.toggle('hidden', !isAnggota);
  };
  roleSelect.addEventListener('change', toggleParent);
  toggleParent();

  container.querySelector('#user-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    try {
      const data = await api('/users', {
        method: 'POST',
        body: {
          role: form.role.value,
          is_superadmin: form.role.value === 'superadmin',
          full_name: form.full_name.value.trim(),
          username: form.username.value.trim(),
          password: form.password.value,
          gender: form.role.value === 'anggota' ? (form.gender.value || null) : null,
          parent_id: form.role.value === 'anggota' && form.parent_id.value ? Number(form.parent_id.value) : null,
        },
      });
      showToast(data.message);
      await renderUsers(container, currentUser).catch((error) => showToast(error.message));
    } catch (error) {
      showToast(error.message);
    }
  });

  container.querySelectorAll('[data-edit]').forEach((button) => {
    button.addEventListener('click', () => {
      const user = users.find((item) => item.id === Number(button.dataset.edit));
      const box = container.querySelector('#edit-box');
      box.innerHTML = `
        <div class="card narrow">
          <h3>Ubah akun: ${escapeHtml(user.full_name)}</h3>
          <form id="edit-form">
            <div class="form-row">
              <div><label for="edit_name">Nama lengkap</label><input id="edit_name" value="${escapeHtml(user.full_name)}" required /></div>
              <div><label for="edit_gender">Jenis kelamin</label>
                <select id="edit_gender"><option value="">- Belum diisi -</option>
                  <option value="pria" ${user.gender === 'pria' ? 'selected' : ''}>Pria</option>
                  <option value="wanita" ${user.gender === 'wanita' ? 'selected' : ''}>Wanita</option>
                </select></div>
              <div><label for="edit_parent">Pembina</label>
                <select id="edit_parent"><option value="">- Tidak ada -</option>${pembina
                  .map((p) => `<option value="${p.id}" ${p.id === user.parent_id ? 'selected' : ''}>${escapeHtml(p.full_name)}</option>`)
                  .join('')}</select>
              </div>
            </div>
            <label class="checkbox"><input type="checkbox" id="edit_active" ${user.is_active ? 'checked' : ''} /> Akun aktif</label>
            ${
              canManageAdmins
                ? `<label class="checkbox"><input type="checkbox" id="edit_super" ${user.is_superadmin ? 'checked' : ''} /> Superadmin</label>`
                : ''
            }
            ${
              canManageAdmins
                ? `<label for="edit_password">Password baru (kosongkan jika tidak diubah)</label>
            <input id="edit_password" type="password" minlength="6" />`
                : ''
            }
            <div class="btn-row">
              <button class="btn btn-primary btn-sm" type="submit">Simpan</button>
              <button class="btn btn-ghost btn-sm" type="button" id="cancel-edit">Batal</button>
              ${
                user.id !== currentUser?.id &&
                (canManageAdmins || (user.role !== 'admin' && !user.is_superadmin))
                  ? '<button class="btn btn-danger btn-sm" type="button" id="delete-user">Hapus Akun</button>'
                  : ''
              }
            </div>
          </form>
        </div>`;
      box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

      box.querySelector('#cancel-edit').addEventListener('click', () => (box.innerHTML = ''));
      box.querySelector('#delete-user')?.addEventListener('click', async () => {
        const ok = window.confirm(`Hapus akun "${user.full_name}"? Seluruh absen milik akun ini ikut dihapus.`);
        if (!ok) return;
        try {
          const data = await api(`/users/${user.id}`, { method: 'DELETE' });
          showToast(data.message);
          box.innerHTML = '';
          await renderUsers(container, currentUser).catch((error) => showToast(error.message));
        } catch (error) {
          showToast(error.message);
        }
      });
      box.querySelector('#edit-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        try {
          const data = await api(`/users/${user.id}`, {
            method: 'PATCH',
            body: {
              full_name: event.target.edit_name.value.trim(),
              gender: event.target.edit_gender.value || null,
              parent_id: event.target.edit_parent.value ? Number(event.target.edit_parent.value) : null,
              is_active: event.target.edit_active.checked,
              is_superadmin: event.target.edit_super ? event.target.edit_super.checked : undefined,
              password: event.target.edit_password ? (event.target.edit_password.value || undefined) : undefined,
            },
          });
          showToast(data.message);
          await renderUsers(container, currentUser).catch((error) => showToast(error.message));
        } catch (error) {
          showToast(error.message);
        }
      });
    });
  });
}
