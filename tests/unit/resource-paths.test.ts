import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveMigrationsDir } from '../../electron/main/services/database/database-service';
import { resolveResourcePath } from '../../electron/main/services/storage/resource-paths';

describe('resource and migration path resolution', () => {
  it('resolves paths relative to appPath in development', () => {
    const opts = {
      isPackaged: false,
      appPath: '/workspace/bel-sekolah-app',
      resourcesPath: '/opt/app/resources'
    };

    expect(resolveMigrationsDir(opts)).toBe(join('/workspace/bel-sekolah-app', 'migrations'));
    expect(resolveResourcePath('tray-icon.png', opts)).toBe(
      join('/workspace/bel-sekolah-app', 'resources', 'tray-icon.png')
    );
  });

  it('resolves paths relative to resourcesPath in packaged builds', () => {
    const opts = {
      isPackaged: true,
      appPath: '/opt/app/resources/app.asar',
      resourcesPath: '/opt/app/resources'
    };

    expect(resolveMigrationsDir(opts)).toBe(join('/opt/app/resources', 'migrations'));
    expect(resolveResourcePath('tray-icon.png', opts)).toBe(
      join('/opt/app/resources', 'resources', 'tray-icon.png')
    );
  });
});
