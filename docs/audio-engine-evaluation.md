# Audio Engine Evaluation — Milestone 2.1

**Status:** Evaluated (Prototype Implemented)  
**Target OS:** Linux dan Windows (Electron Packaged Build)

---

## 1. Tujuan Evaluasi

Menentukan mekanisme pemutaran audio final untuk aplikasi **School Bell Scheduler** sebelum mengimplementasikan Audio Engine produksi (M2.2), Audio Library (M2.3), dan Playlist (M2.4).

Kriteria wajib dari `.agent/implementation-plan.md` dan `.agent/ttd.md`:
1. Pemutaran **MP3** dan **WAV**.
2. Deteksi **playback completion event** secara konsisten.
3. Deteksi **playback error event**.
4. Kontrol **volume (0–100)** secara real-time.
5. **Stop playback** seketika dan melepas lock file.
6. **Sequential playback** tanpa audio saling bertumpuk (no overlap).
7. Kompatibel pada **Windows**, **Linux**, dan **Electron packaged build** tanpa instalasi manual oleh operator sekolah.

---

## 2. Perbandingan Kandidat

| Kandidat | Kelebihan | Kekurangan / Risiko | Keputusan |
|---|---|---|---|
| `speaker` (`0.5.5`) / `naudiodon` (`2.3.6`) | Akses PCM langsung dari Node.js | Hanya menerima raw PCM (butuh decoder MP3 terpisah), membutuhkan library/header native C (ALSA/PortAudio) yang rawan gagal compile/ABI pada Windows & Linux | **Ditolak** |
| `play-sound` (`1.1.6`) / `sound-play` (`1.1.0`) | API sangat sederhana | Membungkus CLI OS eksternal (`aplay`, `mpg123`, PowerShell); tidak menjamin dukungan MP3 di Linux tanpa instalasi manual dan kontrol volume/completion tidak konsisten | **Ditolak** |
| `ffmpeg-static` (`5.3.0`) + `ffplay` | Mendukung hampir semua format audio | FFmpeg hanya decoder (bukan audio output library ringan), manajemen proses eksternal rawan zombie/latency, kontrol volume dinamis terbatas, lisensi `GPL-3.0-or-later` | **Ditolak** |
| **Hidden Chromium Audio Worker (`AudioContext` + `GainNode` + `HTMLAudioElement`) di bawah kontrol Main Process** | Dekoder MP3/WAV/OGG bawaan Chromium; backend audio native OS (WASAPI Windows, PipeWire/PulseAudio/ALSA Linux); event `ended` & `error` akurat; kontrol volume halus via `GainNode`; nol dependensi native tambahan; 100% terkemas bersama Electron | Memerlukan hidden `BrowserWindow` terisolasi (`sandbox: true`) dan flag `autoplay-policy=no-user-gesture-required` | **Dipilih sebagai Kandidat Utama Prototype** |

---

## 3. Arsitektur Prototype yang Diuji

- **Orchestrator (`AudioPrototypeService` di Main Process):** Memegang satu-satunya state playback (`idle | playing | stopping | error`), mutex anti-overlap, validasi eksistensi/format file, eksekusi sekuensial, dan logging kategori `AUDIO`.
- **Output Backend (`ChromiumAudioBackend`):** Mengelola hidden `BrowserWindow` (`show: false`, `skipTaskbar: true`, `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `setAudioMuted(false)`) dan custom protocol `school-bell-media://` (`corsEnabled: true`, dukungan HTTP `206 Partial Content` byte-range berbasis token sekali pakai).
- **Audio Worker (`src/audio-worker/main.ts`):** Memutar media melalui `HTMLAudioElement` native (`audioElement.volume` 0.0–1.0 untuk kontrol volume real-time tanpa risiko CORS-silence dari `MediaElementAudioSourceNode`) dengan event `ended` & `error` dan pelepasan handle saat `stop()`.

---

## 4. Hasil Verifikasi M2.1

- **Unit Tests (`tests/unit/audio-prototype-service.test.ts`):** Memverifikasi non-overlap lock, pemutaran berurutan WAV → MP3, penghentian sequence di tengah jalan (`stop()`), validasi volume `0–100`, serta propagasi error ke status `'error'`.
- **Packaged Build (`npm run build` & `npm run package:linux` / `npm run package:win`):** Memastikan `out/preload/audio-worker.js`, `out/renderer/audio-worker/index.html`, serta `resources/samples/` ikut terkemas untuk Linux (`AppImage`) dan Windows (`NSIS`).
- **Uji Audio Nyata (Operator / Host):** Verifikasi suara fisik pada speaker Linux & Windows dilakukan melalui panel **Prototipe Audio Engine (M2.1)** pada UI aplikasi (`Play WAV`, `Play MP3`, `Play Sequential`, `Test Error`, `Stop`, slider `Volume`, dan penutupan window ke System Tray).

---

## 5. Rekomendasi untuk M2.2

Mengunci **Main-controlled `ChromiumAudioBackend`** (di balik interface `AudioEngine` / `AudioPlaybackBackend`) sebagai implementasi resmi Audio Engine pada **M2.2**, dengan tambahan pada M2.2 berupa:
- Event subscription ke UI untuk sinkronisasi status real-time (`idle | playing | stopping | error`).
- Timeout pengaman untuk file audio yang macet/hang serta pembacaan durasi metadata audio saat proses impor di **M2.3**.
