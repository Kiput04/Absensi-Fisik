import {
  api,
  escapeHtml,
  formatDate,
  formatTime,
  formatFileSize,
  statusBadge,
  showToast,
  emptyState,
} from '../core.js';

let stopCamera = null;

export function cleanupCamera() {
  if (!stopCamera) return;
  stopCamera();
  stopCamera = null;
}

/** QR berisi URL lengkap; ambil tokennya agar cocok dengan API. */
function normalizeToken(raw) {
  const value = String(raw || '').trim();
  try {
    const url = new URL(value, window.location.origin);
    if (url.pathname.endsWith('/absen.html') && url.searchParams.has('token')) {
      return url.searchParams.get('token').trim();
    }
  } catch {
    // bukan URL — kemungkinan memang token mentah
  }
  return value;
}

function evalBadge(score) {
  if (score === null || score === undefined) return '-';
  return Number(score).toFixed(2);
}

export async function renderDashboard(container) {
  const [{ summary }, { sessions }, evalResp] = await Promise.all([
    api('/attendance/me/summary'),
    api('/sessions'),
    api('/evaluations').catch(() => ({ evaluations: [] })),
  ]);
  const open = sessions.filter((session) => session.status === 'open');
  const latestEval = (evalResp.evaluations || [])[0];

  container.innerHTML = `
    <div class="page-head"><div><h2>Ringkasan Kehadiran</h2><p class="muted">Pantau progres kehadiran latihan fisik Anda.</p></div></div>
    <div class="summary-hero">
      <div class="progress-ring" style="--value:${summary.percentage}">
        <div><strong>${summary.percentage}%</strong><span>kehadiran</span></div>
      </div>
      <div class="hero-detail">
        <h3>${Math.round(summary.percentage)} dari 100% kehadiran lengkap</h3>
        <p class="muted">Dari ${summary.total} sesi latihan yang sudah selesai.</p>
        <div class="chips">
          <span class="chip chip-hadir">Hadir ${summary.hadir}</span>
          <span class="chip chip-izin">Izin ${summary.izin}</span>
          <span class="chip chip-sakit">Sakit ${summary.sakit}</span>
          <span class="chip chip-alfa">Alfa ${summary.alfa}</span>
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-head"><h3>Nilai TKJ / Evaluasi Terakhir</h3><button class="btn btn-sm" data-goto="evaluations">Lihat evaluasi -></button></div>
      ${
        !latestEval
          ? emptyState('Belum ada data evaluasi.')
          : `<div class="stats-grid">
              <div class="stat-card accent"><span class="stat-label">Nilai A (Lari)</span><strong>${evalBadge(latestEval.scores?.samaptaA)}</strong></div>
              <div class="stat-card"><span class="stat-label">Nilai B</span><strong>${evalBadge(latestEval.scores?.samaptaB)}</strong></div>
              <div class="stat-card accent"><span class="stat-label">TKJ</span><strong>${evalBadge(latestEval.scores?.tkj)}</strong><small>(A+B)/2</small></div>
              <div class="stat-card"><span class="stat-label">Nilai Akhir</span><strong>${evalBadge(latestEval.scores?.total)}</strong><small>TKJx0,8 + Renangx0,2</small></div>
            </div>`
      }
    </div>
    <div class="card">
      <div class="card-head"><h3>Sesi yang sedang berlangsung</h3><button class="btn btn-sm" data-goto="absen">Absen QR -></button></div>
      ${
        open.length === 0
          ? emptyState('Belum ada sesi yang sedang berlangsung.')
          : `<div class="table-wrap"><table><thead><tr><th>Sesi</th><th>Tanggal</th><th>Jam</th><th>Status Anda</th></tr></thead><tbody>
              ${open
                .map((s) => {
                  const row = s.attendance?.[0];
                  return `<tr><td>${escapeHtml(s.title)}</td><td>${formatDate(s.session_date)}</td>
                    <td>${formatTime(s.start_time) || '-'} – ${formatTime(s.end_time) || '-'}</td>
                    <td>${statusBadge(row?.status || '-')}</td></tr>`;
                })
                .join('')}
              </tbody></table></div>`
      }
    </div>
    <div class="card">
      <div class="card-head"><h3>Riwayat terbaru</h3><button class="btn btn-sm" data-goto="riwayat">Lihat semua →</button></div>
      ${
        summary.history.length === 0
          ? emptyState('Belum ada riwayat kehadiran.')
          : `<div class="table-wrap"><table><thead><tr><th>Sesi</th><th>Tanggal</th><th>Status</th><th>Keterangan</th></tr></thead><tbody>
              ${summary.history
                .slice(0, 5)
                .map(
                  (h) => `<tr><td>${escapeHtml(h.title)}</td><td>${formatDate(h.session_date)}</td>
                    <td>${statusBadge(h.status)}</td><td>${escapeHtml(h.note || '-')}</td></tr>`
                )
                .join('')}
              </tbody></table></div>`
      }
    </div>`;

  container.querySelectorAll('[data-goto]').forEach((button) => {
    button.addEventListener('click', () => document.querySelector(`[data-view="${button.dataset.goto}"]`).click());
  });
}

export async function renderAbsen(container) {
  container.innerHTML = `
    <div class="page-head"><div><h2>Absen dengan QR</h2><p class="muted">Pindai QR dari admin atau masukkan token QR secara manual.</p></div></div>
    <div class="card narrow">
      <label for="token">Token QR sesi latihan</label>
      <input id="token" placeholder="Tempel token atau pindai QR" autocomplete="off" />
      <div class="btn-row">
        <button class="btn btn-primary" id="check-token-btn">Cek QR</button>
        <button class="btn" id="scan-btn" title="Pindai QR dengan kamera perangkat">📷 Pindai Kamera</button>
      </div>
      <p class="hint">Bisa juga memindai QR dengan kamera ponsel; halaman absen akan terbuka otomatis.</p>
      <div id="scan-result" class="hidden"></div>
    </div>`;

  const resultBox = container.querySelector('#scan-result');
  const tokenInput = container.querySelector('#token');

  async function resolve() {
    const token = normalizeToken(tokenInput.value);
    tokenInput.value = token;
    if (!token) return showToast('Token QR wajib diisi.', 'error');
    try {
      const data = await api(`/sessions/resolve?token=${encodeURIComponent(token)}`);
      const session = data.session;
      const { sessions } = await api('/sessions');
      const current = sessions.find((s) => s.id === session.id);
      const status = current?.attendance?.[0]?.status || '-';

      resultBox.classList.remove('hidden');
      resultBox.innerHTML = `
        <div class="session-info">
          <strong>${escapeHtml(session.title)}</strong>
          <p>${formatDate(session.session_date)} • ${formatTime(session.start_time) || '-'}</p>
          <p>Status Anda saat ini: ${statusBadge(status)}</p>
        </div>
        <button class="btn btn-success btn-block" id="confirm-btn" ${
          session.status === 'closed' || status === 'hadir' || current?.attendance?.[0]?.declined_at ? 'disabled' : ''
        }>
          ✓ Konfirmasi Hadir
        </button>`;

      resultBox.querySelector('#confirm-btn')?.addEventListener('click', async () => {
        try {
          const response = await api(`/sessions/${session.id}/check-in`, {
            method: 'POST',
            body: { token },
          });
          showToast(response.message);
          renderAbsen(container);
        } catch (error) {
          showToast(error.message, 'error');
        }
      });
    } catch (error) {
      resultBox.classList.add('hidden');
      showToast(error.message, 'error');
    }
  }

  container.querySelector('#check-token-btn').addEventListener('click', resolve);
  tokenInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') resolve();
  });

  container.querySelector('#scan-btn').addEventListener('click', async () => {
    const hasDetector = 'BarcodeDetector' in window;
    const hasJsQR = typeof window.jsQR === 'function';
    if (!hasDetector && !hasJsQR) {
      return showToast('Pemindai kamera tidak tersedia di browser ini. Gunakan kamera ponsel untuk memindai QR, atau tempel token manual.', 'error');
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      return showToast('Kamera tidak tersedia. Buka halaman ini lewat HTTPS/localhost, atau tempel token manual.', 'error');
    }

    cleanupCamera();
    const detector = hasDetector ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } });
    } catch {
      return showToast('Izin kamera ditolak atau kamera tidak tersedia. Silakan tempel token QR manual.', 'error');
    }

    const modal = document.createElement('div');
    modal.className = 'scanner-modal';
    modal.innerHTML = `<div class="card"><h3>Pindai QR</h3><video autoplay playsinline muted></video><p class="hint">Arahkan kamera ke QR yang ditampilkan admin.</p><button class="btn btn-sm" id="stop-scan">Tutup Kamera</button></div>`;
    document.body.appendChild(modal);
    const video = modal.querySelector('video');
    video.srcObject = stream;
    await video.play().catch(() => {});

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    let stopped = false;

    const stop = () => {
      stopped = true;
      stream.getTracks().forEach((track) => track.stop());
      modal.remove();
      if (stopCamera === stop) stopCamera = null;
    };
    stopCamera = stop;
    modal.querySelector('#stop-scan').addEventListener('click', stop);

    const tick = async () => {
      if (stopped) return;
      try {
        let raw = null;
        if (detector) {
          const codes = await detector.detect(video);
          raw = codes[0]?.rawValue || null;
        } else if (context && video.readyState >= 2 && video.videoWidth > 0) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          const image = context.getImageData(0, 0, canvas.width, canvas.height);
          raw = window.jsQR(image.data, image.width, image.height)?.data || null;
        }
        if (raw) {
          tokenInput.value = normalizeToken(raw);
          stop();
          await resolve();
          return;
        }
      } catch {
        // Frame gagal dibaca, coba frame berikutnya.
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

export async function renderRiwayat(container) {
  const [{ summary }, { sessions }] = await Promise.all([api('/attendance/me/summary'), api('/sessions')]);
  const detailMap = new Map(sessions.map((session) => [session.id, session]));

  container.innerHTML = `
    <div class="page-head"><div><h2>Riwayat Absen</h2><p class="muted">Hadir: ${summary.hadir} • Izin: ${summary.izin} • Sakit: ${summary.sakit} • Alfa: ${summary.alfa} • <strong>${summary.percentage}%</strong></p></div></div>
    <div class="card">
      <div class="table-wrap"><table>
        <thead><tr><th>Sesi</th><th>Tanggal</th><th>Status</th><th>Keterangan / Bukti</th><th>Aksi</th></tr></thead>
        <tbody>${sessions
          .map((session) => {
            const row = session.attendance?.[0];
            const status = row?.status || '-';
            const canExcuse = session.status === 'open' && !row?.declined_at && !['hadir'].includes(status);
            return `<tr>
              <td><strong>${escapeHtml(session.title)}</strong><br><small>${session.status === 'closed' ? 'Selesai' : 'Berlangsung'}</small></td>
              <td>${formatDate(session.session_date)} ${formatTime(session.start_time)}</td>
              <td>${statusBadge(status)}${row?.declined_at ? '<br><small class="error-text">Ditolak admin</small>' : ''}</td>
              <td>${row?.note ? escapeHtml(row.note) : '-'}${
                row?.proof_path
                  ? `<br><a class="link" target="_blank" rel="noopener" href="/api/proofs/files/excuse/${row.id}">Lihat foto bukti</a>`
                  : ''
              }</td>
              <td>${canExcuse ? `<button class="btn btn-sm" data-excuse="${session.id}">Ajukan Izin/Sakit</button>` : '-'}</td>
            </tr>`;
          })
          .join('')}</tbody>
      </table></div>
    </div>
    <div id="excuse-box"></div>`;

  container.querySelectorAll('[data-excuse]').forEach((button) => {
    button.addEventListener('click', () => {
      const session = detailMap.get(Number(button.dataset.excuse));
      const box = container.querySelector('#excuse-box');
      box.innerHTML = `
        <div class="card narrow">
          <h3>Keterangan tidak hadir</h3>
          <p class="muted">${escapeHtml(session.title)} • ${formatDate(session.session_date)}</p>
          <form id="excuse-form">
            <label for="excuse-status">Jenis keterangan</label>
            <select id="excuse-status" name="status"><option value="izin">Izin</option><option value="sakit">Sakit</option></select>
            <label for="excuse-note">Alasan</label>
            <textarea id="excuse-note" name="note" rows="3" maxlength="500" placeholder="Contoh: demam, acara keluarga"></textarea>
            <label for="excuse-proof">Foto bukti (opsional, maks. 3 MB)</label>
            <input id="excuse-proof" name="proof" type="file" accept="image/*" />
            <div class="btn-row"><button class="btn btn-primary btn-sm" type="submit">Kirim Keterangan</button>
              <button class="btn btn-ghost btn-sm" type="button" id="cancel-excuse">Batal</button></div>
          </form>
        </div>`;
      box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

      box.querySelector('#cancel-excuse').addEventListener('click', () => (box.innerHTML = ''));
      box.querySelector('#excuse-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const formData = new FormData(event.target);
        try {
          const data = await api(`/sessions/${session.id}/excuse`, {
            method: 'POST',
            body: formData,
            form: true,
          });
          showToast(data.message);
          renderRiwayat(container);
        } catch (error) {
          showToast(error.message, 'error');
        }
      });
    });
  });
}

export async function renderGaleri(container) {
  const { sessions } = await api('/sessions');
  const details = await Promise.all(sessions.map((session) => api(`/sessions/${session.id}`)));
  const withPhotos = details.filter((item) => item.session.proofs.length > 0);

  container.innerHTML = `
    <div class="page-head"><div><h2>Foto Bukti Latihan</h2><p class="muted">Foto yang diunggah admin untuk sesi yang Anda ikuti.</p></div></div>
    ${
      withPhotos.length === 0
        ? `<div class="card">${emptyState('Belum ada foto bukti latihan yang dapat Anda lihat.')}</div>`
        : withPhotos
            .map(
              ({ session }) => `
              <div class="card">
                <div class="card-head"><h3>${escapeHtml(session.title)}</h3><span class="muted">${formatDate(session.session_date)}</span></div>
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
