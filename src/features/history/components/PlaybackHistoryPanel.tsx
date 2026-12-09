import { useState } from 'react';
import type { ExecutionHistoryItem, ScheduleExecutionStatus } from '@shared/contracts/ipc';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { formatDateTimeReadable, formatDuration } from '@/lib/format';
import styles from '@/app/App.module.css';

interface PlaybackHistoryPanelProps {
  executions: ExecutionHistoryItem[];
  onRefresh: () => void;
}

const STATUS_FILTER_OPTIONS: Array<{ value: 'ALL' | ScheduleExecutionStatus; label: string }> = [
  { value: 'ALL', label: 'Semua Status' },
  { value: 'SUCCESS', label: 'SUCCESS' },
  { value: 'PARTIAL_FAILED', label: 'PARTIAL_FAILED' },
  { value: 'FAILED', label: 'FAILED' },
  { value: 'RUNNING', label: 'RUNNING' },
  { value: 'SKIPPED', label: 'SKIPPED' }
];

function getStatusTone(
  status: ScheduleExecutionStatus | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'SKIPPED'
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

function computeExecutionDuration(startedAt: string, finishedAt: string | null): string {
  if (!finishedAt) {
    return 'Berjalan';
  }
  const diffMs = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) {
    return '-';
  }
  return formatDuration(diffMs);
}

export function PlaybackHistoryPanel({ executions, onRefresh }: PlaybackHistoryPanelProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | ScheduleExecutionStatus>('ALL');

  const filtered = executions.filter((item) =>
    statusFilter === 'ALL' ? true : item.status === statusFilter
  );

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <h3 className={styles.sectionTitle}>Riwayat Pemutaran ({filtered.length})</h3>
        <div className={styles.audioActions}>
          <select
            className={styles.speedSelect}
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as 'ALL' | ScheduleExecutionStatus)
            }
            aria-label="Filter status eksekusi"
          >
            {STATUS_FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <Button size="sm" variant="secondary" onClick={onRefresh}>
            Muat Ulang
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className={styles.emptyState}>
          Belum ada catatan riwayat eksekusi yang sesuai dengan filter.
        </p>
      ) : (
        <div className={styles.playlistStack}>
          {filtered.map((execution) => (
            <article key={execution.executionId} className={styles.playlistCard}>
              <div className={styles.playlistHeader}>
                <div className={styles.audioInfo}>
                  <strong className={styles.audioName}>
                    {execution.scheduleName} ({execution.time}) &middot; Profil {execution.profileName}
                  </strong>
                  <span className={styles.audioMeta}>
                    Terjadwal: {formatDateTimeReadable(execution.scheduledAt)} &middot; Mulai Aktual:{' '}
                    {formatDateTimeReadable(execution.startedAt)} &middot; Selesai:{' '}
                    {formatDateTimeReadable(execution.finishedAt)} &middot; Durasi:{' '}
                    {computeExecutionDuration(execution.startedAt, execution.finishedAt)}
                  </span>
                </div>
                <Badge tone={getStatusTone(execution.status)} size="sm">
                  {execution.status}
                </Badge>
              </div>

              {execution.errorMessage ? (
                <p className={styles.errorText}>Ringkasan Error: {execution.errorMessage}</p>
              ) : null}

              {execution.logs.length === 0 ? (
                <p className={styles.emptyInline}>Tidak ada log aksi tercatat.</p>
              ) : (
                <ul className={styles.playlistItems}>
                  {execution.logs.map((log, index) => (
                    <li key={log.id} className={styles.playlistItemRow}>
                      <div className={styles.audioInfo}>
                        <span className={styles.playlistItemLabel}>
                          {index + 1}. <strong>{log.actionType}</strong> &middot; Mulai{' '}
                          {formatDateTimeReadable(log.startedAt)}
                        </span>
                        {log.errorMessage ? (
                          <span className={styles.actionErrorInline}>{log.errorMessage}</span>
                        ) : null}
                      </div>
                      <Badge tone={getStatusTone(log.status)} size="sm">
                        {log.status}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
