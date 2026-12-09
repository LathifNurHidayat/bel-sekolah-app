import type {
  AppStatus,
  AudioItem,
  AudioPlaybackState,
  IpcResponse,
  PlaylistSummary,
  SystemPingResult
} from '@shared/contracts/ipc';
import type {
  AudioIdInput,
  AudioRenameInput,
  AudioSetVolumeInput,
  PlaylistAddItemInput,
  PlaylistCreateInput,
  PlaylistIdInput,
  PlaylistRemoveItemInput,
  PlaylistReorderItemsInput,
  PlaylistUpdateInput,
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
}
