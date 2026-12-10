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

  const isAnggota = currentUser?.role === 'anggota';
  const chartRows = isAnggota
    ? [...evaluations]
        .filter((e) => e.scores?.total !== null && e.scores?.total !== undefined)
        .sort((a, b) => String(a.eval_date).localeCompare(String(b.eval_date)))
    : [];

  const renderEvalChart = (rows) => {
    if (!rows.length) return '';
    const w = 760;
    const h = 260;
    const pad = { top: 20, right: 24, bottom: 42, left: 44 };
    const innerW = w - pad.left - pad.right;
    const innerH = h - pad.top - pad.bottom;
    const vals = rows.map((r) => Number(r.scores.total));
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const yMin = Math.max(0, Math.floor((minV - 5) / 10) * 10);
    const yMax = Math.min(100, Math.ceil((maxV + 5) / 10) * 10 || 100);
    const span = Math.max(1, yMax - yMin);
    const xFor = (i) => pad.left + (rows.length === 1 ? innerW / 2 : (i * innerW) / (rows.length - 1));
    const yFor = (v) => pad.top + innerH - ((Number(v) - yMin) / span) * innerH;
    const points = vals.map((v, i) => `${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`).join(' ');
    const area = `${pad.left},${(pad.top + innerH).toFixed(1)} ${points} ${pad.left + (rows.length === 1 ? innerW / 2 : innerW)},${(pad.top + innerH).toFixed(1)}`;
    const yTicks = 4;
    const grid = Array.from({ length: yTicks + 1 }, (_, i) => {
      const v = yMin + (span * i) / yTicks;
      const y = yFor(v);
      return `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${w - pad.right}" y2="${y.toFixed(1)}" stroke="#dbe8e6" stroke-dasharray="4 4" />
        <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#6b7c85">${v.toFixed(0)}</text>`;
    }).join('');
    const dots = rows.map((r, i) => {
      const v = Number(r.scores.total);
      const x = xFor(i);
      const y = yFor(v);
      const label = escapeHtml(formatDate(r.eval_date));
      return `
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#1f8f78" stroke="#ffffff" stroke-width="2"></circle>
        <text x="${x.toFixed(1)}" y="${(y - 10).toFixed(1)}" text-anchor="middle" font-size="11" fill="#1f6a5a" font-weight="700">${v.toFixed(2)}</text>
        <text x="${x.toFixed(1)}" y="${(h - 10).toFixed(1)}" text-anchor="middle" font-size="11" fill="#5f6f78">${label}</text>`;
    }).join('');
    const first = vals[0];
    const last = vals[vals.length - 1];
    const diff = last - first;
    const trend = rows.length < 2 ? 'Belum ada pembanding' : diff > 0 ? `Naik +${diff.toFixed(2)}` : diff < 0 ? `Turun ${diff.toFixed(2)}` : 'Stabil (tidak berubah)';
    const trendClass = diff > 0 ? 'badge good' : diff < 0 ? 'badge bad' : 'badge medium';
    return `
      <div class="card eval-chart-card">
        <div class="card-head">
          <div>
            <h3>Grafik Nilai Akhir</h3>
            <p class="muted">Perkembangan nilai akhir samapta kamu dari waktu ke waktu.</p>
          </div>
          <span class="${trendClass}">${escapeHtml(trend)}</span>
        </div>
        <div class="eval-chart-wrap">
          <svg class="eval-line-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Grafik garis nilai akhir evaluasi">
            ${grid}
            <polyline fill="none" stroke="#1f8f78" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="${points}"></polyline>
            <polygon fill="rgba(31,143,120,0.12)" points="${area}"></polygon>
            ${dots}
          </svg>
        </div>
      </div>`;
  };

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h2>Evaluasi Samapta</h2>
        <p class="muted">Penilaian mengacu tabel penerimaan Polri (tanpa usia), dibedakan jenis kelamin.</p>
      </div>
    </div>

    ${isAnggota ? renderEvalChart(chartRows) : ''}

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
    const reportEl = container.querySelector('#eval-report-wrap .print-area');
    if (!reportEl) return;
    const title = `Evaluasi-Samapta-${selectedDate}`;
    const styleLinks = [...document.querySelectorAll('link[rel="stylesheet"]')]
      .map((l) => `<link rel="stylesheet" href="${l.href}">`).join('\n');
    const html = `<!doctype html><html><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${title}</title>
      ${styleLinks}
      <style>
        @page{size:A4 landscape;margin:8mm;}
        body{background:#fff;margin:0;padding:8px;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;}
        .table-wrap{overflow:visible!important;}
        .eval-table{font-size:10px;width:100%;border-collapse:separate;border-spacing:0;}
        .eval-table th,.eval-table td{padding:3px 4px;white-space:nowrap;}
        .eval-table th{white-space:normal;line-height:1.2;}
        .eval-table td:nth-child(2){white-space:normal;min-width:72px;}
        .eval-table .badge{font-size:8px;padding:1px 4px;}
        .card{box-shadow:none;border:0;padding:0;}
        .card-head h3{font-size:15px;margin:0 0 2px;}
        .card-head p{font-size:11px;margin:0 0 8px;color:#5f6f78;}
        .no-print{display:none!important;}
      </style>
    </head><body>
      ${reportEl.outerHTML}
      <script>
        window.onload = function(){
          setTimeout(function(){
            window.focus();
            window.print();
          }, 250);
        };
        window.onafterprint = function(){ window.close(); };
      <\/script>
    </body></html>`;

    const win = window.open('', '_blank');
    if (win && win.document) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      return;
    }

    // Fallback (popup blocked): use iframe print
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) { showToast('Gagal membuka PDF. Izinkan pop-up lalu coba lagi.'); iframe.remove(); return; }
    doc.open(); doc.write(html); doc.close();
    iframe.onload = () => {
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => iframe.remove(), 1000);
      }, 250);
    };
  });
}
