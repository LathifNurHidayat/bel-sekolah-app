import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { appLogger } from '../logging/logger';

const LINUX_DESKTOP_FILENAME = 'school-bell-scheduler.desktop';

export interface AutostartPlatformAdapter {
  platform: NodeJS.Platform;
  getExecutablePath(): string;
  getConfigHome(): string;
  setWindowsLoginItem(options: { openAtLogin: boolean; args: string[] }): void;
  getWindowsLoginItem(): boolean;
}

export function createElectronAutostartAdapter(
  electronApp: Pick<Electron.App, 'setLoginItemSettings' | 'getLoginItemSettings'>
): AutostartPlatformAdapter {
  return {
    platform: process.platform,
    getExecutablePath: () => process.env['APPIMAGE'] || process.execPath,
    getConfigHome: () => process.env['XDG_CONFIG_HOME'] || join(homedir(), '.config'),
    setWindowsLoginItem: (options) => {
      electronApp.setLoginItemSettings({
        openAtLogin: options.openAtLogin,
        args: options.args
      });
    },
    getWindowsLoginItem: () => electronApp.getLoginItemSettings().openAtLogin
  };
}

/** Manages OS login autostart consistently on Windows (Login Items) and Linux (XDG .desktop). */
export class AutostartService {
  constructor(private readonly adapter: AutostartPlatformAdapter) {}

  getLinuxDesktopEntryPath(): string {
    return join(this.adapter.getConfigHome(), 'autostart', LINUX_DESKTOP_FILENAME);
  }

  sync(options: { enabled: boolean; startMinimized: boolean }): void {
    const args = options.startMinimized ? ['--hidden'] : [];

    if (this.adapter.platform === 'win32') {
      this.adapter.setWindowsLoginItem({
        openAtLogin: options.enabled,
        args
      });
      appLogger.info('APPLICATION', 'Updated Windows login autostart registration', {
        enabled: options.enabled,
        startMinimized: options.startMinimized
      });
      return;
    }

    if (this.adapter.platform === 'linux') {
      const desktopPath = this.getLinuxDesktopEntryPath();
      if (options.enabled) {
        const autostartDir = join(this.adapter.getConfigHome(), 'autostart');
        mkdirSync(autostartDir, { recursive: true });
        const execTarget = this.adapter.getExecutablePath();
        const execLine = options.startMinimized
          ? `"${execTarget}" --hidden`
          : `"${execTarget}"`;

        const desktopContent = [
          '[Desktop Entry]',
          'Type=Application',
          'Version=1.0',
          'Name=School Bell Scheduler',
          'Comment=Automated School Bell Scheduler',
          `Exec=${execLine}`,
          'Terminal=false',
          'Categories=Utility;',
          'StartupNotify=false',
          'X-GNOME-Autostart-enabled=true',
          ''
        ].join('\n');

        writeFileSync(desktopPath, desktopContent, 'utf8');
        appLogger.info('APPLICATION', 'Created Linux XDG autostart entry', {
          desktopPath,
          startMinimized: options.startMinimized
        });
      } else if (existsSync(desktopPath)) {
        rmSync(desktopPath, { force: true });
        appLogger.info('APPLICATION', 'Removed Linux XDG autostart entry', { desktopPath });
      }
      return;
    }

    appLogger.info('APPLICATION', 'Autostart preference stored (unsupported desktop OS hook)', {
      platform: this.adapter.platform,
      enabled: options.enabled
    });
  }

  isRegistered(): boolean {
    if (this.adapter.platform === 'win32') {
      return this.adapter.getWindowsLoginItem();
    }
    if (this.adapter.platform === 'linux') {
      return existsSync(this.getLinuxDesktopEntryPath());
    }
    return false;
  }
}
