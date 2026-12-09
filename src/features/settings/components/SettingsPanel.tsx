import { useState, type FormEvent } from 'react';
import type {
  AppSettings,
  BackupArchiveInfo,
  BackupInspectionResult,
  StorageInfo
} from '@shared/contracts/ipc';
import type { SettingsUpdateInput } from '@shared/schemas/ipc';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { Switch } from '@/components/arc/switch/switch';
import { formatDateTimeReadable, formatFileSize } from '@/lib/format';
import styles from '@/app/App.module.css';

interface SettingsPanelProps {
  settings: AppSettings;
  storageInfo: StorageInfo | null;
  backups: BackupArchiveInfo[];
  onSaveSettings: (input: SettingsUpdateInput) => Promise<boolean>;
  onRefreshStorageInfo: () => void;
  onCreateBackup: () => Promise<void>;
  onExportBackup: () => Promise<void>;
  onSelectBackupToInspect: () => Promise<BackupInspectionResult | null>;
  onInspectLocalBackup: (fileName: string) => Promise<BackupInspectionResult | null>;
  onRestoreBackup: (filePath: string) => Promise<boolean>;
  onDeleteBackup: (fileName: string) => Promise<void>;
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
  backups,
  onSaveSettings,
  onRefreshStorageInfo,
  onCreateBackup,
  onExportBackup,
  onSelectBackupToInspect,
  onInspectLocalBackup,
  onRestoreBackup,
  onDeleteBackup
}: SettingsPanelProps) {
  const [masterVolume, setMasterVolume] = useState(settings.masterVolume);
  const [timezone, setTimezone] = useState(settings.timezone);
  const [startMinimized, setStartMinimized] = useState(settings.startMinimized);
  const [minimizeToTray, setMinimizeToTray] = useState(settings.minimizeToTray);
  const [autostart, setAutostart] = useState(settings.autostart);
  const [saving, setSaving] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<BackupInspectionResult | null>(null);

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
              label="Jalankan otomatis saat login komputer (Autostart Windows &amp; Linux)"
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
          <h3 className={styles.sectionTitle}>Backup &amp; Restore ({backups.length})</h3>
          <div className={styles.audioActions}>
            <Button
              size="sm"
              variant="primary"
              loading={backupBusy}
              onClick={() => {
                setBackupBusy(true);
                void onCreateBackup().finally(() => setBackupBusy(false));
              }}
            >
              Buat Backup Lokal
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={backupBusy}
              onClick={() => {
                setBackupBusy(true);
                void onExportBackup().finally(() => setBackupBusy(false));
              }}
            >
              Ekspor Backup ke...
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={backupBusy}
              onClick={() => {
                setBackupBusy(true);
                void onSelectBackupToInspect()
                  .then((inspected) => {
                    if (inspected) {
                      setPendingRestore(inspected);
                    }
                  })
                  .finally(() => setBackupBusy(false));
              }}
            >
              Pilih File Backup (.zip)...
            </Button>
          </div>
        </div>

        <p className={styles.audioMeta}>
          Backup mencakup database SQLite (online WAL snapshot), audio perpustakaan, hasil TTS, dan
          manifest SHA-256. Sebelum restore diterapkan, sistem selalu membuat safety backup otomatis.
        </p>

        {pendingRestore ? (
          <Alert tone="warning" title={`Konfirmasi Restore: ${pendingRestore.fileName}`}>
            <div className={styles.dashboardGrid}>
              <span>
                Dibuat: {formatDateTimeReadable(pendingRestore.createdAt)} &middot; Versi App:{' '}
                {pendingRestore.appVersion} &middot; Schema DB v{pendingRestore.schemaVersion}{' '}
                &middot; {pendingRestore.audioCount} audio &middot; {pendingRestore.announcementCount}{' '}
                pengumuman ({formatFileSize(pendingRestore.sizeBytes)}).
              </span>
              <span>
                Data aktif saat ini akan dicadangkan otomatis sebagai safety backup sebelum ditimpa.
              </span>
              <div className={styles.audioActions}>
                <Button
                  size="sm"
                  variant="danger"
                  loading={backupBusy}
                  onClick={() => {
                    setBackupBusy(true);
                    void onRestoreBackup(pendingRestore.filePath)
                      .then((ok) => {
                        if (ok) {
                          setPendingRestore(null);
                        }
                      })
                      .finally(() => setBackupBusy(false));
                  }}
                >
                  Konfirmasi &amp; Pulihkan Data
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={backupBusy}
                  onClick={() => setPendingRestore(null)}
                >
                  Batal
                </Button>
              </div>
            </div>
          </Alert>
        ) : null}

        {backups.length === 0 ? (
          <p className={styles.emptyInline}>
            Belum ada file backup lokal di folder aplikasi. Klik &ldquo;Buat Backup Lokal&rdquo;
            untuk membuat cadangan pertama.
          </p>
        ) : (
          <ul className={styles.playlistItems}>
            {backups.map((item) => (
              <li key={item.filePath} className={styles.playlistItemRow}>
                <div className={styles.audioInfo}>
                  <span className={styles.playlistItemLabel}>
                    <strong>{item.fileName}</strong>{' '}
                    {item.label ? <Badge size="sm">{item.label}</Badge> : null}
                  </span>
                  <span className={styles.audioMeta}>
                    {formatDateTimeReadable(item.createdAt)} &middot; {formatFileSize(item.sizeBytes)}
                    {item.schemaVersion !== null ? ` · Schema v${item.schemaVersion}` : ''}
                    {item.audioCount !== null ? ` · ${item.audioCount} audio` : ''}
                  </span>
                </div>
                <div className={styles.audioActions}>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={backupBusy}
                    onClick={() => {
                      setBackupBusy(true);
                      void onInspectLocalBackup(item.fileName)
                        .then((inspected) => {
                          if (inspected) {
                            setPendingRestore(inspected);
                          }
                        })
                        .finally(() => setBackupBusy(false));
                    }}
                  >
                    Pulihkan
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={backupBusy}
                    onClick={() => {
                      setBackupBusy(true);
                      void onDeleteBackup(item.fileName).finally(() => setBackupBusy(false));
                    }}
                  >
                    Hapus
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
