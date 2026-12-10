import { api, emptyState, escapeHtml, formatDate, showToast, statusBadge } from '../core.js';

const SAMAPTA = {
  A: { title: 'Samapta A', desc: 'Lari 12 menit.' },
  B: { title: 'Samapta B', desc: 'Pull Up / Chinning, Sit Up, Push Up, Shuttle Run (6x10 m).' },
  C: { title: 'Samapta C', desc: 'Renang 25 meter.' },
};

function gradeBadge(score) {
  if (score === null || score === undefined) return '<span class="badge badge-none">-</span>';
  const cls = score >= 81 ? 'hadir' : score >= 61 ? 'sakit' : score >= 41 ? 'izin' : 'alfa';
  return `<span class="badge badge-${cls}">${Number(score).toFixed(2)}</span>`;
}

function itemInput(item, value = '') {
  const step = item.key === 'shuttle_run' || item.key === 'renang_detik' ? '0.01' : '1';
  return `<label for="ev-${item.key}">${escapeHtml(item.label)} <small class="muted">(${escapeHtml(item.unit)})</small></label>
    <input id="ev-${item.key}" name="${item.key}" type="number" min="0" step="${step}" placeholder="${escapeHtml(item.placeholder)}" value="${value}">`;
}

function scoreCell(raw, score, unit) {
  if (raw === null || raw === undefined || raw === '') return '<td class="muted">-</td>';
  return `<td><strong>${escapeHtml(raw)}</strong> <small class="muted">${escapeHtml(unit)}</small><br>${gradeBadge(score)}</td>`;
}

export async function renderEvaluations(container, currentUser) {
  const isAdmin = Boolean(currentUser?.is_superadmin || currentUser?.role === 'admin');
  const [{ evaluations }, metaResp, usersResp] = await Promise.all([
    api('/evaluations'),
    api('/evaluations/meta'),
    isAdmin ? api('/users?role=anggota') : Promise.resolve({ users: [] }),
  ]);

  const members = (usersResp.users || []).filter((u) => u.is_active);
  const items = metaResp.items || [];
  const by = (key) => items.find((i) => i.key === key);
  const groups = ['A', 'B', 'C'].map((k) => ({ key: k, ...SAMAPTA[k], items: items.filter((i) => i.samapta === k) }));

  const isPembina = currentUser?.role === 'pembina';
  const dates = [...new Set(evaluations.map((e) => e.eval_date))].sort().reverse();
  let selectedDate = dates[0] || new Date().toISOString().slice(0, 10);

  const renderReport = (date) => {
    const rows = evaluations.filter((e) => e.eval_date === date);
    return `
      <div class="card print-area">
        <div class="card-head">
          <div>
            <h3>Laporan Evaluasi Samapta</h3>
            <p class="muted">Tanggal evaluasi: ${escapeHtml(formatDate(date))}${currentUser?.full_name ? ` • Pembina: ${escapeHtml(currentUser.full_name)}` : ''}</p>
          </div>
        </div>
        ${!rows.length ? '<p class="muted">Tidak ada data evaluasi pada tanggal ini.</p>' : `
        <div class="table-wrap"><table class="eval-table">
          <thead>
            <tr>
              <th rowspan="2">No</th>
              <th rowspan="2">Anggota</th>
              <th rowspan="2">JK</th>
              <th colspan="2" class="eval-group eval-group-a">Samapta A (Lari 12')</th>
              <th colspan="9" class="eval-group eval-group-b">Samapta B</th>
              <th rowspan="2" class="eval-group eval-group-tkj">TKJ</th>
              <th colspan="2" class="eval-group eval-group-renang">Renang 25 m</th>
              <th rowspan="2" class="eval-group eval-group-final">Nilai Akhir</th>
            </tr>
            <tr>
              <th class="eval-sub-a">Meter</th><th class="eval-sub-a">Nilai</th>
              <th class="eval-sub-b">Pull/Chin</th><th class="eval-sub-b">Nilai</th>
              <th class="eval-sub-b">Sit Up</th><th class="eval-sub-b">Nilai</th>
              <th class="eval-sub-b">Push Up</th><th class="eval-sub-b">Nilai</th>
              <th class="eval-sub-b">Shuttle</th><th class="eval-sub-b">Nilai</th>
              <th class="eval-sub-b">Nilai B</th>
              <th class="eval-sub-renang">Detik</th><th class="eval-sub-renang">Nilai</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((ev, idx) => {
              const d = ev.scores?.detail || {};
              const raw = (v) => (v === null || v === undefined || v === '') ? '<span class="muted">-</span>' : escapeHtml(v);
              const n = (v) => (v === null || v === undefined) ? '<span class="muted">-</span>' : gradeBadge(v);
              return `
              <tr>
                <td>${idx + 1}</td>
                <td><strong>${escapeHtml(ev.member_name)}</strong></td>
                <td>${escapeHtml(ev.gender || '-')}</td>
                <td class="eval-col-a">${raw(ev.lari_meter)}</td>
                <td class="eval-col-a">${n(d.lari_meter ?? ev.scores?.samaptaA)}</td>
                <td class="eval-col-b">${raw(ev.pull_up)}</td>
                <td class="eval-col-b">${n(d.pull_up)}</td>
                <td class="eval-col-b">${raw(ev.sit_up)}</td>
                <td class="eval-col-b">${n(d.sit_up)}</td>
                <td class="eval-col-b">${raw(ev.push_up)}</td>
                <td class="eval-col-b">${n(d.push_up)}</td>
                <td class="eval-col-b">${raw(ev.shuttle_run)}</td>
                <td class="eval-col-b">${n(d.shuttle_run)}</td>
                <td class="eval-col-b eval-col-b-total"><strong>${n(ev.scores?.samaptaB)}</strong></td>
                <td class="eval-col-tkj"><strong>${n(ev.scores?.tkj)}</strong></td>
                <td class="eval-col-renang">${raw(ev.renang_detik)}</td>
                <td class="eval-col-renang">${n(d.renang_detik ?? ev.scores?.samaptaC)}</td>
                <td class="eval-col-final"><strong>${n(ev.scores?.total)}</strong><br><small class="muted">${escapeHtml(ev.kategori || '')}</small></td>
              </tr>`;
            }).join('')}
          </tbody>
        </table></div>`}
      </div>`;
  };

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h2>Evaluasi Samapta</h2>
        <p class="muted">Penilaian mengacu tabel penerimaan Polri (tanpa usia), dibedakan jenis kelamin.</p>
      </div>
    </div>

    ${isPembina ? `
    <div class="card no-print">
      <div class="card-head">
        <h3>Download Laporan PDF</h3>
      </div>
      <div class="form-row" style="align-items:end;">
        <div>
          <label for="eval-report-date">Pilih tanggal evaluasi</label>
          <select id="eval-report-date">
            ${dates.length
              ? dates.map((d) => `<option value="${escapeHtml(d)}"${d === selectedDate ? ' selected' : ''}>${escapeHtml(formatDate(d))}</option>`).join('')
              : `<option value="">Belum ada tanggal evaluasi</option>`}
          </select>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary btn-sm" id="eval-download-pdf" type="button" ${dates.length ? '' : 'disabled'}>Simpan PDF</button>
        </div>
      </div>
      <p class="muted small" style="margin-top:8px;">Pilih tanggal, lalu klik Simpan PDF. Laporan yang diunduh hanya data pada tanggal tersebut.</p>
    </div>
    <div id="eval-report-wrap">${renderReport(selectedDate)}</div>
    ` : ''}

    ${isAdmin ? `
    <div class="card">
      <h3>Input hasil evaluasi</h3>
      <form id="eval-form">
        <div class="form-row">
          <div>
            <label for="ev-member">Anggota</label>
            <select id="ev-member" name="member_id" required>
              <option value="">Pilih anggota...</option>
              ${members.map((m) => `<option value="${m.id}" data-gender="${escapeHtml(m.gender || '')}">${escapeHtml(m.full_name)}${m.gender ? ` (${escapeHtml(m.gender)})` : ''}</option>`).join('')}
            </select>
          </div>
          <div>
            <label for="ev-gender">Jenis kelamin</label>
            <select id="ev-gender" name="gender" required>
              <option value="">Pilih...</option>
              <option value="pria">Pria</option>
              <option value="wanita">Wanita</option>
            </select>
          </div>
          <div>
            <label for="ev-date">Tanggal</label>
            <input id="ev-date" name="eval_date" type="date" value="${new Date().toISOString().slice(0, 10)}" required>
          </div>
        </div>

        ${groups.map((g) => `
          <div class="eval-group">
            <h4>${escapeHtml(g.title)} <small class="muted">— ${escapeHtml(g.desc)}</small></h4>
            <div class="form-row">
              ${g.items.map((item) => `<div>${itemInput(item)}</div>`).join('')}
            </div>
          </div>`).join('')}

        <label for="ev-note">Catatan (opsional)</label>
        <input id="ev-note" name="note" maxlength="300" placeholder="Catatan evaluator">
        <div class="btn-row"><button class="btn btn-primary" type="submit">Simpan Evaluasi</button></div>
      </form>
    </div>` : ''}

    <div class="card">
      <h3>Riwayat evaluasi</h3>
      ${!evaluations.length ? emptyState('Belum ada data evaluasi samapta.') : `
      <div class="table-wrap"><table class="eval-table">
        <thead>
          <tr>
            <th rowspan="2">Tanggal</th>
            <th rowspan="2">Anggota</th>
            <th rowspan="2">JK</th>
            <th colspan="2" class="eval-group eval-group-a">Samapta A (Lari 12')</th>
            <th colspan="9" class="eval-group eval-group-b">Samapta B</th>
            <th rowspan="2" class="eval-group eval-group-tkj">TKJ</th>
            <th colspan="2" class="eval-group eval-group-renang">Renang 25 m</th>
            <th rowspan="2" class="eval-group eval-group-final">Nilai Akhir</th>
            ${isAdmin ? '<th rowspan="2">Aksi</th>' : ''}
          </tr>
          <tr>
            <th class="eval-sub-a">Meter</th><th class="eval-sub-a">Nilai</th>
            <th class="eval-sub-b">Pull/Chin</th><th class="eval-sub-b">Nilai</th>
            <th class="eval-sub-b">Sit Up</th><th class="eval-sub-b">Nilai</th>
            <th class="eval-sub-b">Push Up</th><th class="eval-sub-b">Nilai</th>
            <th class="eval-sub-b">Shuttle</th><th class="eval-sub-b">Nilai</th>
            <th class="eval-sub-b">Nilai B</th>
            <th class="eval-sub-renang">Detik</th><th class="eval-sub-renang">Nilai</th>
          </tr>
        </thead>
        <tbody>
          ${evaluations.map((ev) => {
            const d = ev.scores?.detail || {};
            const raw = (v) => (v === null || v === undefined || v === '') ? '<span class="muted">-</span>' : escapeHtml(v);
            const n = (v) => (v === null || v === undefined) ? '<span class="muted">-</span>' : gradeBadge(v);
            return `
            <tr>
              <td>${formatDate(ev.eval_date)}</td>
              <td><strong>${escapeHtml(ev.member_name)}</strong>${ev.note ? `<br><small class="muted">${escapeHtml(ev.note)}</small>` : ''}</td>
              <td>${escapeHtml(ev.gender || '-')}</td>
              <td class="eval-col-a">${raw(ev.lari_meter)}</td>
              <td class="eval-col-a">${n(d.lari_meter ?? ev.scores?.samaptaA)}</td>
              <td class="eval-col-b">${raw(ev.pull_up)}</td>
              <td class="eval-col-b">${n(d.pull_up)}</td>
              <td class="eval-col-b">${raw(ev.sit_up)}</td>
              <td class="eval-col-b">${n(d.sit_up)}</td>
              <td class="eval-col-b">${raw(ev.push_up)}</td>
              <td class="eval-col-b">${n(d.push_up)}</td>
              <td class="eval-col-b">${raw(ev.shuttle_run)}</td>
              <td class="eval-col-b">${n(d.shuttle_run)}</td>
              <td class="eval-col-b eval-col-b-total"><strong>${n(ev.scores?.samaptaB)}</strong></td>
              <td class="eval-col-tkj"><strong>${n(ev.scores?.tkj)}</strong></td>
              <td class="eval-col-renang">${raw(ev.renang_detik)}</td>
              <td class="eval-col-renang">${n(d.renang_detik ?? ev.scores?.samaptaC)}</td>
              <td class="eval-col-final"><strong>${n(ev.scores?.total)}</strong><br><small class="muted">${escapeHtml(ev.kategori || '')}</small></td>
              ${isAdmin ? `<td><button class="btn btn-sm btn-danger" data-del-eval="${ev.id}">Hapus</button></td>` : ''}
            </tr>`;
          }).join('')}
        </tbody>
      </table></div>`}
    </div>`;

  const memberSel = container.querySelector('#ev-member');
  const genderSel = container.querySelector('#ev-gender');
  memberSel?.addEventListener('change', () => {
    const g = memberSel.selectedOptions[0]?.dataset.gender;
    if (g && genderSel) genderSel.value = g;
  });

  container.querySelector('#eval-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const body = {
      member_id: Number(form.member_id.value),
      gender: form.gender.value,
      eval_date: form.eval_date.value,
      note: form.note.value.trim() || null,
    };
    for (const item of items) body[item.key] = form[item.key].value === '' ? null : Number(form[item.key].value);
    try {
      const data = await api('/evaluations', { method: 'POST', body });
      showToast(data.message);
      await renderEvaluations(container, currentUser);
    } catch (err) {
      showToast(err.message);
    }
  });

  container.querySelectorAll('[data-del-eval]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Hapus data evaluasi ini?')) return;
      try {
        const data = await api(`/evaluations/${btn.dataset.delEval}`, { method: 'DELETE' });
        showToast(data.message);
        await renderEvaluations(container, currentUser);
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  const reportDateSel = container.querySelector('#eval-report-date');
  const reportWrap = container.querySelector('#eval-report-wrap');
  reportDateSel?.addEventListener('change', () => {
    selectedDate = reportDateSel.value;
    if (reportWrap) reportWrap.innerHTML = renderReport(selectedDate);
  });
  container.querySelector('#eval-download-pdf')?.addEventListener('click', () => {
    if (!selectedDate) return;
    const prevTitle = document.title;
    document.title = `Evaluasi-Samapta-${selectedDate}`;
    document.body.classList.add('print-eval-report');
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
      document.body.classList.remove('print-eval-report');
    }, 500);
  });
}
