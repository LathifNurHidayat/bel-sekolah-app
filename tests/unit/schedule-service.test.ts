import { chmodSync, mkdtempSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnnouncementRepository } from '../../electron/main/repositories/announcement-repository';
import { AudioRepository } from '../../electron/main/repositories/audio-repository';
import { PlaylistRepository } from '../../electron/main/repositories/playlist-repository';
import { ScheduleProfileRepository } from '../../electron/main/repositories/schedule-profile-repository';
import { ScheduleRepository } from '../../electron/main/repositories/schedule-repository';
import { SettingRepository } from '../../electron/main/repositories/setting-repository';
import type {
  AudioPlaybackBackend,
  AudioPlayRequest
} from '../../electron/main/services/audio/audio-backend';
import { AudioEngineService } from '../../electron/main/services/audio/audio-engine-service';
import { AudioLibraryService } from '../../electron/main/services/audio/audio-library-service';
import { PlaylistService } from '../../electron/main/services/audio/playlist-service';
import { DatabaseService } from '../../electron/main/services/database/database-service';
import { ScheduleProfileService } from '../../electron/main/services/schedule/schedule-profile-service';
import { ScheduleService } from '../../electron/main/services/schedule/schedule-service';
import { ensureAppStoragePaths } from '../../electron/main/services/storage/app-paths';
import { getTodayLocalDateString } from '../../electron/main/services/schedule/date-utils';
import { AnnouncementService } from '../../electron/main/services/tts/announcement-service';
import type { TTSService } from '../../electron/main/services/tts/tts-service';

const MIGRATIONS_DIR = join(process.cwd(), 'migrations');
const SAMPLE_WAV = join(process.cwd(), 'resources', 'samples', 'sample-bell.wav');
const SAMPLE_MP3 = join(process.cwd(), 'resources', 'samples', 'sample-chime.mp3');
const tempDirs: string[] = [];

function createTestContext() {
  const userDataDir = mkdtempSync(join(tmpdir(), 'bel-sekolah-schedule-'));
  tempDirs.push(userDataDir);

  const storagePaths = ensureAppStoragePaths(userDataDir);
  const dbService = new DatabaseService({
    databaseFile: storagePaths.databaseFile,
    migrationsDir: MIGRATIONS_DIR
  });
  dbService.initialize();

  const db = dbService.getConnection();
  const playedRequests: AudioPlayRequest[] = [];
  const backend: AudioPlaybackBackend = {
    initialize: vi.fn(async () => {}),
    play: vi.fn(async (req: AudioPlayRequest) => {
      playedRequests.push(req);
    }),
    stop: vi.fn(async () => {}),
    setVolume: vi.fn(async () => {}),
    destroy: vi.fn(async () => {})
  };

  const audioEngine = new AudioEngineService(backend, 80);
  const settingRepo = new SettingRepository(db);
  const audioRepo = new AudioRepository(db);
  const playlistRepo = new PlaylistRepository(db);
  const announcementRepo = new AnnouncementRepository(db);
  const profileRepo = new ScheduleProfileRepository(db);
  const scheduleRepo = new ScheduleRepository(db);

  const mockTtsService: TTSService = {
    listVoices: () => [{ id: 'id_ID-news_tts-medium', label: 'Indonesian', language: 'id_ID' }],
    synthesize: vi.fn(async () => ({ outputPath: SAMPLE_WAV, durationMs: 1000 }))
  };

  const audioLibraryService = new AudioLibraryService(
    audioRepo,
    settingRepo,
    audioEngine,
    storagePaths
  );
  const playlistService = new PlaylistService(playlistRepo, audioRepo, audioEngine, storagePaths);
  const announcementService = new AnnouncementService(
    announcementRepo,
    audioRepo,
    mockTtsService,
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

  return {
    dbService,
    db,
    storagePaths,
    playedRequests,
    audioEngine,
    audioLibraryService,
    playlistService,
    announcementService,
    profileService,
    scheduleService,
    announcementRepo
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

describe('ScheduleService', () => {
  it('supports schedule CRUD, multi-day assignment, action sequence editor, preview, and execution delete protection', async () => {
    const ctx = createTestContext();
    await ctx.audioEngine.initialize();

    const today = getTodayLocalDateString();
    const normalProfile = ctx.profileService.createProfile({ name: 'Normal' });
    ctx.profileService.createPeriod({
      profileId: normalProfile.id,
      startDate: today,
      endDate: '2098-12-31'
    });

    const ramadanProfile = ctx.profileService.createProfile({ name: 'Ramadan' });
    ctx.profileService.createPeriod({
      profileId: ramadanProfile.id,
      startDate: '2099-01-01',
      endDate: '2099-01-31'
    });

    const bellAudio = await ctx.audioLibraryService.importAudio(SAMPLE_WAV, 'Bel Masuk');
    const chimeAudio = await ctx.audioLibraryService.importAudio(SAMPLE_MP3, 'Lagu Pagi');
    const morningPlaylist = ctx.playlistService.createPlaylist('Playlist Pagi');
    ctx.playlistService.addItem(morningPlaylist.id, chimeAudio.id);

    const pendingAnnouncement = ctx.announcementService.createAnnouncement({
      name: 'Pengumuman Pagi',
      textContent: 'Selamat datang di sekolah'
    });
    ctx.announcementRepo.completeGenerationTx({
      announcementId: pendingAnnouncement.id,
      audioInput: {
        name: 'TTS: Pengumuman Pagi',
        fileName: bellAudio.fileName,
        relativePath: bellAudio.relativePath,
        sourceType: 'GENERATED_TTS',
        mimeType: 'audio/wav',
        fileSize: bellAudio.fileSize,
        durationMs: bellAudio.durationMs,
        checksum: `tts-${Date.now()}`,
        createdAt: new Date().toISOString()
      },
      completedAt: new Date().toISOString()
    });

    // Create draft schedule
    const draft = ctx.scheduleService.createSchedule({
      profileId: normalProfile.id,
      name: 'Bel Masuk',
      time: '07:00',
      description: 'Bel pagi hari',
      weekdays: [5, 1, 3, 2, 4, 1]
    });

    expect(draft.isActive).toBe(false);
    expect(draft.weekdays).toEqual([1, 2, 3, 4, 5]);

    // Add all 4 action types
    ctx.scheduleService.addAction(draft.id, { actionType: 'PLAY_AUDIO', audioId: bellAudio.id });
    ctx.scheduleService.addAction(draft.id, { actionType: 'DELAY', durationMs: 10 });
    ctx.scheduleService.addAction(draft.id, {
      actionType: 'PLAY_PLAYLIST',
      playlistId: morningPlaylist.id
    });
    const withAnnouncement = ctx.scheduleService.addAction(draft.id, {
      actionType: 'PLAY_ANNOUNCEMENT',
      announcementId: pendingAnnouncement.id
    });
    expect(withAnnouncement.actions.map((a) => a.sequence)).toEqual([1, 2, 3, 4]);

    // Reorder actions (move last announcement to second, and update delay to 5 ms)
    const ids = withAnnouncement.actions.map((a) => a.id);
    const reordered = ctx.scheduleService.reorderActions(draft.id, [
      ids[0],
      ids[3],
      ids[1],
      ids[2]
    ]);
    expect(reordered.actions.map((a) => a.actionType)).toEqual([
      'PLAY_AUDIO',
      'PLAY_ANNOUNCEMENT',
      'DELAY',
      'PLAY_PLAYLIST'
    ]);

    const updatedDelay = ctx.scheduleService.updateAction(draft.id, ids[1], {
      actionType: 'DELAY',
      durationMs: 5
    });
    expect(updatedDelay.actions[2].durationMs).toBe(5);

    // Activate schedule
    const activeSchedule = ctx.scheduleService.setScheduleActive(draft.id, true);
    expect(activeSchedule.isActive).toBe(true);
    expect(activeSchedule.isReadyToActivate).toBe(true);

    // Referenced audio & playlist now report inUse and cannot be deleted
    expect(() => ctx.playlistService.deletePlaylist(morningPlaylist.id)).toThrow(
      /masih digunakan pada jadwal/i
    );
    expect(() => ctx.announcementService.deleteAnnouncement(pendingAnnouncement.id)).toThrow(
      /masih digunakan oleh jadwal/i
    );

    // Preview entire sequence sequentially
    const playbackState = await ctx.scheduleService.previewScheduleActions(draft.id);
    expect(playbackState.status).toBe('idle');
    expect(ctx.playedRequests).toHaveLength(3); // bellAudio + announcementAudio + playlist chimeAudio

    // Same time allowed in a DIFFERENT profile
    const ramadanBell = ctx.scheduleService.createSchedule({
      profileId: ramadanProfile.id,
      name: 'Bel Masuk Ramadan',
      time: '07:00',
      weekdays: [1, 2, 3, 4, 5]
    });
    ctx.scheduleService.addAction(ramadanBell.id, {
      actionType: 'PLAY_AUDIO',
      audioId: bellAudio.id
    });
    expect(ctx.scheduleService.setScheduleActive(ramadanBell.id, true).isActive).toBe(true);

    // Schedule WITHOUT execution history can be deleted after removing/cleaning children
    expect(ctx.scheduleService.deleteSchedule(ramadanBell.id)).toEqual({ id: ramadanBell.id });

    // Schedule WITH execution history CANNOT be deleted
    ctx.db
      .prepare(
        `INSERT INTO dat_schedule_execution (
           schedule_id, scheduled_at, started_at, finished_at, status, created_at
         ) VALUES (?, ?, ?, ?, 'SUCCESS', ?)`
      )
      .run(draft.id, '2026-12-09T07:00:00+07:00', '2026-12-09T07:00:00+07:00', '2026-12-09T07:00:10+07:00', new Date().toISOString());

    expect(() => ctx.scheduleService.deleteSchedule(draft.id)).toThrow(/riwayat eksekusi/i);

    ctx.dbService.close();
  });

  it('enforces conflict prevention, profile period checks, empty playlist / pending TTS / file readiness, and last-action protection', async () => {
    const ctx = createTestContext();
    await ctx.audioEngine.initialize();

    const emptyProfile = ctx.profileService.createProfile({ name: 'Tanpa Periode' });
    const expiredProfile = ctx.profileService.createProfile({ name: 'Periode Lama' });
    ctx.profileService.createPeriod({
      profileId: expiredProfile.id,
      startDate: '2020-01-01',
      endDate: '2020-01-31'
    });

    const activeProfile = ctx.profileService.createProfile({ name: 'Aktif' });
    ctx.profileService.createPeriod({
      profileId: activeProfile.id,
      startDate: getTodayLocalDateString(),
      endDate: '2099-12-31'
    });

    const bell = await ctx.audioLibraryService.importAudio(SAMPLE_WAV, 'Bel Utama');
    const emptyPlaylist = ctx.playlistService.createPlaylist('Playlist Kosong');
    const draftAnnouncement = ctx.announcementService.createAnnouncement({
      name: 'Belum TTS',
      textContent: 'Uji validasi'
    });

    // Reject invalid time format
    expect(() =>
      ctx.scheduleService.createSchedule({
        profileId: activeProfile.id,
        name: 'Salah Jam',
        time: '25:99',
        weekdays: [1]
      })
    ).toThrow(/HH:mm/i);

    // 1. Empty actions rejected
    const noActions = ctx.scheduleService.createSchedule({
      profileId: activeProfile.id,
      name: 'Kosong',
      time: '07:00',
      weekdays: [1]
    });
    expect(() => ctx.scheduleService.setScheduleActive(noActions.id, true)).toThrow(
      /belum memiliki aksi/i
    );

    // 2. Profile without valid active period rejected (both no-period and expired-period)
    const scheduleNoPeriod = ctx.scheduleService.createSchedule({
      profileId: emptyProfile.id,
      name: 'Draft Tanpa Periode',
      time: '08:00',
      weekdays: [1]
    });
    ctx.scheduleService.addAction(scheduleNoPeriod.id, {
      actionType: 'PLAY_AUDIO',
      audioId: bell.id
    });
    expect(() => ctx.scheduleService.setScheduleActive(scheduleNoPeriod.id, true)).toThrow(
      /belum memiliki periode aktif/i
    );

    const scheduleExpiredPeriod = ctx.scheduleService.createSchedule({
      profileId: expiredProfile.id,
      name: 'Draft Periode Lewat',
      time: '08:00',
      weekdays: [1]
    });
    ctx.scheduleService.addAction(scheduleExpiredPeriod.id, {
      actionType: 'PLAY_AUDIO',
      audioId: bell.id
    });
    expect(() => ctx.scheduleService.setScheduleActive(scheduleExpiredPeriod.id, true)).toThrow(
      /belum memiliki periode aktif/i
    );

    // 3. Empty playlist rejected on activation
    const withEmptyPlaylist = ctx.scheduleService.createSchedule({
      profileId: activeProfile.id,
      name: 'Jadwal Playlist Kosong',
      time: '09:00',
      weekdays: [1]
    });
    ctx.scheduleService.addAction(withEmptyPlaylist.id, {
      actionType: 'PLAY_PLAYLIST',
      playlistId: emptyPlaylist.id
    });
    expect(() => ctx.scheduleService.setScheduleActive(withEmptyPlaylist.id, true)).toThrow(
      /kosong/i
    );

    // 4. Pending TTS announcement rejected on activation
    const withPendingAnn = ctx.scheduleService.createSchedule({
      profileId: activeProfile.id,
      name: 'Jadwal TTS Pending',
      time: '09:30',
      weekdays: [1]
    });
    ctx.scheduleService.addAction(withPendingAnn.id, {
      actionType: 'PLAY_ANNOUNCEMENT',
      announcementId: draftAnnouncement.id
    });
    expect(() => ctx.scheduleService.setScheduleActive(withPendingAnn.id, true)).toThrow(
      /COMPLETED/i
    );

    // 5. Same profile + time + overlapping weekday conflict rejected on activate & update
    const s1 = ctx.scheduleService.createSchedule({
      profileId: activeProfile.id,
      name: 'Bel Masuk Senin-Rabu',
      time: '07:00',
      weekdays: [1, 2, 3]
    });
    ctx.scheduleService.addAction(s1.id, { actionType: 'PLAY_AUDIO', audioId: bell.id });
    ctx.scheduleService.setScheduleActive(s1.id, true);

    // Last action of active schedule cannot be removed directly
    const s1ActionId = ctx.scheduleService
      .listSchedules({ profileId: activeProfile.id })
      .find((s) => s.id === s1.id)!.actions[0].id;
    expect(() => ctx.scheduleService.removeAction(s1.id, s1ActionId)).toThrow(
      /Nonaktifkan jadwal terlebih dahulu/i
    );

    // Non-overlapping weekdays at same time (Thu-Fri) should activate cleanly
    const s2 = ctx.scheduleService.createSchedule({
      profileId: activeProfile.id,
      name: 'Bel Masuk Kamis-Jumat',
      time: '07:00',
      weekdays: [4, 5]
    });
    ctx.scheduleService.addAction(s2.id, { actionType: 'PLAY_AUDIO', audioId: bell.id });
    ctx.scheduleService.setScheduleActive(s2.id, true);

    // Updating s2 to include Wednesday overlaps s1 and must fail cleanly without partial mutation
    expect(() =>
      ctx.scheduleService.updateSchedule({
        id: s2.id,
        profileId: activeProfile.id,
        name: 'Bel Masuk Kamis-Jumat',
        time: '07:00',
        weekdays: [3, 4, 5]
      })
    ).toThrow(/Konflik jadwal/i);

    const s2AfterFailedUpdate = ctx.scheduleService
      .listSchedules({ profileId: activeProfile.id })
      .find((s) => s.id === s2.id)!;
    expect(s2AfterFailedUpdate.weekdays).toEqual([4, 5]);

    // Missing or unreadable audio file prevents activation / triggers readiness issue
    const bellAbsPath = ctx.scheduleService.resolveAbsolutePath(bell.relativePath);
    if (process.platform !== 'win32') {
      chmodSync(bellAbsPath, 0o000);
      try {
        ctx.scheduleService.setScheduleActive(s2.id, false);
        expect(() => ctx.scheduleService.setScheduleActive(s2.id, true)).toThrow(/izin baca/i);
      } finally {
        chmodSync(bellAbsPath, 0o644);
      }
    }

    unlinkSync(bellAbsPath);
    ctx.scheduleService.setScheduleActive(s2.id, false);
    expect(() => ctx.scheduleService.setScheduleActive(s2.id, true)).toThrow(/tidak ditemukan/i);

    ctx.dbService.close();
  });
});
