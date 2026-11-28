import { api, escapeHtml, formatDate, formatTime, formatFileSize, statusBadge, emptyState } from '../core.js';

async function loadChildren() {
  const { users } = await api('/auth/users');
  return users.filter((user) => user.role === 'anggota');
}

export async function renderDashboard(container, user) {
  const [children, { sessions }] = await Promise.all([loadChildren(), api('/sessions')]);
  const summaries = await Promise.all(
    children.map(async (child) => ({ child, summary: (await api(`/attendance/members/${child.id}/summary`)).summary }))
  );

  container.innerHTML = `
    <div class="page-head"><div><h2>Ringkasan Anak</h2><p class="muted">Halo, ${escapeHtml(user.full_name)}. Pantau kehadiran latihan anak Anda.</p></div></div>
    ${
      summaries.length === 0
        ? `<div class="card">${emptyState('Belum ada anggota yang terhubung dengan akun Anda. Hubungi admin.')}</div>`
        : `<div class="stats-grid">${summaries
            .map(
              ({ child, summary }) => `
              <div class="stat-card accent">
                <span class="stat-label">${escapeHtml(child.full_name)}</span>
                <strong>${summary.percentage}%</strong>
                <small>Hadir ${summary.hadir} • Izin ${summary.izin} • Sakit ${summary.sakit} • Alfa ${summary.alfa}</small>
              </div>`
            )
            .join('')}</div>`
    }
    <div class="card">
      <div class="card-head"><h3>Sesi terbaru</h3><button class="btn btn-sm" data-goto="anak">Lihat detail →</button></div>
      ${
        sessions.length === 0
          ? emptyState('Belum ada sesi latihan.')
          : `<div class="table-wrap"><table><thead><tr><th>Sesi</th><th>Tanggal</th><th>Status</th><th>Hadir</th></tr></thead><tbody>
              ${sessions
                .slice(0, 6)
                .map(
                  (s) => `<tr><td>${escapeHtml(s.title)}</td>
                    <td>${formatDate(s.session_date)} ${formatTime(s.start_time)}</td>
                    <td>${s.status === 'closed' ? 'Selesai' : 'Berlangsung'}</td>
                    <td>${s.counts?.hadir || 0}/${s.counts?.total_members || 0}</td></tr>`
                )
                .join('')}
              </tbody></table></div>`
      }
    </div>`;

  container.querySelector('[data-goto="anak"]')?.addEventListener('click', () => {
    document.querySelector('[data-view="anak"]').click();
  });
}

export async function renderAnak(container) {
  const children = await loadChildren();
  if (children.length === 0) {
    container.innerHTML = `<div class="card">${emptyState('Belum ada anggota yang terhubung dengan akun Anda. Hubungi admin.')}</div>`;
    return;
  }

  const { sessions } = await api('/sessions');
  const data = await Promise.all(
    children.map(async (child) => ({ child, summary: (await api(`/attendance/members/${child.id}/summary`)).summary }))
  );
  let activeId = data[0].child.id;

  container.innerHTML = `
    <div class="page-head"><div><h2>Absen Anak</h2><p class="muted">Lihat status keberangkatan, alasan, dan bukti ketidakhadiran.</p></div></div>
    <div class="tabs">${data
      .map(
        ({ child }, index) => `<button class="tab ${index === 0 ? 'active' : ''}" data-child="${child.id}">${escapeHtml(
          child.full_name
        )}</button>`
      )
      .join('')}</div>
    <div id="child-panel"></div>`;

  function renderChild(childId) {
    activeId = childId;
    container.querySelectorAll('[data-child]').forEach((button) => {
      button.classList.toggle('active', Number(button.dataset.child) === childId);
    });
    const item = data.find((entry) => entry.child.id === childId);
    const { summary } = item;

    const panel = container.querySelector('#child-panel');
    panel.innerHTML = `
      <div class="summary-hero compact">
        <div class="progress-ring" style="--value:${summary.percentage}"><div><strong>${summary.percentage}%</strong><span>kehadiran</span></div></div>
        <div class="hero-detail">
          <h3>${escapeHtml(item.child.full_name)}</h3>
          <p class="muted">${summary.total} sesi selesai • Hadir ${summary.hadir} • Izin ${summary.izin} • Sakit ${summary.sakit} • Alfa ${summary.alfa}</p>
        </div>
      </div>
      <div class="card">
        <h3>Status per sesi</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Sesi</th><th>Tanggal</th><th>Status</th><th>Alasan / Bukti</th></tr></thead>
          <tbody>${sessions
            .map((session) => {
              const row = session.attendance?.find((attendance) => attendance.member_id === childId);
              const status = row?.status || '-';
              return `<tr>
                <td><strong>${escapeHtml(session.title)}</strong><br><small>${session.status === 'closed' ? 'Selesai' : 'Berlangsung'}</small></td>
                <td>${formatDate(session.session_date)} ${formatTime(session.start_time)}</td>
                <td>${statusBadge(status)}${row?.declined_at ? '<br><small class="error-text">Ditolak admin</small>' : ''}</td>
                <td>${row?.note ? escapeHtml(row.note) : '-'}${
                  row?.proof_path
                    ? `<br><a class="link" target="_blank" rel="noopener" href="/api/proofs/files/excuse/${row.id}">Lihat foto bukti</a>`
                    : ''
                }</td>
              </tr>`;
            })
            .join('')}</tbody>
        </table></div>
      </div>`;
  }

  container.querySelectorAll('[data-child]').forEach((button) => {
    button.addEventListener('click', () => renderChild(Number(button.dataset.child)));
  });
  renderChild(activeId);
}

export async function renderGaleri(container) {
  const [children, { sessions }] = await Promise.all([loadChildren(), api('/sessions')]);
  const details = await Promise.all(sessions.map((session) => api(`/sessions/${session.id}`)));
  const withPhotos = details.filter((item) => item.session.proofs.length > 0);

  if (children.length === 0) {
    container.innerHTML = `
      <div class="page-head"><div><h2>Foto Bukti Latihan</h2><p class="muted">Dokumentasi latihan yang dikirim oleh admin.</p></div></div>
      <div class="card">${emptyState('Belum ada anggota yang terhubung dengan akun Anda. Hubungi admin.')}</div>`;
    return;
  }

  let activeChild = 'all';
  container.innerHTML = `
    <div class="page-head"><div><h2>Foto Bukti Latihan</h2><p class="muted">Hanya foto yang ditandai untuk anak Anda yang ditampilkan.</p></div></div>
    <div class="tabs">
      <button class="tab active" data-child="all">Semua Anak</button>
      ${children
        .map((child) => `<button class="tab" data-child="${child.id}">${escapeHtml(child.full_name)}</button>`)
        .join('')}
    </div>
    <div id="gallery-panel"></div>`;

  function renderPanel() {
    const panel = container.querySelector('#gallery-panel');
    const entries = withPhotos
      .map(({ session }) => ({
        session,
        proofs:
          activeChild === 'all'
            ? session.proofs
            : session.proofs.filter((proof) => (proof.member_ids || []).includes(activeChild)),
      }))
      .filter((entry) => entry.proofs.length > 0);

    panel.innerHTML = entries.length
      ? entries
          .map(
            ({ session, proofs }) => `
            <div class="card">
              <div class="card-head"><h3>${escapeHtml(session.title)}</h3><span class="muted">${formatDate(
                session.session_date
              )}</span></div>
              <div class="gallery">${proofs
                .map(
                  (proof) => `<a class="gallery-item" href="/api/proofs/files/training/${proof.id}" target="_blank" rel="noopener">
                    <img src="/api/proofs/files/training/${proof.id}" alt="Bukti latihan ${escapeHtml(session.title)}" />
                    <small>${formatFileSize(proof.file_size)}</small>
                  </a>`
                )
                .join('')}</div>
            </div>`
          )
          .join('')
      : `<div class="card">${emptyState(
          activeChild === 'all'
            ? 'Belum ada foto bukti latihan untuk anak Anda.'
            : 'Belum ada foto bukti latihan untuk anak ini.'
        )}</div>`;
  }

  container.querySelectorAll('[data-child]').forEach((button) => {
    button.addEventListener('click', () => {
      activeChild = button.dataset.child === 'all' ? 'all' : Number(button.dataset.child);
      container.querySelectorAll('[data-child]').forEach((tab) => {
        tab.classList.toggle('active', tab === button);
      });
      renderPanel();
    });
  });
  renderPanel();
}
