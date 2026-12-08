import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ensureAppStoragePaths } from '../../electron/main/services/storage/app-paths';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('ensureAppStoragePaths', () => {
  it('creates all required application storage directories idempotently', () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'bel-sekolah-paths-'));
    tempDirs.push(rootDir);

    const first = ensureAppStoragePaths(rootDir);
    const second = ensureAppStoragePaths(rootDir);

    expect(first).toEqual(second);
    expect(existsSync(first.databaseDir)).toBe(true);
    expect(existsSync(first.audioImportedDir)).toBe(true);
    expect(existsSync(first.audioGeneratedDir)).toBe(true);
    expect(existsSync(first.tempDir)).toBe(true);
    expect(existsSync(first.logsDir)).toBe(true);
    expect(existsSync(first.backupsDir)).toBe(true);
    expect(first.databaseFile).toBe(join(rootDir, 'database', 'school-bell.sqlite'));
  });
});
