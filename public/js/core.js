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
