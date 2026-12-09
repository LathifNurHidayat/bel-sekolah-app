import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, unlinkSync } from 'node:fs';
import { basename, extname, join, posix } from 'node:path';
import { OperationalError } from '../../ipc/ipc-handler';
import {
  AudioRepository,
  type AudioRecord,
  type AudioWithUsageRecord
} from '../../repositories/audio-repository';
import { SETTING_KEYS, SettingRepository } from '../../repositories/setting-repository';
import { appLogger } from '../logging/logger';
import type { AppStoragePaths } from '../storage/app-paths';
import type { AudioPlaybackState } from './audio-engine';
import type { AudioEngineService } from './audio-engine-service';
import { inspectAudioFile } from './audio-metadata';

export interface AudioLibraryItem {
  id: number;
  name: string;
  fileName: string;
  relativePath: string;
  sourceType: 'IMPORTED' | 'GENERATED_TTS';
  mimeType: string;
  fileSize: number;
  durationMs: number;
  checksum: string;
  inUse: boolean;
  fileExists: boolean;
  createdAt: string;
  updatedAt: string | null;
}

function defaultAudioDisplayName(sourceFilePath: string): string {
  const ext = extname(sourceFilePath);
  const rawName = basename(sourceFilePath, ext).trim();
  return rawName.length > 0 ? rawName.slice(0, 120) : 'Audio Tanpa Nama';
}

export class AudioLibraryService {
  constructor(
    private readonly audioRepository: AudioRepository,
    private readonly settingRepository: SettingRepository,
    private readonly audioEngine: AudioEngineService,
    private readonly storagePaths: AppStoragePaths
  ) {}

  resolveAbsolutePath(relativePath: string): string {
    return join(this.storagePaths.storageDir, ...relativePath.split('/'));
  }

  listAudio(): AudioLibraryItem[] {
    const records = this.audioRepository.findAllWithUsage();
    return records.map((record) => this.toLibraryItem(record, record.inUse));
  }

  async importAudio(sourceFilePath: string, customName?: string): Promise<AudioLibraryItem> {
    const metadata = await inspectAudioFile(sourceFilePath);
    const duplicate = this.audioRepository.findByChecksum(metadata.checksum);

    if (duplicate) {
      throw new OperationalError(
        `File audio sudah ada di perpustakaan dengan nama "${duplicate.name}".`
      );
    }

    const displayName = (customName ?? defaultAudioDisplayName(sourceFilePath)).trim();
    if (!displayName) {
      throw new OperationalError('Nama audio tidak boleh kosong.');
    }

    const managedFileName = `${randomUUID()}${metadata.extension}`;
    const relativePath = posix.join('audio', 'imported', managedFileName);
    const destinationPath = join(this.storagePaths.audioImportedDir, managedFileName);

    copyFileSync(sourceFilePath, destinationPath);

    try {
      const created = this.audioRepository.create({
        name: displayName,
        fileName: managedFileName,
        relativePath,
        sourceType: 'IMPORTED',
        mimeType: metadata.mimeType,
        fileSize: metadata.fileSize,
        durationMs: metadata.durationMs,
        checksum: metadata.checksum,
        createdAt: new Date().toISOString()
      });

      appLogger.info('AUDIO', 'Imported audio file', {
        audioId: created.id,
        name: created.name,
        relativePath: created.relativePath,
        durationMs: created.durationMs
      });

      return this.toLibraryItem(created, false);
    } catch (error) {
      // Remove copied file if database persistence fails so storage never leaks orphans.
      if (existsSync(destinationPath)) {
        unlinkSync(destinationPath);
      }
      throw error;
    }
  }

  renameAudio(id: number, name: string): AudioLibraryItem {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new OperationalError('Nama audio tidak boleh kosong.');
    }

    const updated = this.audioRepository.updateName(id, trimmed, new Date().toISOString());
    if (!updated) {
      throw new OperationalError('Data audio tidak ditemukan.');
    }

    const inUse = this.audioRepository.isReferenced(id);
    appLogger.info('AUDIO', 'Renamed audio item', { audioId: id, name: trimmed });
    return this.toLibraryItem(updated, inUse);
  }

  async previewAudio(id: number): Promise<AudioPlaybackState> {
    const record = this.audioRepository.findById(id);
    if (!record) {
      throw new OperationalError('Data audio tidak ditemukan.');
    }

    const absolutePath = this.resolveAbsolutePath(record.relativePath);
    if (!existsSync(absolutePath)) {
      throw new OperationalError(`File audio fisik tidak ditemukan untuk "${record.name}".`);
    }

    await this.audioEngine.play(absolutePath);
    return this.audioEngine.getState();
  }

  async stopPreview(): Promise<AudioPlaybackState> {
    await this.audioEngine.stop();
    return this.audioEngine.getState();
  }

  async setMasterVolume(volume: number): Promise<AudioPlaybackState> {
    await this.audioEngine.setVolume(volume);
    this.settingRepository.set(SETTING_KEYS.MASTER_VOLUME, String(volume));
    return this.audioEngine.getState();
  }

  loadSavedMasterVolume(): number {
    const raw = this.settingRepository.get(SETTING_KEYS.MASTER_VOLUME);
    if (!raw) {
      return 80;
    }

    const parsed = Number.parseInt(raw, 10);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100) {
      return 80;
    }

    return parsed;
  }

  deleteAudio(id: number): { id: number } {
    const record = this.audioRepository.findById(id);
    if (!record) {
      throw new OperationalError('Data audio tidak ditemukan.');
    }

    const absolutePath = this.resolveAbsolutePath(record.relativePath);
    if (this.audioEngine.getState().currentFilePath === absolutePath) {
      throw new OperationalError(
        'Audio sedang diputar. Hentikan pemutaran sebelum menghapus audio.'
      );
    }

    if (this.audioRepository.isReferenced(id)) {
      throw new OperationalError(
        'Audio tidak dapat dihapus karena masih digunakan oleh playlist, pengumuman, atau jadwal.'
      );
    }

    const deleted = this.audioRepository.deleteById(id);
    if (!deleted) {
      throw new OperationalError('Data audio tidak ditemukan.');
    }

    if (existsSync(absolutePath)) {
      unlinkSync(absolutePath);
    }

    appLogger.info('AUDIO', 'Deleted audio item', {
      audioId: id,
      name: record.name,
      relativePath: record.relativePath
    });

    return { id };
  }

  private toLibraryItem(
    record: AudioRecord | AudioWithUsageRecord,
    inUse: boolean
  ): AudioLibraryItem {
    const absolutePath = this.resolveAbsolutePath(record.relativePath);
    return {
      id: record.id,
      name: record.name,
      fileName: record.fileName,
      relativePath: record.relativePath,
      sourceType: record.sourceType,
      mimeType: record.mimeType,
      fileSize: record.fileSize,
      durationMs: record.durationMs,
      checksum: record.checksum,
      inUse,
      fileExists: existsSync(absolutePath),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt
    };
  }
}
