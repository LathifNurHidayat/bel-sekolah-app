import { contextBridge, ipcRenderer } from 'electron';
import type { AudioWorkerAPI, AudioWorkerPlayPayload } from '@shared/contracts/audio-worker';

const audioWorkerAPI: AudioWorkerAPI = {
  notifyReady: () => {
    ipcRenderer.send('audio-worker:ready');
  },
  notifyEnded: (playbackId: string) => {
    ipcRenderer.send('audio-worker:ended', { playbackId });
  },
  notifyError: (playbackId: string, message: string) => {
    ipcRenderer.send('audio-worker:error', { playbackId, message });
  },
  onPlay: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: AudioWorkerPlayPayload) => {
      callback(payload);
    };
    ipcRenderer.on('audio-worker:play', listener);
    return () => ipcRenderer.removeListener('audio-worker:play', listener);
  },
  onStop: (callback) => {
    const listener = () => {
      callback();
    };
    ipcRenderer.on('audio-worker:stop', listener);
    return () => ipcRenderer.removeListener('audio-worker:stop', listener);
  },
  onSetVolume: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: { volume: number }) => {
      callback(payload);
    };
    ipcRenderer.on('audio-worker:set-volume', listener);
    return () => ipcRenderer.removeListener('audio-worker:set-volume', listener);
  }
};

contextBridge.exposeInMainWorld('audioWorkerAPI', audioWorkerAPI);
