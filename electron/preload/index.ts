import { contextBridge, ipcRenderer } from 'electron';
import { APP_NAME } from '@shared/constants/app';
import { IPC_CHANNELS } from '@shared/constants/ipc';
import type { SchoolBellAPI } from '@shared/contracts/api';
import type { AppStatus, IpcResponse, SystemPingResult } from '@shared/contracts/ipc';
import type { SystemPingInput } from '@shared/schemas/ipc';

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
  }
};

contextBridge.exposeInMainWorld('schoolBellAPI', api);
