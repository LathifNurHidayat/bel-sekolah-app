import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnnouncementRepository } from '../../electron/main/repositories/announcement-repository';
import { AudioRepository } from '../../electron/main/repositories/audio-repository';
import { SettingRepository } from '../../electron/main/repositories/setting-repository';
import type { AudioPlaybackBackend } from '../../electron/main/services/audio/audio-backend';
import { AudioEngineService } from '../../electron/main/services/audio/audio-engine-service';
import { DatabaseService } from '../../electron/main/services/database/database-service';
import { SettingsService } from '../../electron/main/services/settings/settings-service';
import { ensureAppStoragePaths } from '../../electron/main/services/storage/app-paths';

const MIGRATIONS_DIR = join(process.cwd(), 'migrations');
const tempDirs: string[] = [];

async function createTestContext() {
  const userDataDir = mkdtempSync(join(tmpdir(), 'bel-sekolah-settings-'));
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
  const announcementRepo = new AnnouncementRepository(db);
  const settingsService = new SettingsService(
    settingRepo,
    audioRepo,
    announcementRepo,
    audioEngine,
    storagePaths
  );

  return {
    dbService,
    storagePaths,
    audioEngine,
    audioRepo,
    announcementRepo,
    settingsService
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

describe('SettingsService', () => {
  it('persists application settings, syncs audio volume, rejects invalid timezone, and reports storage usage', async () => {
    const ctx = await createTestContext();

    const initial = ctx.settingsService.getSettings();
    expect(initial.masterVolume).toBe(80);
    expect(initial.minimizeToTray).toBe(true);
    expect(initial.startMinimized).toBe(false);
    expect(initial.autostart).toBe(false);

    await expect(
      ctx.settingsService.updateSettings({
        masterVolume: 70,
        timezone: 'Invalid/Zone',
        startMinimized: true,
        minimizeToTray: false,
        autostart: true
      })
    ).rejects.toThrow(/tidak valid/i);

    const updated = await ctx.settingsService.updateSettings({
      masterVolume: 65,
      timezone: 'Asia/Makassar',
      startMinimized: true,
      minimizeToTray: false,
      autostart: true
    });

    expect(updated.masterVolume).toBe(65);
    expect(updated.timezone).toBe('Asia/Makassar');
    expect(updated.startMinimized).toBe(true);
    expect(updated.minimizeToTray).toBe(false);
    expect(updated.autostart).toBe(true);
    expect(ctx.audioEngine.getState().volume).toBe(65);

    // Seed imported audio file + announcement DB record and verify storage info aggregation
    const sampleAudioPath = join(ctx.storagePaths.audioImportedDir, 'sample.wav');
    writeFileSync(sampleAudioPath, Buffer.alloc(2048, 1));
    ctx.audioRepo.create({
      name: 'Sample Bell',
      fileName: 'sample.wav',
      relativePath: 'audio/imported/sample.wav',
      sourceType: 'IMPORTED',
      mimeType: 'audio/wav',
      fileSize: 2048,
      durationMs: 1000,
      checksum: 'abc123',
      createdAt: new Date().toISOString()
    });
    ctx.announcementRepo.create({
      name: 'Pengumuman Tes',
      textContent: 'Halo',
      language: 'id_ID',
      voiceId: 'id_ID-news_tts-medium',
      speed: 1.0,
      createdAt: new Date().toISOString()
    });

    const storage = ctx.settingsService.getStorageInfo();
    expect(storage.audioCount).toBe(1);
    expect(storage.importedAudioCount).toBe(1);
    expect(storage.announcementCount).toBe(1);
    expect(storage.audioBytes).toBe(2048);
    expect(storage.databaseBytes).toBeGreaterThan(0);

    ctx.dbService.close();
  });
});
