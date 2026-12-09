import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { AppSettings, StorageInfo } from '@shared/contracts/ipc';
import { OperationalError } from '../../ipc/ipc-handler';
import type { AnnouncementRepository } from '../../repositories/announcement-repository';
import type { AudioRepository } from '../../repositories/audio-repository';
import { SETTING_KEYS, SettingRepository } from '../../repositories/setting-repository';
import type { AudioEngineService } from '../audio/audio-engine-service';
import { appLogger } from '../logging/logger';
import type { AppStoragePaths } from '../storage/app-paths';
import type { AutostartService } from './autostart-service';

export interface UpdateAppSettingsParams {
  masterVolume: number;
  timezone: string;
  startMinimized: boolean;
  minimizeToTray: boolean;
  autostart: boolean;
}

function getSystemTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';
}

function assertValidIanaTimezone(timezone: string): string {
  const trimmed = timezone.trim();
  if (!trimmed) {
    throw new OperationalError('Zona waktu tidak boleh kosong.');
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
  } catch {
    throw new OperationalError(`Zona waktu "${trimmed}" tidak valid.`);
  }

  return trimmed;
}

function parseBooleanSetting(raw: string | undefined, defaultValue: boolean): boolean {
  if (raw === undefined) {
    return defaultValue;
  }
  return raw === 'true' || raw === '1';
}

function measureDirectoryBytes(dirPath: string): { bytes: number; fileCount: number } {
  if (!existsSync(dirPath)) {
    return { bytes: 0, fileCount: 0 };
  }

  let bytes = 0;
  let fileCount = 0;

  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const nested = measureDirectoryBytes(fullPath);
      bytes += nested.bytes;
      fileCount += nested.fileCount;
    } else if (entry.isFile()) {
      bytes += statSync(fullPath).size;
      fileCount += 1;
    }
  }

  return { bytes, fileCount };
}

export class SettingsService {
  constructor(
    private readonly settingRepository: SettingRepository,
    private readonly audioRepository: AudioRepository,
    private readonly announcementRepository: AnnouncementRepository,
    private readonly audioEngine: AudioEngineService,
    private readonly storagePaths: AppStoragePaths,
    private readonly autostartService?: AutostartService
  ) {}

  getSettings(): AppSettings {
    const raw = this.settingRepository.getAll();
    const systemTimezone = getSystemTimezone();

    const parsedVolume = Number.parseInt(raw[SETTING_KEYS.MASTER_VOLUME] ?? '', 10);
    const masterVolume =
      Number.isInteger(parsedVolume) && parsedVolume >= 0 && parsedVolume <= 100
        ? parsedVolume
        : 80;

    let timezone = systemTimezone;
    const savedTimezone = raw[SETTING_KEYS.TIMEZONE];
    if (savedTimezone) {
      try {
        timezone = assertValidIanaTimezone(savedTimezone);
      } catch {
        timezone = systemTimezone;
      }
    }

    return {
      masterVolume,
      timezone,
      systemTimezone,
      startMinimized: parseBooleanSetting(raw[SETTING_KEYS.START_MINIMIZED], false),
      minimizeToTray: parseBooleanSetting(raw[SETTING_KEYS.MINIMIZE_TO_TRAY], true),
      autostart: parseBooleanSetting(raw[SETTING_KEYS.AUTOSTART], false)
    };
  }

  async updateSettings(input: UpdateAppSettingsParams): Promise<AppSettings> {
    const validTimezone = assertValidIanaTimezone(input.timezone);
    if (!Number.isInteger(input.masterVolume) || input.masterVolume < 0 || input.masterVolume > 100) {
      throw new OperationalError('Volume utama harus bilangan bulat antara 0 hingga 100.');
    }

    await this.audioEngine.setVolume(input.masterVolume);

    const updatedAt = new Date().toISOString();
    this.settingRepository.set(SETTING_KEYS.MASTER_VOLUME, String(input.masterVolume), updatedAt);
    this.settingRepository.set(SETTING_KEYS.TIMEZONE, validTimezone, updatedAt);
    this.settingRepository.set(
      SETTING_KEYS.START_MINIMIZED,
      String(input.startMinimized),
      updatedAt
    );
    this.settingRepository.set(
      SETTING_KEYS.MINIMIZE_TO_TRAY,
      String(input.minimizeToTray),
      updatedAt
    );
    this.settingRepository.set(SETTING_KEYS.AUTOSTART, String(input.autostart), updatedAt);

    this.autostartService?.sync({
      enabled: input.autostart,
      startMinimized: input.startMinimized
    });

    appLogger.info('APPLICATION', 'Updated application settings', {
      masterVolume: input.masterVolume,
      timezone: validTimezone,
      startMinimized: input.startMinimized,
      minimizeToTray: input.minimizeToTray,
      autostart: input.autostart
    });

    return this.getSettings();
  }

  getStorageInfo(): StorageInfo {
    const dbBytes = existsSync(this.storagePaths.databaseFile)
      ? statSync(this.storagePaths.databaseFile).size
      : 0;

    const importedStats = measureDirectoryBytes(this.storagePaths.audioImportedDir);
    const generatedStats = measureDirectoryBytes(this.storagePaths.audioGeneratedDir);
    const backupStats = measureDirectoryBytes(this.storagePaths.backupsDir);
    const logsStats = measureDirectoryBytes(this.storagePaths.logsDir);

    const audioCount = this.audioRepository.findAllWithUsage().length;
    const announcementCount = this.announcementRepository.findAllWithDetails().length;

    return {
      userDataPath: this.storagePaths.rootDir,
      databaseFile: this.storagePaths.databaseFile,
      databaseBytes: dbBytes,
      audioBytes: importedStats.bytes + generatedStats.bytes,
      importedAudioCount: importedStats.fileCount,
      generatedTtsCount: generatedStats.fileCount,
      backupBytes: backupStats.bytes,
      backupCount: backupStats.fileCount,
      logsBytes: logsStats.bytes,
      totalBytes:
        dbBytes +
        importedStats.bytes +
        generatedStats.bytes +
        backupStats.bytes +
        logsStats.bytes,
      audioCount,
      announcementCount
    };
  }
}
