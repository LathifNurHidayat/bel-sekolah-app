import { IPC_CHANNELS } from '@shared/constants/ipc';
import type { AppSettings, StorageInfo } from '@shared/contracts/ipc';
import { emptyInputSchema, settingsUpdateInputSchema } from '@shared/schemas/ipc';
import type { SettingsService } from '../services/settings/settings-service';
import { registerValidatedHandler } from './ipc-handler';

export interface SettingsIpcDependencies {
  settingsService: SettingsService;
}

export function registerSettingsHandlers(deps: SettingsIpcDependencies): void {
  registerValidatedHandler(IPC_CHANNELS.SETTINGS_GET, emptyInputSchema, (): AppSettings =>
    deps.settingsService.getSettings()
  );

  registerValidatedHandler(
    IPC_CHANNELS.SETTINGS_UPDATE,
    settingsUpdateInputSchema,
    (input): Promise<AppSettings> => deps.settingsService.updateSettings(input)
  );

  registerValidatedHandler(
    IPC_CHANNELS.SETTINGS_GET_STORAGE_INFO,
    emptyInputSchema,
    (): StorageInfo => deps.settingsService.getStorageInfo()
  );
}
