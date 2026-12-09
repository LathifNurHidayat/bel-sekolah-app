import type {
  ActiveProfileResolution,
  AnnouncementItem,
  AppSettings,
  AppStatus,
  AudioItem,
  AudioPlaybackState,
  BackupArchiveInfo,
  BackupInspectionResult,
  IpcResponse,
  PlaylistSummary,
  RestoreBackupResult,
  ScheduleItem,
  SchedulePeriodItem,
  ScheduleProfileItem,
  ExecutionHistoryItem,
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

export interface AppRuntimeInfo {
  name: string;
  platform: NodeJS.Platform;
  versions: {
    electron: string;
    chrome: string;
    node: string;
  };
}

export interface SchoolBellAPI {
  app: {
    getRuntimeInfo(): AppRuntimeInfo;
    getStatus(): Promise<IpcResponse<AppStatus>>;
  };
  system: {
    ping(input: SystemPingInput): Promise<IpcResponse<SystemPingResult>>;
  };
  audio: {
    list(): Promise<IpcResponse<AudioItem[]>>;
    import(): Promise<IpcResponse<AudioItem | null>>;
    rename(input: AudioRenameInput): Promise<IpcResponse<AudioItem>>;
    delete(input: AudioIdInput): Promise<IpcResponse<{ id: number }>>;
    preview(input: AudioIdInput): Promise<IpcResponse<AudioPlaybackState>>;
    stop(): Promise<IpcResponse<AudioPlaybackState>>;
    setVolume(input: AudioSetVolumeInput): Promise<IpcResponse<AudioPlaybackState>>;
    getState(): Promise<IpcResponse<AudioPlaybackState>>;
    onStateChanged(callback: (state: AudioPlaybackState) => void): () => void;
  };
  playlist: {
    list(): Promise<IpcResponse<PlaylistSummary[]>>;
    create(input: PlaylistCreateInput): Promise<IpcResponse<PlaylistSummary>>;
    update(input: PlaylistUpdateInput): Promise<IpcResponse<PlaylistSummary>>;
    delete(input: PlaylistIdInput): Promise<IpcResponse<{ id: number }>>;
    addItem(input: PlaylistAddItemInput): Promise<IpcResponse<PlaylistSummary>>;
    removeItem(input: PlaylistRemoveItemInput): Promise<IpcResponse<PlaylistSummary>>;
    reorderItems(input: PlaylistReorderItemsInput): Promise<IpcResponse<PlaylistSummary>>;
    preview(input: PlaylistIdInput): Promise<IpcResponse<AudioPlaybackState>>;
  };
  announcement: {
    list(): Promise<IpcResponse<AnnouncementItem[]>>;
    listVoices(): Promise<IpcResponse<TtsVoiceItem[]>>;
    create(input: AnnouncementCreateInput): Promise<IpcResponse<AnnouncementItem>>;
    update(input: AnnouncementUpdateInput): Promise<IpcResponse<AnnouncementItem>>;
    delete(input: AnnouncementIdInput): Promise<IpcResponse<{ id: number }>>;
    generate(input: AnnouncementIdInput): Promise<IpcResponse<AnnouncementItem>>;
    preview(input: AnnouncementIdInput): Promise<IpcResponse<AudioPlaybackState>>;
  };
  scheduleProfile: {
    list(): Promise<IpcResponse<ScheduleProfileItem[]>>;
    create(input: ProfileCreateInput): Promise<IpcResponse<ScheduleProfileItem>>;
    update(input: ProfileUpdateInput): Promise<IpcResponse<ScheduleProfileItem>>;
    setActive(input: ProfileSetActiveInput): Promise<IpcResponse<ScheduleProfileItem>>;
    delete(input: ProfileIdInput): Promise<IpcResponse<{ id: number }>>;
    resolveForDate(
      input?: ProfileResolveForDateInput
    ): Promise<IpcResponse<ActiveProfileResolution | null>>;
    createPeriod(input: PeriodCreateInput): Promise<IpcResponse<SchedulePeriodItem>>;
    updatePeriod(input: PeriodUpdateInput): Promise<IpcResponse<SchedulePeriodItem>>;
    setPeriodActive(input: PeriodSetActiveInput): Promise<IpcResponse<SchedulePeriodItem>>;
    deletePeriod(input: PeriodIdInput): Promise<IpcResponse<{ id: number }>>;
  };
  schedule: {
    list(input?: ScheduleListInput): Promise<IpcResponse<ScheduleItem[]>>;
    create(input: ScheduleCreateInput): Promise<IpcResponse<ScheduleItem>>;
    update(input: ScheduleUpdateInput): Promise<IpcResponse<ScheduleItem>>;
    setActive(input: ScheduleSetActiveInput): Promise<IpcResponse<ScheduleItem>>;
    delete(input: ScheduleIdInput): Promise<IpcResponse<{ id: number }>>;
    addAction(input: ScheduleActionAddInput): Promise<IpcResponse<ScheduleItem>>;
    updateAction(input: ScheduleActionUpdateInput): Promise<IpcResponse<ScheduleItem>>;
    removeAction(input: ScheduleActionRemoveInput): Promise<IpcResponse<ScheduleItem>>;
    reorderActions(input: ScheduleActionReorderInput): Promise<IpcResponse<ScheduleItem>>;
    previewActions(input: ScheduleIdInput): Promise<IpcResponse<AudioPlaybackState>>;
  };
  scheduler: {
    getState(): Promise<IpcResponse<SchedulerState>>;
    start(): Promise<IpcResponse<SchedulerState>>;
    stop(): Promise<IpcResponse<SchedulerState>>;
    recalculate(): Promise<IpcResponse<SchedulerState>>;
    listExecutions(input?: SchedulerExecutionsListInput): Promise<IpcResponse<ExecutionHistoryItem[]>>;
    onStateChanged(callback: (state: SchedulerState) => void): () => void;
  };
  settings: {
    get(): Promise<IpcResponse<AppSettings>>;
    update(input: SettingsUpdateInput): Promise<IpcResponse<AppSettings>>;
    getStorageInfo(): Promise<IpcResponse<StorageInfo>>;
  };
  backup: {
    list(): Promise<IpcResponse<BackupArchiveInfo[]>>;
    create(input?: BackupCreateInput): Promise<IpcResponse<BackupArchiveInfo>>;
    exportToFile(): Promise<IpcResponse<BackupArchiveInfo | null>>;
    selectAndInspect(): Promise<IpcResponse<BackupInspectionResult | null>>;
    inspectLocal(input: BackupFileNameInput): Promise<IpcResponse<BackupInspectionResult>>;
    restore(input: BackupRestoreInput): Promise<IpcResponse<RestoreBackupResult>>;
    delete(input: BackupFileNameInput): Promise<IpcResponse<{ fileName: string }>>;
  };
}
