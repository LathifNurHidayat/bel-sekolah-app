# School Bell Scheduler (`bel-sekolah-app`)

Aplikasi desktop *offline* untuk mengelola dan memutar jadwal bel sekolah, *playlist* audio, serta pengumuman *Text-to-Speech (TTS)* secara otomatis di **Windows** dan **Linux**.

## Fitur Utama

- **Automated Bell Scheduler** — Penjadwalan bel otomatis berdasarkan hari aktif dengan mekanisme *idempotency* berbasis database agar bel tidak terputar ganda.
- **Schedule Profiles & Periods** — Dukungan berbagai profil jadwal (misalnya *Reguler*, *Ujian*, *Ramadan*) sesuai rentang tanggal aktif beserta *fallback* profil *default*.
- **Audio Library & Sequential Playlist** — Impor file audio, buat item pengumuman TTS, dan atur *playlist* berurutan (*audio → delay → TTS*) melalui satu *Audio Engine* terpusat.
- **Offline Text-to-Speech (TTS)** — Sintesis suara bahasa Indonesia secara lokal tanpa koneksi internet menggunakan **Piper TTS**.
- **Dashboard & Playback History** — Pemantauan profil aktif, jadwal berikutnya, status pemutaran *real-time*, dan riwayat eksekusi bel.
- **Backup, Restore & Autostart** — Ekspor dan *restore* arsip `.zip` (*database* + audio) lengkap dengan validasi integritas, serta opsi *Autostart* saat login Windows maupun Linux.

## Instalasi (*Release*)

Unduh *installer* versi **`v0.1.0`** dari halaman **GitHub Releases**:

- **Windows (`x64`):** Jalankan `School Bell Scheduler Setup 0.1.0.exe` dan ikuti panduan *installer*.
- **Linux (`x64`):** Unduh `School Bell Scheduler-0.1.0.AppImage`, beri izin eksekusi, lalu jalankan:
  ```bash
  chmod +x "School Bell Scheduler-0.1.0.AppImage"
  ./"School Bell Scheduler-0.1.0.AppImage"
  ```

## Menjalankan di Mode *Development*

### Prasyarat
- Node.js (direkomendasikan v20+ / v22 LTS) dan npm

### Langkah Setup
```bash
# 1. Install dependencies
npm install

# 2. Unduh binary & model suara Piper TTS (Linux, Windows, dan model id_ID)
npm run tts:setup

# 3. Verifikasi aset TTS
npm run tts:verify

# 4. Jalankan aplikasi di mode development
npm run dev
```

## Pengujian & *Build Release*

```bash
# Jalankan typecheck, lint, dan seluruh unit/integration tests
npm run typecheck
npm run lint
npm test

# Build bundle production
npm run build

# Buat paket installer Linux (.AppImage) dan Windows (NSIS .exe)
npm run package:linux
npm run package:win
```

Hasil *packaging* tersimpan di direktori `release/`.
