import { api, escapeHtml, roleLabel, showToast } from '../core.js';

export async function renderSettings(container, user) {
  container.innerHTML = `
    <div class="page-head">
      <div><h2>Pengaturan Akun</h2><p class="muted">Ubah password akun Anda.</p></div>
    </div>
    <div class="card narrow">
      <div class="info-row"><span>Username</span><strong>${escapeHtml(user.username)}</strong></div>
      <div class="info-row"><span>Nama</span><strong>${escapeHtml(user.full_name)}</strong></div>
      <div class="info-row"><span>Peran</span><strong>${escapeHtml(roleLabel(user))}</strong></div>
      <hr />
      <form id="password-form">
        <label for="current_password">Password lama</label>
        <input id="current_password" type="password" required />
        <label for="new_password">Password baru (minimal 6 karakter)</label>
        <input id="new_password" type="password" minlength="6" required />
        <p class="hint">Gunakan password yang mudah Anda ingat namun sulit ditebak orang lain.</p>
        <button class="btn btn-primary" type="submit">Simpan Password</button>
      </form>
    </div>`;

  container.querySelector('#password-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const data = await api('/auth/change-password', {
        method: 'POST',
        body: {
          current_password: event.target.current_password.value,
          new_password: event.target.new_password.value,
        },
      });
      showToast(data.message);
      event.target.reset();
      if (data.relogin) setTimeout(() => window.location.reload(), 600);
    } catch (error) {
      showToast(error.message, 'error');
    }
  });
}
