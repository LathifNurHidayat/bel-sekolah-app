import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { APP_NAME } from '@shared/constants/app';
import type { AppStatus, AudioItem, AudioPlaybackState } from '@shared/contracts/ipc';
import { ipcClient } from '@/lib/ipc-client';
import styles from './App.module.css';

function formatDuration(durationMs: number): string {
  const totalSeconds = durationMs / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = (totalSeconds % 60).toFixed(1).padStart(4, '0');
  return `${minutes}:${seconds}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function App() {
  const runtimeInfo = ipcClient.app.getRuntimeInfo();
  const [appStatus, setAppStatus] = useState<AppStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [audioState, setAudioState] = useState<AudioPlaybackState>({
    status: 'idle',
    volume: 80,
    currentFilePath: null,
    lastError: null
  });
  const [audioItems, setAudioItems] = useState<AudioItem[]>([]);
  const [audioFeedback, setAudioFeedback] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState('');

  async function refreshAudioLibrary(): Promise<void> {
    const response = await ipcClient.audio.list();
    if (response.ok) {
      setAudioItems(response.data);
    } else {
      setAudioError(response.error.message);
    }
  }

  useEffect(() => {
    let active = true;

    void ipcClient.app.getStatus().then((response) => {
      if (!active) {
        return;
      }
      if (response.ok) {
        setAppStatus(response.data);
        setStatusError(null);
      } else {
        setStatusError(response.error.message);
      }
    });

    void ipcClient.audio.getState().then((response) => {
      if (active && response.ok) {
        setAudioState(response.data);
      }
    });

    void ipcClient.audio.list().then((response) => {
      if (!active) {
        return;
      }
      if (response.ok) {
        setAudioItems(response.data);
      } else {
        setAudioError(response.error.message);
      }
    });

    const unsubscribe = ipcClient.audio.onStateChanged((nextState) => {
      if (active) {
        setAudioState(nextState);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  async function handleImportAudio() {
    setIsImporting(true);
    setAudioError(null);
    setAudioFeedback(null);

    try {
      const response = await ipcClient.audio.import();
      if (!response.ok) {
        setAudioError(response.error.message);
        return;
      }

      if (response.data) {
        setAudioFeedback(`Berhasil mengimpor "${response.data.name}".`);
        await refreshAudioLibrary();
      }
    } finally {
      setIsImporting(false);
    }
  }

  async function handlePreviewAudio(item: AudioItem) {
    setAudioError(null);
    setAudioFeedback(`Memutar preview "${item.name}"...`);

    const response = await ipcClient.audio.preview({ id: item.id });
    if (response.ok) {
      setAudioState(response.data);
      setAudioFeedback(`Selesai memutar "${item.name}".`);
    } else {
      setAudioError(response.error.message);
      setAudioFeedback(null);
    }
  }

  async function handleStopAudio() {
    setAudioError(null);
    const response = await ipcClient.audio.stop();
    if (response.ok) {
      setAudioState(response.data);
      setAudioFeedback('Pemutaran dihentikan.');
    } else {
      setAudioError(response.error.message);
    }
  }

  async function handleVolumeChange(event: ChangeEvent<HTMLInputElement>) {
    const volume = Number.parseInt(event.target.value, 10);
    setAudioState((prev) => ({ ...prev, volume }));

    const response = await ipcClient.audio.setVolume({ volume });
    if (!response.ok) {
      setAudioError(response.error.message);
    }
  }

  function startRename(item: AudioItem) {
    setRenamingId(item.id);
    setRenameValue(item.name);
    setAudioError(null);
  }

  async function handleRenameSubmit(event: FormEvent<HTMLFormElement>, id: number) {
    event.preventDefault();
    setAudioError(null);

    const response = await ipcClient.audio.rename({ id, name: renameValue });
    if (!response.ok) {
      setAudioError(response.error.details?.name?.[0] ?? response.error.message);
      return;
    }

    setRenamingId(null);
    setRenameValue('');
    setAudioFeedback(`Nama audio diperbarui menjadi "${response.data.name}".`);
    await refreshAudioLibrary();
  }

  async function handleDeleteAudio(item: AudioItem) {
    setAudioError(null);
    setAudioFeedback(null);

    const response = await ipcClient.audio.delete({ id: item.id });
    if (!response.ok) {
      setAudioError(response.error.message);
      return;
    }

    setAudioFeedback(`Audio "${item.name}" dihapus.`);
    await refreshAudioLibrary();
  }

  return (
    <main className={styles.container}>
      <section className={styles.card}>
        <h1 className={styles.title}>{runtimeInfo?.name ?? APP_NAME}</h1>
        <p className={styles.subtitle}>
          Audio Engine &amp; Perpustakaan Audio Lokal (M2.2 &amp; M2.3).
        </p>

        <dl className={styles.metaList}>
          <div className={styles.metaRow}>
            <dt>Database SQLite</dt>
            <dd>
              {appStatus
                ? appStatus.databaseReady
                  ? `Ready (Schema v${appStatus.schemaVersion})`
                  : 'Unavailable'
                : statusError ?? '-'}
            </dd>
          </div>
          <div className={styles.metaRow}>
            <dt>User Data Path</dt>
            <dd className={styles.pathValue}>{appStatus?.userDataPath ?? '-'}</dd>
          </div>
        </dl>

        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Audio Engine</h2>
            <span className={styles.statusBadge} data-status={audioState.status}>
              {audioState.status}
            </span>
          </div>

          <div className={styles.engineControls}>
            <label className={styles.volumeRow}>
              <span className={styles.controlLabel}>Volume Utama: {audioState.volume}%</span>
              <input
                type="range"
                min={0}
                max={100}
                value={audioState.volume}
                onChange={(event) => void handleVolumeChange(event)}
              />
            </label>
            <button
              className={styles.dangerButton}
              type="button"
              onClick={() => void handleStopAudio()}
              disabled={audioState.status === 'idle'}
            >
              Stop
            </button>
          </div>

          {audioState.lastError ? (
            <p className={styles.errorText}>Engine Error: {audioState.lastError}</p>
          ) : null}
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Perpustakaan Audio ({audioItems.length})</h2>
            <button
              className={styles.primaryButton}
              type="button"
              onClick={() => void handleImportAudio()}
              disabled={isImporting}
            >
              {isImporting ? 'Mengimpor...' : 'Impor Audio (MP3 / WAV)'}
            </button>
          </div>

          {audioFeedback ? <p className={styles.feedbackText}>{audioFeedback}</p> : null}
          {audioError ? <p className={styles.errorText}>{audioError}</p> : null}

          {audioItems.length === 0 ? (
            <p className={styles.emptyState}>
              Belum ada file audio. Klik &quot;Impor Audio (MP3 / WAV)&quot; untuk menambahkan bel.
            </p>
          ) : (
            <ul className={styles.audioList}>
              {audioItems.map((item) => (
                <li key={item.id} className={styles.audioItem}>
                  <div className={styles.audioInfo}>
                    {renamingId === item.id ? (
                      <form
                        className={styles.renameForm}
                        onSubmit={(event) => void handleRenameSubmit(event, item.id)}
                      >
                        <input
                          className={styles.renameInput}
                          type="text"
                          value={renameValue}
                          onChange={(event) => setRenameValue(event.target.value)}
                          autoFocus
                        />
                        <button className={styles.primaryButton} type="submit">
                          Simpan
                        </button>
                        <button
                          className={styles.secondaryButton}
                          type="button"
                          onClick={() => setRenamingId(null)}
                        >
                          Batal
                        </button>
                      </form>
                    ) : (
                      <strong className={styles.audioName}>{item.name}</strong>
                    )}
                    <span className={styles.audioMeta}>
                      {item.mimeType === 'audio/mpeg' ? 'MP3' : 'WAV'} &middot;{' '}
                      {formatDuration(item.durationMs)} &middot; {formatFileSize(item.fileSize)}
                      {item.inUse ? ' · Digunakan' : ''}
                      {!item.fileExists ? ' · File Hilang' : ''}
                    </span>
                  </div>

                  <div className={styles.audioActions}>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => void handlePreviewAudio(item)}
                      disabled={!item.fileExists || audioState.status === 'playing'}
                    >
                      Preview
                    </button>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => startRename(item)}
                    >
                      Ubah Nama
                    </button>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => void handleDeleteAudio(item)}
                      disabled={item.inUse}
                      title={item.inUse ? 'Masih digunakan oleh playlist atau jadwal' : undefined}
                    >
                      Hapus
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </section>
    </main>
  );
}
