import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnnouncementRepository } from '../../electron/main/repositories/announcement-repository';
import { AudioRepository } from '../../electron/main/repositories/audio-repository';
import type { AudioPlaybackBackend } from '../../electron/main/services/audio/audio-backend';
import { AudioEngineService } from '../../electron/main/services/audio/audio-engine-service';
import { DatabaseService } from '../../electron/main/services/database/database-service';
import { ensureAppStoragePaths } from '../../electron/main/services/storage/app-paths';
import { AnnouncementService } from '../../electron/main/services/tts/announcement-service';
import type { SynthesizeInput, TTSService } from '../../electron/main/services/tts/tts-service';

const SAMPLE_WAV = join(process.cwd(), 'resources', 'samples', 'sample-bell.wav');
const MIGRATIONS_DIR = join(process.cwd(), 'migrations');

const tempDirs: string[] = [];

function createTestContext(options?: {
  ttsImpl?: (input: SynthesizeInput, tempDir: string) => Promise<{ outputPath: string; durationMs: number }>;
  isScheduledPlaybackActive?: () => boolean;
}) {
  const userDataDir = mkdtempSync(join(tmpdir(), 'bel-sekolah-tts-'));
  tempDirs.push(userDataDir);

  const storagePaths = ensureAppStoragePaths(userDataDir);
  const dbService = new DatabaseService({
    databaseFile: storagePaths.databaseFile,
    migrationsDir: MIGRATIONS_DIR
  });
  dbService.initialize();

  const db = dbService.getConnection();
  const audioRepo = new AudioRepository(db);
  const announcementRepo = new AnnouncementRepository(db);

  const backend: AudioPlaybackBackend = {
    initialize: vi.fn(async () => {}),
    play: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    setVolume: vi.fn(async () => {}),
    destroy: vi.fn(async () => {})
  };
  const audioEngine = new AudioEngineService(backend, 80);

  const ttsService: TTSService = {
    listVoices: () => [
      { id: 'id_ID-news_tts-medium', label: 'Indonesian', language: 'id_ID' }
    ],
    synthesize: vi.fn(async (input) => {
      if (options?.ttsImpl) {
        return options.ttsImpl(input, storagePaths.tempDir);
      }
      const tempPath = join(storagePaths.tempDir, `tts-${Date.now()}-${Math.random()}.wav`);
      copyFileSync(SAMPLE_WAV, tempPath);
      return { outputPath: tempPath, durationMs: 900 };
    })
  };

  const service = new AnnouncementService(
    announcementRepo,
    audioRepo,
    ttsService,
    audioEngine,
    storagePaths,
    options?.isScheduledPlaybackActive
  );

  return { dbService, db, storagePaths, backend, audioEngine, audioRepo, ttsService, service };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('AnnouncementService', () => {
  it('generates validated TTS audio, registers GENERATED_TTS in mst_audio, and replaces old audio safely', async () => {
    const { dbService, storagePaths, audioRepo, service } = createTestContext();

    const created = service.createAnnouncement({
      name: 'Bel Upacara',
      textContent: 'Upacara bendera segera dimulai.'
    });
    expect(created.generationStatus).toBe('PENDING');
    expect(created.generatedAudioId).toBeNull();

    const generated1 = await service.generateAnnouncementAudio(created.id);
    expect(generated1.generationStatus).toBe('COMPLETED');
    expect(generated1.generatedAudioId).not.toBeNull();
    expect(generated1.audioDurationMs).toBeGreaterThan(800);
    expect(generated1.audioExists).toBe(true);

    const firstAudioId = generated1.generatedAudioId!;
    const firstAudioRecord = audioRepo.findById(firstAudioId);
    expect(firstAudioRecord?.sourceType).toBe('GENERATED_TTS');
    expect(firstAudioRecord?.relativePath.startsWith('audio/generated/')).toBe(true);
    const firstFilePath = join(storagePaths.storageDir, firstAudioRecord!.relativePath);
    expect(existsSync(firstFilePath)).toBe(true);

    // Updating text marks PENDING while preserving old generated_audio_id until regenerated
    const updated = service.updateAnnouncement({
      id: created.id,
      name: 'Bel Upacara',
      textContent: 'Mohon seluruh siswa berbaris di lapangan.'
    });
    expect(updated.generationStatus).toBe('PENDING');
    expect(updated.generatedAudioId).toBe(firstAudioId);

    const generated2 = await service.generateAnnouncementAudio(created.id);
    expect(generated2.generationStatus).toBe('COMPLETED');
    expect(generated2.generatedAudioId).not.toBe(firstAudioId);
    expect(existsSync(firstFilePath)).toBe(false);
    expect(audioRepo.findById(firstAudioId)).toBeNull();

    dbService.close();
  });

  it('preserves previous valid audio and cleans temp files when synthesis fails', async () => {
    let shouldFail = false;
    const { dbService, storagePaths, audioRepo, service } = createTestContext({
      ttsImpl: async (_input, tempDir) => {
        const tempPath = join(tempDir, 'tts-test-temp.wav');
        if (shouldFail) {
          // Return an invalid WAV so AnnouncementService validation rejects and cleans tempPath
          writeFileSync(tempPath, 'corrupt-tts-output', 'utf8');
          return { outputPath: tempPath, durationMs: 0 };
        }
        copyFileSync(SAMPLE_WAV, tempPath);
        return { outputPath: tempPath, durationMs: 900 };
      }
    });

    const created = service.createAnnouncement({
      name: 'Istirahat',
      textContent: 'Waktu istirahat telah tiba.'
    });

    const firstValid = await service.generateAnnouncementAudio(created.id);
    const validAudioId = firstValid.generatedAudioId!;
    const validPath = join(storagePaths.storageDir, audioRepo.findById(validAudioId)!.relativePath);

    service.updateAnnouncement({
      id: created.id,
      name: 'Istirahat',
      textContent: 'Teks baru yang gagal disintesis.'
    });

    shouldFail = true;
    await expect(service.generateAnnouncementAudio(created.id)).rejects.toThrow(
      /rusak|tidak sesuai/i
    );

    const afterFailure = service.listAnnouncements()[0]!;
    expect(afterFailure.generationStatus).toBe('FAILED');
    expect(afterFailure.generatedAudioId).toBe(validAudioId);
    expect(afterFailure.audioExists).toBe(true);
    expect(existsSync(validPath)).toBe(true);
    expect(existsSync(join(storagePaths.tempDir, 'tts-test-temp.wav'))).toBe(false);

    dbService.close();
  });

  it('blocks TTS synthesis during active playback and protects referenced announcements from deletion', async () => {
    let activeScheduled = true;
    const { dbService, db, backend, service } = createTestContext({
      isScheduledPlaybackActive: () => activeScheduled
    });

    const created = service.createAnnouncement({
      name: 'Pengumuman Pulang',
      textContent: 'Bel pulang sekolah berbunyi.'
    });

    await expect(service.generateAnnouncementAudio(created.id)).rejects.toThrow(
      /sedang berlangsung/i
    );

    activeScheduled = false;
    const generated = await service.generateAnnouncementAudio(created.id);
    await service.previewAnnouncement(generated.id);
    expect(backend.play).toHaveBeenCalledOnce();

    // Link announcement to a schedule action and ensure deletion is blocked
    const now = '2026-12-09T17:20:00+07:00';
    const profileId = db
      .prepare('INSERT INTO mst_schedule_profile (name, created_at) VALUES (?, ?)')
      .run('Normal', now).lastInsertRowid;
    const scheduleId = db
      .prepare('INSERT INTO dat_schedule (profile_id, name, time, created_at) VALUES (?, ?, ?, ?)')
      .run(profileId, 'Pulang', '13:00', now).lastInsertRowid;
    db.prepare(
      'INSERT INTO dat_schedule_action (schedule_id, sequence, action_type, announcement_id, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(scheduleId, 1, 'PLAY_ANNOUNCEMENT', generated.id, now);

    expect(() => service.deleteAnnouncement(generated.id)).toThrow(/masih digunakan/i);

    db.prepare('DELETE FROM dat_schedule_action WHERE announcement_id = ?').run(generated.id);
    expect(service.deleteAnnouncement(generated.id)).toEqual({ id: generated.id });
    expect(service.listAnnouncements()).toHaveLength(0);

    dbService.close();
  });
});
