import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export interface AppStoragePaths {
  rootDir: string;
  databaseDir: string;
  databaseFile: string;
  storageDir: string;
  audioImportedDir: string;
  audioGeneratedDir: string;
  tempDir: string;
  logsDir: string;
  backupsDir: string;
}

/** Resolves all application data subdirectories under Electron's userData root. */
export function resolveAppStoragePaths(userDataPath: string): AppStoragePaths {
  const databaseDir = join(userDataPath, 'database');
  const storageDir = join(userDataPath, 'storage');
  const audioDir = join(storageDir, 'audio');

  return {
    rootDir: userDataPath,
    databaseDir,
    databaseFile: join(databaseDir, 'school-bell.sqlite'),
    storageDir,
    audioImportedDir: join(audioDir, 'imported'),
    audioGeneratedDir: join(audioDir, 'generated'),
    tempDir: join(storageDir, 'temp'),
    logsDir: join(userDataPath, 'logs'),
    backupsDir: join(userDataPath, 'backups')
  };
}

/** Creates required application storage directories idempotently. */
export function ensureAppStoragePaths(userDataPath: string): AppStoragePaths {
  const paths = resolveAppStoragePaths(userDataPath);
  const dirs = [
    paths.rootDir,
    paths.databaseDir,
    paths.storageDir,
    paths.audioImportedDir,
    paths.audioGeneratedDir,
    paths.tempDir,
    paths.logsDir,
    paths.backupsDir
  ];

  for (const dir of dirs) {
    mkdirSync(dir, { recursive: true });
  }

  return paths;
}
