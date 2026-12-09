import { mkdtempSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnnouncementRepository } from '../../electron/main/repositories/announcement-repository';
import { AudioRepository } from '../../electron/main/repositories/audio-repository';
import { PlaylistRepository } from '../../electron/main/repositories/playlist-repository';
import { ScheduleProfileRepository } from '../../electron/main/repositories/schedule-profile-repository';
import { ScheduleRepository } from '../../electron/main/repositories/schedule-repository';
import { SchedulerExecutionRepository } from '../../electron/main/repositories/scheduler-execution-repository';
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
import {
  buildLocalDateTime,
  formatScheduledAtIsoWithOffset
} from '../../electron/main/services/scheduler/schedule-calculator';
import {
  SchedulerService,
  type SchedulerClock
} from '../../electron/main/services/scheduler/scheduler-service';
import { ensureAppStoragePaths } from '../../electron/main/services/storage/app-paths';
import { AnnouncementService } from '../../electron/main/services/tts/announcement-service';
import type { TTSService } from '../../electron/main/services/tts/tts-service';

const MIGRATIONS_DIR = join(process.cwd(), 'migrations');
const SAMPLE_WAV = join(process.cwd(), 'resources', 'samples', 'sample-bell.wav');
const SAMPLE_MP3 = join(process.cwd(), 'resources', 'samples', 'sample-chime.mp3');
const tempDirs: string[] = [];

interface TimerTask {
  id: number;
  fireAtMonoMs: number;
  callback: () => void;
  cancelled: boolean;
}

class ControlledClock implements SchedulerClock {
  private wallMs: number;
  private monoMs = 0;
  private nextTimerId = 1;
  private readonly timers: TimerTask[] = [];

  constructor(initialLocalDate: Date) {
    this.wallMs = initialLocalDate.getTime();
  }

  now(): number {
    return this.wallMs;
  }

  monotonicNow(): number {
    return this.monoMs;
  }

  setTimeout(callback: () => void, delayMs: number): ReturnType<typeof setTimeout> {
    const id = this.nextTimerId++;
    this.timers.push({
      id,
      fireAtMonoMs: this.monoMs + Math.max(0, delayMs),
      callback,
      cancelled: false
    });
    return id as unknown as ReturnType<typeof setTimeout>;
  }

  clearTimeout(handle: ReturnType<typeof setTimeout>): void {
    const id = Number(handle);
    const task = this.timers.find((t) => t.id === id);
    if (task) {
      task.cancelled = true;
    }
  }

  async advanceTime(ms: number): Promise<void> {
    const targetMono = this.monoMs + ms;

    while (true) {
      const nextTask = this.timers
        .filter((t) => !t.cancelled && t.fireAtMonoMs <= targetMono)
        .sort((a, b) => a.fireAtMonoMs - b.fireAtMonoMs || a.id - b.id)[0];

      if (!nextTask) {
        break;
      }

      const delta = Math.max(0, nextTask.fireAtMonoMs - this.monoMs);
      this.monoMs += delta;
      this.wallMs += delta;
      nextTask.cancelled = true;
      nextTask.callback();
      await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0));
    }

    const remaining = Math.max(0, targetMono - this.monoMs);
    this.monoMs += remaining;
    this.wallMs += remaining;
    await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0));
  }

  jumpWallClock(deltaMs: number): void {
    this.wallMs += deltaMs;
  }
}

async function createTestHarness(initialDate: Date) {
  const userDataDir = mkdtempSync(join(tmpdir(), 'bel-sekolah-scheduler-'));
  tempDirs.push(userDataDir);

  const storagePaths = ensureAppStoragePaths(userDataDir);
  const dbService = new DatabaseService({
    databaseFile: storagePaths.databaseFile,
    migrationsDir: MIGRATIONS_DIR
  });
  dbService.initialize();

  const db = dbService.getConnection();
  const playedRequests: AudioPlayRequest[] = [];
  let manualPreviewGate: (() => void) | null = null;
  let blockManualFile: string | null = null;

  const backend: AudioPlaybackBackend = {
    initialize: vi.fn(async () => {}),
    play: vi.fn(
      (req: AudioPlayRequest) =>
        new Promise<void>((resolve) => {
          playedRequests.push(req);
          if (blockManualFile && req.filePath === blockManualFile) {
            manualPreviewGate = resolve;
            return;
          }
          resolve();
        })
    ),
    stop: vi.fn(async () => {
      manualPreviewGate?.();
      manualPreviewGate = null;
    }),
    setVolume: vi.fn(async () => {}),
    destroy: vi.fn(async () => {})
  };

  const audioEngine = new AudioEngineService(backend, 80);
  await audioEngine.initialize();

  const clock = new ControlledClock(initialDate);
  const settingRepo = new SettingRepository(db);
  const audioRepo = new AudioRepository(db);
  const playlistRepo = new PlaylistRepository(db);
  const announcementRepo = new AnnouncementRepository(db);
  const profileRepo = new ScheduleProfileRepository(db);
  const scheduleRepo = new ScheduleRepository(db);
  const executionRepo = new SchedulerExecutionRepository(db);

  const schedulerService = new SchedulerService(
    profileRepo,
    scheduleRepo,
    executionRepo,
    audioRepo,
    playlistRepo,
    announcementRepo,
    audioEngine,
    storagePaths,
    clock
  );

  const mockTts: TTSService = {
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
    mockTts,
    audioEngine,
    storagePaths,
    () => schedulerService.isExecuting()
  );
  const onConfigChanged = () => {
    schedulerService.recalculate();
  };
  const profileService = new ScheduleProfileService(profileRepo, onConfigChanged);
  const scheduleService = new ScheduleService(
    scheduleRepo,
    audioRepo,
    playlistRepo,
    announcementRepo,
    audioEngine,
    storagePaths,
    onConfigChanged
  );

  return {
    dbService,
    db,
    clock,
    playedRequests,
    audioEngine,
    audioLibraryService,
    playlistService,
    announcementService,
    announcementRepo,
    profileService,
    scheduleService,
    schedulerService,
    executionRepo,
    setBlockManualFile: (filePath: string | null) => {
      blockManualFile = filePath;
    }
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

describe('SchedulerService', () => {
  it('executes scheduled actions sequentially, preempts manual preview, enforces idempotency, and recalculates on config change', async () => {
    // Thursday Dec 10, 2026 06:58:00 local time
    const ctx = await createTestHarness(new Date(2026, 11, 10, 6, 58, 0, 0));

    const profile = ctx.profileService.createProfile({ name: 'Normal' });
    ctx.profileService.createPeriod({
      profileId: profile.id,
      startDate: '2026-12-01',
      endDate: '2099-12-31'
    });

    const bellAudio = await ctx.audioLibraryService.importAudio(SAMPLE_WAV, 'Bel Pagi');
    const songAudio = await ctx.audioLibraryService.importAudio(SAMPLE_MP3, 'Lagu Pagi');
    const playlist = ctx.playlistService.createPlaylist('Playlist Pagi');
    ctx.playlistService.addItem(playlist.id, songAudio.id);

    const announcement = ctx.announcementService.createAnnouncement({
      name: 'Sambutan Pagi',
      textContent: 'Selamat pagi siswa'
    });
    ctx.announcementRepo.completeGenerationTx({
      announcementId: announcement.id,
      audioInput: {
        name: 'TTS: Sambutan',
        fileName: bellAudio.fileName,
        relativePath: bellAudio.relativePath,
        sourceType: 'GENERATED_TTS',
        mimeType: 'audio/wav',
        fileSize: bellAudio.fileSize,
        durationMs: bellAudio.durationMs,
        checksum: `tts-sched-${Date.now()}`,
        createdAt: new Date().toISOString()
      },
      completedAt: new Date().toISOString()
    });

    const schedule = ctx.scheduleService.createSchedule({
      profileId: profile.id,
      name: 'Bel Masuk',
      time: '07:00',
      weekdays: [1, 2, 3, 4, 5]
    });
    ctx.scheduleService.addAction(schedule.id, { actionType: 'PLAY_AUDIO', audioId: bellAudio.id });
    ctx.scheduleService.addAction(schedule.id, { actionType: 'DELAY', durationMs: 500 });
    ctx.scheduleService.addAction(schedule.id, {
      actionType: 'PLAY_PLAYLIST',
      playlistId: playlist.id
    });
    ctx.scheduleService.addAction(schedule.id, {
      actionType: 'PLAY_ANNOUNCEMENT',
      announcementId: announcement.id
    });
    ctx.scheduleService.setScheduleActive(schedule.id, true);

    const stateAfterStart = ctx.schedulerService.start();
    expect(stateAfterStart.status).toBe('running');
    expect(stateAfterStart.nextEvent?.scheduleId).toBe(schedule.id);

    // Start a manual preview that stays active until preempted by scheduler
    const bellAbsPath = ctx.scheduleService.resolveAbsolutePath(bellAudio.relativePath);
    ctx.setBlockManualFile(bellAbsPath);
    const manualPromise = ctx.audioLibraryService.previewAudio(bellAudio.id);
    expect(ctx.audioEngine.getStatus()).toBe('playing');
    ctx.setBlockManualFile(null);

    // Advance 2 minutes to 07:00:00 -> fires schedule -> preempts preview -> plays audio #1 -> waits 500ms -> plays playlist + announcement
    await ctx.clock.advanceTime(120_000);
    await ctx.clock.advanceTime(1_000);
    await manualPromise;

    const history = ctx.schedulerService.listRecentExecutions(10);
    expect(history).toHaveLength(1);
    expect(history[0].status).toBe('SUCCESS');
    expect(history[0].logs).toHaveLength(4);
    expect(history[0].logs.every((log) => log.status === 'SUCCESS')).toBe(true);

    // Manual preview + bellAudio + playlist song + announcement TTS = 4 plays
    expect(ctx.playedRequests).toHaveLength(4);

    // Idempotency: attempting duplicate execution slot at same (schedule_id, scheduled_at) is ignored
    const duplicateSlot = ctx.executionRepo.tryAcquireExecutionSlot({
      scheduleId: schedule.id,
      scheduledAt: formatScheduledAtIsoWithOffset(buildLocalDateTime('2026-12-10', '07:00')),
      startedAt: new Date().toISOString(),
      createdAt: new Date().toISOString()
    });
    expect(duplicateSlot).toBeNull();

    // Config change triggers automatic recalculate (adds 07:30 schedule today)
    const breakSchedule = ctx.scheduleService.createSchedule({
      profileId: profile.id,
      name: 'Istirahat Awal',
      time: '07:30',
      weekdays: [4]
    });
    ctx.scheduleService.addAction(breakSchedule.id, {
      actionType: 'PLAY_AUDIO',
      audioId: songAudio.id
    });
    ctx.scheduleService.setScheduleActive(breakSchedule.id, true);

    expect(ctx.schedulerService.getState().nextEvent?.scheduleId).toBe(breakSchedule.id);
    expect(ctx.schedulerService.getState().nextEvent?.time).toBe('07:30');

    await ctx.schedulerService.stop();
    ctx.dbService.close();
  });

  it('recovers interrupted RUNNING runs without replaying, handles sleep/clock skips, revalidates before execution, and marks PARTIAL_FAILED on partial error', async () => {
    // Thursday Dec 10, 2026 06:59:00 local time
    const ctx = await createTestHarness(new Date(2026, 11, 10, 6, 59, 0, 0));

    const profile = ctx.profileService.createProfile({ name: 'Normal' });
    ctx.profileService.createPeriod({
      profileId: profile.id,
      startDate: '2026-12-01',
      endDate: '2099-12-31'
    });

    const audioOne = await ctx.audioLibraryService.importAudio(SAMPLE_WAV, 'Audio Hilang Nanti');
    const audioTwo = await ctx.audioLibraryService.importAudio(SAMPLE_MP3, 'Audio Cadangan');

    const interruptedSchedule = ctx.scheduleService.createSchedule({
      profileId: profile.id,
      name: 'Bel Terputus',
      time: '06:50',
      weekdays: [4]
    });
    const interruptedWithAction = ctx.scheduleService.addAction(interruptedSchedule.id, {
      actionType: 'PLAY_AUDIO',
      audioId: audioTwo.id
    });
    ctx.scheduleService.setScheduleActive(interruptedSchedule.id, true);

    // Seed an interrupted RUNNING execution from before restart (at 06:50 today)
    const oldScheduledAt = formatScheduledAtIsoWithOffset(buildLocalDateTime('2026-12-10', '06:50'));
    const oldExecId = ctx.executionRepo.tryAcquireExecutionSlot({
      scheduleId: interruptedSchedule.id,
      scheduledAt: oldScheduledAt,
      startedAt: '2026-12-10T06:50:00.000Z',
      createdAt: '2026-12-10T06:50:00.000Z'
    })!;
    ctx.executionRepo.createPlaybackLog({
      executionId: oldExecId,
      actionId: interruptedWithAction.actions[0].id,
      actionType: 'PLAY_AUDIO',
      startedAt: '2026-12-10T06:50:00.000Z'
    });

    // Also create a 07:05 schedule where action #1 fails on disk while action #2 succeeds
    const partialSchedule = ctx.scheduleService.createSchedule({
      profileId: profile.id,
      name: 'Bel Uji Fault Tolerance',
      time: '07:05',
      weekdays: [4]
    });
    ctx.scheduleService.addAction(partialSchedule.id, {
      actionType: 'PLAY_AUDIO',
      audioId: audioOne.id
    });
    ctx.scheduleService.addAction(partialSchedule.id, {
      actionType: 'PLAY_AUDIO',
      audioId: audioTwo.id
    });
    ctx.scheduleService.setScheduleActive(partialSchedule.id, true);

    // Start scheduler -> recovers RUNNING execution as FAILED and does NOT replay missed 06:50
    const startedState = ctx.schedulerService.start();
    expect(startedState.recoveredInterruptedCount).toBe(1);
    expect(startedState.nextEvent?.scheduleId).toBe(partialSchedule.id);
    expect(ctx.playedRequests).toHaveLength(0);

    const recoveredRow = ctx.schedulerService
      .listRecentExecutions(5)
      .find((ex) => ex.executionId === oldExecId)!;
    expect(recoveredRow.status).toBe('FAILED');
    expect(recoveredRow.logs[0].status).toBe('FAILED');

    // Remove audioOne from disk AFTER schedule activation -> triggers partial failure while action #2 runs
    unlinkSync(ctx.scheduleService.resolveAbsolutePath(audioOne.relativePath));

    await ctx.clock.advanceTime(6 * 60_000); // Advance to 07:05:00
    await ctx.clock.advanceTime(500);

    const partialExec = ctx.schedulerService
      .listRecentExecutions(5)
      .find((ex) => ex.scheduleId === partialSchedule.id)!;
    expect(partialExec.status).toBe('PARTIAL_FAILED');
    expect(partialExec.logs[0].status).toBe('FAILED');
    expect(partialExec.logs[1].status).toBe('SUCCESS');
    expect(ctx.playedRequests).toHaveLength(1);

    // Create 08:00 schedule, simulate 2-hour sleep jump -> 08:00 must be skipped, not replayed!
    const missedOnSleep = ctx.scheduleService.createSchedule({
      profileId: profile.id,
      name: 'Bel Terlewat Sleep',
      time: '08:00',
      weekdays: [4]
    });
    ctx.scheduleService.addAction(missedOnSleep.id, {
      actionType: 'PLAY_AUDIO',
      audioId: audioTwo.id
    });
    ctx.scheduleService.setScheduleActive(missedOnSleep.id, true);
    expect(ctx.schedulerService.getState().nextEvent?.scheduleId).toBe(missedOnSleep.id);

    ctx.clock.jumpWallClock(2 * 60 * 60_000); // Now ~10:05
    await ctx.clock.advanceTime(60_000); // Chunk detects >5s drift -> recalculates past 08:00 without running it

    const missedRows = ctx.schedulerService
      .listRecentExecutions(10)
      .filter((ex) => ex.scheduleId === missedOnSleep.id);
    expect(missedRows).toHaveLength(0);

    await ctx.schedulerService.stop();
    ctx.dbService.close();
  });
});
