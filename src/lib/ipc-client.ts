import type { AppRuntimeInfo, SchoolBellAPI } from '@shared/contracts/api';
import type {
  AppStatus,
  AudioPrototypeState,
  IpcResponse,
  SystemPingResult
} from '@shared/contracts/ipc';
import type {
  AudioPrototypePlaySampleInput,
  AudioPrototypeSetVolumeInput,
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
  audioPrototype: {
    async getState(): Promise<IpcResponse<AudioPrototypeState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.audioPrototype.getState();
    },
    async playSample(
      input: AudioPrototypePlaySampleInput
    ): Promise<IpcResponse<AudioPrototypeState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.audioPrototype.playSample(input);
    },
    async playSequence(): Promise<IpcResponse<AudioPrototypeState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.audioPrototype.playSequence();
    },
    async stop(): Promise<IpcResponse<AudioPrototypeState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.audioPrototype.stop();
    },
    async setVolume(
      input: AudioPrototypeSetVolumeInput
    ): Promise<IpcResponse<AudioPrototypeState>> {
      const api = getPreloadApi();
      if (!api) {
        return bridgeUnavailableResponse();
      }
      return api.audioPrototype.setVolume(input);
    }
  }
};
