import { contextBridge, ipcRenderer } from 'electron';
import { APP_NAME } from '@shared/constants/app';
import { IPC_CHANNELS } from '@shared/constants/ipc';
import type { SchoolBellAPI } from '@shared/contracts/api';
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
  }
};

contextBridge.exposeInMainWorld('schoolBellAPI', api);
