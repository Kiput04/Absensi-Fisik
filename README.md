# Absensi Latihan Fisik

Aplikasi web absensi latihan fisik untuk empat peran:

| Peran | Fitur utama |
| --- | --- |
| **Superadmin** | Semua hak admin, ditambah membuat/admin superadmin lain serta menghapus atau mengubah akun admin/superadmin. Admin tidak dapat menghapus atau mengubah superadmin. |
| **Admin** | Membuat sesi & QR unik per sesi, memperbarui QR, melihat kehadiran (nama + waktu), absen manual, menolak absen, menandai alfa, menutup sesi, mengelola akun anggota/pembina. |
| **Anggota (siswa)** | Absen via QR (atau token manual), mengajukan izin/sakit disertai alasan, melihat status & persentase kehadiran. |
| **Pembina (orang tua)** | Melihat status keberangkatan anak, alasan ketidakhadiran, dan rekap kehadiran. |

## Menjalankan aplikasi

Butuh **Node.js 22.5+** (memakai modul `node:sqlite` bawaan).

```bash
npm install
npm start
```

Buka <http://localhost:3000> di komputer yang menjalankan server.

Di Windows, file `start-app.bat` juga bisa diklik dua kali untuk menyalakan server tanpa mengetik perintah.

Akun admin awal:

- username: `admin`
- password: `admin123`

> Segera ubah password admin melalui menu **Pengaturan** setelah login pertama.

Akun superadmin (hak penuh admin + mengelola admin):

- username: `superadmin`
- password: `SuperAdmin2026!`

> Superadmin dibuat dengan peran `admin` dan penanda `is_superadmin = 1`, sehingga memakai menu dan API yang sama seperti admin. Simpan kredensial ini baik-baik dan ubah passwordnya setelah login pertama. Minimal satu superadmin aktif harus selalu ada.

Untuk development dengan auto-restart: `npm run dev`.

## Alur singkat

1. Admin masuk → **Anggota & Pembina** → tambah akun pembina, lalu anggota dengan pembina yang sesuai.
2. Admin → **Sesi Latihan** → buat sesi. Sistem otomatis membuat QR unik untuk sesi itu.
3. Anggota memindai QR (halaman `absen.html`) lalu menekan **Saya Hadir**, atau admin mencatat secara manual lewat panel sesi.
4. Anggota yang tidak hadir mengajukan **Izin/Sakit** lewat menu **Riwayat Absen** dengan mengisi alasan.
5. Admin memeriksa daftar kehadiran: tombol **Simpan** untuk mengubah status, **Tolak** untuk membatalkan absen.
6. Setelah latihan, admin menekan **Tutup Sesi** untuk mengunci rekap kehadiran.
7. Pembina melihat status dan alasan ketidakhadiran anak lewat menu **Absen Anak** / **Rekap Bulanan**.

## Aturan penting

- Login berlaku **30 hari** dan otomatis diperpanjang saat dipakai. Tombol **Keluar** hanya mencabut perangkat/tab yang bersangkutan, jadi tab lain tidak ikut logout. Ada cookie cadangan 90 hari: bila refresh halaman membuat sesi habis, aplikasi memulihkannya sendiri tanpa perlu login ulang (kecuali password diubah).
- QR **berubah setiap sesi** dan dapat diperbarui kapan saja melalui tombol **Perbarui QR** (QR lama langsung tidak berlaku).
- Absensi latihan cukup memakai **QR code**; tidak ada unggah foto bukti latihan maupun foto izin/sakit.
- Sesi dapat dihapus lewat tombol **Hapus** di daftar sesi; seluruh absen pada sesi itu ikut terhapus.
- Persentase kehadiran dihitung dari `hadir ÷ sesi selesai × 100`. Sesi selesai tanpa catatan absen dihitung sebagai **alfa**.
- Status **alfa** hanya dapat ditentukan admin (atau otomatis bila tidak ada absen).
- Admin dapat menghapus akun anggota/pembina lewat menu **Ubah → Hapus Akun**. Akun sendiri tidak dapat dihapus. Hanya superadmin yang dapat menghapus/mengubah admin atau superadmin lain; data absen akun yang dihapus ikut dibersihkan. Admin aktif terakhir dan superadmin aktif terakhir tidak dapat dihapus atau dinonaktifkan.
- Database tersimpan di `data/absensi.db` (SQLite lokal) atau Postgres/Neon bila `DATABASE_URL` diisi.

## Konfigurasi (opsional)

Variabel lingkungan yang bisa diatur sebelum `npm start`:

| Variabel | Keterangan | Default |
| --- | --- | --- |
| `PORT` | Port server (local) | `3000` |
| `PUBLIC_ORIGIN` | Alamat yang ditulis ke dalam QR, mis. `https://absensi-xyz.vercel.app` (wajib jika memakai domain/proxy) | otomatis memakai IP LAN komputer saat admin membuka lewat `localhost`, atau host HTTPS request saat di Vercel |
| `SESSION_SECRET` | Kunci penandatanganan cookie sesi. **Disarankan diisi di Vercel** agar login tidak ter-logout saat function restart. | dibuat otomatis di `data/secret.key` |
| `NEON_AUTH_BASE_URL` | Base URL Neon Auth (Managed Better Auth). Diisi otomatis oleh `neon deploy`; dipakai untuk daftar & login email. | kosong → fitur daftar email nonaktif |
| `NEON_AUTH_ORIGIN` | Origin yang dikirim ke Neon Auth dan dipakai sebagai `callbackURL`. Harus terdaftar sebagai *trusted domain*. | host request (atau `PUBLIC_ORIGIN`) |
| `ARCJET_KEY` | Opsional. Aktifkan Shield + bot detection Arcjet bila sudah punya `ajkey_...`. | kosong → local shield |
| `ALLOWED_ORIGINS` | Daftar origin web yang boleh memanggil API (dipisah koma). Native app tanpa header `Origin` tetap diperbolehkan. | `PUBLIC_ORIGIN` |
| `FORCE_HTTPS` | Paksa HTTPS di luar Vercel (mis. di belakang reverse proxy sendiri). | `false` |
| `DATABASE_URL` / `POSTGRES_URL` | Connection string Postgres (Vercel Postgres / Neon). **Isi ini di Vercel untuk data permanen.** | kosong → pakai SQLite lokal / `/tmp` saat di Vercel |
| `ABSENSI_DATA_DIR` | Folder database SQLite (opsional, hanya saat tanpa `DATABASE_URL`) | `data/` di local, `/tmp/absensi-fisik/data` di Vercel |

### Agar QR bisa dipindai ponsel

- Komputer dan ponsel harus terhubung ke **Wi-Fi yang sama**.
- Jika admin membuka website lewat `http://localhost:3000`, QR otomatis memakai alamat IP LAN komputer (mis. `http://192.168.110.166:3000`). Alamat ini ditampilkan di panel QR.
- Alternatif: buka website dari komputer admin langsung lewat alamat IP LAN, atau tentukan sendiri:

```bash
$env:PUBLIC_ORIGIN="http://192.168.1.10:3000"; npm start
```

- Jika Windows Firewall menolak, izinkan **Node.js** / port `3000` untuk jaringan privat.

### Pemindaian QR

- Tombol **Pindai Kamera** di menu **Absen QR** bekerja di Chrome/Android (`BarcodeDetector`) dan browser lain memakai pembaca QR cadangan (`jsQR`). Kamera langsung memerlukan HTTPS atau `localhost`.
- Cara paling mudah di ponsel: buka kamera bawaan, pindai QR dari layar admin → halaman absen terbuka otomatis → login sebagai anggota → tekan **Saya Hadir**.
- Jika kamera tidak tersedia, ketik token QR secara manual di menu **Absen QR** (token juga terlihat di panel admin), lalu tekan **Cek QR**.

Saat di-deploy dengan HTTPS, cookie otomatis memakai `secure: true` bila `PUBLIC_ORIGIN` diawali `https:` atau `NODE_ENV=production`.

### Pendaftaran akun

Pendaftaran mandiri dimatikan. Akun anggota/pembina/admin dibuat oleh **admin** atau **superadmin** lewat menu **Anggota & Pembina**. Endpoint lama `POST /api/auth/signup` dan `POST /api/auth/mobile/signup` sekarang mengembalikan `403`.

Catatan integrasi: project masih menyimpan konfigurasi Neon Auth untuk verifikasi email+password akun yang terhubung `neon_user_id` (jika ada). Menambah trusted domain tetap berguna untuk integrasi OAuth/Neon Auth lain:

```powershell
neon neon-auth domain add https://<domain-atau-project>.vercel.app
```

## Keamanan

- **Local Shield** (`src/local-shield.js`): deteksi pola SQLi/XSS/path traversal, bot otomatis, dan rate limit 300 req/menit per IP (20 untuk auth). Berjalan tanpa akun atau API key eksternal, jadi aplikasi tetap aman walau Arcjet belum aktif.
- **Arcjet opsional**: cukup isi `ARCJET_KEY` (`ajkey_...`) — Shield, bot detection, dan rate limit cloud langsung aktif tanpa ubah kode. Bila key tidak ada atau layanan Arcjet error, aplikasi otomatis memakai local shield (*fail-open*). Key bisa dibuat dengan `arcjet sites create` lalu `arcjet sites get-key`.

Status proteksi saat ini bisa dilihat di `GET /api/health`: `arcjet+local-shield` berarti Arcjet aktif, `local-shield` berarti hanya proteksi lokal.
- **Helmet + CSP**: HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, dan Content-Security-Policy yang hanya mengizinkan aset same-origin (plus `data:`/`blob:` untuk QR & kamera).
- **HTTPS wajib** di Vercel. API mobile akan menolak request HTTP dengan 403.
- **CORS ketat**: origin yang diizinkan adalah host request sendiri + daftar `ALLOWED_ORIGINS`/`PUBLIC_ORIGIN`. Request native tanpa `Origin` diperbolehkan.
- Token disimpan **ter-hash** (SHA-256) di database; tidak ada token mentah yang tersimpan.

## API untuk aplikasi native iOS/Android

Gunakan Bearer token, bukan cookie. Semua endpoint `/api/*` menerima header `Authorization: Bearer <access_token>`.

| Endpoint | Fungsi |
| --- | --- |
| `POST /api/auth/mobile/signup` | Dinonaktifkan (`403`). Akun dibuat oleh admin/superadmin. |
| `POST /api/auth/mobile/login` | Body `{ username, password }`, header `X-Device-Id`. Email + password akun Neon Auth juga diterima. Mengembalikan `access_token`, `refresh_token`, `expires_in`, `device_id`, `user`. |
| `POST /api/auth/mobile/refresh` | Body `{ refresh_token }`, header `X-Device-Id`. Memutar token; device beda mencabut semua sesi mobile. |
| `POST /api/auth/mobile/logout` | Mencabut token perangkat yang sedang dipakai. |
| `GET /api/auth/me` | Profil user dari token. |

Contoh:

```bash
curl -X POST https://<domain>/api/auth/mobile/login \
  -H 'Content-Type: application/json' \
  -H 'X-Device-Id: 3F7B2A91-...' \
  -d '{"username":"anggota1","password":"rahasia123"}'
```

Panduan untuk aplikasi iOS/Android:

- **iOS**: simpan token di **Keychain** (`kSecClassGenericPassword`), bukan `UserDefaults`. Aktifkan *App Transport Security* (default di iOS).
- **Android**: simpan token di **Android Keystore** melalui `EncryptedSharedPreferences` atau `security-crypto`; jangan di `SharedPreferences` biasa.
- Hasilkan `device_id` UUID sekali saat install dan simpan di secure storage. Kirim pada login & refresh.
- `access_token` berlaku 15 menit, `refresh_token` 90 hari. Simpan keduanya terpisah dan hapus saat logout.
- Gunakan **certificate pinning** (iOS: `TrustKit`/`Alamofire` ServerTrustManager; Android: OkHttp `CertificatePinner`) untuk domain produksi. Simpan pin cadangan agar update sertifikat tidak memutus aplikasi.
- Jangan log token, password, atau isi `X-Device-Id` di analytics/crash reporter.
- Kirim refresh token hanya ke `/api/auth/mobile/refresh`, dan hapus token lama segera setelah berhasil diputar.

## Deploy ke Vercel dengan Postgres

1. Buat database di **Vercel Postgres** atau **Neon**, lalu salin connection string-nya.
2. Impor repository GitHub ke Vercel. Biarkan **Root Directory** pada folder proyek (yang berisi `package.json`), dan **Framework Preset** = *Other*. Tidak perlu build command khusus.
3. Tambahkan environment variable di Project Settings → Environment Variables:
   - `DATABASE_URL` = connection string Postgres (Vercel Postgres juga menyediakan `POSTGRES_URL`; keduanya didukung).
   - `SESSION_SECRET` = string acak minimal 32 karakter. Tanpa ini, kunci dibuat ulang setiap kali function restart sehingga user bisa ter-logout.
   - `NEON_AUTH_BASE_URL` = dari `neon deploy`, supaya daftar email aktif. Tambahkan `NEON_AUTH_ORIGIN=https://<project>.vercel.app` bila perlu mengunci origin.
   - `PUBLIC_ORIGIN` / `ALLOWED_ORIGINS` = opsional; kosongkan untuk memakai host request secara otomatis.
4. Deploy. Entry point serverless ada di `api/index.js`, dan `vercel.json` meneruskan semua path ke Express. Skema tabel dibuat otomatis saat pertama kali dijalankan.

Database kini permanen dan shared antar instance. Tanpa `DATABASE_URL`, aplikasi masih bisa dipakai untuk uji coba memakai SQLite di `/tmp`, tetapi datanya bisa hilang saat function restart.

### Migrasi data lokal ke Postgres

Jalankan dari komputer yang punya `data/absensi.db`:

```powershell
$env:DATABASE_URL="postgres://..."
node scripts/migrate-to-postgres.mjs
```

Skrip ini menyalin users, sesi, dan absensi. Secara default ia berhenti bila database tujuan sudah berisi data; set `$env:MIGRATE_FORCE="1"` untuk menimpa. Setelah migrasi, **tetap pakai nilai `SESSION_SECRET` yang sama** seperti di Vercel agar cookie pengguna yang sudah login tidak ter-logout.

Catatan lain:

- Node.js deployment disarankan 24.x (default Vercel saat ini). Tanpa `DATABASE_URL`, modul `node:sqlite` tetap dibutuhkan (minimal 22.5).

## Struktur proyek

```text
.env.example       contoh konfigurasi lingkungan
server.js          entry point lokal (npm start / npm run dev)
api/index.js       entry point Vercel Functions
vercel.json        rewrite semua request ke Express + sertakan folder public/
src/
  app.js           Express + Helmet, CORS, HTTPS enforcement
  local-shield.js  WAF, bot detection & rate limit lokal
  neon-auth.js     jembatan signup/login email ke Neon Auth
  mobile-auth.js   token Bearer untuk iOS/Android + device binding
  config.js        konfigurasi path & kunci sesi
  db.js            adapter Postgres/SQLite, skema & akun admin awal
  security.js      hash password (scrypt) dan cookie bertanda tangan
  middleware.js    autentikasi, peran, penanganan error
  helpers.js       hak akses & perhitungan rekap
  routes/          endpoint auth, users, sessions, attendance, evaluations
scripts/
  migrate-to-postgres.mjs  migrasi data lokal ke Postgres
public/
  index.html       aplikasi utama (login + dashboard per peran)
  absen.html       halaman tujuan QR
  js/              logika tampilan per peran
  styles.css
data/              database & kunci rahasia (dibuat otomatis)
```
