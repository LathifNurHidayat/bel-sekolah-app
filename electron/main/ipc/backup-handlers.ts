import { BrowserWindow, dialog } from 'electron';
import { IPC_CHANNELS } from '@shared/constants/ipc';
import type {
  BackupArchiveInfo,
  BackupInspectionResult,
  RestoreBackupResult
} from '@shared/contracts/ipc';
import {
  backupCreateInputSchema,
  backupFileNameInputSchema,
  backupRestoreInputSchema,
  emptyInputSchema
} from '@shared/schemas/ipc';
import type { BackupService } from '../services/backup/backup-service';
import { registerValidatedHandler } from './ipc-handler';

export interface BackupIpcDependencies {
  backupService: BackupService;
  getMainWindow: () => BrowserWindow | null;
}

export function registerBackupHandlers(deps: BackupIpcDependencies): void {
  registerValidatedHandler(IPC_CHANNELS.BACKUP_LIST, emptyInputSchema, (): BackupArchiveInfo[] =>
    deps.backupService.listBackups()
  );

  registerValidatedHandler(
    IPC_CHANNELS.BACKUP_CREATE,
    backupCreateInputSchema,
    (input): Promise<BackupArchiveInfo> =>
      deps.backupService.createBackup({ label: input?.label })
  );

  registerValidatedHandler(
    IPC_CHANNELS.BACKUP_EXPORT,
    emptyInputSchema,
    async (): Promise<BackupArchiveInfo | null> => {
      const parentWindow = deps.getMainWindow();
      const timestamp = new Date().toISOString().slice(0, 10);
      const saveOptions: Electron.SaveDialogOptions = {
        title: 'Ekspor Arsip Backup',
        defaultPath: `school-bell-backup-${timestamp}.zip`,
        filters: [{ name: 'Backup Archive (*.zip)', extensions: ['zip'] }]
      };

      const result = parentWindow
        ? await dialog.showSaveDialog(parentWindow, saveOptions)
        : await dialog.showSaveDialog(saveOptions);

      if (result.canceled || !result.filePath) {
        return null;
      }

      return deps.backupService.createBackup({
        outputPath: result.filePath,
        label: 'exported'
      });
    }
  );

  registerValidatedHandler(
    IPC_CHANNELS.BACKUP_SELECT_AND_INSPECT,
    emptyInputSchema,
    async (): Promise<BackupInspectionResult | null> => {
      const parentWindow = deps.getMainWindow();
      const openOptions: Electron.OpenDialogOptions = {
        title: 'Pilih Arsip Backup (*.zip)',
        properties: ['openFile'],
        filters: [{ name: 'Backup Archive (*.zip)', extensions: ['zip'] }]
      };

      const result = parentWindow
        ? await dialog.showOpenDialog(parentWindow, openOptions)
        : await dialog.showOpenDialog(openOptions);

      if (result.canceled || result.filePaths.length === 0) {
        return null;
      }

      const selectedFile = result.filePaths[0];
      if (!selectedFile) {
        return null;
      }

      return deps.backupService.inspectBackup(selectedFile);
    }
  );

  registerValidatedHandler(
    IPC_CHANNELS.BACKUP_INSPECT_LOCAL,
    backupFileNameInputSchema,
    (input): BackupInspectionResult => deps.backupService.inspectLocalBackup(input.fileName)
  );

  registerValidatedHandler(
    IPC_CHANNELS.BACKUP_RESTORE,
    backupRestoreInputSchema,
    (input): Promise<RestoreBackupResult> => deps.backupService.restoreBackup(input.filePath)
  );

  registerValidatedHandler(
    IPC_CHANNELS.BACKUP_DELETE,
    backupFileNameInputSchema,
    (input): { fileName: string } => deps.backupService.deleteBackup(input.fileName)
  );
}
