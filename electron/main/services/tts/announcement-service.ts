import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, unlinkSync } from 'node:fs';
import { join, posix } from 'node:path';
import type { AnnouncementItem } from '@shared/contracts/ipc';
import { OperationalError } from '../../ipc/ipc-handler';
import {
  AnnouncementRepository,
  type AnnouncementRow
} from '../../repositories/announcement-repository';
import type { AudioRepository } from '../../repositories/audio-repository';
import type { AudioPlaybackState } from '../audio/audio-engine';
import type { AudioEngineService } from '../audio/audio-engine-service';
import { inspectAudioFile } from '../audio/audio-metadata';
import { appLogger } from '../logging/logger';
import type { AppStoragePaths } from '../storage/app-paths';
import { DEFAULT_TTS_LANGUAGE, DEFAULT_TTS_VOICE_ID } from './piper-tts-service';
import type { TTSService, TtsVoiceOption } from './tts-service';

export interface CreateAnnouncementParams {
  name: string;
  textContent: string;
  language?: string;
  voiceId?: string | null;
  speed?: number;
}

export interface UpdateAnnouncementParams extends CreateAnnouncementParams {
  id: number;
}

export class AnnouncementService {
  constructor(
    private readonly announcementRepository: AnnouncementRepository,
    private readonly audioRepository: AudioRepository,
    private readonly ttsService: TTSService,
    private readonly audioEngine: AudioEngineService,
    private readonly storagePaths: AppStoragePaths,
    private readonly isScheduledPlaybackActive: () => boolean = () => false
  ) {}

  resolveAbsolutePath(relativePath: string): string {
    return join(this.storagePaths.storageDir, ...relativePath.split('/'));
  }

  listVoices(): TtsVoiceOption[] {
    return this.ttsService.listVoices();
  }

  listAnnouncements(): AnnouncementItem[] {
    return this.announcementRepository.findAllWithDetails().map((row) => this.toItem(row));
  }

  createAnnouncement(params: CreateAnnouncementParams): AnnouncementItem {
    const name = params.name.trim();
    const textContent = params.textContent.trim();
    const language = params.language?.trim() || DEFAULT_TTS_LANGUAGE;
    const voiceId = params.voiceId?.trim() || DEFAULT_TTS_VOICE_ID;
    const speed = params.speed ?? 1.0;

    if (!name) {
      throw new OperationalError('Nama pengumuman tidak boleh kosong.');
    }
    if (!textContent) {
      throw new OperationalError('Teks pengumuman tidak boleh kosong.');
    }

    const created = this.announcementRepository.create({
      name,
      textContent,
      language,
      voiceId,
      speed,
      createdAt: new Date().toISOString()
    });

    appLogger.info('TTS', 'Created announcement', {
      announcementId: created.id,
      name: created.name
    });

    return this.toItem(created);
  }

  updateAnnouncement(params: UpdateAnnouncementParams): AnnouncementItem {
    const existing = this.announcementRepository.findByIdWithDetails(params.id);
    if (!existing) {
      throw new OperationalError('Pengumuman tidak ditemukan.');
    }

    const name = params.name.trim();
    const textContent = params.textContent.trim();
    const language = params.language?.trim() || existing.language;
    const voiceId = params.voiceId?.trim() || existing.voiceId || DEFAULT_TTS_VOICE_ID;
    const speed = params.speed ?? existing.speed;

    if (!name) {
      throw new OperationalError('Nama pengumuman tidak boleh kosong.');
    }
    if (!textContent) {
      throw new OperationalError('Teks pengumuman tidak boleh kosong.');
    }

    const ttsConfigChanged =
      existing.textContent !== textContent ||
      existing.language !== language ||
      (existing.voiceId ?? DEFAULT_TTS_VOICE_ID) !== voiceId ||
      Math.abs(existing.speed - speed) > 0.001;

    const updated = this.announcementRepository.updateDetails({
      id: params.id,
      name,
      textContent,
      language,
      voiceId,
      speed,
      resetGeneration: ttsConfigChanged,
      updatedAt: new Date().toISOString()
    });

    if (!updated) {
      throw new OperationalError('Pengumuman tidak ditemukan.');
    }

    appLogger.info('TTS', 'Updated announcement', {
      announcementId: updated.id,
      resetGeneration: ttsConfigChanged
    });

    return this.toItem(updated);
  }

  async generateAnnouncementAudio(id: number): Promise<AnnouncementItem> {
    const announcement = this.announcementRepository.findByIdWithDetails(id);
    if (!announcement) {
      throw new OperationalError('Pengumuman tidak ditemukan.');
    }

    const audioStatus = this.audioEngine.getStatus();
    if (
      audioStatus === 'playing' ||
      audioStatus === 'stopping' ||
      this.isScheduledPlaybackActive()
    ) {
      throw new OperationalError(
        'Sintesis TTS tidak dapat dijalankan ketika pemutaran audio atau jadwal sedang berlangsung.'
      );
    }

    const now = new Date().toISOString();
    this.announcementRepository.setGenerationStatus(id, 'PROCESSING', now);

    let tempOutputPath: string | null = null;
    let destinationPath: string | null = null;

    try {
      const synthResult = await this.ttsService.synthesize({
        text: announcement.textContent,
        language: announcement.language,
        voiceId: announcement.voiceId ?? DEFAULT_TTS_VOICE_ID,
        speed: announcement.speed
      });
      tempOutputPath = synthResult.outputPath;

      const metadata = await inspectAudioFile(tempOutputPath);
      const managedFileName = `${randomUUID()}${metadata.extension}`;
      const relativePath = posix.join('audio', 'generated', managedFileName);
      destinationPath = join(this.storagePaths.audioGeneratedDir, managedFileName);

      copyFileSync(tempOutputPath, destinationPath);

      const completedAt = new Date().toISOString();
      const { announcement: updated, previousAudioId } =
        this.announcementRepository.completeGenerationTx({
          announcementId: id,
          audioInput: {
            name: `TTS: ${announcement.name}`,
            fileName: managedFileName,
            relativePath,
            sourceType: 'GENERATED_TTS',
            mimeType: metadata.mimeType,
            fileSize: metadata.fileSize,
            durationMs: metadata.durationMs,
            checksum: metadata.checksum,
            createdAt: completedAt
          },
          completedAt
        });

      // Destination file is now safely committed in DB; prevent catch cleanup from removing it.
      destinationPath = null;

      if (previousAudioId !== null) {
        this.cleanupAudioIfUnreferenced(previousAudioId);
      }

      appLogger.info('TTS', 'Generated announcement audio', {
        announcementId: id,
        audioId: updated.generatedAudioId,
        durationMs: updated.audioDurationMs
      });

      return this.toItem(updated);
    } catch (error) {
      if (destinationPath && existsSync(destinationPath)) {
        try {
          unlinkSync(destinationPath);
        } catch {
          // Best-effort cleanup if DB transaction failed
        }
      }

      this.announcementRepository.setGenerationStatus(id, 'FAILED', new Date().toISOString());

      const reason = error instanceof Error ? error.message : String(error);
      appLogger.error('TTS', 'Announcement audio generation failed', {
        announcementId: id,
        previousAudioPreserved: announcement.generatedAudioId !== null,
        reason
      });

      if (error instanceof OperationalError) {
        throw error;
      }
      throw new OperationalError(`Gagal menghasilkan audio pengumuman: ${reason}`);
    } finally {
      if (tempOutputPath && existsSync(tempOutputPath)) {
        try {
          unlinkSync(tempOutputPath);
        } catch {
          // Ignore temp cleanup failure
        }
      }
    }
  }

  async previewAnnouncement(id: number): Promise<AudioPlaybackState> {
    const announcement = this.announcementRepository.findByIdWithDetails(id);
    if (!announcement) {
      throw new OperationalError('Pengumuman tidak ditemukan.');
    }

    if (!announcement.generatedAudioId || !announcement.audioRelativePath) {
      throw new OperationalError('Audio pengumuman belum dibuat. Jalankan Generate Audio dahulu.');
    }

    const absolutePath = this.resolveAbsolutePath(announcement.audioRelativePath);
    if (!existsSync(absolutePath)) {
      throw new OperationalError(
        `File audio hasil TTS untuk "${announcement.name}" tidak ditemukan.`
      );
    }

    await this.audioEngine.play(absolutePath);
    return this.audioEngine.getState();
  }

  deleteAnnouncement(id: number): { id: number } {
    const existing = this.announcementRepository.findByIdWithDetails(id);
    if (!existing) {
      throw new OperationalError('Pengumuman tidak ditemukan.');
    }

    if (this.announcementRepository.isReferencedInSchedules(id)) {
      throw new OperationalError(
        'Pengumuman tidak dapat dihapus karena masih digunakan oleh jadwal.'
      );
    }

    if (existing.audioRelativePath) {
      const activePath = this.audioEngine.getState().currentFilePath;
      if (activePath === this.resolveAbsolutePath(existing.audioRelativePath)) {
        throw new OperationalError(
          'Audio pengumuman sedang diputar. Hentikan pemutaran sebelum menghapus.'
        );
      }
    }

    const deleted = this.announcementRepository.deleteById(id);
    if (!deleted) {
      throw new OperationalError('Pengumuman tidak ditemukan.');
    }

    if (existing.generatedAudioId !== null) {
      this.cleanupAudioIfUnreferenced(existing.generatedAudioId);
    }

    appLogger.info('TTS', 'Deleted announcement', {
      announcementId: id,
      name: existing.name
    });

    return { id };
  }

  private cleanupAudioIfUnreferenced(audioId: number): void {
    const oldAudio = this.audioRepository.findById(audioId);
    if (!oldAudio) {
      return;
    }

    if (this.audioRepository.isReferenced(audioId)) {
      return;
    }

    const oldAbsolutePath = this.resolveAbsolutePath(oldAudio.relativePath);
    if (this.audioEngine.getState().currentFilePath === oldAbsolutePath) {
      return;
    }

    const deleted = this.audioRepository.deleteById(audioId);
    if (deleted && existsSync(oldAbsolutePath)) {
      try {
        unlinkSync(oldAbsolutePath);
      } catch (error) {
        appLogger.warn('TTS', 'Failed to unlink obsolete generated TTS file', {
          audioId,
          path: oldAbsolutePath,
          reason: error instanceof Error ? error.message : String(error)
        });
      }
    }
  }

  private toItem(row: AnnouncementRow): AnnouncementItem {
    const audioExists =
      row.audioRelativePath !== null && existsSync(this.resolveAbsolutePath(row.audioRelativePath));

    return {
      id: row.id,
      name: row.name,
      textContent: row.textContent,
      language: row.language,
      voiceId: row.voiceId,
      speed: row.speed,
      generatedAudioId: row.generatedAudioId,
      generationStatus: row.generationStatus,
      audioDurationMs: row.audioDurationMs,
      audioExists,
      inUse: row.inUse,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    };
  }
}
