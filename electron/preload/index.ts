import { contextBridge, ipcRenderer } from 'electron';
import { APP_NAME } from '@shared/constants/app';
import { IPC_CHANNELS } from '@shared/constants/ipc';
import type { SchoolBellAPI } from '@shared/contracts/api';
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
  IpcResponse,
  PlaylistSummary,
  RestoreBackupResult,
  ScheduleItem,
  SchedulePeriodItem,
  ScheduleProfileItem,
  SchedulerState,
  StorageInfo,
  SystemPingResult,
  TtsVoiceItem
} from '@shared/contracts/ipc';
import type {
  AnnouncementCreateInput,
  AnnouncementIdInput,
  AnnouncementUpdateInput,
  AudioIdInput,
  AudioRenameInput,
  AudioSetVolumeInput,
  BackupCreateInput,
  BackupFileNameInput,
  BackupRestoreInput,
  PeriodCreateInput,
  PeriodIdInput,
  PeriodSetActiveInput,
  PeriodUpdateInput,
  PlaylistAddItemInput,
  PlaylistCreateInput,
  PlaylistIdInput,
  PlaylistRemoveItemInput,
  PlaylistReorderItemsInput,
  PlaylistUpdateInput,
  ProfileCreateInput,
  ProfileIdInput,
  ProfileResolveForDateInput,
  ProfileSetActiveInput,
  ProfileUpdateInput,
  ScheduleActionAddInput,
  ScheduleActionRemoveInput,
  ScheduleActionReorderInput,
  ScheduleActionUpdateInput,
  ScheduleCreateInput,
  ScheduleIdInput,
  ScheduleListInput,
  ScheduleSetActiveInput,
  ScheduleUpdateInput,
  SchedulerExecutionsListInput,
  SettingsUpdateInput,
  SystemPingInput
} from '@shared/schemas/ipc';

const api: SchoolBellAPI = {
  app: {
    getRuntimeInfo: () => ({
      name: APP_NAME,
      platform: process.platform,
      versions: {
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node
      }
    }),
    getStatus: (): Promise<IpcResponse<AppStatus>> =>
      ipcRenderer.invoke(IPC_CHANNELS.APP_GET_STATUS)
  },
  system: {
    ping: (input: SystemPingInput): Promise<IpcResponse<SystemPingResult>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_PING, input)
  },
  audio: {
    list: (): Promise<IpcResponse<AudioItem[]>> => ipcRenderer.invoke(IPC_CHANNELS.AUDIO_LIST),
    import: (): Promise<IpcResponse<AudioItem | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIO_IMPORT),
    rename: (input: AudioRenameInput): Promise<IpcResponse<AudioItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIO_RENAME, input),
    delete: (input: AudioIdInput): Promise<IpcResponse<{ id: number }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIO_DELETE, input),
    preview: (input: AudioIdInput): Promise<IpcResponse<AudioPlaybackState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIO_PREVIEW, input),
    stop: (): Promise<IpcResponse<AudioPlaybackState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIO_STOP),
    setVolume: (input: AudioSetVolumeInput): Promise<IpcResponse<AudioPlaybackState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIO_SET_VOLUME, input),
    getState: (): Promise<IpcResponse<AudioPlaybackState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIO_GET_STATE),
    onStateChanged: (callback: (state: AudioPlaybackState) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, state: AudioPlaybackState) => {
        callback(state);
      };
      ipcRenderer.on(IPC_CHANNELS.AUDIO_STATE_CHANGED, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.AUDIO_STATE_CHANGED, listener);
      };
    }
  },
  playlist: {
    list: (): Promise<IpcResponse<PlaylistSummary[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYLIST_LIST),
    create: (input: PlaylistCreateInput): Promise<IpcResponse<PlaylistSummary>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYLIST_CREATE, input),
    update: (input: PlaylistUpdateInput): Promise<IpcResponse<PlaylistSummary>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYLIST_UPDATE, input),
    delete: (input: PlaylistIdInput): Promise<IpcResponse<{ id: number }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYLIST_DELETE, input),
    addItem: (input: PlaylistAddItemInput): Promise<IpcResponse<PlaylistSummary>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYLIST_ADD_ITEM, input),
    removeItem: (input: PlaylistRemoveItemInput): Promise<IpcResponse<PlaylistSummary>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYLIST_REMOVE_ITEM, input),
    reorderItems: (input: PlaylistReorderItemsInput): Promise<IpcResponse<PlaylistSummary>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYLIST_REORDER_ITEMS, input),
    preview: (input: PlaylistIdInput): Promise<IpcResponse<AudioPlaybackState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYLIST_PREVIEW, input)
  },
  announcement: {
    list: (): Promise<IpcResponse<AnnouncementItem[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.ANNOUNCEMENT_LIST),
    listVoices: (): Promise<IpcResponse<TtsVoiceItem[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.ANNOUNCEMENT_VOICES),
    create: (input: AnnouncementCreateInput): Promise<IpcResponse<AnnouncementItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.ANNOUNCEMENT_CREATE, input),
    update: (input: AnnouncementUpdateInput): Promise<IpcResponse<AnnouncementItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.ANNOUNCEMENT_UPDATE, input),
    delete: (input: AnnouncementIdInput): Promise<IpcResponse<{ id: number }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.ANNOUNCEMENT_DELETE, input),
    generate: (input: AnnouncementIdInput): Promise<IpcResponse<AnnouncementItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.ANNOUNCEMENT_GENERATE, input),
    preview: (input: AnnouncementIdInput): Promise<IpcResponse<AudioPlaybackState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.ANNOUNCEMENT_PREVIEW, input)
  },
  scheduleProfile: {
    list: (): Promise<IpcResponse<ScheduleProfileItem[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PROFILE_LIST),
    create: (input: ProfileCreateInput): Promise<IpcResponse<ScheduleProfileItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PROFILE_CREATE, input),
    update: (input: ProfileUpdateInput): Promise<IpcResponse<ScheduleProfileItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PROFILE_UPDATE, input),
    setActive: (input: ProfileSetActiveInput): Promise<IpcResponse<ScheduleProfileItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PROFILE_SET_ACTIVE, input),
    delete: (input: ProfileIdInput): Promise<IpcResponse<{ id: number }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PROFILE_DELETE, input),
    resolveForDate: (
      input?: ProfileResolveForDateInput
    ): Promise<IpcResponse<ActiveProfileResolution | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PROFILE_RESOLVE_FOR_DATE, input),
    createPeriod: (input: PeriodCreateInput): Promise<IpcResponse<SchedulePeriodItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PERIOD_CREATE, input),
    updatePeriod: (input: PeriodUpdateInput): Promise<IpcResponse<SchedulePeriodItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PERIOD_UPDATE, input),
    setPeriodActive: (input: PeriodSetActiveInput): Promise<IpcResponse<SchedulePeriodItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PERIOD_SET_ACTIVE, input),
    deletePeriod: (input: PeriodIdInput): Promise<IpcResponse<{ id: number }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PERIOD_DELETE, input)
  },
  schedule: {
    list: (input?: ScheduleListInput): Promise<IpcResponse<ScheduleItem[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULE_LIST, input),
    create: (input: ScheduleCreateInput): Promise<IpcResponse<ScheduleItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULE_CREATE, input),
    update: (input: ScheduleUpdateInput): Promise<IpcResponse<ScheduleItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULE_UPDATE, input),
    setActive: (input: ScheduleSetActiveInput): Promise<IpcResponse<ScheduleItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULE_SET_ACTIVE, input),
    delete: (input: ScheduleIdInput): Promise<IpcResponse<{ id: number }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULE_DELETE, input),
    addAction: (input: ScheduleActionAddInput): Promise<IpcResponse<ScheduleItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULE_ACTION_ADD, input),
    updateAction: (input: ScheduleActionUpdateInput): Promise<IpcResponse<ScheduleItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULE_ACTION_UPDATE, input),
    removeAction: (input: ScheduleActionRemoveInput): Promise<IpcResponse<ScheduleItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULE_ACTION_REMOVE, input),
    reorderActions: (input: ScheduleActionReorderInput): Promise<IpcResponse<ScheduleItem>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULE_ACTION_REORDER, input),
    previewActions: (input: ScheduleIdInput): Promise<IpcResponse<AudioPlaybackState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULE_PREVIEW_ACTIONS, input)
  },
  scheduler: {
    getState: (): Promise<IpcResponse<SchedulerState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULER_GET_STATE),
    start: (): Promise<IpcResponse<SchedulerState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULER_START),
    stop: (): Promise<IpcResponse<SchedulerState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULER_STOP),
    recalculate: (): Promise<IpcResponse<SchedulerState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULER_RECALCULATE),
    listExecutions: (
      input?: SchedulerExecutionsListInput
    ): Promise<IpcResponse<ExecutionHistoryItem[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULER_LIST_EXECUTIONS, input),
    onStateChanged: (callback: (state: SchedulerState) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, state: SchedulerState) => {
        callback(state);
      };
      ipcRenderer.on(IPC_CHANNELS.SCHEDULER_STATE_CHANGED, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.SCHEDULER_STATE_CHANGED, listener);
      };
    }
  },
  settings: {
    get: (): Promise<IpcResponse<AppSettings>> => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET),
    update: (input: SettingsUpdateInput): Promise<IpcResponse<AppSettings>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, input),
    getStorageInfo: (): Promise<IpcResponse<StorageInfo>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET_STORAGE_INFO)
  },
  backup: {
    list: (): Promise<IpcResponse<BackupArchiveInfo[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_LIST),
    create: (input?: BackupCreateInput): Promise<IpcResponse<BackupArchiveInfo>> =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_CREATE, input),
    exportToFile: (): Promise<IpcResponse<BackupArchiveInfo | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_EXPORT),
    selectAndInspect: (): Promise<IpcResponse<BackupInspectionResult | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_SELECT_AND_INSPECT),
    inspectLocal: (input: BackupFileNameInput): Promise<IpcResponse<BackupInspectionResult>> =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_INSPECT_LOCAL, input),
    restore: (input: BackupRestoreInput): Promise<IpcResponse<RestoreBackupResult>> =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_RESTORE, input),
    delete: (input: BackupFileNameInput): Promise<IpcResponse<{ fileName: string }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_DELETE, input)
  }
};

contextBridge.exposeInMainWorld('schoolBellAPI', api);
