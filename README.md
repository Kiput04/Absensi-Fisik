# Absensi Latihan Fisik

Aplikasi web absensi latihan fisik untuk tiga peran:

| Peran | Fitur utama |
| --- | --- |
| **Admin** | Membuat sesi & QR unik per sesi, memperbarui QR, melihat kehadiran (nama + waktu), absen manual, menolak absen, menandai alfa, mengunggah foto bukti latihan (maks. 500 KB/foto), menutup sesi, mengelola akun anggota/pembina. |
| **Anggota (siswa)** | Absen via QR (atau token manual), mengajukan izin/sakit disertai foto bukti, melihat status & persentase kehadiran, melihat foto latihan. |
| **Pembina (orang tua)** | Melihat status keberangkatan anak, alasan & foto ketidakhadiran, rekap kehadiran, dan foto bukti latihan. |

## Menjalankan aplikasi

Butuh **Node.js 22.5+** (memakai modul `node:sqlite` bawaan).

```bash
npm install
npm start
```

Buka <http://localhost:3000>.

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
6. Setelah latihan, admin mengunggah minimal satu foto bukti pada panel sesi, lalu menekan **Tutup Sesi**.
7. Pembina melihat status, alasan/foto, serta galeri foto latihan. Anggota juga melihat galeri untuk sesi yang dihadirinya.

## Aturan penting

- QR **berubah setiap sesi** dan dapat diperbarui kapan saja melalui tombol **Perbarui QR** (QR lama langsung tidak berlaku).
- Foto dibatasi **maksimal 500 KB per file**, format gambar, maksimal 10 foto per pengiriman.
- Sesi hanya bisa ditutup setelah minimal 1 foto bukti latihan diunggah.
- Persentase kehadiran dihitung dari `hadir ÷ sesi selesai × 100`. Sesi selesai tanpa catatan absen dihitung sebagai **alfa**.
- Status **alfa** hanya dapat ditentukan admin (atau otomatis bila tidak ada absen).
- Semua berkas tersimpan di folder `uploads/`, database di `data/absensi.db`.

## Konfigurasi (opsional)

Variabel lingkungan yang bisa diatur sebelum `npm start`:

| Variabel | Keterangan | Default |
| --- | --- | --- |
| `PORT` | Port server | `3000` |
| `PUBLIC_ORIGIN` | Alamat yang ditulis ke dalam QR, mis. `http://192.168.1.10:3000` | mengikuti alamat yang dipakai admin membuka website |
| `SESSION_SECRET` | Kunci penandatanganan cookie sesi | dibuat otomatis di `data/secret.key` |

Agar QR bisa dipindai ponsel anggota, buka website dari komputer admin memakai **alamat IP LAN** (bukan `localhost`), atau set `PUBLIC_ORIGIN` ke alamat IP/server yang dapat diakses anggota. Contoh:

```bash
$env:PUBLIC_ORIGIN="http://192.168.1.10:3000"; npm start
```

Saat di-deploy dengan HTTPS, ubah opsi `secure` pada `cookieOptions` di `src/routes/auth.js` menjadi `true` agar cookie hanya dikirim melalui koneksi aman. Fitur pemindaian kamera langsung (`BarcodeDetector`) hanya tersedia di browser tertentu dan membutuhkan HTTPS/localhost; jika tidak tersedia, pengguna bisa memindai QR dengan kamera ponsel biasa atau menempel token manual.

## Struktur proyek

```text
server.js
src/
  config.js        konfigurasi path, batas ukuran foto, kunci sesi
  db.js            skema SQLite & akun admin awal
  security.js      hash password (scrypt) dan cookie bertanda tangan
  middleware.js    autentikasi, peran, upload foto, penanganan error
  helpers.js       hak akses & perhitungan rekap
  routes/          endpoint auth, users, sessions, attendance, proofs
public/
  index.html       aplikasi utama (login + dashboard per peran)
  absen.html       halaman tujuan QR
  js/              logika tampilan per peran
  styles.css
data/              database & kunci rahasia (dibuat otomatis)
uploads/           foto bukti (dibuat otomatis)
```
