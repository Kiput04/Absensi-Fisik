import { api, escapeHtml, roleLabel, showToast } from './core.js';
import * as adminView from './views/admin.js';
import * as anggotaView from './views/anggota.js';
import { cleanupCamera } from './views/anggota.js';
import * as pembinaView from './views/pembina.js';
import { renderSettings } from './views/settings.js';
import { renderEvaluations } from './views/evaluations.js';

const VIEWS = {
  admin: [
    { key: 'dashboard', label: 'Ringkasan', icon: '📊', render: adminView.renderDashboard },
    { key: 'sessions', label: 'Sesi Latihan', icon: '📅', render: adminView.renderSessions },
    { key: 'evaluations', label: 'Evaluasi', icon: '🏅', render: renderEvaluations },
    { key: 'users', label: 'Anggota & Pembina', icon: '👥', render: adminView.renderUsers },
    { key: 'settings', label: 'Pengaturan', icon: '⚙️', render: renderSettings },
  ],
  anggota: [
    { key: 'dashboard', label: 'Ringkasan', icon: '📊', render: anggotaView.renderDashboard },
    { key: 'absen', label: 'Absen QR', icon: '📷', render: anggotaView.renderAbsen },
    { key: 'riwayat', label: 'Riwayat Absen', icon: '📋', render: anggotaView.renderRiwayat },
    { key: 'evaluations', label: 'Evaluasi', icon: '🏅', render: renderEvaluations },
    { key: 'galeri', label: 'Foto Latihan', icon: '🖼️', render: anggotaView.renderGaleri },
    { key: 'settings', label: 'Pengaturan', icon: '⚙️', render: renderSettings },
  ],
  pembina: [
    { key: 'dashboard', label: 'Ringkasan', icon: '📊', render: pembinaView.renderDashboard },
    { key: 'anak', label: 'Absen Anak', icon: '👤', render: pembinaView.renderAnak },
    { key: 'rekap', label: 'Rekap Bulanan', icon: '🗓️', render: pembinaView.renderRekapBulanan },
    { key: 'evaluations', label: 'Evaluasi', icon: '🏅', render: renderEvaluations },
    { key: 'galeri', label: 'Foto Latihan', icon: '🖼️', render: pembinaView.renderGaleri },
    { key: 'settings', label: 'Pengaturan', icon: '⚙️', render: renderSettings },
  ],
};

const state = { user: null, currentKey: null };
const loginScreen = document.getElementById('login-screen');
const appScreen = document.getElementById('app-screen');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
const turnstileContainer = document.getElementById('turnstile-container');
const shareLocationInput = document.getElementById('share-location');
let turnstileWidgetId = null;
let turnstileToken = '';
let turnstileSiteKey = '';

function loadTurnstileScript() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (window.__turnstileScriptPromise) return window.__turnstileScriptPromise;
  window.__turnstileScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-turnstile="1"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(window.turnstile), { once: true });
      existing.addEventListener('error', () => reject(new Error('Gagal memuat verifikasi keamanan.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.dataset.turnstile = '1';
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => reject(new Error('Gagal memuat verifikasi keamanan.'));
    document.head.appendChild(script);
  });
  return window.__turnstileScriptPromise;
}

async function initTurnstile() {
  if (!turnstileContainer) return;
  try {
    const config = await api('/auth/login-config');
    turnstileSiteKey = config?.turnstileEnabled ? String(config.turnstileSiteKey || '').trim() : '';
    if (!turnstileSiteKey) {
      turnstileContainer.classList.add('hidden');
      turnstileContainer.innerHTML = '';
      return;
    }
    turnstileContainer.classList.remove('hidden');
    await loadTurnstileScript();
    if (!window.turnstile) throw new Error('Turnstile tidak tersedia.');
    if (turnstileWidgetId !== null) {
      window.turnstile.reset(turnstileWidgetId);
      return;
    }
    turnstileWidgetId = window.turnstile.render(turnstileContainer, {
      sitekey: turnstileSiteKey,
      theme: 'light',
      callback: (token) => { turnstileToken = token || ''; },
      'expired-callback': () => { turnstileToken = ''; },
      'error-callback': () => { turnstileToken = ''; },
    });
  } catch (err) {
    console.warn('Turnstile init gagal:', err);
    // Jika memang diwajibkan server (site key ada), tampilkan pesan agar user tahu harus muat ulang.
    if (turnstileSiteKey) {
      turnstileContainer.classList.remove('hidden');
      turnstileContainer.innerHTML = '<p class="error-text">Verifikasi keamanan gagal dimuat. Muat ulang halaman.</p>';
    } else {
      turnstileContainer.classList.add('hidden');
    }
  }
}

function resetTurnstile() {
  turnstileToken = '';
  if (window.turnstile && turnstileWidgetId !== null) {
    try { window.turnstile.reset(turnstileWidgetId); } catch {}
  }
}

function showApp(user, key) {
  state.user = user;
  state.currentKey = key || VIEWS[user.role][0].key;
  loginScreen.classList.add('hidden');
  appScreen.classList.remove('hidden');
  document.getElementById('user-name').textContent = user.full_name;
  document.getElementById('role-label').textContent = roleLabel(user);

  const nav = document.getElementById('nav');
  nav.innerHTML = VIEWS[user.role]
    .map(
      (item, index) => `
      <button class="nav-item ${index === 0 ? 'active' : ''}" data-view="${item.key}">
        <span class="nav-icon">${item.icon}</span><span>${escapeHtml(item.label)}</span>
      </button>`
    )
    .join('');

  navigate(state.currentKey);
}

function goToLogin() {
  cleanupCamera();
  navigationId++;
  state.user = null;
  state.currentKey = null;
  appScreen.classList.add('hidden');
  loginScreen.classList.remove('hidden');
  loginError.classList.add('hidden');
  loginForm.reset();
  resetTurnstile();
}

// Coba pulihkan sesi memakai cookie cadangan sebelum memutuskan logout.
let restoring = false;
async function restoreSession() {
  if (restoring) return false;
  restoring = true;
  try {
    const data = await api('/auth/refresh', { method: 'POST' });
    showApp(data.user, state.currentKey);
    return true;
  } catch {
    return false;
  } finally {
    restoring = false;
  }
}

window.addEventListener('absensi:unauthorized', async () => {
  if (!state.user || restoring) return;
  if (await restoreSession()) return;
  goToLogin();
});

// Pasang sekali saat modul dimuat agar tidak menumpuk setelah logout/login ulang.
document.getElementById('nav').addEventListener('click', (event) => {
  const button = event.target.closest('[data-view]');
  if (button && state.user) navigate(button.dataset.view);
});

let navigationId = 0;

function navigate(key) {
  const def = VIEWS[state.user.role].find((item) => item.key === key);
  if (!def) return;

  state.currentKey = key;
  const id = ++navigationId;
  document.querySelectorAll('.nav-item').forEach((button) => {
    button.classList.toggle('active', button.dataset.view === key);
  });

  cleanupCamera();
  const content = document.getElementById('content');
  // Root baru membuat render yang masih berjalan tidak bisa menimpa halaman baru.
  const root = document.createElement('div');
  root.className = 'view-root';
  root.innerHTML = `<div class="loading">${key === 'sessions' ? 'Menunggu sesi…' : 'Memuat data…'}</div>`;
  content.replaceChildren(root);

  Promise.resolve()
    .then(() => def.render(root, state.user))
    .catch((error) => {
      if (id !== navigationId || !root.isConnected || error.status === 401) return;
      root.innerHTML = `<div class="card"><h3>Halaman belum dapat dimuat</h3>
        <p class="muted">Silakan coba lagi.</p>
        <button class="btn btn-sm" type="button" data-retry>Coba lagi</button></div>`;
      root.querySelector('[data-retry]')?.addEventListener('click', () => navigate(key));
    });
}

async function getBrowserLocation() {
  if (!shareLocationInput?.checked) return { error: 'Anda wajib mencentang izin lokasi untuk masuk.' };
  if (!('geolocation' in navigator)) return { error: 'Browser tidak mendukung lokasi. Gunakan browser lain untuk masuk.' };
  try {
    const pos = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      });
    });
    const { latitude, longitude, accuracy } = pos.coords || {};
    if (typeof latitude !== 'number' || typeof longitude !== 'number') {
      return { error: 'Lokasi tidak terbaca. Izinkan akses lokasi lalu coba lagi.' };
    }
    return { value: { lat: latitude, lon: longitude, accuracy: typeof accuracy === 'number' ? accuracy : null } };
  } catch {
    return { error: 'Izin lokasi ditolak atau gagal dibaca. Aktifkan izin lokasi lalu coba lagi.' };
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginError.classList.add('hidden');
  const button = loginForm.querySelector('button[type="submit"]');
  if (!shareLocationInput?.checked) {
    loginError.textContent = 'Anda wajib mencentang izin lokasi untuk masuk.';
    loginError.classList.remove('hidden');
    return;
  }
  if (turnstileSiteKey && !turnstileToken) {
    loginError.textContent = 'Selesaikan verifikasi keamanan dulu.';
    loginError.classList.remove('hidden');
    return;
  }
  button.disabled = true;
  button.textContent = 'Memeriksa lokasi...';
  try {
    const loc = await getBrowserLocation();
    if (loc?.error) {
      loginError.textContent = loc.error;
      loginError.classList.remove('hidden');
      return;
    }
    button.textContent = 'Memeriksa...';
    const data = await api('/auth/login', {
      method: 'POST',
      body: {
        username: loginForm.username.value.trim(),
        password: loginForm.password.value,
        turnstileToken: turnstileToken || undefined,
        client_location: loc?.value,
      },
    });
    resetTurnstile();
    showApp(data.user);
  } catch (error) {
    loginError.textContent = error.message;
    loginError.classList.remove('hidden');
    resetTurnstile();
  } finally {
    button.disabled = false;
    button.textContent = 'Masuk';
  }
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await api('/auth/logout', { method: 'POST' }).catch(() => {});
  goToLogin();
});

initTurnstile();
api('/auth/me')
  .then((data) => showApp(data.user))
  .catch(async () => {
    if (await restoreSession()) return;
    goToLogin();
  });
