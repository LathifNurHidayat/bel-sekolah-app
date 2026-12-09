import type { ChangeEvent } from 'react';
import type { AudioPlaybackState } from '@shared/contracts/ipc';
import styles from '@/app/App.module.css';

interface AudioEngineBarProps {
  audioState: AudioPlaybackState;
  onVolumeChange: (volume: number) => void;
  onStop: () => void;
}

export function AudioEngineBar({ audioState, onVolumeChange, onStop }: AudioEngineBarProps) {
  function handleRangeChange(event: ChangeEvent<HTMLInputElement>) {
    onVolumeChange(Number.parseInt(event.target.value, 10));
  }

  return (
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
            onChange={handleRangeChange}
          />
        </label>
        <button
          className={styles.dangerButton}
          type="button"
          onClick={onStop}
          disabled={audioState.status === 'idle'}
        >
          Stop
        </button>
      </div>

      {audioState.lastError ? (
        <p className={styles.errorText}>Engine Error: {audioState.lastError}</p>
      ) : null}
    </section>
  );
}
