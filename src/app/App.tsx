import { useEffect, useState } from 'react';
import { APP_NAME } from '@shared/constants/app';
import type {
  ActiveProfileResolution,
  AnnouncementItem,
  AppStatus,
  AudioItem,
  AudioPlaybackState,
  PlaylistSummary,
  ScheduleProfileItem,
  TtsVoiceItem
} from '@shared/contracts/ipc';
import { AnnouncementPanel } from '@/features/announcement/components/AnnouncementPanel';
import { AudioEngineBar } from '@/features/audio/components/AudioEngineBar';
import { AudioLibraryPanel } from '@/features/audio/components/AudioLibraryPanel';
import { PlaylistPanel } from '@/features/playlist/components/PlaylistPanel';
import { ScheduleProfilePanel } from '@/features/schedule/components/ScheduleProfilePanel';
import { ipcClient } from '@/lib/ipc-client';
import styles from './App.module.css';

type ActiveTab = 'library' | 'playlists' | 'announcements' | 'profiles';

function getTodayDateInputValue(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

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
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [ttsVoices, setTtsVoices] = useState<TtsVoiceItem[]>([]);
  const [profiles, setProfiles] = useState<ScheduleProfileItem[]>([]);
  const [checkedDate, setCheckedDate] = useState<string>(getTodayDateInputValue);
  const [resolvedProfile, setResolvedProfile] = useState<ActiveProfileResolution | null>(null);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [generatingId, setGeneratingId] = useState<number | null>(null);

  async function refreshAllMediaData(targetDate = checkedDate): Promise<void> {
    const [audioRes, playlistRes, announcementRes, profileRes, resolveRes] = await Promise.all([
      ipcClient.audio.list(),
      ipcClient.playlist.list(),
      ipcClient.announcement.list(),
      ipcClient.scheduleProfile.list(),
      ipcClient.scheduleProfile.resolveForDate({ date: targetDate })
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

    if (announcementRes.ok) {
      setAnnouncements(announcementRes.data);
    } else {
      setErrorMessage(announcementRes.error.message);
    }

    if (profileRes.ok) {
      setProfiles(profileRes.data);
    } else {
      setErrorMessage(profileRes.error.message);
    }

    if (resolveRes.ok) {
      setResolvedProfile(resolveRes.data);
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

    void Promise.all([
      ipcClient.audio.list(),
      ipcClient.playlist.list(),
      ipcClient.announcement.list(),
      ipcClient.announcement.listVoices(),
      ipcClient.scheduleProfile.list(),
      ipcClient.scheduleProfile.resolveForDate({ date: getTodayDateInputValue() })
    ]).then(([audioRes, playlistRes, announcementRes, voicesRes, profileRes, resolveRes]) => {
      if (!active) {
        return;
      }
      if (audioRes.ok) {
        setAudioItems(audioRes.data);
      }
      if (playlistRes.ok) {
        setPlaylists(playlistRes.data);
      }
      if (announcementRes.ok) {
        setAnnouncements(announcementRes.data);
      }
      if (voicesRes.ok) {
        setTtsVoices(voicesRes.data);
      }
      if (profileRes.ok) {
        setProfiles(profileRes.data);
      }
      if (resolveRes.ok) {
        setResolvedProfile(resolveRes.data);
      }
    });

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
        await refreshAllMediaData();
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
    await refreshAllMediaData();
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
    await refreshAllMediaData();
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
    await refreshAllMediaData();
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
    await refreshAllMediaData();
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
    await refreshAllMediaData();
  }

  async function handleAddPlaylistItem(playlistId: number, audioId: number) {
    setErrorMessage(null);
    const response = await ipcClient.playlist.addItem({ playlistId, audioId });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback(`Audio ditambahkan ke playlist "${response.data.name}".`);
    await refreshAllMediaData();
  }

  async function handleRemovePlaylistItem(playlistId: number, itemId: number) {
    setErrorMessage(null);
    const response = await ipcClient.playlist.removeItem({ playlistId, itemId });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback(`Item dihapus dari playlist "${response.data.name}".`);
    await refreshAllMediaData();
  }

  async function handleReorderPlaylistItems(playlistId: number, orderedItemIds: number[]) {
    setErrorMessage(null);
    const response = await ipcClient.playlist.reorderItems({ playlistId, orderedItemIds });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    await refreshAllMediaData();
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

  async function handleCreateAnnouncement(input: {
    name: string;
    textContent: string;
    language: string;
    voiceId: string;
    speed: number;
  }): Promise<boolean> {
    setErrorMessage(null);
    const response = await ipcClient.announcement.create(input);
    if (!response.ok) {
      setErrorMessage(
        response.error.details?.name?.[0] ??
          response.error.details?.textContent?.[0] ??
          response.error.message
      );
      return false;
    }

    setFeedback(`Pengumuman "${response.data.name}" disimpan. Klik Generate Audio untuk sintesis.`);
    await refreshAllMediaData();
    return true;
  }

  async function handleUpdateAnnouncement(input: {
    id: number;
    name: string;
    textContent: string;
    language: string;
    voiceId: string;
    speed: number;
  }): Promise<boolean> {
    setErrorMessage(null);
    const response = await ipcClient.announcement.update(input);
    if (!response.ok) {
      setErrorMessage(
        response.error.details?.name?.[0] ??
          response.error.details?.textContent?.[0] ??
          response.error.message
      );
      return false;
    }

    setFeedback(`Pengumuman "${response.data.name}" diperbarui.`);
    await refreshAllMediaData();
    return true;
  }

  async function handleGenerateAnnouncement(item: AnnouncementItem) {
    setGeneratingId(item.id);
    setErrorMessage(null);
    setFeedback(`Mensintesis suara offline untuk "${item.name}"...`);

    try {
      const response = await ipcClient.announcement.generate({ id: item.id });
      if (response.ok) {
        setFeedback(`Audio pengumuman "${response.data.name}" berhasil dibuat.`);
      } else {
        setErrorMessage(response.error.message);
        setFeedback(null);
      }
      await refreshAllMediaData();
    } finally {
      setGeneratingId(null);
    }
  }

  async function handlePreviewAnnouncement(item: AnnouncementItem) {
    setErrorMessage(null);
    setFeedback(`Memutar pengumuman "${item.name}"...`);

    const response = await ipcClient.announcement.preview({ id: item.id });
    if (response.ok) {
      setAudioState(response.data);
      setFeedback(`Selesai memutar pengumuman "${item.name}".`);
    } else {
      setErrorMessage(response.error.message);
      setFeedback(null);
    }
  }

  async function handleDeleteAnnouncement(item: AnnouncementItem) {
    setErrorMessage(null);
    const response = await ipcClient.announcement.delete({ id: item.id });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback(`Pengumuman "${item.name}" dihapus.`);
    await refreshAllMediaData();
  }

  async function handleCheckProfileDate(date: string) {
    setCheckedDate(date);
    setErrorMessage(null);
    const response = await ipcClient.scheduleProfile.resolveForDate({ date });
    if (response.ok) {
      setResolvedProfile(response.data);
    } else {
      setErrorMessage(response.error.message);
    }
  }

  async function handleCreateProfile(name: string, description: string | null): Promise<boolean> {
    setErrorMessage(null);
    const response = await ipcClient.scheduleProfile.create({ name, description });
    if (!response.ok) {
      setErrorMessage(response.error.details?.name?.[0] ?? response.error.message);
      return false;
    }

    setFeedback(`Profil "${response.data.name}" dibuat.`);
    await refreshAllMediaData();
    return true;
  }

  async function handleUpdateProfile(
    id: number,
    name: string,
    description: string | null
  ): Promise<boolean> {
    setErrorMessage(null);
    const response = await ipcClient.scheduleProfile.update({ id, name, description });
    if (!response.ok) {
      setErrorMessage(response.error.details?.name?.[0] ?? response.error.message);
      return false;
    }

    setFeedback(`Profil diperbarui menjadi "${response.data.name}".`);
    await refreshAllMediaData();
    return true;
  }

  async function handleToggleProfileActive(id: number, isActive: boolean) {
    setErrorMessage(null);
    const response = await ipcClient.scheduleProfile.setActive({ id, isActive });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback(
      `Profil "${response.data.name}" ${response.data.isActive ? 'diaktifkan' : 'dinonaktifkan'}.`
    );
    await refreshAllMediaData();
  }

  async function handleDeleteProfile(profile: ScheduleProfileItem) {
    setErrorMessage(null);
    const response = await ipcClient.scheduleProfile.delete({ id: profile.id });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback(`Profil "${profile.name}" dihapus.`);
    await refreshAllMediaData();
  }

  async function handleCreatePeriod(
    profileId: number,
    startDate: string,
    endDate: string
  ): Promise<boolean> {
    setErrorMessage(null);
    const response = await ipcClient.scheduleProfile.createPeriod({
      profileId,
      startDate,
      endDate
    });
    if (!response.ok) {
      setErrorMessage(
        response.error.details?.endDate?.[0] ??
          response.error.details?.startDate?.[0] ??
          response.error.message
      );
      return false;
    }

    setFeedback(`Periode ${response.data.startDate} s/d ${response.data.endDate} ditambahkan.`);
    await refreshAllMediaData();
    return true;
  }

  async function handleUpdatePeriod(
    id: number,
    startDate: string,
    endDate: string,
    isActive: boolean
  ): Promise<boolean> {
    setErrorMessage(null);
    const response = await ipcClient.scheduleProfile.updatePeriod({
      id,
      startDate,
      endDate,
      isActive
    });
    if (!response.ok) {
      setErrorMessage(
        response.error.details?.endDate?.[0] ??
          response.error.details?.startDate?.[0] ??
          response.error.message
      );
      return false;
    }

    setFeedback(`Periode diperbarui (${response.data.startDate} s/d ${response.data.endDate}).`);
    await refreshAllMediaData();
    return true;
  }

  async function handleTogglePeriodActive(id: number, isActive: boolean) {
    setErrorMessage(null);
    const response = await ipcClient.scheduleProfile.setPeriodActive({ id, isActive });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback(`Status periode diperbarui.`);
    await refreshAllMediaData();
  }

  async function handleDeletePeriod(periodId: number) {
    setErrorMessage(null);
    const response = await ipcClient.scheduleProfile.deletePeriod({ id: periodId });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback('Periode dihapus.');
    await refreshAllMediaData();
  }

  return (
    <main className={styles.container}>
      <section className={styles.card}>
        <h1 className={styles.title}>{runtimeInfo?.name ?? APP_NAME}</h1>
        <p className={styles.subtitle}>
          Audio, Playlist &amp; Pengumuman TTS Offline (Milestone 2 &amp; 3).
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
            Playlist ({playlists.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'announcements'}
            className={activeTab === 'announcements' ? styles.tabActive : styles.tabButton}
            onClick={() => setActiveTab('announcements')}
          >
            Pengumuman TTS ({announcements.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'profiles'}
            className={activeTab === 'profiles' ? styles.tabActive : styles.tabButton}
            onClick={() => setActiveTab('profiles')}
          >
            Profil &amp; Periode ({profiles.length})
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
        ) : activeTab === 'playlists' ? (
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
        ) : activeTab === 'announcements' ? (
          <AnnouncementPanel
            announcements={announcements}
            voices={ttsVoices}
            audioStatus={audioState.status}
            generatingId={generatingId}
            onCreate={handleCreateAnnouncement}
            onUpdate={handleUpdateAnnouncement}
            onGenerate={handleGenerateAnnouncement}
            onPreview={handlePreviewAnnouncement}
            onDelete={handleDeleteAnnouncement}
          />
        ) : (
          <ScheduleProfilePanel
            profiles={profiles}
            resolvedProfile={resolvedProfile}
            checkedDate={checkedDate}
            onCheckDate={handleCheckProfileDate}
            onCreateProfile={handleCreateProfile}
            onUpdateProfile={handleUpdateProfile}
            onToggleProfileActive={handleToggleProfileActive}
            onDeleteProfile={handleDeleteProfile}
            onCreatePeriod={handleCreatePeriod}
            onUpdatePeriod={handleUpdatePeriod}
            onTogglePeriodActive={handleTogglePeriodActive}
            onDeletePeriod={handleDeletePeriod}
          />
        )}
      </section>
    </main>
  );
}
