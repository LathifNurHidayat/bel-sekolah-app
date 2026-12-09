import { useState, type FormEvent } from 'react';
import type { AudioItem, AudioStatus } from '@shared/contracts/ipc';
import { formatDuration, formatFileSize } from '@/lib/format';
import styles from '@/app/App.module.css';

interface AudioLibraryPanelProps {
  items: AudioItem[];
  audioStatus: AudioStatus;
  isImporting: boolean;
  onImport: () => Promise<void>;
  onPreview: (item: AudioItem) => Promise<void>;
  onRename: (id: number, name: string) => Promise<boolean>;
  onDelete: (item: AudioItem) => Promise<void>;
}

export function AudioLibraryPanel({
  items,
  audioStatus,
  isImporting,
  onImport,
  onPreview,
  onRename,
  onDelete
}: AudioLibraryPanelProps) {
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState('');

  function startRename(item: AudioItem) {
    setRenamingId(item.id);
    setRenameValue(item.name);
  }

  async function handleRenameSubmit(event: FormEvent<HTMLFormElement>, id: number) {
    event.preventDefault();
    const succeeded = await onRename(id, renameValue);
    if (succeeded) {
      setRenamingId(null);
      setRenameValue('');
    }
  }

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Perpustakaan Audio ({items.length})</h2>
        <button
          className={styles.primaryButton}
          type="button"
          onClick={() => void onImport()}
          disabled={isImporting}
        >
          {isImporting ? 'Mengimpor...' : 'Impor Audio (MP3 / WAV)'}
        </button>
      </div>

      {items.length === 0 ? (
        <p className={styles.emptyState}>
          Belum ada file audio. Klik &quot;Impor Audio (MP3 / WAV)&quot; untuk menambahkan bel.
        </p>
      ) : (
        <ul className={styles.audioList}>
          {items.map((item) => (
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
                  onClick={() => void onPreview(item)}
                  disabled={!item.fileExists || audioStatus === 'playing'}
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
                  onClick={() => void onDelete(item)}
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
  );
}
