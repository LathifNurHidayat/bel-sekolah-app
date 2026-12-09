import { useEffect, useState } from 'react';
import type {
  AudioItem,
  AudioPlaybackState,
  ExecutionHistoryItem,
  ScheduleItem,
  SchedulerState
} from '@shared/contracts/ipc';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import type { NavigationSection } from '@/components/ui/AppShell';
import { formatCountdownMs, formatDateTimeReadable, formatDuration } from '@/lib/format';
import styles from '@/app/App.module.css';

interface DashboardPanelProps {
  schedulerState: SchedulerState;
  audioState: AudioPlaybackState;
  audioItems: AudioItem[];
  schedules: ScheduleItem[];
  recentExecutions: ExecutionHistoryItem[];
  onStartScheduler: () => void;
  onStopScheduler: () => void;
  onRecalculateScheduler: () => void;
  onVolumeChange: (volume: number) => void;
  onStopAudio: () => void;
  onPreviewAudio: (audio: AudioItem) => void;
  onNavigate: (section: NavigationSection) => void;
}

function getExecutionTone(
  status: ExecutionHistoryItem['status']
): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  switch (status) {
    case 'SUCCESS':
      return 'success';
    case 'PARTIAL_FAILED':
      return 'warning';
    case 'FAILED':
      return 'danger';
    case 'RUNNING':
      return 'info';
    case 'SKIPPED':
      return 'neutral';
  }
}

export function DashboardPanel({
  schedulerState,
  audioState,
  audioItems,
  schedules,
  recentExecutions,
  onStartScheduler,
  onStopScheduler,
  onRecalculateScheduler,
  onVolumeChange,
  onStopAudio,
  onPreviewAudio,
  onNavigate
}: DashboardPanelProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedTestAudioId, setSelectedTestAudioId] = useState<string>('');

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const effectiveAudioId = selectedTestAudioId || (audioItems[0] ? String(audioItems[0].id) : '');
  const activeProfile = schedulerState.activeProfileForToday;
  const activeProfileSchedulesCount = activeProfile
    ? schedules.filter((s) => s.profileId === activeProfile.profileId && s.isActive).length
    : 0;

  const nextEvent = schedulerState.nextEvent;
  const countdownText = nextEvent
    ? formatCountdownMs(nextEvent.scheduledTimestampMs - nowMs)
    : '-';

  return (
    <div className={styles.dashboardGrid}>
      <div className={styles.kpiRow}>
        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h3 className={styles.sectionTitle}>Status Scheduler</h3>
            <Badge
              tone={
                schedulerState.status === 'running'
                  ? 'success'
                  : schedulerState.status === 'executing'
                    ? 'info'
                    : 'neutral'
              }
              dot
            >
              {schedulerState.status}
            </Badge>
          </div>
          <p className={styles.audioMeta}>
            {schedulerState.recoveredInterruptedCount > 0
              ? `Pemulihan restart: ${schedulerState.recoveredInterruptedCount} eksekusi terputus ditandai gagal.`
              : 'Engine penjadwal otomatis siap menjaga eksekusi tepat waktu.'}
          </p>
          <div className={styles.audioActions}>
            {schedulerState.status === 'stopped' ? (
              <Button size="sm" variant="primary" onClick={onStartScheduler}>
                Aktifkan Scheduler
              </Button>
            ) : (
              <Button size="sm" variant="danger" onClick={onStopScheduler}>
                Hentikan Scheduler
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              onClick={onRecalculateScheduler}
              disabled={schedulerState.status !== 'running'}
            >
              Hitung Ulang
            </Button>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h3 className={styles.sectionTitle}>Profil Jadwal Aktif</h3>
            <Button size="sm" variant="ghost" onClick={() => onNavigate('profiles')}>
              Atur Profil &rarr;
            </Button>
          </div>
          {activeProfile ? (
            <>
              <strong className={styles.kpiValue}>{activeProfile.profileName}</strong>
              <span className={styles.audioMeta}>
                Periode: {activeProfile.startDate} s/d {activeProfile.endDate} &middot;{' '}
                {activeProfileSchedulesCount} jadwal aktif
              </span>
            </>
          ) : (
            <>
              <strong className={styles.kpiValueMuted}>Tidak Ada Periode Berlaku</strong>
              <span className={styles.audioMeta}>
                Tambahkan atau aktifkan periode pada tab Profil &amp; Periode agar jadwal berjalan hari
                ini.
              </span>
            </>
          )}
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h3 className={styles.sectionTitle}>Jadwal Berikutnya</h3>
            <Button size="sm" variant="ghost" onClick={() => onNavigate('schedules')}>
              Kelola Jadwal &rarr;
            </Button>
          </div>
          {nextEvent ? (
            <>
              <strong className={styles.kpiValue}>
                {nextEvent.scheduleName} ({nextEvent.time})
              </strong>
              <span className={styles.countdownText}>Menuju eksekusi: {countdownText}</span>
              <span className={styles.audioMeta}>
                {formatDateTimeReadable(nextEvent.scheduledAt)} &middot; Profil{' '}
                {nextEvent.profileName} &middot; {nextEvent.actionCount} aksi
              </span>
            </>
          ) : (
            <>
              <strong className={styles.kpiValueMuted}>Belum Ada Jadwal Mendatang</strong>
              <span className={styles.audioMeta}>
                Aktifkan jadwal bel dan periode profil yang sesuai.
              </span>
            </>
          )}
        </section>
      </div>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Audio Engine &amp; Uji Audio Cepat</h3>
          <Badge
            tone={
              audioState.status === 'error'
                ? 'danger'
                : audioState.status === 'playing'
                  ? 'info'
                  : 'neutral'
            }
            dot
          >
            {audioState.status}
          </Badge>
        </div>

        <div className={styles.engineControls}>
          <label className={styles.volumeRow}>
            <span className={styles.controlLabel}>Volume Utama: {audioState.volume}%</span>
            <input
              type="range"
              min={0}
              max={100}
              value={audioState.volume}
              onChange={(event) => onVolumeChange(Number.parseInt(event.target.value, 10))}
            />
          </label>
          <Button
            size="sm"
            variant="danger"
            onClick={onStopAudio}
            disabled={audioState.status === 'idle'}
          >
            Stop Audio
          </Button>
        </div>

        <div className={styles.addItemRow}>
          <select
            className={styles.selectInput}
            value={effectiveAudioId}
            onChange={(event) => setSelectedTestAudioId(event.target.value)}
            aria-label="Pilih audio untuk test"
          >
            {audioItems.length === 0 ? (
              <option value="">(Belum ada audio di perpustakaan)</option>
            ) : (
              audioItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({formatDuration(item.durationMs)})
                </option>
              ))
            )}
          </select>
          <Button
            size="sm"
            variant="secondary"
            disabled={audioState.status !== 'idle' || !effectiveAudioId}
            onClick={() => {
              const target = audioItems.find((item) => String(item.id) === effectiveAudioId);
              if (target) {
                onPreviewAudio(target);
              }
            }}
          >
            Putar Test Audio
          </Button>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Riwayat Pemutaran Terakhir</h3>
          <Button size="sm" variant="ghost" onClick={() => onNavigate('history')}>
            Lihat Semua Riwayat &rarr;
          </Button>
        </div>

        {recentExecutions.length === 0 ? (
          <p className={styles.emptyState}>Belum ada catatan eksekusi jadwal.</p>
        ) : (
          <ul className={styles.playlistItems}>
            {recentExecutions.slice(0, 5).map((item) => (
              <li key={item.executionId} className={styles.playlistItemRow}>
                <div className={styles.audioInfo}>
                  <span className={styles.playlistItemLabel}>
                    <strong>{item.scheduleName}</strong> ({item.profileName})
                  </span>
                  <span className={styles.audioMeta}>
                    Terjadwal: {formatDateTimeReadable(item.scheduledAt)} &middot; Aktual:{' '}
                    {formatDateTimeReadable(item.startedAt)}
                  </span>
                </div>
                <Badge tone={getExecutionTone(item.status)} size="sm">
                  {item.status}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
