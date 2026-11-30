import { api, escapeHtml, showToast } from './core.js';
import * as adminView from './views/admin.js';
import * as anggotaView from './views/anggota.js';
import { cleanupCamera } from './views/anggota.js';
import * as pembinaView from './views/pembina.js';
import { renderSettings } from './views/settings.js';

const VIEWS = {
  admin: [
    { key: 'dashboard', label: 'Ringkasan', icon: '📊', render: adminView.renderDashboard },
    { key: 'sessions', label: 'Sesi Latihan', icon: '📅', render: adminView.renderSessions },
    { key: 'users', label: 'Anggota & Pembina', icon: '👥', render: adminView.renderUsers },
    { key: 'settings', label: 'Pengaturan', icon: '⚙️', render: renderSettings },
  ],
  anggota: [
    { key: 'dashboard', label: 'Ringkasan', icon: '📊', render: anggotaView.renderDashboard },
    { key: 'absen', label: 'Absen QR', icon: '📷', render: anggotaView.renderAbsen },
    { key: 'riwayat', label: 'Riwayat Absen', icon: '📋', render: anggotaView.renderRiwayat },
    { key: 'galeri', label: 'Foto Latihan', icon: '🖼️', render: anggotaView.renderGaleri },
    { key: 'settings', label: 'Pengaturan', icon: '⚙️', render: renderSettings },
  ],
  pembina: [
    { key: 'dashboard', label: 'Ringkasan', icon: '📊', render: pembinaView.renderDashboard },
    { key: 'anak', label: 'Absen Anak', icon: '🧒', render: pembinaView.renderAnak },
    { key: 'galeri', label: 'Foto Latihan', icon: '🖼️', render: pembinaView.renderGaleri },
    { key: 'settings', label: 'Pengaturan', icon: '⚙️', render: renderSettings },
  ],
};

const state = { user: null, currentKey: null };
const loginScreen = document.getElementById('login-screen');
const appScreen = document.getElementById('app-screen');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
const signupForm = document.getElementById('signup-form');
const signupError = document.getElementById('signup-error');

function showAuthForm(mode) {
  const signup = mode === 'signup';
  loginForm.classList.toggle('hidden', signup);
  signupForm.classList.toggle('hidden', !signup);
  loginError.classList.add('hidden');
  signupError.classList.add('hidden');
}

function showApp(user, key) {
  state.user = user;
  state.currentKey = key || VIEWS[user.role][0].key;
  loginScreen.classList.add('hidden');
  appScreen.classList.remove('hidden');
  document.getElementById('user-name').textContent = user.full_name;
  document.getElementById('role-label').textContent = user.is_superadmin
    ? 'Superadmin'
    : {
        admin: 'Admin',
        anggota: 'Anggota',
        pembina: 'Pembina',
      }[user.role];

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
  showAuthForm('login');
  loginForm.reset();
  signupForm.reset();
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

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginError.classList.add('hidden');
  const button = loginForm.querySelector('button[type="submit"]');
  button.disabled = true;
  button.textContent = 'Memeriksa…';
  try {
    const data = await api('/auth/login', {
      method: 'POST',
      body: {
        username: loginForm.username.value.trim(),
        password: loginForm.password.value,
      },
    });
    showApp(data.user);
  } catch (error) {
    loginError.textContent = error.message;
    loginError.classList.remove('hidden');
  } finally {
    button.disabled = false;
    button.textContent = 'Masuk';
  }
});

document.getElementById('show-signup').addEventListener('click', (event) => {
  event.preventDefault();
  showAuthForm('signup');
  signupForm.email.focus();
});

document.getElementById('show-login').addEventListener('click', (event) => {
  event.preventDefault();
  showAuthForm('login');
  loginForm.username.focus();
});

signupForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  signupError.classList.add('hidden');
  const button = signupForm.querySelector('button[type="submit"]');
  button.disabled = true;
  button.textContent = 'Mendaftar…';
  try {
    const data = await api('/auth/signup', {
      method: 'POST',
      body: {
        full_name: signupForm.full_name.value.trim(),
        email: signupForm.email.value.trim(),
        password: signupForm.password.value,
      },
    });
    showApp(data.user);
  } catch (error) {
    signupError.textContent = error.message;
    signupError.classList.remove('hidden');
  } finally {
    button.disabled = false;
    button.textContent = 'Daftar & Masuk';
  }
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await api('/auth/logout', { method: 'POST' }).catch(() => {});
  goToLogin();
});

api('/auth/me')
  .then((data) => showApp(data.user))
  .catch(async () => {
    if (await restoreSession()) return;
    goToLogin();
  });
