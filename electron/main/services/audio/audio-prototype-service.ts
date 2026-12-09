import { existsSync, statSync } from 'node:fs';
import { extname } from 'node:path';
import { OperationalError } from '../../ipc/ipc-handler';
import { appLogger } from '../logging/logger';
import type { AudioPlaybackBackend, AudioStatus } from './audio-backend';

const SUPPORTED_MIME_TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav'
};

export interface AudioPrototypeState {
  status: AudioStatus;
  volume: number;
  currentFile: string | null;
  lastError: string | null;
}

/**
 * Prototype service evaluating sequential audio playback, volume control,
 * stop behavior, and error detection in the Main Process.
 */
export class AudioPrototypeService {
  private status: AudioStatus = 'idle';
  private volume = 80;
  private currentFile: string | null = null;
  private lastError: string | null = null;
  private stopRequested = false;

  constructor(private readonly backend: AudioPlaybackBackend) {}

  async initialize(): Promise<void> {
    await this.backend.initialize();
    await this.backend.setVolume(this.volume);
    appLogger.info('AUDIO', 'Audio prototype service initialized', {
      volume: this.volume
    });
  }

  getState(): AudioPrototypeState {
    return {
      status: this.status,
      volume: this.volume,
      currentFile: this.currentFile,
      lastError: this.lastError
    };
  }

  getStatus(): AudioStatus {
    return this.status;
  }

  async setVolume(volume: number): Promise<void> {
    if (!Number.isInteger(volume) || volume < 0 || volume > 100) {
      throw new OperationalError('Volume harus berupa bilangan bulat antara 0 hingga 100.');
    }

    this.volume = volume;
    await this.backend.setVolume(volume);
    appLogger.info('AUDIO', 'Audio prototype volume updated', { volume });
  }

  async play(filePath: string): Promise<void> {
    this.ensureNotActive();
    this.stopRequested = false;
    await this.playSingleInternal(filePath);
  }

  async playSequence(filePaths: string[]): Promise<void> {
    this.ensureNotActive();
    if (filePaths.length === 0) {
      throw new OperationalError('Daftar audio untuk pemutaran berurutan tidak boleh kosong.');
    }

    this.stopRequested = false;

    for (const filePath of filePaths) {
      if (this.stopRequested) {
        break;
      }
      await this.playSingleInternal(filePath);
    }
  }

  async stop(): Promise<void> {
    this.stopRequested = true;

    if (this.status === 'idle') {
      return;
    }

    this.status = 'stopping';
    try {
      await this.backend.stop();
      this.status = 'idle';
      this.currentFile = null;
      appLogger.info('AUDIO', 'Audio playback stopped');
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.status = 'error';
      this.lastError = reason;
      this.currentFile = null;
      appLogger.error('AUDIO', 'Failed to stop audio playback', { reason });
      throw error;
    }
  }

  async shutdown(): Promise<void> {
    await this.backend.destroy();
    this.status = 'idle';
    this.currentFile = null;
    appLogger.info('AUDIO', 'Audio prototype service shut down');
  }

  private ensureNotActive(): void {
    if (this.status === 'playing' || this.status === 'stopping') {
      throw new OperationalError(
        'Audio lain sedang diputar. Hentikan pemutaran aktif terlebih dahulu.'
      );
    }
  }

  private validateAudioFile(filePath: string): string {
    if (!existsSync(filePath)) {
      throw new OperationalError(`File audio tidak ditemukan: ${filePath}`);
    }

    const stat = statSync(filePath);
    if (!stat.isFile() || stat.size === 0) {
      throw new OperationalError(`File audio tidak valid atau kosong: ${filePath}`);
    }

    const ext = extname(filePath).toLowerCase();
    const mimeType = SUPPORTED_MIME_TYPES[ext];
    if (!mimeType) {
      throw new OperationalError(`Format audio tidak didukung: ${ext || '(tanpa ekstensi)'}`);
    }

    return mimeType;
  }

  private async playSingleInternal(filePath: string): Promise<void> {
    let mimeType: string;
    try {
      mimeType = this.validateAudioFile(filePath);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.status = 'error';
      this.lastError = reason;
      this.currentFile = null;
      appLogger.error('AUDIO', 'Audio validation failed', { filePath, reason });
      throw error;
    }

    this.status = 'playing';
    this.currentFile = filePath;
    this.lastError = null;

    appLogger.info('AUDIO', 'Starting audio playback', {
      filePath,
      mimeType,
      volume: this.volume
    });

    try {
      await this.backend.play({
        filePath,
        mimeType,
        volume: this.volume
      });
      if (!this.stopRequested) {
        this.status = 'idle';
        this.currentFile = null;
        appLogger.info('AUDIO', 'Audio playback completed', { filePath });
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.status = 'error';
      this.lastError = reason;
      this.currentFile = null;
      appLogger.error('AUDIO', 'Audio playback failed', { filePath, reason });
      throw new OperationalError(`Pemutaran audio gagal: ${reason}`);
    }
  }
}
