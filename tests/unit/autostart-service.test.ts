import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AutostartService } from '../../electron/main/services/settings/autostart-service';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('AutostartService', () => {
  it('writes and removes XDG autostart .desktop entry on Linux including --hidden when startMinimized is true', () => {
    const configHome = mkdtempSync(join(tmpdir(), 'bel-sekolah-xdg-'));
    tempDirs.push(configHome);

    const service = new AutostartService({
      platform: 'linux',
      getExecutablePath: () => '/opt/SchoolBell/SchoolBell.AppImage',
      getConfigHome: () => configHome,
      setWindowsLoginItem: vi.fn(),
      getWindowsLoginItem: () => false
    });

    expect(service.isRegistered()).toBe(false);

    service.sync({ enabled: true, startMinimized: true });
    const desktopPath = service.getLinuxDesktopEntryPath();
    expect(service.isRegistered()).toBe(true);
    expect(existsSync(desktopPath)).toBe(true);

    const content = readFileSync(desktopPath, 'utf8');
    expect(content).toContain('Exec="/opt/SchoolBell/SchoolBell.AppImage" --hidden');
    expect(content).toContain('X-GNOME-Autostart-enabled=true');

    service.sync({ enabled: false, startMinimized: false });
    expect(service.isRegistered()).toBe(false);
    expect(existsSync(desktopPath)).toBe(false);
  });

  it('delegates openAtLogin and --hidden argument cleanly on Windows', () => {
    let loginEnabled = false;
    const setLoginMock = vi.fn((opts: { openAtLogin: boolean; args: string[] }) => {
      loginEnabled = opts.openAtLogin;
    });

    const service = new AutostartService({
      platform: 'win32',
      getExecutablePath: () => 'C:\\Program Files\\School Bell\\School Bell.exe',
      getConfigHome: () => 'C:\\Users\\Admin',
      setWindowsLoginItem: setLoginMock,
      getWindowsLoginItem: () => loginEnabled
    });

    service.sync({ enabled: true, startMinimized: true });
    expect(setLoginMock).toHaveBeenCalledWith({ openAtLogin: true, args: ['--hidden'] });
    expect(service.isRegistered()).toBe(true);

    service.sync({ enabled: false, startMinimized: false });
    expect(setLoginMock).toHaveBeenCalledWith({ openAtLogin: false, args: [] });
    expect(service.isRegistered()).toBe(false);
  });
});
