import { createHash, randomUUID } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { basename, join, posix } from 'node:path';
import Database from 'better-sqlite3';
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { z } from 'zod';
import type {
  BackupArchiveInfo,
  BackupInspectionResult,
  RestoreBackupResult
} from '@shared/contracts/ipc';
import { OperationalError } from '../../ipc/ipc-handler';
import type { AnnouncementRepository } from '../../repositories/announcement-repository';
import type { AudioRepository } from '../../repositories/audio-repository';
import type { DatabaseService } from '../database/database-service';
import { appLogger } from '../logging/logger';
import type { AppStoragePaths } from '../storage/app-paths';

const BACKUP_FORMAT_VERSION = 1;
const MANIFEST_ENTRY = 'manifest.json';
const DATABASE_ENTRY = 'database/school-bell.sqlite';

const REQUIRED_BACKUP_TABLES = [
  'dat_schema_migrations',
  'mst_schedule_profile',
  'mst_schedule_period',
  'dat_schedule',
  'dat_schedule_day',
  'mst_audio',
  'mst_playlist',
  'dat_playlist_item',
  'dat_announcement',
  'dat_schedule_action',
  'dat_schedule_execution',
  'dat_playback_log',
  'mst_setting'
] as const;

const backupManifestFileSchema = z.object({
  relativePath: z.string().min(1),
  size: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i)
});

const backupManifestSchema = z.object({
  backupVersion: z.literal(BACKUP_FORMAT_VERSION),
  appVersion: z.string().min(1),
  schemaVersion: z.number().int().positive(),
  createdAt: z.string().min(1),
  label: z.string().min(1),
  databaseSha256: z.string().regex(/^[a-f0-9]{64}$/i),
  audioCount: z.number().int().nonnegative(),
  announcementCount: z.number().int().nonnegative(),
  files: z.array(backupManifestFileSchema)
});

export type BackupManifest = z.infer<typeof backupManifestSchema>;

export interface BackupServiceDependencies {
  databaseService: DatabaseService;
  audioRepository: AudioRepository;
  announcementRepository: AnnouncementRepository;
  storagePaths: AppStoragePaths;
  appVersion: string;
  stopRuntimeServices: () => Promise<void>;
  onDatabaseReplaced: (nextDb: Database.Database) => void;
  onAfterRestore: () => Promise<void> | void;
}

function sha256Buffer(buffer: Uint8Array): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function formatBackupTimestamp(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${y}${m}${d}-${hh}${mm}${ss}`;
}

function sanitizeLabel(label?: string): string {
  const cleaned = (label ?? 'manual')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'manual';
}

function assertSafeZipEntryPath(entryPath: string): void {
  if (
    !entryPath ||
    entryPath.startsWith('/') ||
    entryPath.includes('\\') ||
    /^[A-Za-z]:/.test(entryPath) ||
    entryPath.split('/').includes('..')
  ) {
    throw new OperationalError(`Arsip backup mengandung path tidak aman: ${entryPath}`);
  }
}

function collectAudioEntries(
  dirPath: string,
  posixPrefix: string
): Array<{ relativePath: string; absolutePath: string }> {
  if (!existsSync(dirPath)) {
    return [];
  }

  const collected: Array<{ relativePath: string; absolutePath: string }> = [];
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const abs = join(dirPath, entry.name);
    const rel = posix.join(posixPrefix, entry.name);
    if (entry.isDirectory()) {
      collected.push(...collectAudioEntries(abs, rel));
    } else if (entry.isFile()) {
      collected.push({ relativePath: rel, absolutePath: abs });
    }
  }
  return collected;
}

export class BackupService {
  constructor(private readonly deps: BackupServiceDependencies) {}

  listBackups(): BackupArchiveInfo[] {
    mkdirSync(this.deps.storagePaths.backupsDir, { recursive: true });
    const entries = readdirSync(this.deps.storagePaths.backupsDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.zip'));

    const items: BackupArchiveInfo[] = [];
    for (const entry of entries) {
      const filePath = join(this.deps.storagePaths.backupsDir, entry.name);
      const stat = statSync(filePath);
      const parsedMeta = this.readManifestLight(filePath);

      items.push({
        fileName: entry.name,
        filePath,
        sizeBytes: stat.size,
        createdAt: parsedMeta?.createdAt ?? stat.mtime.toISOString(),
        appVersion: parsedMeta?.appVersion ?? null,
        schemaVersion: parsedMeta?.schemaVersion ?? null,
        audioCount: parsedMeta?.audioCount ?? null,
        announcementCount: parsedMeta?.announcementCount ?? null,
        label: parsedMeta?.label ?? null
      });
    }

    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return items;
  }

  async createBackup(options?: {
    outputPath?: string;
    label?: string;
  }): Promise<BackupArchiveInfo> {
    const label = sanitizeLabel(options?.label);
    const createdAt = new Date().toISOString();
    const defaultName = `school-bell-${label}-${formatBackupTimestamp()}.zip`;
    const destinationPath =
      options?.outputPath ?? join(this.deps.storagePaths.backupsDir, defaultName);

    const workDir = join(this.deps.storagePaths.tempDir, `backup-work-${randomUUID()}`);
    mkdirSync(workDir, { recursive: true });
    const tempDbPath = join(workDir, 'school-bell.sqlite');

    try {
      await this.deps.databaseService.backupToFile(tempDbPath);
      const dbBytes = readFileSync(tempDbPath);
      const databaseSha256 = sha256Buffer(dbBytes);

      const audioFiles = [
        ...collectAudioEntries(this.deps.storagePaths.audioImportedDir, posix.join('audio', 'imported')),
        ...collectAudioEntries(this.deps.storagePaths.audioGeneratedDir, posix.join('audio', 'generated'))
      ];

      const manifestFiles: BackupManifest['files'] = [];
      const zipInput: Zippable = {
        [DATABASE_ENTRY]: [dbBytes, { level: 6 }]
      };

      for (const file of audioFiles) {
        const bytes = readFileSync(file.absolutePath);
        manifestFiles.push({
          relativePath: file.relativePath,
          size: bytes.byteLength,
          sha256: sha256Buffer(bytes)
        });
        zipInput[posix.join('storage', file.relativePath)] = [bytes, { level: 0 }];
      }

      const audioCount = this.deps.audioRepository.findAllWithUsage().length;
      const announcementCount = this.deps.announcementRepository.findAllWithDetails().length;
      const schemaVersion = this.deps.databaseService.getSchemaVersion();

      const manifest: BackupManifest = {
        backupVersion: BACKUP_FORMAT_VERSION,
        appVersion: this.deps.appVersion,
        schemaVersion,
        createdAt,
        label,
        databaseSha256,
        audioCount,
        announcementCount,
        files: manifestFiles
      };

      zipInput[MANIFEST_ENTRY] = [strToU8(JSON.stringify(manifest, null, 2)), { level: 6 }];

      const archiveBytes = zipSync(zipInput);
      const tempArchivePath = `${destinationPath}.tmp-${randomUUID()}`;
      mkdirSync(join(destinationPath, '..'), { recursive: true });
      writeFileSync(tempArchivePath, archiveBytes);
      renameSync(tempArchivePath, destinationPath);

      const finalStat = statSync(destinationPath);

      appLogger.info('BACKUP', 'Created validated application backup archive', {
        destinationPath,
        sizeBytes: finalStat.size,
        schemaVersion,
        audioFiles: manifestFiles.length
      });

      return {
        fileName: basename(destinationPath),
        filePath: destinationPath,
        sizeBytes: finalStat.size,
        createdAt,
        appVersion: this.deps.appVersion,
        schemaVersion,
        audioCount,
        announcementCount,
        label
      };
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  }

  inspectBackup(backupFilePath: string): BackupInspectionResult {
    const validated = this.extractAndValidateBackup(backupFilePath);
    rmSync(validated.extractDir, { recursive: true, force: true });
    return validated.summary;
  }

  inspectLocalBackup(fileName: string): BackupInspectionResult {
    const targetPath = this.resolveLocalBackupPath(fileName);
    return this.inspectBackup(targetPath);
  }

  async restoreBackup(backupFilePath: string): Promise<RestoreBackupResult> {
    const validated = this.extractAndValidateBackup(backupFilePath);
    const { manifest, summary, dbFilePath, audioImportedDir, audioGeneratedDir, extractDir } =
      validated;

    let stoppedServices = false;
    let safetyBackup: BackupArchiveInfo | null = null;
    const rollbackDir = join(this.deps.storagePaths.tempDir, `restore-rollback-${randomUUID()}`);

    try {
      await this.deps.stopRuntimeServices();
      stoppedServices = true;

      // Capture safety snapshot before replacing active database or audio storage.
      safetyBackup = await this.createBackup({ label: 'safety-pre-restore' });

      // Preserve current database & storage for rollback in case file swap fails mid-way.
      mkdirSync(rollbackDir, { recursive: true });
      const rollbackDbPath = join(rollbackDir, 'school-bell.sqlite');
      const rollbackImportedDir = join(rollbackDir, 'imported');
      const rollbackGeneratedDir = join(rollbackDir, 'generated');

      await this.deps.databaseService.backupToFile(rollbackDbPath);
      cpSync(this.deps.storagePaths.audioImportedDir, rollbackImportedDir, {
        recursive: true,
        force: true
      });
      cpSync(this.deps.storagePaths.audioGeneratedDir, rollbackGeneratedDir, {
        recursive: true,
        force: true
      });

      try {
        rmSync(this.deps.storagePaths.audioImportedDir, { recursive: true, force: true });
        rmSync(this.deps.storagePaths.audioGeneratedDir, { recursive: true, force: true });
        mkdirSync(this.deps.storagePaths.audioImportedDir, { recursive: true });
        mkdirSync(this.deps.storagePaths.audioGeneratedDir, { recursive: true });

        if (existsSync(audioImportedDir)) {
          cpSync(audioImportedDir, this.deps.storagePaths.audioImportedDir, {
            recursive: true,
            force: true
          });
        }
        if (existsSync(audioGeneratedDir)) {
          cpSync(audioGeneratedDir, this.deps.storagePaths.audioGeneratedDir, {
            recursive: true,
            force: true
          });
        }

        const nextDb = this.deps.databaseService.replaceDatabaseFromFile(dbFilePath);
        this.deps.onDatabaseReplaced(nextDb);
        await this.deps.onAfterRestore();

        appLogger.info('BACKUP', 'Restored backup archive cleanly', {
          restoredFromFile: summary.filePath,
          safetyBackupFile: safetyBackup.filePath,
          schemaVersion: this.deps.databaseService.getSchemaVersion(),
          audioCount: manifest.audioCount
        });

        return {
          restoredFromFile: summary.filePath,
          safetyBackupFile: safetyBackup.filePath,
          restoredAudioCount: manifest.audioCount,
          restoredAnnouncementCount: manifest.announcementCount,
          schemaVersion: this.deps.databaseService.getSchemaVersion()
        };
      } catch (restoreError) {
        appLogger.error('BACKUP', 'Restore swap failed; attempting rollback to previous state', {
          reason: restoreError instanceof Error ? restoreError.message : String(restoreError)
        });

        rmSync(this.deps.storagePaths.audioImportedDir, { recursive: true, force: true });
        rmSync(this.deps.storagePaths.audioGeneratedDir, { recursive: true, force: true });
        mkdirSync(this.deps.storagePaths.audioImportedDir, { recursive: true });
        mkdirSync(this.deps.storagePaths.audioGeneratedDir, { recursive: true });

        if (existsSync(rollbackImportedDir)) {
          cpSync(rollbackImportedDir, this.deps.storagePaths.audioImportedDir, {
            recursive: true,
            force: true
          });
        }
        if (existsSync(rollbackGeneratedDir)) {
          cpSync(rollbackGeneratedDir, this.deps.storagePaths.audioGeneratedDir, {
            recursive: true,
            force: true
          });
        }

        const rolledBackDb = this.deps.databaseService.replaceDatabaseFromFile(rollbackDbPath);
        this.deps.onDatabaseReplaced(rolledBackDb);
        await this.deps.onAfterRestore();

        throw restoreError;
      }
    } finally {
      if (stoppedServices && !this.deps.databaseService.isReady()) {
        try {
          this.deps.databaseService.initialize();
        } catch {
          // Handled cleanly if recovery failed
        }
      }
      rmSync(extractDir, { recursive: true, force: true });
      rmSync(rollbackDir, { recursive: true, force: true });
    }
  }

  deleteBackup(fileName: string): { fileName: string } {
    const targetPath = this.resolveLocalBackupPath(fileName);
    rmSync(targetPath);
    appLogger.info('BACKUP', 'Deleted local backup archive', { fileName });
    return { fileName };
  }

  private resolveLocalBackupPath(fileName: string): string {
    if (!fileName || fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
      throw new OperationalError('Nama file backup tidak valid.');
    }

    const targetPath = join(this.deps.storagePaths.backupsDir, fileName);
    if (!existsSync(targetPath)) {
      throw new OperationalError(`File backup "${fileName}" tidak ditemukan.`);
    }
    return targetPath;
  }

  private readManifestLight(filePath: string): BackupManifest | null {
    try {
      const archive = unzipSync(readFileSync(filePath));
      const rawManifest = archive[MANIFEST_ENTRY];
      if (!rawManifest) {
        return null;
      }
      const parsed = backupManifestSchema.safeParse(JSON.parse(strFromU8(rawManifest)));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  private extractAndValidateBackup(backupFilePath: string): {
    manifest: BackupManifest;
    summary: BackupInspectionResult;
    dbFilePath: string;
    audioImportedDir: string;
    audioGeneratedDir: string;
    extractDir: string;
  } {
    if (!existsSync(backupFilePath)) {
      throw new OperationalError('File backup tidak ditemukan.');
    }

    const stat = statSync(backupFilePath);
    if (!stat.isFile() || stat.size === 0) {
      throw new OperationalError('File backup kosong atau tidak valid.');
    }

    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(readFileSync(backupFilePath));
    } catch (error) {
      throw new OperationalError(
        `File backup gagal dibaca sebagai arsip ZIP: ${error instanceof Error ? error.message : String(error)}`
      );
    }

    for (const entryPath of Object.keys(entries)) {
      assertSafeZipEntryPath(entryPath);
    }

    const manifestBytes = entries[MANIFEST_ENTRY];
    if (!manifestBytes) {
      throw new OperationalError('Arsip backup tidak valid: manifest.json tidak ditemukan.');
    }

    let parsedManifestJson: unknown;
    try {
      parsedManifestJson = JSON.parse(strFromU8(manifestBytes));
    } catch {
      throw new OperationalError('Arsip backup tidak valid: manifest.json rusak.');
    }

    const manifestResult = backupManifestSchema.safeParse(parsedManifestJson);
    if (!manifestResult.success) {
      throw new OperationalError(
        'Format atau versi manifest backup tidak kompatibel dengan aplikasi ini.'
      );
    }
    const manifest = manifestResult.data;

    const currentSchema = this.deps.databaseService.getSchemaVersion();
    if (manifest.schemaVersion > currentSchema) {
      throw new OperationalError(
        `Versi database backup (v${manifest.schemaVersion}) lebih baru daripada versi aplikasi saat ini (v${currentSchema}).`
      );
    }

    const dbBytes = entries[DATABASE_ENTRY];
    if (!dbBytes || dbBytes.byteLength === 0) {
      throw new OperationalError('Arsip backup tidak memiliki file database SQLite.');
    }

    if (sha256Buffer(dbBytes) !== manifest.databaseSha256) {
      throw new OperationalError(
        'Checksum database pada arsip backup tidak cocok (file kemungkinan rusak/korup).'
      );
    }

    const extractDir = join(this.deps.storagePaths.tempDir, `backup-inspect-${randomUUID()}`);
    mkdirSync(extractDir, { recursive: true });

    try {
      const extractedDbPath = join(extractDir, 'school-bell.sqlite');
      writeFileSync(extractedDbPath, dbBytes);

      const audioImportedDir = join(extractDir, 'storage', 'audio', 'imported');
      const audioGeneratedDir = join(extractDir, 'storage', 'audio', 'generated');
      mkdirSync(audioImportedDir, { recursive: true });
      mkdirSync(audioGeneratedDir, { recursive: true });

      const availableStoragePaths = new Set<string>();
      for (const fileMeta of manifest.files) {
        assertSafeZipEntryPath(fileMeta.relativePath);
        const zipKey = posix.join('storage', fileMeta.relativePath);
        const fileBytes = entries[zipKey];
        if (!fileBytes) {
          throw new OperationalError(
            `File audio dalam manifest hilang dari arsip: ${fileMeta.relativePath}`
          );
        }
        if (fileBytes.byteLength !== fileMeta.size || sha256Buffer(fileBytes) !== fileMeta.sha256) {
          throw new OperationalError(
            `Checksum file audio dalam backup tidak cocok: ${fileMeta.relativePath}`
          );
        }

        const outAbs = join(extractDir, 'storage', ...fileMeta.relativePath.split('/'));
        mkdirSync(join(outAbs, '..'), { recursive: true });
        writeFileSync(outAbs, fileBytes);
        availableStoragePaths.add(fileMeta.relativePath);
      }

      const inspectDb = new Database(extractedDbPath, { readonly: true });
      try {
        const integrity = inspectDb.pragma('integrity_check', { simple: true }) as string;
        if (integrity !== 'ok') {
          throw new OperationalError(`Database dalam backup gagal integrity check (${integrity}).`);
        }

        const tableRows = inspectDb
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all() as Array<{ name: string }>;
        const tableSet = new Set(tableRows.map((row) => row.name));
        for (const requiredTable of REQUIRED_BACKUP_TABLES) {
          if (!tableSet.has(requiredTable)) {
            throw new OperationalError(
              `Struktur database backup tidak lengkap: tabel "${requiredTable}" tidak ditemukan.`
            );
          }
        }

        const activeAudios = inspectDb
          .prepare('SELECT name, relative_path FROM mst_audio WHERE is_active = 1')
          .all() as Array<{ name: string; relative_path: string }>;
        for (const audioRow of activeAudios) {
          if (!availableStoragePaths.has(audioRow.relative_path)) {
            throw new OperationalError(
              `File fisik untuk audio "${audioRow.name}" (${audioRow.relative_path}) tidak ditemukan di dalam arsip backup.`
            );
          }
        }
      } finally {
        inspectDb.close();
      }

      return {
        manifest,
        summary: {
          filePath: backupFilePath,
          fileName: basename(backupFilePath),
          sizeBytes: stat.size,
          backupVersion: manifest.backupVersion,
          appVersion: manifest.appVersion,
          schemaVersion: manifest.schemaVersion,
          createdAt: manifest.createdAt,
          label: manifest.label,
          audioCount: manifest.audioCount,
          announcementCount: manifest.announcementCount,
          fileCount: manifest.files.length
        },
        dbFilePath: extractedDbPath,
        audioImportedDir,
        audioGeneratedDir,
        extractDir
      };
    } catch (error) {
      rmSync(extractDir, { recursive: true, force: true });
      if (error instanceof OperationalError) {
        throw error;
      }
      throw new OperationalError(
        `Validasi backup gagal: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
}
