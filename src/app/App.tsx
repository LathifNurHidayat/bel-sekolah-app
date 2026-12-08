import { APP_NAME } from '@shared/constants/app';
import styles from './App.module.css';

export function App() {
  const runtimeInfo = window.schoolBellAPI?.app.getRuntimeInfo();

  return (
    <main className={styles.container}>
      <section className={styles.card}>
        <h1 className={styles.title}>{runtimeInfo?.name ?? APP_NAME}</h1>
        <p className={styles.subtitle}>
          Fondasi aplikasi desktop berhasil diinisialisasi.
        </p>
        <dl className={styles.metaList}>
          <div className={styles.metaRow}>
            <dt>Preload Bridge</dt>
            <dd>{runtimeInfo ? 'Connected' : 'Unavailable'}</dd>
          </div>
          <div className={styles.metaRow}>
            <dt>Platform</dt>
            <dd>{runtimeInfo?.platform ?? 'browser'}</dd>
          </div>
          <div className={styles.metaRow}>
            <dt>Electron</dt>
            <dd>{runtimeInfo?.versions.electron ?? '-'}</dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
