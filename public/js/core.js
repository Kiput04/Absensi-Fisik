/** Pembantu umum untuk semua tampilan aplikasi. */

export async function api(path, options = {}) {
  const { method = 'GET', body, form = false, headers = {} } = options;
  const init = { method, credentials: 'same-origin', headers: { ...headers } };

  if (body !== undefined) {
    if (form) {
      init.body = body;
    } else {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
  }

  const response = await fetch(`/api${path}`, init);
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('json') ? await response.json() : { message: await response.text() };

  if (!response.ok) {
    if (
      response.status === 401 &&
      !['/auth/login', '/auth/signup', '/auth/me', '/auth/refresh'].includes(path)
    ) {
      window.dispatchEvent(new CustomEvent('absensi:unauthorized'));
    }
    const error = new Error(data.message || 'Permintaan gagal. Silakan coba lagi.');
    error.status = response.status;
    throw error;
  }
  return data;
}

/** Label peran yang ditampilkan ke pengguna (superadmin tidak disebut "admin"). */
export function roleLabel(user) {
  if (user?.is_superadmin) return 'Superadmin';
  return { admin: 'Admin', anggota: 'Anggota', pembina: 'Pembina' }[user?.role] || user?.role || '-';
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function formatDate(value) {
  if (!value) return '-';
  const raw = String(value);
  const date = new Date(`${raw.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return escapeHtml(raw);
  return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatTime(value) {
  if (!value) return '';
  return escapeHtml(String(value).slice(0, 5));
}

export function formatDateTime(value) {
  if (!value) return '-';
  const raw = String(value);
  const date = new Date(raw.replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return escapeHtml(raw);
  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const STATUS_LABEL = { hadir: 'Hadir', izin: 'Izin', sakit: 'Sakit', alfa: 'Alfa', '-': 'Belum absen' };

export function statusBadge(status) {
  const key = status || '-';
  const className = key === '-' ? 'none' : key;
  return `<span class="badge badge-${escapeHtml(className)}">${escapeHtml(STATUS_LABEL[key] || key)}</span>`;
}

export function formatFileSize(bytes) {
  const size = Number(bytes) || 0;
  if (size >= 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(size / 1024)} KB`;
}

export function showToast(message, type = 'success') {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.className = `toast ${type}`;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add('hidden'), 3500);
}

export function emptyState(message) {
  return `<div class="empty">${escapeHtml(message)}</div>`;
}

let _html2pdfPromise;
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = [...document.scripts].find((s) => s.src === src || s.dataset.src === src);
    if (existing && existing.dataset.loaded === '1') return resolve();
    const script = existing || document.createElement('script');
    if (!existing) {
      script.src = src;
      script.async = true;
      script.dataset.src = src;
      document.head.appendChild(script);
    }
    script.addEventListener('load', () => { script.dataset.loaded = '1'; resolve(); }, { once: true });
    script.addEventListener('error', () => reject(new Error(`Gagal memuat modul PDF (${src}).`)), { once: true });
  });
}

async function loadHtml2Pdf() {
  if (window.html2pdf) return window.html2pdf;
  if (_html2pdfPromise) return _html2pdfPromise;
  _html2pdfPromise = (async () => {
    const sources = ['/vendor/html2pdf.bundle.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js'];
    let lastErr;
    for (const src of sources) {
      try {
        await loadScript(src);
        if (window.html2pdf) return window.html2pdf;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Gagal memuat modul PDF.');
  })();
  try {
    return await _html2pdfPromise;
  } catch (err) {
    _html2pdfPromise = null; // allow retry
    throw err;
  }
}

/**
 * Download an element as a PDF file (HP + laptop/PC).
 * - Mobile: Web Share API (save/share sheet) when available.
 * - Desktop/others: direct file download.
 */
export async function downloadElementPdf(element, filename, opts = {}) {
  const name = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  const orientation = opts.orientation || 'portrait';
  const margin = opts.margin ?? 8;
  const html2pdf = await loadHtml2Pdf();

  // Clone into a clean container at (0,0) behind the page so html2canvas never crops
  // the left half (negative offscreen coordinates shift the capture origin).
  const wrap = document.createElement('div');
  wrap.style.position = 'fixed';
  wrap.style.left = '0';
  wrap.style.top = '0';
  // Wide enough so wide tables (evaluasi) are not cropped; html2pdf scales to PDF page width.
  wrap.style.width = orientation === 'landscape' ? '1400px' : '900px';
  wrap.style.background = '#fff';
  wrap.style.padding = '10px';
  wrap.style.boxSizing = 'border-box';
  wrap.style.zIndex = '-9999';
  wrap.style.pointerEvents = 'none';
  const clone = element.cloneNode(true);
  clone.querySelectorAll('.no-print').forEach((n) => n.remove());
  clone.style.width = '100%';
  clone.style.maxWidth = '100%';
  clone.style.boxSizing = 'border-box';
  clone.style.overflow = 'visible';
  clone.querySelectorAll('.table-wrap').forEach((n) => { n.style.overflow = 'visible'; n.style.width = '100%'; n.style.maxWidth = '100%'; });
  // Compact eval table so all columns fit when scaled to A4 landscape
  clone.querySelectorAll('.eval-table').forEach((t) => {
    t.style.fontSize = '9px';
    t.style.width = '100%';
    t.style.maxWidth = '100%';
    t.style.tableLayout = 'auto';
    t.style.borderCollapse = 'collapse';
    t.querySelectorAll('th,td').forEach((cell) => {
      cell.style.padding = '3px 4px';
      cell.style.lineHeight = '1.2';
      cell.style.whiteSpace = 'nowrap';
      cell.style.verticalAlign = 'middle';
      cell.style.boxSizing = 'border-box';
    });
    // allow name and category to wrap
    t.querySelectorAll('td:nth-child(2), th:nth-child(2)').forEach((cell) => {
      cell.style.whiteSpace = 'normal';
      cell.style.minWidth = '110px';
    });
    // keep final column readable
    t.querySelectorAll('td:last-child, th:last-child').forEach((cell) => {
      cell.style.whiteSpace = 'normal';
      cell.style.minWidth = '72px';
    });
    t.querySelectorAll('.badge').forEach((b) => {
      b.style.fontSize = '8px';
      b.style.padding = '1px 4px';
      b.style.whiteSpace = 'nowrap';
      b.style.display = 'inline-block';
    });
  });
  wrap.appendChild(clone);
  document.body.appendChild(wrap);

  // Let layout settle before capture
  await new Promise((r) => setTimeout(r, 100));

  const captureWidth = Math.ceil(Math.max(wrap.offsetWidth, clone.scrollWidth, clone.offsetWidth, 100));
  const captureHeight = Math.ceil(Math.max(wrap.scrollHeight, clone.scrollHeight, clone.offsetHeight, 100));
  // Batasi ukuran canvas agar laporan panjang (banyak anak/sesi) tidak gagal di HP.
  let scale = 2;
  scale = Math.min(scale, 16000 / Math.max(captureWidth, 1), 16000 / Math.max(captureHeight, 1));
  scale = Math.min(scale, Math.sqrt(14000000 / Math.max(captureWidth * captureHeight, 1)));
  scale = Math.max(0.5, Number(scale.toFixed(2)));
  const opt = {
    margin,
    filename: name,
    image: { type: 'jpeg', quality: 0.95 },
    html2canvas: {
      scale,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      x: 0,
      y: 0,
      scrollX: 0,
      scrollY: 0,
      windowWidth: captureWidth,
      windowHeight: captureHeight,
      width: captureWidth,
      height: captureHeight,
    },
    jsPDF: { unit: 'mm', format: 'a4', orientation },
    pagebreak: { mode: ['css', 'legacy'] },
  };

  try {
    const worker = html2pdf().set(opt).from(clone).toPdf();
    const pdf = await worker.get('pdf');
    const blob = pdf.output('blob');
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    // Mobile: native share/save sheet (best for HP, avoids "open new tab only")
    if (isMobile && typeof File === 'function' && navigator.share && navigator.canShare) {
      try {
        const file = new File([blob], name, { type: 'application/pdf' });
        if (navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title: name });
            return true;
          } catch (err) {
            if (err && err.name === 'AbortError') return false; // user cancelled
            // share gagal -> lanjut download langsung
          }
        }
      } catch {
        // File/canShare tidak didukung -> lanjut download langsung
      }
    }

    // Direct file download (laptop/PC and Android browsers)
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return true;
  } finally {
    wrap.remove();
  }
}
