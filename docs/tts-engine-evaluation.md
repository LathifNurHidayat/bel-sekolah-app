# TTS Engine Evaluation — Milestone 3.1

**Status:** Evaluated & Verified Offline (`id_ID` Tested)  
**Kandidat Utama:** Piper TTS (`rhasspy/piper` release `2023.11.14-2`) — Standalone CLI Subprocess  
**Model Bahasa Indonesia:** `id_ID-news_tts-medium` (`rhasspy/piper-voices`)

---

## 1. Ringkasan Hasil Evaluasi (Kriteria M3.1)

| Kriteria | Hasil Terukur / Fakta |
|---|---|
| **Dukungan Bahasa Indonesia** | Ya (`id_ID`, `espeak.voice = "id"` pada `id_ID-news_tts-medium.onnx.json`) |
| **Ketersediaan Voice Model** | Tersedia resmi di Hugging Face (`rhasspy/piper-voices/tree/main/id/id_ID/news_tts/medium`), 1 speaker, kualitas `medium`, 22.050 Hz |
| **Kecepatan Sintesis (Host Linux)** | Sangat cepat: `bel-masuk.wav` (durasi audio **8.274 ms**) disintesis dalam **655 ms** (**RTF = 0.079**, >12x real-time); `istirahat-cepat.wav` (`speed=1.15`, **6.231 ms**) dalam **566 ms** (**RTF = 0.091**); `upacara-lambat.wav` (`speed=0.9`, **6.193 ms**) dalam **564 ms** (**RTF = 0.091**) |
| **Ukuran Aset** | Model `id_ID-news_tts-medium`: **61 MB** (`id_ID-news_tts-medium.onnx` 60.03 MB + config JSON + `MODEL_CARD`). Binary Linux `x64`: **52 MB** (`piper_linux_x86_64.tar.gz` ~25.2 MB terkompresi). Binary Windows `x64`: **39 MB** (`piper_windows_amd64.zip` ~21.4 MB terkompresi). |
| **Output & Kompatibilitas Audio Engine** | File `.wav` 22.050 Hz `WAVE`/`PCM` valid terbaca oleh `music-metadata` (~267–356 KB untuk kalimat 6–8 detik), siap diputar langsung oleh `AudioEngineService`. |
| **Lisensi Engine** | `rhasspy/piper` & `onnxruntime` berlisensi **MIT**, namun komponen `espeak-ng` (`libespeak-ng.so` / `espeak-ng.dll`) yang dibundel berlisensi **GPL-3.0-or-later** (`piper1-gpl` penerusnya juga **GPL-3.0**). |
| **Lisensi Voice Model** | File di repositori `rhasspy/piper-voices` berlisensi **MIT**, namun `MODEL_CARD` merujuk ke URL dataset eksternal (`License: See URL`) dan korpus `INDspeech_NEWS_TTS` tercatat berlisensi **CC BY-NC-SA 4.0** (NonCommercial-ShareAlike). |
| **Distribusi Windows & Linux** | Binary Linux (`resources/tts/bin/linux-x64/piper/piper`) dan Windows (`resources/tts/bin/win-x64/piper/piper.exe`) dapat dikemas per-platform via `electron-builder` sehingga pengguna tidak perlu instalasi manual. |

---

## 2. Pengujian Nyata Bahasa Indonesia (`npm run tts:verify`)

Pengujian dijalankan 100% offline setelah pengunduhan aset menggunakan [verify-piper-tts.mjs](file:///var/www/html/personal_dev/bel-sekolah-app/scripts/verify-piper-tts.mjs):

1. `bel-masuk.wav` (`speed = 1.0`, `--length_scale 1.000`):
   - Teks: *"Selamat pagi. Bel masuk pelajaran pertama telah berbunyi. Seluruh siswa dimohon memasuki ruang kelas dengan tertib."*
   - Sintesis: `655 ms`, Durasi Audio: `8274 ms`, Ukuran: `356.4 KB`, `22050 Hz`.
2. `istirahat-cepat.wav` (`speed = 1.15`, `--length_scale 0.870`):
   - Teks: *"Perhatian. Waktu istirahat telah tiba. Silakan beristirahat dan kembali tepat waktu."*
   - Sintesis: `566 ms`, Durasi Audio: `6231 ms`, Ukuran: `268.4 KB`, `22050 Hz`.
3. `upacara-lambat.wav` (`speed = 0.9`, `--length_scale 1.111`):
   - Teks: *"Pengumuman. Upacara bendera hari Senin akan segera dimulai di lapangan utama."*
   - Sintesis: `564 ms`, Durasi Audio: `6193 ms`, Ukuran: `266.8 KB`, `22050 Hz`.

Seluruh file `.wav` lolos validasi struktur kontainer `WAVE` pada `music-metadata`. Pengaturan kecepatan bicara (`--length_scale = 1 / speed`) bekerja sesuai spesifikasi.

---

## 3. Analisis Kepatuhan Lisensi (Wajib Diperhatikan)

Untuk memastikan tidak ada pelanggaran lisensi saat aplikasi didistribusikan:

1. **Pemisahan Proses (Subprocess CLI):**
   - Aplikasi Electron **tidak** melakukan *linking* langsung ke library C/C++ GPL (`libespeak-ng`). Piper dijalankan sebagai executable standalone terpisah melalui `child_process.spawn` dengan input teks via `stdin` dan output ke file `.wav` sementara.
   - Binary Piper & `espeak-ng` didistribusikan tanpa modifikasi beserta [THIRD_PARTY_NOTICES.txt](file:///var/www/html/personal_dev/bel-sekolah-app/resources/THIRD_PARTY_NOTICES.txt) yang mencantumkan lisensi MIT, GPL-3.0, dan tautan source code resmi (`rhasspy/piper`, `espeak-ng/espeak-ng`).
2. **Catatan Lisensi Model Suara (`CC BY-NC-SA 4.0`):**
   - Penggunaan operasional di lingkungan **sekolah (non-komersial)** selaras dengan ketentuan `CC BY-NC-SA 4.0` selama atribusi tetap disertakan.
   - Apabila di masa depan aplikasi hendak didistribusikan sebagai produk komersial berbayar, disarankan agar model suara tidak dibundel langsung di dalam installer komersial (melainkan diunduh/diimpor terpisah oleh sekolah atau diganti dengan model suara berlisensi komersial/permissive).

---

## 4. Keputusan & Strategi Integrasi untuk M3.2–M3.4

**Keputusan:** Mengunci **Piper TTS (`2023.11.14-2`)** sebagai engine offline TTS di balik interface `TTSService` pada Main Process (`electron/main/services/tts/`), dengan aturan arsitektur:
1. Seluruh sintesis berjalan di luar Renderer Process dan menghasilkan file ke `userData/storage/temp/` terlebih dahulu.
2. File `.wav` hasil sintesis wajib divalidasi dengan `inspectAudioFile` (`music-metadata`) sebelum didaftarkan ke `mst_audio` (`source_type = 'GENERATED_TTS'`) dan menggantikan `generated_audio_id` lama pada `dat_announcement`.
3. Tidak menjalankan sintesis TTS ketika `AudioEngineService` atau `SchedulerService` sedang aktif memutar jadwal.
4. Pada `electron-builder.yml` (M3.4 / M7), packaging dipisah per platform: target Linux hanya menyertakan `resources/tts/bin/linux-x64` dan target Windows hanya menyertakan `resources/tts/bin/win-x64` (+ `resources/tts/models/id_ID-news_tts-medium`), dengan pengecualian folder `verification-output/`.
