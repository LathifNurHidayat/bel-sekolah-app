import { app, BrowserWindow, powerMonitor, protocol } from 'electron';
import { IPC_CHANNELS } from '@shared/constants/ipc';
import { registerIpcHandlers } from './ipc/register-handlers';
import { AnnouncementRepository } from './repositories/announcement-repository';
import { AudioRepository } from './repositories/audio-repository';
import { PlaylistRepository } from './repositories/playlist-repository';
import { ScheduleProfileRepository } from './repositories/schedule-profile-repository';
import { ScheduleRepository } from './repositories/schedule-repository';
import { SchedulerExecutionRepository } from './repositories/scheduler-execution-repository';
import { SETTING_KEYS, SettingRepository } from './repositories/setting-repository';
import { AudioEngineService } from './services/audio/audio-engine-service';
import { AudioLibraryService } from './services/audio/audio-library-service';
import { PlaylistService } from './services/audio/playlist-service';
import { ScheduleProfileService } from './services/schedule/schedule-profile-service';
import { ScheduleService } from './services/schedule/schedule-service';
import { SchedulerService } from './services/scheduler/scheduler-service';
import { BackupService } from './services/backup/backup-service';
import {
  AutostartService,
  createElectronAutostartAdapter
} from './services/settings/autostart-service';
import { SettingsService } from './services/settings/settings-service';
import { AnnouncementService } from './services/tts/announcement-service';
import { cleanupTempTtsFiles, PiperTtsService } from './services/tts/piper-tts-service';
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
let settingsServiceRef: SettingsService | null = null;
let shutdownCompleted = false;

function getResourceOptions() {
  return {
    isPackaged: app.isPackaged,
    appPath: app.getAppPath(),
    resourcesPath: process.resourcesPath
  };
}

function resolveInitialMasterVolume(settingRepository: SettingRepository): number {
  const raw = settingRepository.get(SETTING_KEYS.MASTER_VOLUME);
  if (!raw) {
    return 80;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 100 ? parsed : 80;
}

function openOrFocusMainWindow(options?: { startMinimized?: boolean }): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    focusWindow(mainWindow);
    return;
  }

  const window = createMainWindow({
    iconPath: resolveResourcePath('icon.png', getResourceOptions()),
    startMinimized: options?.startMinimized,
    shouldHideOnClose: () =>
      !lifecycleService.isApplicationQuitting() &&
      (settingsServiceRef?.getSettings().minimizeToTray ?? true),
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
  cleanupTempTtsFiles(storagePaths.tempDir);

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

  const db = dbService.getConnection();
  const settingRepository = new SettingRepository(db);
  const audioRepository = new AudioRepository(db);
  const playlistRepository = new PlaylistRepository(db);
  const announcementRepository = new AnnouncementRepository(db);
  const scheduleProfileRepository = new ScheduleProfileRepository(db);
  const scheduleRepository = new ScheduleRepository(db);
  const schedulerExecutionRepository = new SchedulerExecutionRepository(db);

  const initialVolume = resolveInitialMasterVolume(settingRepository);
  const audioEngineService = new AudioEngineService(new ChromiumAudioBackend(), initialVolume);
  await audioEngineService.initialize();
  lifecycleService.registerShutdownHook('audio-engine', async () => {
    await audioEngineService.shutdown();
  });

  const unsubscribeAudioState = audioEngineService.onStateChange((state) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.AUDIO_STATE_CHANGED, state);
    }
  });
  lifecycleService.registerShutdownHook('audio-state-listener', () => {
    unsubscribeAudioState();
  });

  const audioLibraryService = new AudioLibraryService(
    audioRepository,
    settingRepository,
    audioEngineService,
    storagePaths
  );

  const playlistService = new PlaylistService(
    playlistRepository,
    audioRepository,
    audioEngineService,
    storagePaths
  );

  const ttsService = new PiperTtsService({
    tempDir: storagePaths.tempDir,
    resourceOptions
  });

  const schedulerService = new SchedulerService(
    scheduleProfileRepository,
    scheduleRepository,
    schedulerExecutionRepository,
    audioRepository,
    playlistRepository,
    announcementRepository,
    audioEngineService,
    storagePaths
  );

  const unsubscribeSchedulerState = schedulerService.onStateChange((state) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.SCHEDULER_STATE_CHANGED, state);
    }
  });
  lifecycleService.registerShutdownHook('scheduler-state-listener', () => {
    unsubscribeSchedulerState();
  });

  const handlePowerResume = () => {
    schedulerService.handleSystemResumeOrClockChange();
  };
  powerMonitor.on('resume', handlePowerResume);
  powerMonitor.on('unlock-screen', handlePowerResume);
  lifecycleService.registerShutdownHook('scheduler-power-monitor', () => {
    powerMonitor.removeListener('resume', handlePowerResume);
    powerMonitor.removeListener('unlock-screen', handlePowerResume);
  });

  // Registered after database and audio-engine so LIFO shutdown stops scheduler first.
  lifecycleService.registerShutdownHook('scheduler', async () => {
    await schedulerService.stop();
  });

  const announcementService = new AnnouncementService(
    announcementRepository,
    audioRepository,
    ttsService,
    audioEngineService,
    storagePaths,
    () => schedulerService.isExecuting()
  );

  const triggerRecalculate = () => {
    schedulerService.recalculate();
  };

  const scheduleProfileService = new ScheduleProfileService(
    scheduleProfileRepository,
    triggerRecalculate
  );

  const scheduleService = new ScheduleService(
    scheduleRepository,
    audioRepository,
    playlistRepository,
    announcementRepository,
    audioEngineService,
    storagePaths,
    triggerRecalculate
  );

  const autostartService = new AutostartService(createElectronAutostartAdapter(app));

  const settingsService = new SettingsService(
    settingRepository,
    audioRepository,
    announcementRepository,
    audioEngineService,
    storagePaths,
    autostartService
  );
  settingsServiceRef = settingsService;

  const initialSettings = settingsService.getSettings();
  autostartService.sync({
    enabled: initialSettings.autostart,
    startMinimized: initialSettings.startMinimized
  });

  const backupService = new BackupService({
    databaseService: dbService,
    audioRepository,
    announcementRepository,
    storagePaths,
    appVersion: app.getVersion(),
    stopRuntimeServices: async () => {
      await schedulerService.stop();
      await audioEngineService.stop();
    },
    onDatabaseReplaced: (nextDb) => {
      settingRepository.updateConnection(nextDb);
      audioRepository.updateConnection(nextDb);
      playlistRepository.updateConnection(nextDb);
      announcementRepository.updateConnection(nextDb);
      scheduleProfileRepository.updateConnection(nextDb);
      scheduleRepository.updateConnection(nextDb);
      schedulerExecutionRepository.updateConnection(nextDb);
    },
    onAfterRestore: async () => {
      const restoredSettings = settingsService.getSettings();
      await audioEngineService.setVolume(restoredSettings.masterVolume);
      autostartService.sync({
        enabled: restoredSettings.autostart,
        startMinimized: restoredSettings.startMinimized
      });
      schedulerService.start();
    }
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
    audioLibraryService,
    audioEngineService,
    playlistService,
    announcementService,
    scheduleProfileService,
    scheduleService,
    schedulerService,
    settingsService,
    backupService,
    getMainWindow: () => mainWindow
  });
  schedulerService.start();
  openOrFocusMainWindow({
    startMinimized: initialSettings.startMinimized || process.argv.includes('--hidden')
  });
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

  // Keep running in system tray when minimize-to-tray is enabled unless quitting explicitly.
  app.on('window-all-closed', () => {
    const minimizeToTray = settingsServiceRef?.getSettings().minimizeToTray ?? true;
    if ((!minimizeToTray || lifecycleService.isApplicationQuitting()) && process.platform !== 'darwin') {
      app.quit();
    }
  });
}
