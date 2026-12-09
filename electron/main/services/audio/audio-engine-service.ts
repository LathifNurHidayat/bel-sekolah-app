import { existsSync, statSync } from 'node:fs';
import { extname } from 'node:path';
import { OperationalError } from '../../ipc/ipc-handler';
import { appLogger } from '../logging/logger';
import type { AudioPlaybackBackend } from './audio-backend';
import type { AudioEngine, AudioPlaybackState, AudioStatus } from './audio-engine';

const SUPPORTED_MIME_TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav'
};

export type AudioStateListener = (state: AudioPlaybackState) => void;

/**
 * Centralized Main-Process Audio Engine enforcing non-overlapping playback,
 * sequential execution, volume control (0-100), and state broadcasting.
 */
export class AudioEngineService implements AudioEngine {
  private status: AudioStatus = 'idle';
  private volume: number;
  private currentFilePath: string | null = null;
  private lastError: string | null = null;
  private stopRequested = false;
  private readonly listeners = new Set<AudioStateListener>();

  constructor(
    private readonly backend: AudioPlaybackBackend,
    initialVolume = 80
  ) {
    this.volume = Number.isInteger(initialVolume) && initialVolume >= 0 && initialVolume <= 100
      ? initialVolume
      : 80;
  }

  async initialize(): Promise<void> {
    await this.backend.initialize();
    await this.backend.setVolume(this.volume);
    appLogger.info('AUDIO', 'Audio engine initialized', { volume: this.volume });
    this.emitStateChange();
  }

  getStatus(): AudioStatus {
    return this.status;
  }

  getState(): AudioPlaybackState {
    return {
      status: this.status,
      volume: this.volume,
      currentFilePath: this.currentFilePath,
      lastError: this.lastError
    };
  }

  onStateChange(listener: AudioStateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async setVolume(volume: number): Promise<void> {
    if (!Number.isInteger(volume) || volume < 0 || volume > 100) {
      throw new OperationalError('Volume harus berupa bilangan bulat antara 0 hingga 100.');
    }

    this.volume = volume;
    await this.backend.setVolume(volume);
    appLogger.info('AUDIO', 'Audio volume updated', { volume });
    this.emitStateChange();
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
    this.emitStateChange();

    try {
      await this.backend.stop();
      this.status = 'idle';
      this.currentFilePath = null;
      appLogger.info('AUDIO', 'Audio playback stopped');
      this.emitStateChange();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.status = 'error';
      this.lastError = reason;
      this.currentFilePath = null;
      appLogger.error('AUDIO', 'Failed to stop audio playback', { reason });
      this.emitStateChange();
      throw error;
    }
  }

  async shutdown(): Promise<void> {
    await this.backend.destroy();
    this.status = 'idle';
    this.currentFilePath = null;
    this.listeners.clear();
    appLogger.info('AUDIO', 'Audio engine shut down');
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
      this.currentFilePath = null;
      appLogger.error('AUDIO', 'Audio validation failed', { filePath, reason });
      this.emitStateChange();
      throw error;
    }

    this.status = 'playing';
    this.currentFilePath = filePath;
    this.lastError = null;
    this.emitStateChange();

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
        this.currentFilePath = null;
        appLogger.info('AUDIO', 'Audio playback completed', { filePath });
        this.emitStateChange();
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.status = 'error';
      this.lastError = reason;
      this.currentFilePath = null;
      appLogger.error('AUDIO', 'Audio playback failed', { filePath, reason });
      this.emitStateChange();
      throw new OperationalError(`Pemutaran audio gagal: ${reason}`);
    }
  }

  private emitStateChange(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch (error) {
        appLogger.error('AUDIO', 'Audio state listener failed', {
          reason: error instanceof Error ? error.message : String(error)
        });
      }
    }
  }
}
