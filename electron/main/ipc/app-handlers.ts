import { app } from 'electron';
import { APP_NAME } from '@shared/constants/app';
import { IPC_CHANNELS } from '@shared/constants/ipc';
import type { AppStatus, SystemPingResult } from '@shared/contracts/ipc';
import { emptyInputSchema, systemPingInputSchema } from '@shared/schemas/ipc';
import { registerValidatedHandler } from './ipc-handler';

export function registerAppHandlers(): void {
  registerValidatedHandler(IPC_CHANNELS.APP_GET_STATUS, emptyInputSchema, (): AppStatus => {
    return {
      appName: APP_NAME,
      version: app.getVersion(),
      platform: process.platform,
      isPackaged: app.isPackaged,
      userDataPath: app.getPath('userData'),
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
