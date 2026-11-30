# Absensi Latihan Fisik

Aplikasi web absensi latihan fisik untuk tiga peran:

| Peran | Fitur utama |
| --- | --- |
| **Admin** | Membuat sesi & QR unik per sesi, memperbarui QR, melihat kehadiran (nama + waktu), absen manual, menolak absen, menandai alfa, mengunggah foto bukti latihan (maks. 3 MB/foto) dan memilih pembina tujuan foto, menutup sesi, mengelola akun anggota/pembina. |
| **Anggota (siswa)** | Absen via QR (atau token manual), mengajukan izin/sakit disertai foto bukti, melihat status & persentase kehadiran, melihat foto latihan. |
| **Pembina (orang tua)** | Melihat status keberangkatan anak, alasan & foto ketidakhadiran, rekap kehadiran, dan foto bukti latihan yang ditujukan kepadanya saja. |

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

Untuk development dengan auto-restart: `npm run dev`.

## Alur singkat

1. Admin masuk → **Anggota & Pembina** → tambah akun pembina, lalu anggota dengan pembina yang sesuai.
2. Admin → **Sesi Latihan** → buat sesi. Sistem otomatis membuat QR unik untuk sesi itu.
3. Anggota memindai QR (halaman `absen.html`) lalu menekan **Saya Hadir**, atau admin mencatat secara manual lewat panel sesi.
4. Anggota yang tidak hadir mengajukan **Izin/Sakit** lewat menu **Riwayat Absen** dan dapat melampirkan foto.
5. Admin memeriksa daftar kehadiran: tombol **Simpan** untuk mengubah status, **Tolak** untuk membatalkan absen.
6. Setelah latihan, admin mengunggah minimal satu foto bukti pada panel sesi, memilih **Untuk pembina** (mis. Baskoro atau Agus), lalu menekan **Tutup Sesi**. Tujuan foto lama dapat diubah lewat **Simpan tujuan** di panel foto.
7. Pembina melihat status, alasan/foto, serta galeri foto latihan yang hanya ditujukan kepadanya. Anggota juga melihat galeri untuk sesi yang dihadirinya.

## Aturan penting

- Login berlaku **30 hari** dan otomatis diperpanjang saat dipakai. Tombol **Keluar** hanya mencabut perangkat/tab yang bersangkutan, jadi tab lain tidak ikut logout. Ada cookie cadangan 90 hari: bila refresh halaman membuat sesi habis, aplikasi memulihkannya sendiri tanpa perlu login ulang (kecuali password diubah).
- QR **berubah setiap sesi** dan dapat diperbarui kapan saja melalui tombol **Perbarui QR** (QR lama langsung tidak berlaku).
- Foto dibatasi **maksimal 3 MB per file**, format gambar, maksimal 10 foto per pengiriman.
- Setiap foto latihan ditujukan langsung ke pembina tertentu (mis. satu foto untuk Baskoro, satu foto untuk Agus). Pembina hanya melihat fotonya sendiri; foto tanpa tujuan hanya tampil di admin. Tujuan bisa diubah kapan saja, termasuk setelah sesi ditutup.
- Sesi hanya bisa ditutup setelah minimal 1 foto bukti latihan diunggah. Sesi dapat dihapus lewat tombol **Hapus** di daftar sesi; absen, foto bukti, dan berkasnya ikut terhapus.
- Persentase kehadiran dihitung dari `hadir ÷ sesi selesai × 100`. Sesi selesai tanpa catatan absen dihitung sebagai **alfa**.
- Status **alfa** hanya dapat ditentukan admin (atau otomatis bila tidak ada absen).
- Admin dapat menghapus akun lewat menu **Ubah → Hapus Akun**. Akun sendiri dan admin aktif terakhir tidak dapat dihapus; data absen/foto akun yang dihapus ikut dibersihkan.
- Semua berkas tersimpan di folder `uploads/`, database di `data/absensi.db`.

## Konfigurasi (opsional)

Variabel lingkungan yang bisa diatur sebelum `npm start`:

| Variabel | Keterangan | Default |
| --- | --- | --- |
| `PORT` | Port server (local) | `3000` |
| `PUBLIC_ORIGIN` | Alamat yang ditulis ke dalam QR, mis. `https://absensi-xyz.vercel.app` (wajib jika memakai domain/proxy) | otomatis memakai IP LAN komputer saat admin membuka lewat `localhost`, atau host HTTPS request saat di Vercel |
| `SESSION_SECRET` | Kunci penandatanganan cookie sesi. **Disarankan diisi di Vercel** agar login tidak ter-logout saat function restart. | dibuat otomatis di `data/secret.key` |
| `DATABASE_URL` / `POSTGRES_URL` | Connection string Postgres (Vercel Postgres / Neon). **Isi ini di Vercel untuk data permanen.** | kosong → pakai SQLite lokal / `/tmp` saat di Vercel |
| `ABSENSI_DATA_DIR` | Folder database SQLite (opsional, hanya saat tanpa `DATABASE_URL`) | `data/` di local, `/tmp/absensi-fisik/data` di Vercel |
| `ABSENSI_UPLOAD_DIR` | Folder foto (opsional, hanya saat tanpa `DATABASE_URL`) | `uploads/` di local, `/tmp/absensi-fisik/uploads` di Vercel |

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

## Deploy ke Vercel dengan Postgres

1. Buat database di **Vercel Postgres** atau **Neon**, lalu salin connection string-nya.
2. Impor repository GitHub ke Vercel. Biarkan **Root Directory** pada folder proyek (yang berisi `package.json`), dan **Framework Preset** = *Other*. Tidak perlu build command khusus.
3. Tambahkan environment variable di Project Settings → Environment Variables:
   - `DATABASE_URL` = connection string Postgres (Vercel Postgres juga menyediakan `POSTGRES_URL`; keduanya didukung).
   - `PUBLIC_ORIGIN` = `https://<nama-project>.vercel.app` (atau domain custom kamu). Ini dipakai sebagai alamat di QR.
   - `SESSION_SECRET` = string acak minimal 32 karakter. Tanpa ini, kunci dibuat ulang setiap kali function restart sehingga user bisa ter-logout.
4. Deploy. Entry point serverless ada di `api/index.js`, dan `vercel.json` meneruskan semua path ke Express. Skema tabel dibuat otomatis saat pertama kali dijalankan.

Database dan foto (disimpan sebagai `BYTEA` di tabel `photos`) kini permanen dan shared antar instance. Tanpa `DATABASE_URL`, aplikasi masih bisa dipakai untuk uji coba memakai SQLite di `/tmp`, tetapi datanya bisa hilang saat function restart.

### Migrasi data lokal ke Postgres

Jalankan dari komputer yang punya `data/absensi.db` dan folder `uploads/`:

```powershell
$env:DATABASE_URL="postgres://..."
node scripts/migrate-to-postgres.mjs
```

Skrip ini menyalin users, sesi, absensi, foto bukti, dan file foto. Secara default ia berhenti bila database tujuan sudah berisi data; set `$env:MIGRATE_FORCE="1"` untuk menimpa. Setelah migrasi, hapus `SESSION_SECRET` lama atau tetap pakai nilai yang sama agar cookie pengguna tidak ter-logout.

Catatan lain:

- Vercel membatasi ukuran body request sekitar **4,5 MB**. Foto 3 MB masih muat kalau diunggah satu per satu; mengirim banyak foto sekaligus bisa ditolak Vercel sebelum sampai ke aplikasi. Untuk sementara, pilih satu foto per pengiriman.
- Node.js deployment disarankan 24.x (default Vercel saat ini). Tanpa `DATABASE_URL`, modul `node:sqlite` tetap dibutuhkan (minimal 22.5).

## Struktur proyek

```text
server.js          entry point lokal (npm start / npm run dev)
api/index.js       entry point Vercel Functions
vercel.json        rewrite semua request ke Express + sertakan folder public/
src/
  app.js           inisialisasi Express & rute API (dipakai lokal dan Vercel)
  config.js        konfigurasi path, batas ukuran foto, kunci sesi
  db.js            adapter Postgres/SQLite, skema & akun admin awal
  security.js      hash password (scrypt) dan cookie bertanda tangan
  middleware.js    autentikasi, peran, upload foto, penanganan error
  helpers.js       hak akses & perhitungan rekap
  routes/          endpoint auth, users, sessions, attendance, proofs
scripts/
  migrate-to-postgres.mjs  migrasi data lokal ke Postgres
public/
  index.html       aplikasi utama (login + dashboard per peran)
  absen.html       halaman tujuan QR
  js/              logika tampilan per peran
  styles.css
data/              database & kunci rahasia (dibuat otomatis)
uploads/           foto bukti (dibuat otomatis)
```
