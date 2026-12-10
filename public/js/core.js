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
function loadHtml2Pdf() {
  if (window.html2pdf) return Promise.resolve(window.html2pdf);
  if (_html2pdfPromise) return _html2pdfPromise;
  _html2pdfPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
    script.async = true;
    script.onload = () => resolve(window.html2pdf);
    script.onerror = () => reject(new Error('Gagal memuat modul PDF.'));
    document.head.appendChild(script);
  });
  return _html2pdfPromise;
}

/**
 * Download an element as a PDF file (works on mobile/desktop without opening print tab).
 * @param {HTMLElement} element
 * @param {string} filename without/with .pdf
 * @param {{orientation?:'portrait'|'landscape', margin?:number}} opts
 */
export async function downloadElementPdf(element, filename, opts = {}) {
  const name = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  const orientation = opts.orientation || 'portrait';
  const margin = opts.margin ?? 8;
  const html2pdf = await loadHtml2Pdf();
  // Clone into a clean offscreen container so styles/layout are consistent
  const wrap = document.createElement('div');
  wrap.style.position = 'fixed';
  wrap.style.left = '-10000px';
  wrap.style.top = '0';
  wrap.style.width = orientation === 'landscape' ? '1120px' : '800px';
  wrap.style.background = '#fff';
  wrap.style.padding = '12px';
  wrap.style.zIndex = '-1';
  const clone = element.cloneNode(true);
  clone.querySelectorAll('.no-print').forEach((n) => n.remove());
  wrap.appendChild(clone);
  document.body.appendChild(wrap);
  try {
    await html2pdf().set({
      margin,
      filename: name,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false },
      jsPDF: { unit: 'mm', format: 'a4', orientation },
      pagebreak: { mode: ['avoid-all', 'css', 'legacy'] },
    }).from(clone).save();
  } finally {
    wrap.remove();
  }
}
