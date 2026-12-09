import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { APP_NAME } from '@shared/constants/app';
import type {
  AppStatus,
  AudioPrototypeSampleKey,
  AudioPrototypeState
} from '@shared/contracts/ipc';
import { ipcClient } from '@/lib/ipc-client';
import styles from './App.module.css';

export function App() {
  const runtimeInfo = ipcClient.app.getRuntimeInfo();
  const [appStatus, setAppStatus] = useState<AppStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [pingInput, setPingInput] = useState('Tes koneksi IPC');
  const [pingFeedback, setPingFeedback] = useState<string | null>(null);
  const [isPinging, setIsPinging] = useState(false);

  const [audioState, setAudioState] = useState<AudioPrototypeState>({
    status: 'idle',
    volume: 80,
    currentFile: null,
    lastError: null
  });
  const [audioMessage, setAudioMessage] = useState<string | null>(null);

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

    void ipcClient.audioPrototype.getState().then((response) => {
      if (active && response.ok) {
        setAudioState(response.data);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  async function refreshAudioState(): Promise<void> {
    const stateResponse = await ipcClient.audioPrototype.getState();
    if (stateResponse.ok) {
      setAudioState(stateResponse.data);
    }
  }

  async function handlePingSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsPinging(true);
    setPingFeedback(null);

    try {
      const response = await ipcClient.system.ping({ message: pingInput });
      if (response.ok) {
        setPingFeedback(`${response.data.reply} (${response.data.receivedAt})`);
      } else {
        const validationDetail = response.error.details?.message?.[0];
        setPingFeedback(
          validationDetail ? `${response.error.message} ${validationDetail}` : response.error.message
        );
      }
    } finally {
      setIsPinging(false);
    }
  }

  async function handlePlaySample(sample: AudioPrototypeSampleKey, label: string) {
    setAudioState((prev) => ({ ...prev, status: 'playing', lastError: null }));
    setAudioMessage(`Memutar ${label}...`);

    const response = await ipcClient.audioPrototype.playSample({ sample });
    if (response.ok) {
      setAudioState(response.data);
      setAudioMessage(`Selesai memutar ${label}.`);
    } else {
      setAudioMessage(response.error.message);
      await refreshAudioState();
    }
  }

  async function handlePlaySequence() {
    setAudioState((prev) => ({ ...prev, status: 'playing', lastError: null }));
    setAudioMessage('Memutar rangkaian berurutan (WAV → MP3)...');

    const response = await ipcClient.audioPrototype.playSequence();
    if (response.ok) {
      setAudioState(response.data);
      setAudioMessage('Rangkaian pemutaran berurutan selesai.');
    } else {
      setAudioMessage(response.error.message);
      await refreshAudioState();
    }
  }

  async function handleStopAudio() {
    const response = await ipcClient.audioPrototype.stop();
    if (response.ok) {
      setAudioState(response.data);
      setAudioMessage('Pemutaran audio dihentikan.');
    } else {
      setAudioMessage(response.error.message);
      await refreshAudioState();
    }
  }

  async function handleVolumeChange(event: ChangeEvent<HTMLInputElement>) {
    const volume = Number.parseInt(event.target.value, 10);
    setAudioState((prev) => ({ ...prev, volume }));

    const response = await ipcClient.audioPrototype.setVolume({ volume });
    if (response.ok) {
      setAudioState(response.data);
    } else {
      setAudioMessage(response.error.message);
    }
  }

  return (
    <main className={styles.container}>
      <section className={styles.card}>
        <h1 className={styles.title}>{runtimeInfo?.name ?? APP_NAME}</h1>
        <p className={styles.subtitle}>
          Fondasi aplikasi desktop dan prototipe Audio Engine (M2.1).
        </p>

        <dl className={styles.metaList}>
          <div className={styles.metaRow}>
            <dt>Preload Bridge</dt>
            <dd>{runtimeInfo ? 'Connected' : 'Unavailable'}</dd>
          </div>
          <div className={styles.metaRow}>
            <dt>Platform</dt>
            <dd>{appStatus?.platform ?? runtimeInfo?.platform ?? 'browser'}</dd>
          </div>
          <div className={styles.metaRow}>
            <dt>Electron</dt>
            <dd>{runtimeInfo?.versions.electron ?? '-'}</dd>
          </div>
          <div className={styles.metaRow}>
            <dt>Versi Aplikasi</dt>
            <dd>{appStatus?.version ?? '-'}</dd>
          </div>
          <div className={styles.metaRow}>
            <dt>Database SQLite</dt>
            <dd>
              {appStatus
                ? appStatus.databaseReady
                  ? `Ready (Schema v${appStatus.schemaVersion})`
                  : 'Unavailable'
                : '-'}
            </dd>
          </div>
          <div className={styles.metaRow}>
            <dt>User Data Path</dt>
            <dd className={styles.pathValue}>{appStatus?.userDataPath ?? statusError ?? '-'}</dd>
          </div>
          <div className={styles.metaRow}>
            <dt>Logs Path</dt>
            <dd className={styles.pathValue}>{appStatus?.logsDir ?? '-'}</dd>
          </div>
        </dl>

        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Prototipe Audio Engine (M2.1)</h2>
            <span className={styles.statusBadge} data-status={audioState.status}>
              {audioState.status}
            </span>
          </div>

          <div className={styles.buttonGrid}>
            <button
              className={styles.secondaryButton}
              type="button"
              onClick={() => void handlePlaySample('wav', 'Sample WAV')}
            >
              Play WAV
            </button>
            <button
              className={styles.secondaryButton}
              type="button"
              onClick={() => void handlePlaySample('mp3', 'Sample MP3')}
            >
              Play MP3
            </button>
            <button
              className={styles.secondaryButton}
              type="button"
              onClick={() => void handlePlaySequence()}
            >
              Play Sequential
            </button>
            <button
              className={styles.secondaryButton}
              type="button"
              onClick={() => void handlePlaySample('corrupt', 'File Korup')}
            >
              Test Error
            </button>
            <button
              className={styles.dangerButton}
              type="button"
              onClick={() => void handleStopAudio()}
            >
              Stop
            </button>
          </div>

          <label className={styles.volumeRow}>
            <span className={styles.pingLabel}>Volume: {audioState.volume}%</span>
            <input
              type="range"
              min={0}
              max={100}
              value={audioState.volume}
              onChange={(event) => void handleVolumeChange(event)}
            />
          </label>

          {audioMessage ? <p className={styles.pingFeedback}>{audioMessage}</p> : null}
          {audioState.lastError ? (
            <p className={styles.errorText}>Last Error: {audioState.lastError}</p>
          ) : null}
        </section>

        <form className={styles.pingForm} onSubmit={handlePingSubmit}>
          <label className={styles.pingLabel} htmlFor="ipc-ping-input">
            Uji Validasi IPC Main Process
          </label>
          <div className={styles.pingControls}>
            <input
              id="ipc-ping-input"
              className={styles.pingInput}
              type="text"
              value={pingInput}
              onChange={(event) => setPingInput(event.target.value)}
              placeholder="Masukkan pesan uji..."
            />
            <button className={styles.pingButton} type="submit" disabled={isPinging}>
              {isPinging ? 'Mengirim...' : 'Ping IPC'}
            </button>
          </div>
          {pingFeedback ? <p className={styles.pingFeedback}>{pingFeedback}</p> : null}
        </form>
      </section>
    </main>
  );
}
