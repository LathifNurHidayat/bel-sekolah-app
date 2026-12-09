import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioRepository } from '../../electron/main/repositories/audio-repository';
import { PlaylistRepository } from '../../electron/main/repositories/playlist-repository';
import { SettingRepository } from '../../electron/main/repositories/setting-repository';
import type { AudioPlaybackBackend, AudioPlayRequest } from '../../electron/main/services/audio/audio-backend';
import { AudioEngineService } from '../../electron/main/services/audio/audio-engine-service';
import { AudioLibraryService } from '../../electron/main/services/audio/audio-library-service';
import { PlaylistService } from '../../electron/main/services/audio/playlist-service';
import { DatabaseService } from '../../electron/main/services/database/database-service';
import { ensureAppStoragePaths } from '../../electron/main/services/storage/app-paths';

const SAMPLE_WAV = join(process.cwd(), 'resources', 'samples', 'sample-bell.wav');
const SAMPLE_MP3 = join(process.cwd(), 'resources', 'samples', 'sample-chime.mp3');
const MIGRATIONS_DIR = join(process.cwd(), 'migrations');

const tempDirs: string[] = [];

function createTestContext(playImpl?: (req: AudioPlayRequest) => Promise<void>) {
  const userDataDir = mkdtempSync(join(tmpdir(), 'bel-sekolah-playlist-'));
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
  const playlistRepo = new PlaylistRepository(db);

  const backend: AudioPlaybackBackend = {
    initialize: vi.fn(async () => {}),
    play: vi.fn(playImpl ?? (async () => {})),
    stop: vi.fn(async () => {}),
    setVolume: vi.fn(async () => {}),
    destroy: vi.fn(async () => {})
  };

  const audioEngine = new AudioEngineService(backend, 80);
  const audioLibrary = new AudioLibraryService(audioRepo, settingRepo, audioEngine, storagePaths);
  const playlistService = new PlaylistService(playlistRepo, audioRepo, audioEngine, storagePaths);

  return { dbService, db, storagePaths, backend, audioEngine, audioLibrary, playlistService };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('PlaylistService', () => {
  it('supports playlist CRUD, sequential items, transactional reorder, and removal compaction', async () => {
    const { dbService, audioLibrary, playlistService } = createTestContext();

    const audio1 = await audioLibrary.importAudio(SAMPLE_WAV, 'Bel Pembuka');
    const audio2 = await audioLibrary.importAudio(SAMPLE_MP3, 'Lagu Pagi');

    const created = playlistService.createPlaylist('Pagi Hari', 'Urutan bel pagi');
    expect(created.name).toBe('Pagi Hari');
    expect(created.itemCount).toBe(0);

    const updated = playlistService.updatePlaylist(created.id, 'Pagi Normal', null);
    expect(updated.name).toBe('Pagi Normal');
    expect(updated.description).toBeNull();

    // Same audio can be added multiple times or across playlists
    const afterAdd1 = playlistService.addItem(created.id, audio1.id);
    const afterAdd2 = playlistService.addItem(created.id, audio2.id);
    const afterAdd3 = playlistService.addItem(created.id, audio1.id);

    expect(afterAdd3.items.map((item) => [item.sequence, item.audioName])).toEqual([
      [1, 'Bel Pembuka'],
      [2, 'Lagu Pagi'],
      [3, 'Bel Pembuka']
    ]);
    expect(afterAdd2.itemCount).toBe(2);
    expect(afterAdd1.itemCount).toBe(1);

    // Reorder [3, 1, 2]
    const reordered = playlistService.reorderItems(created.id, [
      afterAdd3.items[2]!.id,
      afterAdd3.items[0]!.id,
      afterAdd3.items[1]!.id
    ]);
    expect(reordered.items.map((item) => [item.sequence, item.audioName])).toEqual([
      [1, 'Bel Pembuka'],
      [2, 'Bel Pembuka'],
      [3, 'Lagu Pagi']
    ]);

    // Remove middle item (#2) and verify compaction to [1, 2]
    const compacted = playlistService.removeItem(created.id, reordered.items[1]!.id);
    expect(compacted.items.map((item) => [item.sequence, item.audioName])).toEqual([
      [1, 'Bel Pembuka'],
      [2, 'Lagu Pagi']
    ]);

    dbService.close();
  });

  it('rejects empty playlist preview and plays snapshot sequentially without mid-play mutation', async () => {
    const playedOrder: string[] = [];
    const firstGate: { release: (() => void) | null } = { release: null };

    const { dbService, storagePaths, audioLibrary, playlistService } = createTestContext(
      (req: AudioPlayRequest) =>
        new Promise<void>((resolve) => {
          playedOrder.push(req.filePath);
          if (playedOrder.length === 1) {
            firstGate.release = resolve;
          } else {
            resolve();
          }
        })
    );

    const wav = await audioLibrary.importAudio(SAMPLE_WAV, 'Bel');
    const mp3 = await audioLibrary.importAudio(SAMPLE_MP3, 'Lagu');
    const playlist = playlistService.createPlaylist('Rangkaian Masuk');

    await expect(playlistService.previewPlaylist(playlist.id)).rejects.toThrow(/kosong/i);

    const withFirst = playlistService.addItem(playlist.id, wav.id);
    playlistService.addItem(playlist.id, mp3.id);

    const previewPromise = playlistService.previewPlaylist(playlist.id);
    expect(playedOrder).toHaveLength(1);

    // Edit playlist while preview is running; active sequence snapshot must still finish with mp3
    playlistService.removeItem(playlist.id, withFirst.items[0]!.id);

    firstGate.release?.();
    await previewPromise;

    expect(playedOrder).toEqual([
      join(storagePaths.storageDir, wav.relativePath),
      join(storagePaths.storageDir, mp3.relativePath)
    ]);

    dbService.close();
  });

  it('prevents deleting playlist referenced by a schedule action and allows deleting unreferenced playlists', async () => {
    const { dbService, db, audioLibrary, playlistService } = createTestContext();

    const wav = await audioLibrary.importAudio(SAMPLE_WAV, 'Bel');
    const playlist = playlistService.createPlaylist('Playlist Jadwal');
    playlistService.addItem(playlist.id, wav.id);

    const now = '2026-12-09T17:00:00+07:00';
    const profileId = db
      .prepare('INSERT INTO mst_schedule_profile (name, created_at) VALUES (?, ?)')
      .run('Normal', now).lastInsertRowid;
    const scheduleId = db
      .prepare('INSERT INTO dat_schedule (profile_id, name, time, created_at) VALUES (?, ?, ?, ?)')
      .run(profileId, 'Bel Masuk', '07:00', now).lastInsertRowid;

    db.prepare(
      'INSERT INTO dat_schedule_action (schedule_id, sequence, action_type, playlist_id, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(scheduleId, 1, 'PLAY_PLAYLIST', playlist.id, now);

    expect(playlistService.listPlaylists()[0]?.inUse).toBe(true);
    expect(() => playlistService.deletePlaylist(playlist.id)).toThrow(/masih digunakan/i);

    db.prepare('DELETE FROM dat_schedule_action WHERE playlist_id = ?').run(playlist.id);
    expect(playlistService.deletePlaylist(playlist.id)).toEqual({ id: playlist.id });
    expect(playlistService.listPlaylists()).toHaveLength(0);

    dbService.close();
  });
});
