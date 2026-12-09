import { contextBridge, ipcRenderer } from 'electron';
import { APP_NAME } from '@shared/constants/app';
import { IPC_CHANNELS } from '@shared/constants/ipc';
import type { SchoolBellAPI } from '@shared/contracts/api';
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
  audioPrototype: {
    getState: (): Promise<IpcResponse<AudioPrototypeState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIO_PROTOTYPE_GET_STATE),
    playSample: (
      input: AudioPrototypePlaySampleInput
    ): Promise<IpcResponse<AudioPrototypeState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIO_PROTOTYPE_PLAY_SAMPLE, input),
    playSequence: (): Promise<IpcResponse<AudioPrototypeState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIO_PROTOTYPE_PLAY_SEQUENCE),
    stop: (): Promise<IpcResponse<AudioPrototypeState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIO_PROTOTYPE_STOP),
    setVolume: (input: AudioPrototypeSetVolumeInput): Promise<IpcResponse<AudioPrototypeState>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIO_PROTOTYPE_SET_VOLUME, input)
  }
};

contextBridge.exposeInMainWorld('schoolBellAPI', api);
