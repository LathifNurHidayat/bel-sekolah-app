import { app, BrowserWindow } from 'electron';
import { registerIpcHandlers } from './ipc/register-handlers';
import { DatabaseService, resolveMigrationsDir } from './services/database/database-service';
import { appLogger, initializeLogger } from './services/logging/logger';
import { ensureAppStoragePaths } from './services/storage/app-paths';
import { createMainWindow, focusWindow } from './windows/main-window';

let mainWindow: BrowserWindow | null = null;
let databaseService: DatabaseService | null = null;

function openMainWindow(): void {
  const window = createMainWindow();
  mainWindow = window;

  window.on('closed', () => {
    if (mainWindow === window) {
      mainWindow = null;
    }
  });
}

async function bootstrapApplication(): Promise<void> {
  const storagePaths = ensureAppStoragePaths(app.getPath('userData'));
  await initializeLogger(storagePaths.logsDir, app.isPackaged);

  appLogger.info('APPLICATION', 'Application starting', {
    version: app.getVersion(),
    platform: process.platform,
    isPackaged: app.isPackaged
  });

  const dbService = new DatabaseService({
    databaseFile: storagePaths.databaseFile,
    migrationsDir: resolveMigrationsDir({
      isPackaged: app.isPackaged,
      appPath: app.getAppPath(),
      resourcesPath: process.resourcesPath
    })
  });
  dbService.initialize();
  databaseService = dbService;

  registerIpcHandlers({ databaseService: dbService, storagePaths });
  openMainWindow();
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      focusWindow(mainWindow);
    } else {
      openMainWindow();
    }
  });

  void app.whenReady().then(async () => {
    try {
      await bootstrapApplication();
    } catch (error) {
      appLogger.error('APPLICATION', 'Application bootstrap failed', {
        reason: error instanceof Error ? error.message : String(error)
      });
      app.quit();
      return;
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        openMainWindow();
      } else {
        focusWindow(mainWindow);
      }
    });
  });

  app.on('will-quit', () => {
    databaseService?.close();
    databaseService = null;
    appLogger.info('APPLICATION', 'Application shutdown complete');
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
