import { useEffect, useState } from 'react';
import { APP_NAME } from '@shared/constants/app';
import type {
  AppStatus,
  AudioItem,
  AudioPlaybackState,
  PlaylistSummary
} from '@shared/contracts/ipc';
import { AudioEngineBar } from '@/features/audio/components/AudioEngineBar';
import { AudioLibraryPanel } from '@/features/audio/components/AudioLibraryPanel';
import { PlaylistPanel } from '@/features/playlist/components/PlaylistPanel';
import { ipcClient } from '@/lib/ipc-client';
import styles from './App.module.css';

type ActiveTab = 'library' | 'playlists';

export function App() {
  const runtimeInfo = ipcClient.app.getRuntimeInfo();
  const [activeTab, setActiveTab] = useState<ActiveTab>('library');
  const [appStatus, setAppStatus] = useState<AppStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [audioState, setAudioState] = useState<AudioPlaybackState>({
    status: 'idle',
    volume: 80,
    currentFilePath: null,
    lastError: null
  });
  const [audioItems, setAudioItems] = useState<AudioItem[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  async function refreshAllAudioData(): Promise<void> {
    const [audioRes, playlistRes] = await Promise.all([
      ipcClient.audio.list(),
      ipcClient.playlist.list()
    ]);

    if (audioRes.ok) {
      setAudioItems(audioRes.data);
    } else {
      setErrorMessage(audioRes.error.message);
    }

    if (playlistRes.ok) {
      setPlaylists(playlistRes.data);
    } else {
      setErrorMessage(playlistRes.error.message);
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

    void Promise.all([ipcClient.audio.list(), ipcClient.playlist.list()]).then(
      ([audioRes, playlistRes]) => {
        if (!active) {
          return;
        }
        if (audioRes.ok) {
          setAudioItems(audioRes.data);
        }
        if (playlistRes.ok) {
          setPlaylists(playlistRes.data);
        }
      }
    );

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
    setErrorMessage(null);
    setFeedback(null);

    try {
      const response = await ipcClient.audio.import();
      if (!response.ok) {
        setErrorMessage(response.error.message);
        return;
      }

      if (response.data) {
        setFeedback(`Berhasil mengimpor "${response.data.name}".`);
        await refreshAllAudioData();
      }
    } finally {
      setIsImporting(false);
    }
  }

  async function handlePreviewAudio(item: AudioItem) {
    setErrorMessage(null);
    setFeedback(`Memutar preview "${item.name}"...`);

    const response = await ipcClient.audio.preview({ id: item.id });
    if (response.ok) {
      setAudioState(response.data);
      setFeedback(`Selesai memutar "${item.name}".`);
    } else {
      setErrorMessage(response.error.message);
      setFeedback(null);
    }
  }

  async function handleRenameAudio(id: number, name: string): Promise<boolean> {
    setErrorMessage(null);
    const response = await ipcClient.audio.rename({ id, name });
    if (!response.ok) {
      setErrorMessage(response.error.details?.name?.[0] ?? response.error.message);
      return false;
    }

    setFeedback(`Nama audio diperbarui menjadi "${response.data.name}".`);
    await refreshAllAudioData();
    return true;
  }

  async function handleDeleteAudio(item: AudioItem) {
    setErrorMessage(null);
    setFeedback(null);

    const response = await ipcClient.audio.delete({ id: item.id });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback(`Audio "${item.name}" dihapus.`);
    await refreshAllAudioData();
  }

  async function handleStopAudio() {
    setErrorMessage(null);
    const response = await ipcClient.audio.stop();
    if (response.ok) {
      setAudioState(response.data);
      setFeedback('Pemutaran dihentikan.');
    } else {
      setErrorMessage(response.error.message);
    }
  }

  async function handleVolumeChange(volume: number) {
    setAudioState((prev) => ({ ...prev, volume }));
    const response = await ipcClient.audio.setVolume({ volume });
    if (!response.ok) {
      setErrorMessage(response.error.message);
    }
  }

  async function handleCreatePlaylist(name: string, description: string | null): Promise<boolean> {
    setErrorMessage(null);
    const response = await ipcClient.playlist.create({ name, description });
    if (!response.ok) {
      setErrorMessage(response.error.details?.name?.[0] ?? response.error.message);
      return false;
    }

    setFeedback(`Playlist "${response.data.name}" dibuat.`);
    await refreshAllAudioData();
    return true;
  }

  async function handleUpdatePlaylist(
    id: number,
    name: string,
    description: string | null
  ): Promise<boolean> {
    setErrorMessage(null);
    const response = await ipcClient.playlist.update({ id, name, description });
    if (!response.ok) {
      setErrorMessage(response.error.details?.name?.[0] ?? response.error.message);
      return false;
    }

    setFeedback(`Playlist diperbarui menjadi "${response.data.name}".`);
    await refreshAllAudioData();
    return true;
  }

  async function handleDeletePlaylist(playlist: PlaylistSummary) {
    setErrorMessage(null);
    const response = await ipcClient.playlist.delete({ id: playlist.id });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback(`Playlist "${playlist.name}" dihapus.`);
    await refreshAllAudioData();
  }

  async function handleAddPlaylistItem(playlistId: number, audioId: number) {
    setErrorMessage(null);
    const response = await ipcClient.playlist.addItem({ playlistId, audioId });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback(`Audio ditambahkan ke playlist "${response.data.name}".`);
    await refreshAllAudioData();
  }

  async function handleRemovePlaylistItem(playlistId: number, itemId: number) {
    setErrorMessage(null);
    const response = await ipcClient.playlist.removeItem({ playlistId, itemId });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback(`Item dihapus dari playlist "${response.data.name}".`);
    await refreshAllAudioData();
  }

  async function handleReorderPlaylistItems(playlistId: number, orderedItemIds: number[]) {
    setErrorMessage(null);
    const response = await ipcClient.playlist.reorderItems({ playlistId, orderedItemIds });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    await refreshAllAudioData();
  }

  async function handlePreviewPlaylist(playlist: PlaylistSummary) {
    setErrorMessage(null);
    setFeedback(`Memutar playlist "${playlist.name}" secara berurutan...`);

    const response = await ipcClient.playlist.preview({ id: playlist.id });
    if (response.ok) {
      setAudioState(response.data);
      setFeedback(`Selesai memutar playlist "${playlist.name}".`);
    } else {
      setErrorMessage(response.error.message);
      setFeedback(null);
    }
  }

  return (
    <main className={styles.container}>
      <section className={styles.card}>
        <h1 className={styles.title}>{runtimeInfo?.name ?? APP_NAME}</h1>
        <p className={styles.subtitle}>
          Infrastruktur Audio, Playlist &amp; Antarmuka Pengujian (Milestone 2).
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

        <AudioEngineBar
          audioState={audioState}
          onVolumeChange={(volume) => void handleVolumeChange(volume)}
          onStop={() => void handleStopAudio()}
        />

        <div className={styles.tabBar} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'library'}
            className={activeTab === 'library' ? styles.tabActive : styles.tabButton}
            onClick={() => setActiveTab('library')}
          >
            Perpustakaan Audio ({audioItems.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'playlists'}
            className={activeTab === 'playlists' ? styles.tabActive : styles.tabButton}
            onClick={() => setActiveTab('playlists')}
          >
            Playlist &amp; Uji Sekuensial ({playlists.length})
          </button>
        </div>

        {feedback ? <p className={styles.feedbackText}>{feedback}</p> : null}
        {errorMessage ? <p className={styles.errorText}>{errorMessage}</p> : null}

        {activeTab === 'library' ? (
          <AudioLibraryPanel
            items={audioItems}
            audioStatus={audioState.status}
            isImporting={isImporting}
            onImport={handleImportAudio}
            onPreview={handlePreviewAudio}
            onRename={handleRenameAudio}
            onDelete={handleDeleteAudio}
          />
        ) : (
          <PlaylistPanel
            playlists={playlists}
            audioItems={audioItems}
            audioStatus={audioState.status}
            onCreatePlaylist={handleCreatePlaylist}
            onUpdatePlaylist={handleUpdatePlaylist}
            onDeletePlaylist={handleDeletePlaylist}
            onAddItem={handleAddPlaylistItem}
            onRemoveItem={handleRemovePlaylistItem}
            onReorderItems={handleReorderPlaylistItems}
            onPreviewPlaylist={handlePreviewPlaylist}
          />
        )}
      </section>
    </main>
  );
}
