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
  audioPrototype: {
    getState(): Promise<IpcResponse<AudioPrototypeState>>;
    playSample(input: AudioPrototypePlaySampleInput): Promise<IpcResponse<AudioPrototypeState>>;
    playSequence(): Promise<IpcResponse<AudioPrototypeState>>;
    stop(): Promise<IpcResponse<AudioPrototypeState>>;
    setVolume(input: AudioPrototypeSetVolumeInput): Promise<IpcResponse<AudioPrototypeState>>;
  };
}
