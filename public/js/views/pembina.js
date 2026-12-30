import { api, downloadElementPdf, escapeHtml, formatDate, formatTime, formatFileSize, showToast, statusBadge, emptyState } from '../core.js';

async function loadChildren() {
  const { users } = await api('/auth/users');
  return users.filter((user) => user.role === 'anggota');
}

function evalBadge(score) {
  if (score === null || score === undefined) return '-';
  return Number(score).toFixed(2);
}

export async function renderDashboard(container, user) {
  const [children, { sessions }] = await Promise.all([loadChildren(), api('/sessions')]);
  const summaries = await Promise.all(
    children.map(async (child) => {
      try {
        const [sumResp, evalResp] = await Promise.all([
          api(`/attendance/members/${child.id}/summary`),
          api(`/evaluations?member_id=${child.id}`).catch(() => ({ evaluations: [] })),
        ]);
        return {
          child,
          summary: sumResp.summary || { percentage: 0, hadir: 0, izin: 0, sakit: 0, alfa: 0 },
          latestEval: (evalResp.evaluations || [])[0] || null,
        };
      } catch {
        return { child, summary: { percentage: 0, hadir: 0, izin: 0, sakit: 0, alfa: 0 }, latestEval: null };
      }
    })
  );

  container.innerHTML = `
    <div class="page-head"><div><h2>Ringkasan Anak</h2><p class="muted">Halo, ${escapeHtml(user.full_name)}. Pantau kehadiran latihan anak Anda.</p></div></div>
    ${
      summaries.length === 0
        ? `<div class="card">${emptyState('Belum ada anggota yang terhubung dengan akun Anda. Hubungi admin.')}</div>`
        : `<div class="stats-grid">${summaries
            .map(
              ({ child, summary, latestEval }) => `
              <div class="stat-card accent">
                <span class="stat-label">${escapeHtml(child.full_name)}</span>
                <strong>${summary.percentage}%</strong>
                <small>Hadir ${summary.hadir} | Izin ${summary.izin} | Sakit ${summary.sakit} | Alfa ${summary.alfa}</small>
                <small>TKJ: ${evalBadge(latestEval?.scores?.tkj)} | Nilai akhir: ${evalBadge(latestEval?.scores?.total)}</small>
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

function monthValue(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function monthLabel(ym) {
  const [y, m] = String(ym || '').split('-').map(Number);
  if (!y || !m) return '-';
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

export async function renderRekapBulanan(container, user) {
  const children = await loadChildren();
  if (children.length === 0) {
    container.innerHTML = `<div class="card">${emptyState('Belum ada anggota yang terhubung dengan akun Anda. Hubungi admin.')}</div>`;
    return;
  }

  const nowMonth = monthValue();
  let activeMonth = nowMonth;

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h2>Rekap Bulanan</h2>
        <p class="muted">Laporan kehadiran semua anak per bulan. Bisa disimpan sebagai PDF.</p>
      </div>
      <div class="page-actions no-print">
        <button class="btn btn-primary btn-sm" id="print-rekap" type="button" disabled>Memuat...</button>
      </div>
    </div>
    <p id="rekap-pdf-error" class="error-text hidden" style="margin:8px 0;"></p>
    <div class="card no-print">
      <div class="form-row">
        <div>
          <label for="rekap-month">Bulan</label>
          <input id="rekap-month" type="month" value="${escapeHtml(activeMonth)}" max="${escapeHtml(nowMonth)}" />
        </div>
      </div>
    </div>
    <div id="rekap-panel"></div>`;

  async function renderPanel() {
    const panel = container.querySelector('#rekap-panel');
    const loadBtn = container.querySelector('#print-rekap');
    const errBox = container.querySelector('#rekap-pdf-error');
    if (errBox) { errBox.textContent = ''; errBox.classList.add('hidden'); }
    if (loadBtn) { loadBtn.disabled = true; loadBtn.textContent = 'Memuat...'; }
    panel.innerHTML = '<div class="card"><p class="muted">Memuat rekap...</p></div>';
    try {
      const rows = await Promise.all(children.map(async (child) => {
        try {
          const { summary } = await api(`/attendance/members/${child.id}/summary`);
          const history = (summary.history || []).filter((row) => String(row.session_date || '').slice(0, 7) === activeMonth);
          const recap = { hadir: 0, izin: 0, sakit: 0, alfa: 0 };
          for (const row of history) if (row.status in recap) recap[row.status] += 1;
          const total = history.length;
          const percentage = total ? Math.round((recap.hadir / total) * 1000) / 10 : 0;
          return { child, recap, total, percentage, history };
        } catch {
          return { child, recap: { hadir: 0, izin: 0, sakit: 0, alfa: 0 }, total: 0, percentage: 0, history: [], error: true };
        }
      }));

      const totals = rows.reduce((acc, r) => {
        acc.hadir += r.recap.hadir; acc.izin += r.recap.izin; acc.sakit += r.recap.sakit; acc.alfa += r.recap.alfa; acc.total += r.total; return acc;
      }, { hadir: 0, izin: 0, sakit: 0, alfa: 0, total: 0 });
      const pct = totals.total ? Math.round((totals.hadir / totals.total) * 1000) / 10 : 0;

      panel.innerHTML = `
        <div class="card print-area">
          <div class="card-head">
            <div>
              <h3>Rekap Kehadiran Semua Anak</h3>
              <p class="muted">Periode: ${escapeHtml(monthLabel(activeMonth))} • Pembina: ${escapeHtml(user?.full_name || '-')}</p>
            </div>
          </div>
          <div class="stats-grid">
            <div class="stat-card accent"><span class="stat-label">Kehadiran</span><strong>${pct}%</strong><small>${totals.total} catatan sesi</small></div>
            <div class="stat-card"><span class="stat-label">Hadir</span><strong>${totals.hadir}</strong></div>
            <div class="stat-card"><span class="stat-label">Izin</span><strong>${totals.izin}</strong></div>
            <div class="stat-card"><span class="stat-label">Sakit</span><strong>${totals.sakit}</strong></div>
            <div class="stat-card"><span class="stat-label">Alfa</span><strong>${totals.alfa}</strong></div>
          </div>

          <div class="table-wrap" style="margin-top:14px;">
            <table>
              <thead><tr><th>Anak</th><th>Hadir</th><th>Izin</th><th>Sakit</th><th>Alfa</th><th>Total Sesi</th><th>% Hadir</th></tr></thead>
              <tbody>
                ${rows.map((r) => `
                  <tr>
                    <td><strong>${escapeHtml(r.child.full_name)}</strong></td>
                    <td>${r.recap.hadir}</td>
                    <td>${r.recap.izin}</td>
                    <td>${r.recap.sakit}</td>
                    <td>${r.recap.alfa}</td>
                    <td>${r.total}</td>
                    <td>${r.percentage}%</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>

          <h3 style="margin-top:18px;">Rincian per anak</h3>
          ${rows.map((r) => `
            <div style="margin-top:12px;">
              <h4 style="margin:0 0 8px;">${escapeHtml(r.child.full_name)} <small class="muted">(Hadir ${r.recap.hadir} / ${r.total} sesi • ${r.percentage}%)</small></h4>
              <div class="table-wrap">
                <table>
                  <thead><tr><th>Tanggal</th><th>Sesi</th><th>Status</th><th>Catatan</th></tr></thead>
                  <tbody>
                    ${r.total === 0
                      ? '<tr><td colspan="4" class="muted">Belum ada sesi selesai pada bulan ini.</td></tr>'
                      : r.history.map((row) => `
                        <tr>
                          <td>${formatDate(row.session_date)} ${formatTime(row.start_time)}</td>
                          <td><strong>${escapeHtml(row.title)}</strong></td>
                          <td>${statusBadge(row.status)}</td>
                          <td>${row.note ? escapeHtml(row.note) : '-'}</td>
                        </tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>`).join('')}
        </div>`;
    } catch (error) {
      panel.innerHTML = `<div class="card"><p class="error-text">${escapeHtml(error.message || 'Gagal memuat rekap.')}</p></div>`;
    } finally {
      const readyBtn = container.querySelector('#print-rekap');
      if (readyBtn) { readyBtn.disabled = false; readyBtn.textContent = 'Simpan PDF'; }
    }
  }

  container.querySelector('#rekap-month').addEventListener('change', (e) => {
    activeMonth = e.target.value || nowMonth;
    renderPanel();
  });
  container.querySelector('#print-rekap').addEventListener('click', async () => {
    const reportEl = container.querySelector('.print-area');
    const errBox = container.querySelector('#rekap-pdf-error');
    if (errBox) { errBox.textContent = ''; errBox.classList.add('hidden'); }
    if (!reportEl) {
      showToast('Tunggu rekap selesai dimuat dulu.', 'error');
      return;
    }
    const btn = container.querySelector('#print-rekap');
    if (btn) { btn.disabled = true; btn.textContent = 'Menyiapkan PDF...'; }
    try {
      const ok = await downloadElementPdf(reportEl, `Rekap-Kehadiran-${activeMonth}`, { orientation: 'portrait', margin: 8 });
      showToast(ok === false ? 'Pengunduhan PDF dibatalkan.' : 'PDF berhasil diunduh.', ok === false ? 'error' : 'success');
    } catch (err) {
      console.error(err);
      const msg = err?.message || 'Gagal mengunduh PDF.';
      showToast(msg, 'error');
      if (errBox) { errBox.textContent = `Gagal membuat PDF: ${msg}`; errBox.classList.remove('hidden'); }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Simpan PDF'; }
    }
  });

  renderPanel();
}

export async function renderGaleri(container, user) {
  const { sessions } = await api('/sessions');
  const details = await Promise.all(sessions.map((session) => api(`/sessions/${session.id}`)));
  const withPhotos = details.filter((item) => item.session.proofs.length > 0);

  container.innerHTML = `
    <div class="page-head"><div><h2>Foto Bukti Latihan</h2>
      <p class="muted">Foto yang ditujukan kepada ${escapeHtml(user?.full_name || 'Anda')}. Foto pembina lain tidak ditampilkan.</p>
    </div></div>
    ${
      withPhotos.length === 0
        ? `<div class="card">${emptyState('Belum ada foto bukti latihan yang ditujukan kepada Anda.')}</div>`
        : withPhotos
            .map(
              ({ session }) => `
              <div class="card">
                <div class="card-head"><h3>${escapeHtml(session.title)}</h3><span class="muted">${formatDate(
                  session.session_date
                )}</span></div>
                <div class="gallery">${session.proofs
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
    }`;
}
