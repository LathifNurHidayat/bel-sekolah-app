import { useEffect, useState } from 'react';
import { APP_NAME } from '@shared/constants/app';
import type {
  ActiveProfileResolution,
  AnnouncementItem,
  AppSettings,
  AppStatus,
  AudioItem,
  AudioPlaybackState,
  BackupArchiveInfo,
  BackupInspectionResult,
  ExecutionHistoryItem,
  PlaylistSummary,
  ScheduleItem,
  ScheduleProfileItem,
  SchedulerState,
  StorageInfo,
  TtsVoiceItem
} from '@shared/contracts/ipc';
import type {
  ScheduleActionPayloadInput,
  ScheduleCreateInput,
  ScheduleUpdateInput,
  SettingsUpdateInput
} from '@shared/schemas/ipc';
import {
  AppShell,
  type AppNotification,
  type NavigationSection
} from '@/components/ui/AppShell';
import { AnnouncementPanel } from '@/features/announcement/components/AnnouncementPanel';
import { AudioLibraryPanel } from '@/features/audio/components/AudioLibraryPanel';
import { DashboardPanel } from '@/features/dashboard/components/DashboardPanel';
import { PlaybackHistoryPanel } from '@/features/history/components/PlaybackHistoryPanel';
import { PlaylistPanel } from '@/features/playlist/components/PlaylistPanel';
import { SchedulePanel } from '@/features/schedule/components/SchedulePanel';
import { ScheduleProfilePanel } from '@/features/schedule/components/ScheduleProfilePanel';
import { SettingsPanel } from '@/features/settings/components/SettingsPanel';
import { ipcClient } from '@/lib/ipc-client';

function getTodayDateInputValue(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function App() {
  const runtimeInfo = ipcClient.app.getRuntimeInfo();
  const [activeSection, setActiveSection] = useState<NavigationSection>('dashboard');
  const [appStatus, setAppStatus] = useState<AppStatus | null>(null);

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
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [executions, setExecutions] = useState<ExecutionHistoryItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    masterVolume: 80,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta',
    systemTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta',
    startMinimized: false,
    minimizeToTray: true,
    autostart: false
  });
  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null);
  const [backups, setBackups] = useState<BackupArchiveInfo[]>([]);
  const [schedulerState, setSchedulerState] = useState<SchedulerState>({
    status: 'stopped',
    activeProfileForToday: null,
    nextEvent: null,
    lastExecution: null,
    recoveredInterruptedCount: 0,
    lastCalculatedAt: null,
    lastError: null
  });
  const [checkedDate, setCheckedDate] = useState<string>(getTodayDateInputValue);
  const [resolvedProfile, setResolvedProfile] = useState<ActiveProfileResolution | null>(null);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [generatingId, setGeneratingId] = useState<number | null>(null);

  function pushNotification(
    tone: AppNotification['tone'],
    title: string,
    message: string
  ): void {
    const id = Date.now() + Math.floor(Math.random() * 10000);
    setNotifications((prev) => [...prev.slice(-2), { id, tone, title, message }]);
    if (tone === 'success' || tone === 'info') {
      window.setTimeout(() => {
        setNotifications((prev) => prev.filter((item) => item.id !== id));
      }, 4500);
    }
  }

  function setFeedback(message: string | null): void {
    if (message) {
      pushNotification('success', 'Informasi', message);
    }
  }

  function setErrorMessage(message: string | null): void {
    if (message) {
      pushNotification('danger', 'Terjadi Kesalahan', message);
    }
  }

  async function refreshAllMediaData(targetDate = checkedDate): Promise<void> {
    const [
      audioRes,
      playlistRes,
      announcementRes,
      profileRes,
      resolveRes,
      scheduleRes,
      execRes,
      storageRes,
      backupsRes
    ] = await Promise.all([
      ipcClient.audio.list(),
      ipcClient.playlist.list(),
      ipcClient.announcement.list(),
      ipcClient.scheduleProfile.list(),
      ipcClient.scheduleProfile.resolveForDate({ date: targetDate }),
      ipcClient.schedule.list(),
      ipcClient.scheduler.listExecutions({ limit: 50 }),
      ipcClient.settings.getStorageInfo(),
      ipcClient.backup.list()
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

    if (scheduleRes.ok) {
      setSchedules(scheduleRes.data);
    } else {
      setErrorMessage(scheduleRes.error.message);
    }

    if (execRes.ok) {
      setExecutions(execRes.data);
    }

    if (storageRes.ok) {
      setStorageInfo(storageRes.data);
    }

    if (backupsRes.ok) {
      setBackups(backupsRes.data);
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
      } else {
        pushNotification('danger', 'Status Aplikasi', response.error.message);
      }
    });

    void ipcClient.audio.getState().then((response) => {
      if (active && response.ok) {
        setAudioState(response.data);
      }
    });

    void ipcClient.scheduler.getState().then((response) => {
      if (active && response.ok) {
        setSchedulerState(response.data);
      }
    });

    void Promise.all([
      ipcClient.audio.list(),
      ipcClient.playlist.list(),
      ipcClient.announcement.list(),
      ipcClient.announcement.listVoices(),
      ipcClient.scheduleProfile.list(),
      ipcClient.scheduleProfile.resolveForDate({ date: getTodayDateInputValue() }),
      ipcClient.schedule.list(),
      ipcClient.scheduler.listExecutions({ limit: 50 }),
      ipcClient.settings.get(),
      ipcClient.settings.getStorageInfo(),
      ipcClient.backup.list()
    ]).then(
      ([
        audioRes,
        playlistRes,
        announcementRes,
        voicesRes,
        profileRes,
        resolveRes,
        scheduleRes,
        execRes,
        settingsRes,
        storageRes,
        backupsRes
      ]) => {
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
        if (scheduleRes.ok) {
          setSchedules(scheduleRes.data);
        }
        if (execRes.ok) {
          setExecutions(execRes.data);
        }
        if (settingsRes.ok) {
          setSettings(settingsRes.data);
        }
        if (storageRes.ok) {
          setStorageInfo(storageRes.data);
        }
        if (backupsRes.ok) {
          setBackups(backupsRes.data);
        }
      }
    );

    const unsubscribeAudio = ipcClient.audio.onStateChanged((nextState) => {
      if (active) {
        setAudioState(nextState);
      }
    });

    const unsubscribeScheduler = ipcClient.scheduler.onStateChanged((nextState) => {
      if (!active) {
        return;
      }
      setSchedulerState(nextState);
      if (nextState.status !== 'executing') {
        void ipcClient.scheduler.listExecutions({ limit: 50 }).then((execRes) => {
          if (active && execRes.ok) {
            setExecutions(execRes.data);
          }
        });
      }
    });

    return () => {
      active = false;
      unsubscribeAudio();
      unsubscribeScheduler();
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

  async function handleCreateSchedule(input: ScheduleCreateInput): Promise<boolean> {
    setErrorMessage(null);
    const response = await ipcClient.schedule.create(input);
    if (!response.ok) {
      setErrorMessage(
        response.error.details?.name?.[0] ??
          response.error.details?.time?.[0] ??
          response.error.details?.weekdays?.[0] ??
          response.error.message
      );
      return false;
    }

    setFeedback(`Jadwal "${response.data.name}" (${response.data.time}) dibuat sebagai Draft.`);
    await refreshAllMediaData();
    return true;
  }

  async function handleUpdateSchedule(input: ScheduleUpdateInput): Promise<boolean> {
    setErrorMessage(null);
    const response = await ipcClient.schedule.update(input);
    if (!response.ok) {
      setErrorMessage(
        response.error.details?.name?.[0] ??
          response.error.details?.time?.[0] ??
          response.error.details?.weekdays?.[0] ??
          response.error.message
      );
      return false;
    }

    setFeedback(`Jadwal "${response.data.name}" diperbarui.`);
    await refreshAllMediaData();
    return true;
  }

  async function handleToggleScheduleActive(id: number, isActive: boolean) {
    setErrorMessage(null);
    const response = await ipcClient.schedule.setActive({ id, isActive });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback(
      `Jadwal "${response.data.name}" ${response.data.isActive ? 'diaktifkan' : 'dinonaktifkan'}.`
    );
    await refreshAllMediaData();
  }

  async function handleDeleteSchedule(schedule: ScheduleItem) {
    setErrorMessage(null);
    const response = await ipcClient.schedule.delete({ id: schedule.id });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback(`Jadwal "${schedule.name}" dihapus.`);
    await refreshAllMediaData();
  }

  async function handlePreviewScheduleActions(schedule: ScheduleItem) {
    setErrorMessage(null);
    setFeedback(`Memutar preview rangkaian aksi "${schedule.name}"...`);
    const response = await ipcClient.schedule.previewActions({ id: schedule.id });
    if (response.ok) {
      setAudioState(response.data);
      setFeedback(`Preview "${schedule.name}" selesai.`);
    } else {
      setErrorMessage(response.error.message);
    }
  }

  async function handleAddScheduleAction(
    scheduleId: number,
    action: ScheduleActionPayloadInput
  ): Promise<boolean> {
    setErrorMessage(null);
    const response = await ipcClient.schedule.addAction({ scheduleId, action });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return false;
    }

    setFeedback(`Aksi ditambahkan ke "${response.data.name}".`);
    await refreshAllMediaData();
    return true;
  }

  async function handleUpdateScheduleAction(
    scheduleId: number,
    actionId: number,
    action: ScheduleActionPayloadInput
  ): Promise<boolean> {
    setErrorMessage(null);
    const response = await ipcClient.schedule.updateAction({ scheduleId, actionId, action });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return false;
    }

    setFeedback(`Aksi pada "${response.data.name}" diperbarui.`);
    await refreshAllMediaData();
    return true;
  }

  async function handleRemoveScheduleAction(scheduleId: number, actionId: number) {
    setErrorMessage(null);
    const response = await ipcClient.schedule.removeAction({ scheduleId, actionId });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback('Aksi jadwal dihapus.');
    await refreshAllMediaData();
  }

  async function handleReorderScheduleActions(scheduleId: number, orderedActionIds: number[]) {
    setErrorMessage(null);
    const response = await ipcClient.schedule.reorderActions({ scheduleId, orderedActionIds });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback(`Urutan aksi "${response.data.name}" diperbarui.`);
    await refreshAllMediaData();
  }

  async function handleStartScheduler() {
    setErrorMessage(null);
    const response = await ipcClient.scheduler.start();
    if (response.ok) {
      setSchedulerState(response.data);
      setFeedback('Scheduler otomatis diaktifkan.');
    } else {
      setErrorMessage(response.error.message);
    }
  }

  async function handleStopScheduler() {
    setErrorMessage(null);
    const response = await ipcClient.scheduler.stop();
    if (response.ok) {
      setSchedulerState(response.data);
      setFeedback('Scheduler otomatis dihentikan.');
    } else {
      setErrorMessage(response.error.message);
    }
  }

  async function handleRecalculateScheduler() {
    setErrorMessage(null);
    const response = await ipcClient.scheduler.recalculate();
    if (response.ok) {
      setSchedulerState(response.data);
      setFeedback('Jadwal berikutnya berhasil dihitung ulang.');
    } else {
      setErrorMessage(response.error.message);
    }
  }

  async function handleRefreshExecutions() {
    const response = await ipcClient.scheduler.listExecutions({ limit: 50 });
    if (response.ok) {
      setExecutions(response.data);
    } else {
      setErrorMessage(response.error.message);
    }
  }

  async function handleSaveSettings(input: SettingsUpdateInput): Promise<boolean> {
    setErrorMessage(null);
    const response = await ipcClient.settings.update(input);
    if (!response.ok) {
      setErrorMessage(response.error.details?.timezone?.[0] ?? response.error.message);
      return false;
    }

    setSettings(response.data);
    setAudioState((prev) => ({ ...prev, volume: response.data.masterVolume }));
    setFeedback('Pengaturan aplikasi berhasil disimpan.');
    await handleRefreshStorageInfo();
    return true;
  }

  async function handleRefreshStorageInfo() {
    const response = await ipcClient.settings.getStorageInfo();
    if (response.ok) {
      setStorageInfo(response.data);
    } else {
      setErrorMessage(response.error.message);
    }
  }

  async function handleCreateBackup() {
    setErrorMessage(null);
    const response = await ipcClient.backup.create({ label: 'manual' });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback(`Backup "${response.data.fileName}" berhasil dibuat.`);
    await refreshAllMediaData();
  }

  async function handleExportBackup() {
    setErrorMessage(null);
    const response = await ipcClient.backup.exportToFile();
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    if (response.data) {
      setFeedback(`Backup berhasil diekspor ke "${response.data.filePath}".`);
      await handleRefreshStorageInfo();
    }
  }

  async function handleSelectBackupToInspect(): Promise<BackupInspectionResult | null> {
    setErrorMessage(null);
    const response = await ipcClient.backup.selectAndInspect();
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return null;
    }
    return response.data;
  }

  async function handleInspectLocalBackup(fileName: string): Promise<BackupInspectionResult | null> {
    setErrorMessage(null);
    const response = await ipcClient.backup.inspectLocal({ fileName });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return null;
    }
    return response.data;
  }

  async function handleRestoreBackup(filePath: string): Promise<boolean> {
    setErrorMessage(null);
    const response = await ipcClient.backup.restore({ filePath });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return false;
    }

    const [settingsRes, statusRes, schedulerRes, audioStateRes] = await Promise.all([
      ipcClient.settings.get(),
      ipcClient.app.getStatus(),
      ipcClient.scheduler.getState(),
      ipcClient.audio.getState()
    ]);
    if (settingsRes.ok) {
      setSettings(settingsRes.data);
    }
    if (statusRes.ok) {
      setAppStatus(statusRes.data);
    }
    if (schedulerRes.ok) {
      setSchedulerState(schedulerRes.data);
    }
    if (audioStateRes.ok) {
      setAudioState(audioStateRes.data);
    }

    await refreshAllMediaData();
    setFeedback(
      `Data berhasil dipulihkan (${response.data.restoredAudioCount} audio, ${response.data.restoredAnnouncementCount} pengumuman). Safety backup tersimpan.`
    );
    return true;
  }

  async function handleDeleteBackup(fileName: string) {
    setErrorMessage(null);
    const response = await ipcClient.backup.delete({ fileName });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      return;
    }

    setFeedback(`Backup "${fileName}" dihapus.`);
    await refreshAllMediaData();
  }

  return (
    <AppShell
      appName={runtimeInfo?.name ?? APP_NAME}
      schemaVersion={appStatus?.databaseReady ? appStatus.schemaVersion : null}
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      navCounts={{
        schedules: schedules.length,
        profiles: profiles.length,
        library: audioItems.length,
        playlists: playlists.length,
        announcements: announcements.length,
        history: executions.length
      }}
      schedulerState={schedulerState}
      audioState={audioState}
      timezoneLabel={settings.timezone}
      notifications={notifications}
      onDismissNotification={(id) =>
        setNotifications((prev) => prev.filter((item) => item.id !== id))
      }
    >
      {activeSection === 'dashboard' ? (
        <DashboardPanel
          schedulerState={schedulerState}
          audioState={audioState}
          audioItems={audioItems}
          schedules={schedules}
          recentExecutions={executions}
          onStartScheduler={() => void handleStartScheduler()}
          onStopScheduler={() => void handleStopScheduler()}
          onRecalculateScheduler={() => void handleRecalculateScheduler()}
          onVolumeChange={(volume) => void handleVolumeChange(volume)}
          onStopAudio={() => void handleStopAudio()}
          onPreviewAudio={(audio) => void handlePreviewAudio(audio)}
          onNavigate={setActiveSection}
        />
      ) : activeSection === 'library' ? (
        <AudioLibraryPanel
          items={audioItems}
          audioStatus={audioState.status}
          isImporting={isImporting}
          onImport={handleImportAudio}
          onPreview={handlePreviewAudio}
          onRename={handleRenameAudio}
          onDelete={handleDeleteAudio}
        />
      ) : activeSection === 'playlists' ? (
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
      ) : activeSection === 'announcements' ? (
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
      ) : activeSection === 'profiles' ? (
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
      ) : activeSection === 'schedules' ? (
        <SchedulePanel
          schedules={schedules}
          profiles={profiles}
          audioItems={audioItems}
          playlists={playlists}
          announcements={announcements}
          audioStatus={audioState.status}
          onCreateSchedule={handleCreateSchedule}
          onUpdateSchedule={handleUpdateSchedule}
          onToggleScheduleActive={handleToggleScheduleActive}
          onDeleteSchedule={handleDeleteSchedule}
          onPreviewActions={handlePreviewScheduleActions}
          onAddAction={handleAddScheduleAction}
          onUpdateAction={handleUpdateScheduleAction}
          onRemoveAction={handleRemoveScheduleAction}
          onReorderActions={handleReorderScheduleActions}
        />
      ) : activeSection === 'history' ? (
        <PlaybackHistoryPanel
          executions={executions}
          onRefresh={() => void handleRefreshExecutions()}
        />
      ) : (
        <SettingsPanel
          key={`${settings.masterVolume}-${settings.timezone}-${settings.startMinimized}-${settings.minimizeToTray}-${settings.autostart}`}
          settings={settings}
          storageInfo={storageInfo}
          backups={backups}
          onSaveSettings={handleSaveSettings}
          onRefreshStorageInfo={() => void handleRefreshStorageInfo()}
          onCreateBackup={handleCreateBackup}
          onExportBackup={handleExportBackup}
          onSelectBackupToInspect={handleSelectBackupToInspect}
          onInspectLocalBackup={handleInspectLocalBackup}
          onRestoreBackup={handleRestoreBackup}
          onDeleteBackup={handleDeleteBackup}
        />
      )}
    </AppShell>
  );
}
