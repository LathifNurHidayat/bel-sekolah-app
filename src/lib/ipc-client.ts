import type { AppRuntimeInfo, SchoolBellAPI } from '@shared/contracts/api';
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

function getPreloadApi(): SchoolBellAPI | null {
  if (typeof window === 'undefined' || !window.schoolBellAPI) {
    return null;
  }

  return window.schoolBellAPI;
}

function bridgeUnavailableResponse<T>(): IpcResponse<T> {
  return {
    ok: false,
    error: {
      code: 'SYSTEM_ERROR',
      message: 'Electron preload bridge tidak tersedia.'
    }
  };
}

export function isIpcBridgeAvailable(): boolean {
  return getPreloadApi() !== null;
}

export const ipcClient = {
  app: {
    getRuntimeInfo(): AppRuntimeInfo | null {
      return getPreloadApi()?.app.getRuntimeInfo() ?? null;
    },
    async getStatus(): Promise<IpcResponse<AppStatus>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.app.getStatus();
    }
  },
  system: {
    async ping(input: SystemPingInput): Promise<IpcResponse<SystemPingResult>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.system.ping(input);
    }
  },
  audio: {
    async list(): Promise<IpcResponse<AudioItem[]>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.audio.list();
    },
    async import(): Promise<IpcResponse<AudioItem | null>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.audio.import();
    },
    async rename(input: AudioRenameInput): Promise<IpcResponse<AudioItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.audio.rename(input);
    },
    async delete(input: AudioIdInput): Promise<IpcResponse<{ id: number }>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.audio.delete(input);
    },
    async preview(input: AudioIdInput): Promise<IpcResponse<AudioPlaybackState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.audio.preview(input);
    },
    async stop(): Promise<IpcResponse<AudioPlaybackState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.audio.stop();
    },
    async setVolume(input: AudioSetVolumeInput): Promise<IpcResponse<AudioPlaybackState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.audio.setVolume(input);
    },
    async getState(): Promise<IpcResponse<AudioPlaybackState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.audio.getState();
    },
    onStateChanged(callback: (state: AudioPlaybackState) => void): () => void {
      const api = getPreloadApi();
      if (!api) {
        return () => {};
      }
      return api.audio.onStateChanged(callback);
    }
  },
  playlist: {
    async list(): Promise<IpcResponse<PlaylistSummary[]>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.playlist.list();
    },
    async create(input: PlaylistCreateInput): Promise<IpcResponse<PlaylistSummary>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.playlist.create(input);
    },
    async update(input: PlaylistUpdateInput): Promise<IpcResponse<PlaylistSummary>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.playlist.update(input);
    },
    async delete(input: PlaylistIdInput): Promise<IpcResponse<{ id: number }>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.playlist.delete(input);
    },
    async addItem(input: PlaylistAddItemInput): Promise<IpcResponse<PlaylistSummary>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.playlist.addItem(input);
    },
    async removeItem(input: PlaylistRemoveItemInput): Promise<IpcResponse<PlaylistSummary>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.playlist.removeItem(input);
    },
    async reorderItems(input: PlaylistReorderItemsInput): Promise<IpcResponse<PlaylistSummary>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.playlist.reorderItems(input);
    },
    async preview(input: PlaylistIdInput): Promise<IpcResponse<AudioPlaybackState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.playlist.preview(input);
    }
  },
  announcement: {
    async list(): Promise<IpcResponse<AnnouncementItem[]>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.announcement.list();
    },
    async listVoices(): Promise<IpcResponse<TtsVoiceItem[]>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.announcement.listVoices();
    },
    async create(input: AnnouncementCreateInput): Promise<IpcResponse<AnnouncementItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.announcement.create(input);
    },
    async update(input: AnnouncementUpdateInput): Promise<IpcResponse<AnnouncementItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.announcement.update(input);
    },
    async delete(input: AnnouncementIdInput): Promise<IpcResponse<{ id: number }>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.announcement.delete(input);
    },
    async generate(input: AnnouncementIdInput): Promise<IpcResponse<AnnouncementItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.announcement.generate(input);
    },
    async preview(input: AnnouncementIdInput): Promise<IpcResponse<AudioPlaybackState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.announcement.preview(input);
    }
  },
  scheduleProfile: {
    async list(): Promise<IpcResponse<ScheduleProfileItem[]>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.scheduleProfile.list();
    },
    async create(input: ProfileCreateInput): Promise<IpcResponse<ScheduleProfileItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.scheduleProfile.create(input);
    },
    async update(input: ProfileUpdateInput): Promise<IpcResponse<ScheduleProfileItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.scheduleProfile.update(input);
    },
    async setActive(input: ProfileSetActiveInput): Promise<IpcResponse<ScheduleProfileItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.scheduleProfile.setActive(input);
    },
    async delete(input: ProfileIdInput): Promise<IpcResponse<{ id: number }>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.scheduleProfile.delete(input);
    },
    async resolveForDate(
      input?: ProfileResolveForDateInput
    ): Promise<IpcResponse<ActiveProfileResolution | null>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.scheduleProfile.resolveForDate(input);
    },
    async createPeriod(input: PeriodCreateInput): Promise<IpcResponse<SchedulePeriodItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.scheduleProfile.createPeriod(input);
    },
    async updatePeriod(input: PeriodUpdateInput): Promise<IpcResponse<SchedulePeriodItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.scheduleProfile.updatePeriod(input);
    },
    async setPeriodActive(input: PeriodSetActiveInput): Promise<IpcResponse<SchedulePeriodItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.scheduleProfile.setPeriodActive(input);
    },
    async deletePeriod(input: PeriodIdInput): Promise<IpcResponse<{ id: number }>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.scheduleProfile.deletePeriod(input);
    }
  },
  schedule: {
    async list(input?: ScheduleListInput): Promise<IpcResponse<ScheduleItem[]>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.schedule.list(input);
    },
    async create(input: ScheduleCreateInput): Promise<IpcResponse<ScheduleItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.schedule.create(input);
    },
    async update(input: ScheduleUpdateInput): Promise<IpcResponse<ScheduleItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.schedule.update(input);
    },
    async setActive(input: ScheduleSetActiveInput): Promise<IpcResponse<ScheduleItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.schedule.setActive(input);
    },
    async delete(input: ScheduleIdInput): Promise<IpcResponse<{ id: number }>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.schedule.delete(input);
    },
    async addAction(input: ScheduleActionAddInput): Promise<IpcResponse<ScheduleItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.schedule.addAction(input);
    },
    async updateAction(input: ScheduleActionUpdateInput): Promise<IpcResponse<ScheduleItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.schedule.updateAction(input);
    },
    async removeAction(input: ScheduleActionRemoveInput): Promise<IpcResponse<ScheduleItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.schedule.removeAction(input);
    },
    async reorderActions(input: ScheduleActionReorderInput): Promise<IpcResponse<ScheduleItem>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.schedule.reorderActions(input);
    },
    async previewActions(input: ScheduleIdInput): Promise<IpcResponse<AudioPlaybackState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.schedule.previewActions(input);
    }
  },
  scheduler: {
    async getState(): Promise<IpcResponse<SchedulerState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.scheduler.getState();
    },
    async start(): Promise<IpcResponse<SchedulerState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.scheduler.start();
    },
    async stop(): Promise<IpcResponse<SchedulerState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.scheduler.stop();
    },
    async recalculate(): Promise<IpcResponse<SchedulerState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.scheduler.recalculate();
    },
    async listExecutions(
      input?: SchedulerExecutionsListInput
    ): Promise<IpcResponse<ExecutionHistoryItem[]>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.scheduler.listExecutions(input);
    },
    onStateChanged(callback: (state: SchedulerState) => void): () => void {
      const api = getPreloadApi();
      if (!api) {
        return () => {};
      }
      return api.scheduler.onStateChanged(callback);
    }
  },
  settings: {
    async get(): Promise<IpcResponse<AppSettings>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.settings.get();
    },
    async update(input: SettingsUpdateInput): Promise<IpcResponse<AppSettings>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.settings.update(input);
    },
    async getStorageInfo(): Promise<IpcResponse<StorageInfo>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.settings.getStorageInfo();
    }
  },
  backup: {
    async list(): Promise<IpcResponse<BackupArchiveInfo[]>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.backup.list();
    },
    async create(input?: BackupCreateInput): Promise<IpcResponse<BackupArchiveInfo>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.backup.create(input);
    },
    async exportToFile(): Promise<IpcResponse<BackupArchiveInfo | null>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.backup.exportToFile();
    },
    async selectAndInspect(): Promise<IpcResponse<BackupInspectionResult | null>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.backup.selectAndInspect();
    },
    async inspectLocal(input: BackupFileNameInput): Promise<IpcResponse<BackupInspectionResult>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.backup.inspectLocal(input);
    },
    async restore(input: BackupRestoreInput): Promise<IpcResponse<RestoreBackupResult>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.backup.restore(input);
    },
    async delete(input: BackupFileNameInput): Promise<IpcResponse<{ fileName: string }>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.backup.delete(input);
    }
  }
};
