import type { AppRuntimeInfo, SchoolBellAPI } from '@shared/contracts/api';
import type {
  AppStatus,
  AudioItem,
  AudioPlaybackState,
  IpcResponse,
  SystemPingResult
} from '@shared/contracts/ipc';
import type {
  AudioIdInput,
  AudioRenameInput,
  AudioSetVolumeInput,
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
  }
};
