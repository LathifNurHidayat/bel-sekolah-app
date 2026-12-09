import type { SchedulerState } from '@shared/contracts/ipc';
import styles from '@/app/App.module.css';

interface SchedulerStatusBarProps {
  schedulerState: SchedulerState;
  onStart: () => void;
  onStop: () => void;
  onRecalculate: () => void;
}

const STATUS_LABELS: Record<SchedulerState['status'], string> = {
  stopped: 'Berhenti',
  running: 'Aktif Menunggu',
  executing: 'Sedang Berbunyi'
};

function formatScheduledLabel(scheduledAtIso: string): string {
  // Expected format: YYYY-MM-DDTHH:mm:ss+07:00
  const [datePart, timePart] = scheduledAtIso.split('T');
  const hhmm = timePart ? timePart.slice(0, 5) : '';
  return datePart && hhmm ? `${datePart} pukul ${hhmm}` : scheduledAtIso;
}

export function SchedulerStatusBar({
  schedulerState,
  onStart,
  onStop,
  onRecalculate
}: SchedulerStatusBarProps) {
  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Scheduler Otomatis</h2>
        <span className={styles.statusBadge} data-status={schedulerState.status}>
          {STATUS_LABELS[schedulerState.status]}
        </span>
      </div>

      <div className={styles.schedulerSummaryGrid}>
        <div className={styles.audioInfo}>
          <span className={styles.audioMeta}>Profil Hari Ini</span>
          <span className={styles.playlistItemLabel}>
            {schedulerState.activeProfileForToday
              ? `${schedulerState.activeProfileForToday.profileName} (${schedulerState.activeProfileForToday.startDate} s/d ${schedulerState.activeProfileForToday.endDate})`
              : 'Tidak ada profil aktif berlaku hari ini'}
          </span>
        </div>

        <div className={styles.audioInfo}>
          <span className={styles.audioMeta}>Jadwal Berikutnya</span>
          <span className={styles.playlistItemLabel}>
            {schedulerState.nextEvent
              ? `${schedulerState.nextEvent.scheduleName} — ${formatScheduledLabel(schedulerState.nextEvent.scheduledAt)} (${schedulerState.nextEvent.profileName})`
              : 'Tidak ada jadwal mendatang'}
          </span>
        </div>

        <div className={styles.audioInfo}>
          <span className={styles.audioMeta}>Eksekusi Terakhir</span>
          <span className={styles.playlistItemLabel}>
            {schedulerState.lastExecution
              ? `${schedulerState.lastExecution.scheduleName} (${schedulerState.lastExecution.status})`
              : '-'}
          </span>
        </div>
      </div>

      <div className={styles.audioActions}>
        {schedulerState.status === 'stopped' ? (
          <button className={styles.primaryButton} type="button" onClick={onStart}>
            Aktifkan Scheduler
          </button>
        ) : (
          <button className={styles.dangerButton} type="button" onClick={onStop}>
            Hentikan Scheduler
          </button>
        )}
        <button
          className={styles.secondaryButton}
          type="button"
          onClick={onRecalculate}
          disabled={schedulerState.status !== 'running'}
        >
          Hitung Ulang
        </button>
      </div>

      {schedulerState.lastError ? (
        <p className={styles.errorText}>Catatan Scheduler: {schedulerState.lastError}</p>
      ) : null}
    </section>
  );
}
