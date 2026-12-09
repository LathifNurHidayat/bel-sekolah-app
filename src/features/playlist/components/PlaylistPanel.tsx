import { useState, type FormEvent } from 'react';
import type { AudioItem, AudioStatus, PlaylistSummary } from '@shared/contracts/ipc';
import { formatDuration } from '@/lib/format';
import styles from '@/app/App.module.css';

interface PlaylistPanelProps {
  playlists: PlaylistSummary[];
  audioItems: AudioItem[];
  audioStatus: AudioStatus;
  onCreatePlaylist: (name: string, description: string | null) => Promise<boolean>;
  onUpdatePlaylist: (id: number, name: string, description: string | null) => Promise<boolean>;
  onDeletePlaylist: (playlist: PlaylistSummary) => Promise<void>;
  onAddItem: (playlistId: number, audioId: number) => Promise<void>;
  onRemoveItem: (playlistId: number, itemId: number) => Promise<void>;
  onReorderItems: (playlistId: number, orderedItemIds: number[]) => Promise<void>;
  onPreviewPlaylist: (playlist: PlaylistSummary) => Promise<void>;
}

export function PlaylistPanel({
  playlists,
  audioItems,
  audioStatus,
  onCreatePlaylist,
  onUpdatePlaylist,
  onDeletePlaylist,
  onAddItem,
  onRemoveItem,
  onReorderItems,
  onPreviewPlaylist
}: PlaylistPanelProps) {
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [selectedAudioByPlaylist, setSelectedAudioByPlaylist] = useState<Record<number, number>>({});

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ok = await onCreatePlaylist(newName, newDescription || null);
    if (ok) {
      setNewName('');
      setNewDescription('');
    }
  }

  function startEditing(playlist: PlaylistSummary) {
    setEditingId(playlist.id);
    setEditName(playlist.name);
    setEditDescription(playlist.description ?? '');
  }

  async function handleEditSubmit(event: FormEvent<HTMLFormElement>, id: number) {
    event.preventDefault();
    const ok = await onUpdatePlaylist(id, editName, editDescription || null);
    if (ok) {
      setEditingId(null);
    }
  }

  function getSelectedAudioId(playlistId: number): number | '' {
    const selected = selectedAudioByPlaylist[playlistId];
    if (selected && audioItems.some((item) => item.id === selected)) {
      return selected;
    }
    return audioItems[0]?.id ?? '';
  }

  async function handleMoveItem(playlist: PlaylistSummary, index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= playlist.items.length) {
      return;
    }

    const nextIds = playlist.items.map((item) => item.id);
    const currentId = nextIds[index];
    const swapId = nextIds[targetIndex];
    if (currentId === undefined || swapId === undefined) {
      return;
    }

    nextIds[index] = swapId;
    nextIds[targetIndex] = currentId;
    await onReorderItems(playlist.id, nextIds);
  }

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Playlist &amp; Uji Sekuensial ({playlists.length})</h2>
      </div>

      <form className={styles.playlistCreateForm} onSubmit={(event) => void handleCreateSubmit(event)}>
        <input
          className={styles.textInput}
          type="text"
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          placeholder="Nama playlist baru (mis. Lagu Pagi)..."
        />
        <input
          className={styles.textInput}
          type="text"
          value={newDescription}
          onChange={(event) => setNewDescription(event.target.value)}
          placeholder="Deskripsi (opsional)"
        />
        <button className={styles.primaryButton} type="submit">
          Buat Playlist
        </button>
      </form>

      {playlists.length === 0 ? (
        <p className={styles.emptyState}>
          Belum ada playlist. Buat playlist lalu tambahkan audio dari perpustakaan.
        </p>
      ) : (
        <div className={styles.playlistStack}>
          {playlists.map((playlist) => {
            const selectedAudioId = getSelectedAudioId(playlist.id);

            return (
              <article key={playlist.id} className={styles.playlistCard}>
                <div className={styles.playlistHeader}>
                  <div className={styles.audioInfo}>
                    {editingId === playlist.id ? (
                      <form
                        className={styles.renameForm}
                        onSubmit={(event) => void handleEditSubmit(event, playlist.id)}
                      >
                        <input
                          className={styles.renameInput}
                          type="text"
                          value={editName}
                          onChange={(event) => setEditName(event.target.value)}
                          autoFocus
                        />
                        <input
                          className={styles.renameInput}
                          type="text"
                          value={editDescription}
                          onChange={(event) => setEditDescription(event.target.value)}
                          placeholder="Deskripsi"
                        />
                        <button className={styles.primaryButton} type="submit">
                          Simpan
                        </button>
                        <button
                          className={styles.secondaryButton}
                          type="button"
                          onClick={() => setEditingId(null)}
                        >
                          Batal
                        </button>
                      </form>
                    ) : (
                      <>
                        <strong className={styles.audioName}>{playlist.name}</strong>
                        <span className={styles.audioMeta}>
                          {playlist.itemCount} audio &middot; Total{' '}
                          {formatDuration(playlist.totalDurationMs)}
                          {playlist.description ? ` · ${playlist.description}` : ''}
                          {playlist.inUse ? ' · Digunakan jadwal' : ''}
                        </span>
                      </>
                    )}
                  </div>

                  <div className={styles.audioActions}>
                    <button
                      className={styles.primaryButton}
                      type="button"
                      onClick={() => void onPreviewPlaylist(playlist)}
                      disabled={playlist.itemCount === 0 || audioStatus === 'playing'}
                    >
                      Preview Playlist
                    </button>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => startEditing(playlist)}
                    >
                      Ubah Nama
                    </button>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => void onDeletePlaylist(playlist)}
                      disabled={playlist.inUse}
                    >
                      Hapus
                    </button>
                  </div>
                </div>

                <div className={styles.addItemRow}>
                  <select
                    className={styles.selectInput}
                    value={selectedAudioId}
                    onChange={(event) =>
                      setSelectedAudioByPlaylist((prev) => ({
                        ...prev,
                        [playlist.id]: Number.parseInt(event.target.value, 10)
                      }))
                    }
                    disabled={audioItems.length === 0}
                  >
                    {audioItems.length === 0 ? (
                      <option value="">Impor audio terlebih dahulu...</option>
                    ) : (
                      audioItems.map((audio) => (
                        <option key={audio.id} value={audio.id}>
                          {audio.name} ({formatDuration(audio.durationMs)})
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    className={styles.secondaryButton}
                    type="button"
                    disabled={selectedAudioId === ''}
                    onClick={() => {
                      if (typeof selectedAudioId === 'number') {
                        void onAddItem(playlist.id, selectedAudioId);
                      }
                    }}
                  >
                    + Tambah Audio
                  </button>
                </div>

                {playlist.items.length === 0 ? (
                  <p className={styles.emptyInline}>
                    Playlist masih kosong. Tambahkan minimal 1 audio untuk memutar preview.
                  </p>
                ) : (
                  <ol className={styles.playlistItems}>
                    {playlist.items.map((item, index) => (
                      <li key={item.id} className={styles.playlistItemRow}>
                        <span className={styles.playlistItemLabel}>
                          <strong>#{item.sequence}</strong> {item.audioName} &middot;{' '}
                          {formatDuration(item.durationMs)}
                          {!item.fileExists ? ' (File hilang)' : ''}
                        </span>
                        <div className={styles.audioActions}>
                          <button
                            className={styles.secondaryButton}
                            type="button"
                            onClick={() => void handleMoveItem(playlist, index, -1)}
                            disabled={index === 0}
                            title="Geser naik"
                          >
                            ↑
                          </button>
                          <button
                            className={styles.secondaryButton}
                            type="button"
                            onClick={() => void handleMoveItem(playlist, index, 1)}
                            disabled={index === playlist.items.length - 1}
                            title="Geser turun"
                          >
                            ↓
                          </button>
                          <button
                            className={styles.secondaryButton}
                            type="button"
                            onClick={() => void onRemoveItem(playlist.id, item.id)}
                          >
                            Keluarkan
                          </button>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
