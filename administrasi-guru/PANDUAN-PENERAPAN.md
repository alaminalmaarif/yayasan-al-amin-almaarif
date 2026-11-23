# Panduan Penerapan Administrasi Guru

## Prinsip perubahan

Modul dibuat terpisah. Fitur lama tidak diganti atau dirombak. Perubahan pada file lama hanya:

- `app.html`: menambahkan satu pintu masuk/menu Administrasi Guru.
- `dashboard/index.html`: menambahkan satu kartu Administrasi Guru.
- `supabase/config.toml`: mendaftarkan dua Edge Function baru.

Semua halaman, CSS, JavaScript, tabel, dan Edge Function modul Administrasi Guru menggunakan nama baru dengan awalan `ag_` atau folder `administrasi-guru`.

## Sebelum penerapan

1. Cadangkan proyek dan database Supabase terlebih dahulu.
2. Uji di Netlify Deploy Preview atau situs uji terlebih dahulu. Jangan langsung menimpa situs produksi sebelum pengujian.
3. Pastikan secret Supabase `UPLOAD_PIN` sudah terpasang karena modul memakai PIN yang sama dengan Upload Foto.
4. Pastikan secret `ADMIN_EMAILS` sudah berisi email akun kepala sekolah yang dipakai login Dashboard. Pengelolaan daftar guru hanya diizinkan untuk email dalam secret ini.
5. Siapkan akun Google Drive milik sekolah/yayasan yang sama dengan akun pemilik folder Arsip Google yang sudah ada. Gunakan akun tersebut saat guru mengunggah Portofolio/Raport agar arsip terkumpul di Drive sekolah, bukan Drive pribadi masing-masing guru.

## Langkah Supabase

### 1. Buat tabel baru

- Buka Supabase Dashboard proyek `gtqvuymhtdfpnvlyzdun`.
- Buka **SQL Editor**.
- Buka file `supabase/migrations/20261118090000_administrasi_guru.sql` dari ZIP ini.
- Salin seluruh isinya, lalu jalankan satu kali di SQL Editor.

Migration hanya membuat tabel baru `ag_*`, index, policy RLS untuk tabel baru, dan daftar awal tahun ajaran. Tidak mengubah tabel lama.

### 2. Deploy dua Edge Function baru

Dari folder utama proyek, jalankan:

```bash
supabase login
supabase functions deploy verify-administrasi-pin --project-ref gtqvuymhtdfpnvlyzdun
supabase functions deploy administrasi-guru-api --project-ref gtqvuymhtdfpnvlyzdun
```

Kedua function baru sudah didaftarkan dengan `verify_jwt = false` karena verifikasi PIN dan sesi modul dilakukan di dalam function. Function API tetap memvalidasi token sesi PIN pada setiap permintaan. Aksi mengelola guru juga memerlukan sesi login kepala sekolah dan email yang tercantum di `ADMIN_EMAILS`.

Secret yang diperlukan:

- `UPLOAD_PIN` — secret yang sama dengan fitur PIN Upload Foto yang sudah ada.
- `ADMIN_EMAILS` — daftar email admin/kepala sekolah, dipisahkan koma.
- `SUPABASE_SERVICE_ROLE_KEY` dan URL proyek tersedia sebagai environment bawaan Supabase Edge Functions.

Jika `ADMIN_EMAILS` sudah digunakan Dashboard lama, gunakan nilai yang sama; tidak perlu membuat daftar admin baru.

## Langkah Netlify

Unggah/deploy isi proyek ini ke situs uji atau branch uji terlebih dahulu. Setelah lulus pengujian, deploy ke situs yang sama dengan aplikasi saat ini. File baru yang penting:

- `administrasi-guru/index.html`
- `administrasi-guru/style.css`
- `administrasi-guru/app.js`

Menu Administrasi Guru tersedia dari **Aplikasi Yayasan** dan dari **Dashboard kepala sekolah**.

## Penggunaan awal

1. Kepala sekolah login ke Dashboard seperti biasa.
2. Buka kartu **Administrasi Guru**.
3. Masukkan PIN yang sama dengan PIN Upload Foto.
4. Buka tab **Kelola Guru**, lalu masukkan nama-nama guru RA Al-Amin.
5. Guru membuka Aplikasi Yayasan > Administrasi Guru dan memasukkan PIN yang sama.
6. Guru dapat memilih nama guru yang tersedia, mengisi RPPH/Jurnal, melihat History, dan mengunggah Portofolio/Raport.
7. Saat mengunggah dokumen, izinkan Google OAuth dan pilih akun Google sekolah/yayasan yang memiliki akses ke folder Arsip Google yang sudah digunakan.

## Catatan keamanan dan akses

- PIN bersama membatasi akses bagi orang yang tidak mengetahui PIN, tetapi tidak dapat membuktikan identitas orang yang mengetiknya. Siapa pun yang mengetahui PIN dapat masuk ke modul.
- Guru dapat melihat/mengedit catatan guru lain sesuai kesepakatan penggunaan bersama.
- Daftar guru hanya dapat dikelola melalui halaman yang dibuka dari Dashboard, dan backend memeriksa token login serta email `ADMIN_EMAILS`.
- Tabel baru memiliki RLS tertutup untuk akses langsung `anon`/`authenticated`; data dibaca/ditulis melalui Edge Function setelah sesi PIN diverifikasi.
- File Portofolio/Raport diunggah ke Google Drive. Pastikan akun Google yang dipakai adalah akun sekolah/yayasan yang sama saat menggunakan arsip ini.

## Pengujian yang disarankan sebelum produksi

- PIN salah ditolak; PIN benar membuka modul.
- Guru dapat melihat daftar nama yang sudah dimasukkan kepala sekolah.
- Simpan Draft dan Simpan RPPH; buka History dan edit kembali.
- Buat Jurnal dari RPPH, simpan, lalu edit dari History.
- Cek tindak lanjut dan tombol Tandai selesai.
- Upload satu file uji Portofolio dan Raport, lalu pastikan file muncul di folder Drive sekolah dan tautan tersimpan di History.
- Pastikan Dashboard, Upload Foto, Pembayaran, PPDB, Arsip, dan menu lama lain tetap berfungsi.

Jika satu langkah gagal, hentikan deployment produksi dan periksa pesan error sebelum melanjutkan.
