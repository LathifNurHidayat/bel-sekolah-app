import { app } from 'electron';
import { APP_NAME } from '@shared/constants/app';
import { IPC_CHANNELS } from '@shared/constants/ipc';
import type { AppStatus, SystemPingResult } from '@shared/contracts/ipc';
import { emptyInputSchema, systemPingInputSchema } from '@shared/schemas/ipc';
import type { DatabaseService } from '../services/database/database-service';
import type { AppStoragePaths } from '../services/storage/app-paths';
import { registerValidatedHandler } from './ipc-handler';

export interface AppIpcDependencies {
  databaseService: DatabaseService;
  storagePaths: AppStoragePaths;
}

export function registerAppHandlers(deps: AppIpcDependencies): void {
  registerValidatedHandler(IPC_CHANNELS.APP_GET_STATUS, emptyInputSchema, (): AppStatus => {
    return {
      appName: APP_NAME,
      version: app.getVersion(),
      platform: process.platform,
      isPackaged: app.isPackaged,
      userDataPath: deps.storagePaths.rootDir,
      logsDir: deps.storagePaths.logsDir,
      databaseReady: deps.databaseService.isReady(),
      schemaVersion: deps.databaseService.getSchemaVersion(),
      uptimeSeconds: Math.floor(process.uptime())
    };
  });

  registerValidatedHandler(
    IPC_CHANNELS.SYSTEM_PING,
    systemPingInputSchema,
    (input): SystemPingResult => {
      return {
        reply: `Main process menerima: ${input.message}`,
        receivedAt: new Date().toISOString()
      };
    }
  );
}
