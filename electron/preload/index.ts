import { contextBridge } from 'electron';
import { APP_NAME } from '@shared/constants/app';
import type { SchoolBellAPI } from '@shared/contracts/api';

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
    })
  }
};

contextBridge.exposeInMainWorld('schoolBellAPI', api);
