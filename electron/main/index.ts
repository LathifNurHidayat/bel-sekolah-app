import { app, BrowserWindow, protocol } from 'electron';
import { registerIpcHandlers } from './ipc/register-handlers';
import { AudioPrototypeService } from './services/audio/audio-prototype-service';
import {
  AUDIO_MEDIA_SCHEME,
  ChromiumAudioBackend
} from './services/audio/chromium-audio-backend';
import { DatabaseService, resolveMigrationsDir } from './services/database/database-service';
import { ApplicationLifecycleService } from './services/lifecycle/app-lifecycle-service';
import { appLogger, initializeLogger } from './services/logging/logger';
import { ensureAppStoragePaths } from './services/storage/app-paths';
import { resolveResourcePath } from './services/storage/resource-paths';
import { TrayService } from './tray/tray-service';
import { createMainWindow, focusWindow } from './windows/main-window';

// Must run before app.whenReady() so the hidden audio worker can stream & play scheduled audio without user gestures.
protocol.registerSchemesAsPrivileged([
  {
    scheme: AUDIO_MEDIA_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true
    }
  }
]);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let mainWindow: BrowserWindow | null = null;
const lifecycleService = new ApplicationLifecycleService();
let shutdownCompleted = false;

function getResourceOptions() {
  return {
    isPackaged: app.isPackaged,
    appPath: app.getAppPath(),
    resourcesPath: process.resourcesPath
  };
}

function openOrFocusMainWindow(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    focusWindow(mainWindow);
    return;
  }

  const window = createMainWindow({
    iconPath: resolveResourcePath('icon.png', getResourceOptions()),
    shouldHideOnClose: () => !lifecycleService.isApplicationQuitting(),
    onHiddenToTray: () => {
      appLogger.info('APPLICATION', 'Window hidden to system tray');
    }
  });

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

  const resourceOptions = getResourceOptions();
  const dbService = new DatabaseService({
    databaseFile: storagePaths.databaseFile,
    migrationsDir: resolveMigrationsDir(resourceOptions)
  });
  dbService.initialize();
  lifecycleService.registerShutdownHook('database', () => {
    dbService.close();
  });

  const audioPrototypeService = new AudioPrototypeService(new ChromiumAudioBackend());
  await audioPrototypeService.initialize();
  lifecycleService.registerShutdownHook('audio-prototype', async () => {
    await audioPrototypeService.shutdown();
  });

  const trayService = new TrayService({
    iconPath: resolveResourcePath('tray-icon.png', resourceOptions),
    onOpenWindow: () => {
      openOrFocusMainWindow();
    },
    onRequestExit: () => {
      appLogger.info('APPLICATION', 'Exit requested from system tray');
      lifecycleService.markQuitting();
      app.quit();
    }
  });
  trayService.initialize();
  lifecycleService.registerShutdownHook('tray', () => {
    trayService.destroy();
  });

  registerIpcHandlers({
    databaseService: dbService,
    storagePaths,
    audioPrototypeService,
    resourceOptions
  });
  openOrFocusMainWindow();
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    openOrFocusMainWindow();
  });

  void app.whenReady().then(async () => {
    try {
      await bootstrapApplication();
    } catch (error) {
      appLogger.error('APPLICATION', 'Application bootstrap failed', {
        reason: error instanceof Error ? error.message : String(error)
      });
      lifecycleService.markQuitting();
      app.quit();
      return;
    }

    app.on('activate', () => {
      openOrFocusMainWindow();
    });
  });

  app.on('before-quit', (event) => {
    lifecycleService.markQuitting();
    if (!shutdownCompleted) {
      event.preventDefault();
      void lifecycleService.runShutdownHooks().finally(() => {
        shutdownCompleted = true;
        appLogger.info('APPLICATION', 'Application shutdown complete');
        app.quit();
      });
    }
  });

  // Keep running in system tray when all windows are closed unless quitting explicitly.
  app.on('window-all-closed', () => {
    if (lifecycleService.isApplicationQuitting() && process.platform !== 'darwin') {
      app.quit();
    }
  });
}
