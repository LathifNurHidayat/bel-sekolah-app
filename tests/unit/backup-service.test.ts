import { mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnnouncementRepository } from '../../electron/main/repositories/announcement-repository';
import { AudioRepository } from '../../electron/main/repositories/audio-repository';
import { PlaylistRepository } from '../../electron/main/repositories/playlist-repository';
import { ScheduleProfileRepository } from '../../electron/main/repositories/schedule-profile-repository';
import { ScheduleRepository } from '../../electron/main/repositories/schedule-repository';
import { SchedulerExecutionRepository } from '../../electron/main/repositories/scheduler-execution-repository';
import { SettingRepository } from '../../electron/main/repositories/setting-repository';
import type { AudioPlaybackBackend } from '../../electron/main/services/audio/audio-backend';
import { AudioEngineService } from '../../electron/main/services/audio/audio-engine-service';
import { AudioLibraryService } from '../../electron/main/services/audio/audio-library-service';
import { BackupService } from '../../electron/main/services/backup/backup-service';
import { DatabaseService } from '../../electron/main/services/database/database-service';
import { ScheduleProfileService } from '../../electron/main/services/schedule/schedule-profile-service';
import { ScheduleService } from '../../electron/main/services/schedule/schedule-service';
import { SettingsService } from '../../electron/main/services/settings/settings-service';
import { ensureAppStoragePaths } from '../../electron/main/services/storage/app-paths';
import { AnnouncementService } from '../../electron/main/services/tts/announcement-service';
import type { TTSService } from '../../electron/main/services/tts/tts-service';

const MIGRATIONS_DIR = join(process.cwd(), 'migrations');
const SAMPLE_WAV = join(process.cwd(), 'resources', 'samples', 'sample-bell.wav');
const tempDirs: string[] = [];

async function createBackupTestHarness() {
  const userDataDir = mkdtempSync(join(tmpdir(), 'bel-sekolah-backup-'));
  tempDirs.push(userDataDir);

  const storagePaths = ensureAppStoragePaths(userDataDir);
  const dbService = new DatabaseService({
    databaseFile: storagePaths.databaseFile,
    migrationsDir: MIGRATIONS_DIR
  });
  dbService.initialize();

  const db = dbService.getConnection();
  const backend: AudioPlaybackBackend = {
    initialize: vi.fn(async () => {}),
    play: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    setVolume: vi.fn(async () => {}),
    destroy: vi.fn(async () => {})
  };
  const audioEngine = new AudioEngineService(backend, 80);
  await audioEngine.initialize();

  const settingRepo = new SettingRepository(db);
  const audioRepo = new AudioRepository(db);
  const playlistRepo = new PlaylistRepository(db);
  const announcementRepo = new AnnouncementRepository(db);
  const profileRepo = new ScheduleProfileRepository(db);
  const scheduleRepo = new ScheduleRepository(db);
  const executionRepo = new SchedulerExecutionRepository(db);

  const mockTts: TTSService = {
    listVoices: () => [{ id: 'id_ID-news_tts-medium', label: 'Indonesian', language: 'id_ID' }],
    synthesize: vi.fn(async () => ({ outputPath: SAMPLE_WAV, durationMs: 900 }))
  };

  const audioLibraryService = new AudioLibraryService(
    audioRepo,
    settingRepo,
    audioEngine,
    storagePaths
  );
  const announcementService = new AnnouncementService(
    announcementRepo,
    audioRepo,
    mockTts,
    audioEngine,
    storagePaths
  );
  const profileService = new ScheduleProfileService(profileRepo);
  const scheduleService = new ScheduleService(
    scheduleRepo,
    audioRepo,
    playlistRepo,
    announcementRepo,
    audioEngine,
    storagePaths
  );
  const settingsService = new SettingsService(
    settingRepo,
    audioRepo,
    announcementRepo,
    audioEngine,
    storagePaths
  );

  const afterRestoreSpy = vi.fn(async () => {});
  const stopRuntimeSpy = vi.fn(async () => {
    await audioEngine.stop();
  });

  const backupService = new BackupService({
    databaseService: dbService,
    audioRepository: audioRepo,
    announcementRepository: announcementRepo,
    storagePaths,
    appVersion: '0.1.0',
    stopRuntimeServices: stopRuntimeSpy,
    onDatabaseReplaced: (nextDb) => {
      settingRepo.updateConnection(nextDb);
      audioRepo.updateConnection(nextDb);
      playlistRepo.updateConnection(nextDb);
      announcementRepo.updateConnection(nextDb);
      profileRepo.updateConnection(nextDb);
      scheduleRepo.updateConnection(nextDb);
      executionRepo.updateConnection(nextDb);
    },
    onAfterRestore: async () => {
      await audioEngine.setVolume(settingsService.getSettings().masterVolume);
      await afterRestoreSpy();
    }
  });

  return {
    dbService,
    storagePaths,
    audioEngine,
    audioLibraryService,
    announcementService,
    announcementRepo,
    profileService,
    scheduleService,
    settingsService,
    backupService,
    stopRuntimeSpy,
    afterRestoreSpy
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('BackupService', () => {
  it('creates validated backups (SQLite + audio + TTS), inspects metadata, restores with safety backup, and reloads repositories', async () => {
    const ctx = await createBackupTestHarness();

    await ctx.settingsService.updateSettings({
      masterVolume: 55,
      timezone: 'Asia/Jakarta',
      startMinimized: true,
      minimizeToTray: false,
      autostart: true
    });

    const bell = await ctx.audioLibraryService.importAudio(SAMPLE_WAV, 'Bel Sekolah Utama');
    const ann = ctx.announcementService.createAnnouncement({
      name: 'Pengumuman Penting',
      textContent: 'Mohon perhatian seluruh siswa.'
    });
    const ttsTempCopy = join(ctx.storagePaths.audioGeneratedDir, 'tts-seed.wav');
    writeFileSync(ttsTempCopy, readFileSync(SAMPLE_WAV));
    ctx.announcementRepo.completeGenerationTx({
      announcementId: ann.id,
      audioInput: {
        name: 'TTS: Pengumuman Penting',
        fileName: 'tts-seed.wav',
        relativePath: 'audio/generated/tts-seed.wav',
        sourceType: 'GENERATED_TTS',
        mimeType: 'audio/wav',
        fileSize: bell.fileSize,
        durationMs: bell.durationMs,
        checksum: `gen-${Date.now()}`,
        createdAt: new Date().toISOString()
      },
      completedAt: new Date().toISOString()
    });

    const profile = ctx.profileService.createProfile({ name: 'Normal' });
    ctx.profileService.createPeriod({
      profileId: profile.id,
      startDate: '2026-01-01',
      endDate: '2099-12-31'
    });
    const schedule = ctx.scheduleService.createSchedule({
      profileId: profile.id,
      name: 'Bel Masuk',
      time: '07:00',
      weekdays: [1, 2, 3, 4, 5]
    });
    ctx.scheduleService.addAction(schedule.id, { actionType: 'PLAY_AUDIO', audioId: bell.id });
    ctx.scheduleService.setScheduleActive(schedule.id, true);

    const backup = await ctx.backupService.createBackup({ label: 'milestone7' });
    expect(backup.fileName).toContain('milestone7');
    expect(backup.schemaVersion).toBe(1);
    expect(backup.audioCount).toBe(2);
    expect(backup.announcementCount).toBe(1);

    const inspected = ctx.backupService.inspectLocalBackup(backup.fileName);
    expect(inspected.fileCount).toBe(2);

    // Mutate state heavily after backup: delete schedule, delete audio, change volume to 95
    ctx.scheduleService.deleteSchedule(schedule.id);
    unlinkSync(ctx.scheduleService.resolveAbsolutePath(bell.relativePath));
    await ctx.settingsService.updateSettings({
      masterVolume: 95,
      timezone: 'Asia/Makassar',
      startMinimized: false,
      minimizeToTray: true,
      autostart: false
    });
    expect(ctx.scheduleService.listSchedules()).toHaveLength(0);

    // Restore from backup -> stops services, creates safety backup, restores DB & audio, reloads connections
    const restoreResult = await ctx.backupService.restoreBackup(backup.filePath);
    expect(restoreResult.restoredAudioCount).toBe(2);
    expect(ctx.stopRuntimeSpy).toHaveBeenCalledTimes(1);
    expect(ctx.afterRestoreSpy).toHaveBeenCalledTimes(1);

    // Verify safety backup exists in listBackups()
    const backupsAfterRestore = ctx.backupService.listBackups();
    expect(backupsAfterRestore.some((b) => b.label === 'safety-pre-restore')).toBe(true);

    // Verify schedules, audio files, settings, and volume reloaded immediately in-process
    const restoredSchedules = ctx.scheduleService.listSchedules();
    expect(restoredSchedules).toHaveLength(1);
    expect(restoredSchedules[0].name).toBe('Bel Masuk');
    expect(restoredSchedules[0].isActive).toBe(true);
    expect(ctx.settingsService.getSettings().masterVolume).toBe(55);
    expect(ctx.audioEngine.getState().volume).toBe(55);

    ctx.dbService.close();
  });

  it('rejects corrupted checksums, zip-slip entries, and archives missing referenced audio files', async () => {
    const ctx = await createBackupTestHarness();
    const bell = await ctx.audioLibraryService.importAudio(SAMPLE_WAV, 'Bel Asli');
    expect(bell.id).toBeGreaterThan(0);

    const validBackup = await ctx.backupService.createBackup({ label: 'valid' });
    const parsedZip = unzipSync(readFileSync(validBackup.filePath));

    // 1. Tamper database checksum in manifest
    const manifestObj = JSON.parse(strFromU8(parsedZip['manifest.json'])) as {
      databaseSha256: string;
      files: Array<{ relativePath: string; size: number; sha256: string }>;
    };
    const tamperedZipPath = join(ctx.storagePaths.tempDir, 'tampered-checksum.zip');
    writeFileSync(
      tamperedZipPath,
      zipSync({
        ...parsedZip,
        'manifest.json': strToU8(
          JSON.stringify({ ...manifestObj, databaseSha256: '0'.repeat(64) })
        )
      })
    );
    expect(() => ctx.backupService.inspectBackup(tamperedZipPath)).toThrow(/Checksum database/i);

    // 2. Inject Zip-Slip traversal path
    const zipSlipPath = join(ctx.storagePaths.tempDir, 'zip-slip.zip');
    writeFileSync(
      zipSlipPath,
      zipSync({
        ...parsedZip,
        '../evil.txt': strToU8('bad')
      })
    );
    expect(() => ctx.backupService.inspectBackup(zipSlipPath)).toThrow(/path tidak aman/i);

    // 3. Remove physical audio entry referenced by active mst_audio row while stripping manifest entry
    const missingAudioZipPath = join(ctx.storagePaths.tempDir, 'missing-audio.zip');
    const strippedArchive = { ...parsedZip };
    const audioZipKey = Object.keys(strippedArchive).find((k) => k.startsWith('storage/audio/'))!;
    delete strippedArchive[audioZipKey];
    strippedArchive['manifest.json'] = strToU8(
      JSON.stringify({ ...manifestObj, files: [] })
    );
    writeFileSync(missingAudioZipPath, zipSync(strippedArchive));
    expect(() => ctx.backupService.inspectBackup(missingAudioZipPath)).toThrow(/tidak ditemukan di dalam arsip/i);

    ctx.dbService.close();
  });
});
