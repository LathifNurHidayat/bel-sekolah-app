import { useEffect, useState, type FormEvent } from 'react';
import { APP_NAME } from '@shared/constants/app';
import type { AppStatus } from '@shared/contracts/ipc';
import { ipcClient } from '@/lib/ipc-client';
import styles from './App.module.css';

export function App() {
  const runtimeInfo = ipcClient.app.getRuntimeInfo();
  const [appStatus, setAppStatus] = useState<AppStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [pingInput, setPingInput] = useState('Tes koneksi IPC');
  const [pingFeedback, setPingFeedback] = useState<string | null>(null);
  const [isPinging, setIsPinging] = useState(false);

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

    return () => {
      active = false;
    };
  }, []);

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

  return (
    <main className={styles.container}>
      <section className={styles.card}>
        <h1 className={styles.title}>{runtimeInfo?.name ?? APP_NAME}</h1>
        <p className={styles.subtitle}>
          Fondasi arsitektur Electron dan komunikasi IPC tervalidasi aktif.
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
