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
}
