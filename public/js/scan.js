import { api, escapeHtml, formatDate, formatTime, showToast, statusBadge } from './core.js';

const params = new URLSearchParams(window.location.search);
const sessionId = Number(params.get('session'));
const token = params.get('token') || '';

const loginBox = document.getElementById('scan-login');
const sessionBox = document.getElementById('scan-session');
const infoBox = document.getElementById('session-info');
const errorBox = document.getElementById('scan-error');

function showError(message) {
  errorBox.textContent = message;
  errorBox.classList.remove('hidden');
}

async function showSession() {
  const { session } = await api(`/sessions/${sessionId}`);
  const own = session.attendance?.[0];
  const status = own?.status || '-';

  loginBox.classList.add('hidden');
  sessionBox.classList.remove('hidden');
  errorBox.classList.add('hidden');
  infoBox.innerHTML = `
    <strong>${escapeHtml(session.title)}</strong>
    <p>${formatDate(session.session_date)} • ${formatTime(session.start_time) || '-'}</p>
    <p>Status Anda: ${statusBadge(status)}</p>
    ${own?.note ? `<p class="hint">${escapeHtml(own.note)}</p>` : ''}`;

  const button = document.getElementById('checkin-btn');
  button.disabled = session.status === 'closed' || Boolean(own?.declined_at) || status === 'hadir';
  button.textContent = status === 'hadir' ? '✓ Sudah Hadir' : '✓ Saya Hadir';
}

document.getElementById('login-btn').addEventListener('click', async () => {
  try {
    const data = await api('/auth/login', {
      method: 'POST',
      body: {
        username: document.getElementById('username').value.trim(),
        password: document.getElementById('password').value,
      },
    });
    if (data.user.role !== 'anggota') {
      showError('Silakan masuk menggunakan akun anggota (siswa).');
      return;
    }
    await showSession();
  } catch (error) {
    showError(error.message);
  }
});

document.getElementById('checkin-btn').addEventListener('click', async () => {
  try {
    const data = await api(`/sessions/${sessionId}/check-in`, {
      method: 'POST',
      body: { token },
    });
    showToast(data.message);
    await showSession();
  } catch (error) {
    showError(error.message);
  }
});

(async () => {
  if (!sessionId || !token) {
    showError('QR tidak lengkap. Minta QR terbaru dari admin.');
    return;
  }
  let user;
  try {
    ({ user } = await api('/auth/me'));
  } catch {
    // Belum login: biarkan form login tampil.
    return;
  }
  if (user.role !== 'anggota') {
    showError(`Akun ${user.role} tidak dapat melakukan absen. Gunakan akun anggota.`);
    return;
  }
  try {
    await showSession();
  } catch (error) {
    showError(error.message);
  }
})();
