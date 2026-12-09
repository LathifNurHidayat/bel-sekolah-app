import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioRepository } from '../../electron/main/repositories/audio-repository';
import { SettingRepository } from '../../electron/main/repositories/setting-repository';
import type { AudioPlaybackBackend } from '../../electron/main/services/audio/audio-backend';
import { AudioEngineService } from '../../electron/main/services/audio/audio-engine-service';
import { AudioLibraryService } from '../../electron/main/services/audio/audio-library-service';
import { DatabaseService } from '../../electron/main/services/database/database-service';
import { ensureAppStoragePaths } from '../../electron/main/services/storage/app-paths';

const SAMPLE_WAV = join(process.cwd(), 'resources', 'samples', 'sample-bell.wav');
const SAMPLE_MP3 = join(process.cwd(), 'resources', 'samples', 'sample-chime.mp3');
const CORRUPT_MP3 = join(process.cwd(), 'resources', 'samples', 'corrupt.mp3');
const MIGRATIONS_DIR = join(process.cwd(), 'migrations');

const tempDirs: string[] = [];

function createTestContext() {
  const userDataDir = mkdtempSync(join(tmpdir(), 'bel-sekolah-audio-lib-'));
  tempDirs.push(userDataDir);

  const storagePaths = ensureAppStoragePaths(userDataDir);
  const dbService = new DatabaseService({
    databaseFile: storagePaths.databaseFile,
    migrationsDir: MIGRATIONS_DIR
  });
  dbService.initialize();

  const db = dbService.getConnection();
  const audioRepo = new AudioRepository(db);
  const settingRepo = new SettingRepository(db);

  const backend: AudioPlaybackBackend = {
    initialize: vi.fn(async () => {}),
    play: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    setVolume: vi.fn(async () => {}),
    destroy: vi.fn(async () => {})
  };
  const audioEngine = new AudioEngineService(backend, 80);
  const service = new AudioLibraryService(audioRepo, settingRepo, audioEngine, storagePaths);

  return { userDataDir, storagePaths, dbService, db, audioEngine, backend, service };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('AudioLibraryService', () => {
  it('imports valid WAV and MP3 files into managed storage and extracts duration_ms', async () => {
    const { dbService, storagePaths, service } = createTestContext();

    const wavItem = await service.importAudio(SAMPLE_WAV);
    const mp3Item = await service.importAudio(SAMPLE_MP3, 'Chime Pagi');

    expect(wavItem.mimeType).toBe('audio/wav');
    expect(wavItem.durationMs).toBeGreaterThan(800);
    expect(wavItem.relativePath.startsWith('audio/imported/')).toBe(true);
    expect(existsSync(join(storagePaths.storageDir, wavItem.relativePath))).toBe(true);

    expect(mp3Item.name).toBe('Chime Pagi');
    expect(mp3Item.mimeType).toBe('audio/mpeg');
    expect(mp3Item.durationMs).toBeGreaterThan(1000);
    expect(mp3Item.fileExists).toBe(true);
    expect(mp3Item.inUse).toBe(false);

    const listed = service.listAudio();
    expect(listed).toHaveLength(2);

    dbService.close();
  });

  it('rejects corrupt files, unsupported extensions, and duplicate checksums cleanly', async () => {
    const { userDataDir, dbService, service } = createTestContext();

    await expect(service.importAudio(CORRUPT_MP3)).rejects.toThrow(/rusak|tidak sesuai/i);

    const unsupportedFile = join(userDataDir, 'notes.txt');
    writeFileSync(unsupportedFile, 'not audio', 'utf8');
    await expect(service.importAudio(unsupportedFile)).rejects.toThrow(/Format file tidak didukung/i);

    await service.importAudio(SAMPLE_WAV, 'Bel Utama');
    await expect(service.importAudio(SAMPLE_WAV, 'Bel Duplikat')).rejects.toThrow(/sudah ada/i);

    expect(service.listAudio()).toHaveLength(1);
    dbService.close();
  });

  it('supports rename, preview, persistent master_volume, and reference-guarded deletion', async () => {
    const { dbService, storagePaths, backend, service } = createTestContext();

    const imported = await service.importAudio(SAMPLE_WAV, 'Bel Awal');
    const renamed = service.renameAudio(imported.id, 'Bel Masuk');
    expect(renamed.name).toBe('Bel Masuk');

    await service.setMasterVolume(65);
    expect(backend.setVolume).toHaveBeenCalledWith(65);
    expect(service.loadSavedMasterVolume()).toBe(65);

    await service.previewAudio(imported.id);
    expect(backend.play).toHaveBeenCalledWith({
      filePath: join(storagePaths.storageDir, imported.relativePath),
      mimeType: 'audio/wav',
      volume: 65
    });

    // Reference audio inside a playlist and ensure deletion is blocked
    const now = '2026-12-09T16:50:00+07:00';
    const playlistId = dbService
      .getConnection()
      .prepare('INSERT INTO mst_playlist (name, created_at) VALUES (?, ?)')
      .run('Playlist Pagi', now).lastInsertRowid;

    dbService
      .getConnection()
      .prepare(
        'INSERT INTO dat_playlist_item (playlist_id, audio_id, sequence, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(playlistId, imported.id, 1, now);

    expect(service.listAudio()[0]?.inUse).toBe(true);
    expect(() => service.deleteAudio(imported.id)).toThrow(/masih digunakan/i);
    expect(existsSync(join(storagePaths.storageDir, imported.relativePath))).toBe(true);

    // Unlink reference and verify deletion removes both DB record and physical file
    dbService
      .getConnection()
      .prepare('DELETE FROM dat_playlist_item WHERE audio_id = ?')
      .run(imported.id);

    const deleted = service.deleteAudio(imported.id);
    expect(deleted).toEqual({ id: imported.id });
    expect(service.listAudio()).toHaveLength(0);
    expect(existsSync(join(storagePaths.storageDir, imported.relativePath))).toBe(false);

    dbService.close();
  });
});
