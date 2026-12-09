import { useState, type FormEvent } from 'react';
import type { AppSettings, StorageInfo } from '@shared/contracts/ipc';
import type { SettingsUpdateInput } from '@shared/schemas/ipc';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { Switch } from '@/components/arc/switch/switch';
import { formatFileSize } from '@/lib/format';
import styles from '@/app/App.module.css';

interface SettingsPanelProps {
  settings: AppSettings;
  storageInfo: StorageInfo | null;
  onSaveSettings: (input: SettingsUpdateInput) => Promise<boolean>;
  onRefreshStorageInfo: () => void;
}

const COMMON_TIMEZONES = [
  'Asia/Jakarta',
  'Asia/Makassar',
  'Asia/Jayapura',
  'UTC'
] as const;

export function SettingsPanel({
  settings,
  storageInfo,
  onSaveSettings,
  onRefreshStorageInfo
}: SettingsPanelProps) {
  const [masterVolume, setMasterVolume] = useState(settings.masterVolume);
  const [timezone, setTimezone] = useState(settings.timezone);
  const [startMinimized, setStartMinimized] = useState(settings.startMinimized);
  const [minimizeToTray, setMinimizeToTray] = useState(settings.minimizeToTray);
  const [autostart, setAutostart] = useState(settings.autostart);
  const [saving, setSaving] = useState(false);

  const timezoneOptions = COMMON_TIMEZONES.includes(
    settings.systemTimezone as (typeof COMMON_TIMEZONES)[number]
  )
    ? [...COMMON_TIMEZONES]
    : [settings.systemTimezone, ...COMMON_TIMEZONES];

  if (!timezoneOptions.includes(timezone)) {
    timezoneOptions.unshift(timezone);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({
        masterVolume,
        timezone,
        startMinimized,
        minimizeToTray,
        autostart
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.dashboardGrid}>
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Pengaturan Aplikasi</h3>
          <Badge tone="neutral" size="sm">
            Zona OS: {settings.systemTimezone}
          </Badge>
        </div>

        <form
          className={styles.announcementForm}
          onSubmit={(event) => void handleSubmit(event)}
        >
          <label className={styles.volumeRow}>
            <span className={styles.controlLabel}>Volume Utama Default: {masterVolume}%</span>
            <input
              type="range"
              min={0}
              max={100}
              value={masterVolume}
              onChange={(event) => setMasterVolume(Number.parseInt(event.target.value, 10))}
            />
          </label>

          <label className={styles.settingsFieldRow}>
            <span className={styles.controlLabel}>Zona Waktu Sekolah</span>
            <select
              className={styles.selectInput}
              value={timezone}
              onChange={(event) => setTimezone(event.target.value)}
            >
              {timezoneOptions.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </label>

          {timezone !== settings.systemTimezone ? (
            <Alert tone="warning" title="Zona waktu berbeda dengan jam sistem">
              Scheduler menggunakan jam sistem operasi ({settings.systemTimezone}). Pastikan jam OS
              sesuai dengan zona waktu sekolah Anda.
            </Alert>
          ) : null}

          <div className={styles.switchList}>
            <Switch
              label="Mulai tersembunyi di System Tray (Start Minimized)"
              checked={startMinimized}
              onCheckedChange={setStartMinimized}
            />
            <Switch
              label="Sembunyikan ke System Tray saat jendela ditutup (Minimize to Tray)"
              checked={minimizeToTray}
              onCheckedChange={setMinimizeToTray}
            />
            <Switch
              label="Jalankan otomatis saat login komputer (Autostart — registrasi OS aktif di M7)"
              checked={autostart}
              onCheckedChange={setAutostart}
            />
          </div>

          <div className={styles.formSubmitRow}>
            <Button type="submit" variant="primary" size="md" loading={saving}>
              Simpan Pengaturan
            </Button>
          </div>
        </form>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Informasi Penyimpanan Lokal</h3>
          <Button size="sm" variant="secondary" onClick={onRefreshStorageInfo}>
            Perbarui Info
          </Button>
        </div>

        {storageInfo ? (
          <dl className={styles.metaList}>
            <div className={styles.metaRow}>
              <dt>Direktori Data</dt>
              <dd className={styles.pathValue}>{storageInfo.userDataPath}</dd>
            </div>
            <div className={styles.metaRow}>
              <dt>File Database</dt>
              <dd className={styles.pathValue}>
                {storageInfo.databaseFile} ({formatFileSize(storageInfo.databaseBytes)})
              </dd>
            </div>
            <div className={styles.metaRow}>
              <dt>File Audio &amp; TTS</dt>
              <dd>
                {storageInfo.audioCount} audio perpustakaan ({storageInfo.importedAudioCount}{' '}
                diimpor) &middot; {storageInfo.generatedTtsCount} file TTS ({storageInfo.announcementCount}{' '}
                pengumuman) &middot; {formatFileSize(storageInfo.audioBytes)}
              </dd>
            </div>
            <div className={styles.metaRow}>
              <dt>Backup &amp; Log</dt>
              <dd>
                {storageInfo.backupCount} file backup ({formatFileSize(storageInfo.backupBytes)}) &middot;{' '}
                Log {formatFileSize(storageInfo.logsBytes)} &middot; Total{' '}
                {formatFileSize(storageInfo.totalBytes)}
              </dd>
            </div>
          </dl>
        ) : (
          <p className={styles.emptyInline}>Memuat informasi penyimpanan...</p>
        )}
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Backup &amp; Restore</h3>
          <Badge tone="info" size="sm">
            Milestone 7
          </Badge>
        </div>
        <p className={styles.audioMeta}>
          Ekspor cadangan database SQLite beserta seluruh file audio &amp; TTS serta fitur restore
          tervalidasi akan diaktifkan pada tahap Milestone 7.
        </p>
        <div className={styles.audioActions}>
          <Button size="sm" variant="secondary" disabled>
            Buat Backup (M7)
          </Button>
          <Button size="sm" variant="secondary" disabled>
            Restore dari Backup (M7)
          </Button>
        </div>
      </section>
    </div>
  );
}
