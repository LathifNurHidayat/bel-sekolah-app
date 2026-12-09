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
import { DatabaseService } from '../../electron/main/services/database/database-service';
import { ScheduleProfileService } from '../../electron/main/services/schedule/schedule-profile-service';
import { ScheduleService } from '../../electron/main/services/schedule/schedule-service';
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

interface SimTimer {
  id: number;
  fireAtMonoMs: number;
  callback: () => void;
  cancelled: boolean;
}

class SoakClock implements SchedulerClock {
  private wallMs: number;
  private monoMs = 0;
  private nextId = 1;
  private readonly timers: SimTimer[] = [];

  constructor(startDate: Date) {
    this.wallMs = startDate.getTime();
  }

  now(): number {
    return this.wallMs;
  }

  monotonicNow(): number {
    return this.monoMs;
  }

  setTimeout(callback: () => void, delayMs: number): ReturnType<typeof setTimeout> {
    const id = this.nextId++;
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

  async advanceMinutes(minutes: number): Promise<void> {
    const targetMono = this.monoMs + minutes * 60_000;
    while (true) {
      const next = this.timers
        .filter((t) => !t.cancelled && t.fireAtMonoMs <= targetMono)
        .sort((a, b) => a.fireAtMonoMs - b.fireAtMonoMs || a.id - b.id)[0];
      if (!next) {
        break;
      }
      const delta = Math.max(0, next.fireAtMonoMs - this.monoMs);
      this.monoMs += delta;
      this.wallMs += delta;
      next.cancelled = true;
      next.callback();
      await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0));
    }

    const rem = Math.max(0, targetMono - this.monoMs);
    this.monoMs += rem;
    this.wallMs += rem;
    await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0));
  }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Reliability & Soak Tests (M7.6)', () => {
  it('runs a simulated 10-hour continuous school day with adjacent schedules, multi-action sequences, and zero duplicate/overlap', async () => {
    const userDataDir = mkdtempSync(join(tmpdir(), 'bel-sekolah-soak-'));
    tempDirs.push(userDataDir);

    const storagePaths = ensureAppStoragePaths(userDataDir);
    const dbService = new DatabaseService({
      databaseFile: storagePaths.databaseFile,
      migrationsDir: MIGRATIONS_DIR
    });
    dbService.initialize();
    const db = dbService.getConnection();

    let concurrentPlayCount = 0;
    let maxConcurrentPlayCount = 0;
    const playedFiles: string[] = [];

    const backend: AudioPlaybackBackend = {
      initialize: vi.fn(async () => {}),
      play: vi.fn(async (req: AudioPlayRequest) => {
        concurrentPlayCount += 1;
        maxConcurrentPlayCount = Math.max(maxConcurrentPlayCount, concurrentPlayCount);
        playedFiles.push(req.filePath);
        await Promise.resolve();
        concurrentPlayCount -= 1;
      }),
      stop: vi.fn(async () => {}),
      setVolume: vi.fn(async () => {}),
      destroy: vi.fn(async () => {})
    };

    const audioEngine = new AudioEngineService(backend, 80);
    await audioEngine.initialize();

    const clock = new SoakClock(new Date(2026, 11, 10, 6, 30, 0, 0)); // Thu 06:30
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

    const failTts: TTSService = {
      listVoices: () => [{ id: 'id_ID-news_tts-medium', label: 'Indonesian', language: 'id_ID' }],
      synthesize: vi.fn(async () => {
        throw new Error('Synthetic Piper failure');
      })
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
      failTts,
      audioEngine,
      storagePaths,
      () => schedulerService.isExecuting()
    );
    const profileService = new ScheduleProfileService(profileRepo, () =>
      schedulerService.recalculate()
    );
    const scheduleService = new ScheduleService(
      scheduleRepo,
      audioRepo,
      playlistRepo,
      announcementRepo,
      audioEngine,
      storagePaths,
      () => schedulerService.recalculate()
    );

    const audio1 = await audioLibraryService.importAudio(SAMPLE_WAV, 'Bel 1');
    const audio2 = await audioLibraryService.importAudio(SAMPLE_MP3, 'Bel 2');

    // Verify TTS failure leaves announcement safely in FAILED state without crashing scheduler
    const ann = announcementService.createAnnouncement({
      name: 'Uji Gagal TTS',
      textContent: 'Tes'
    });
    await expect(announcementService.generateAnnouncementAudio(ann.id)).rejects.toThrow(/Piper/i);

    const profile = profileService.createProfile({ name: 'Soak Harian' });
    profileService.createPeriod({
      profileId: profile.id,
      startDate: '2026-12-01',
      endDate: '2099-12-31'
    });

    // Adjacent schedules + 6 sequential actions in one schedule + full school day until 16:00
    const times = ['07:00', '07:01', '07:02', '09:30', '12:00', '15:30'];
    for (const time of times) {
      const s = scheduleService.createSchedule({
        profileId: profile.id,
        name: `Bel ${time}`,
        time,
        weekdays: [4]
      });
      if (time === '07:00') {
        // Multi-action schedule: 6 sequential steps including delays
        scheduleService.addAction(s.id, { actionType: 'PLAY_AUDIO', audioId: audio1.id });
        scheduleService.addAction(s.id, { actionType: 'DELAY', durationMs: 50 });
        scheduleService.addAction(s.id, { actionType: 'PLAY_AUDIO', audioId: audio2.id });
        scheduleService.addAction(s.id, { actionType: 'DELAY', durationMs: 50 });
        scheduleService.addAction(s.id, { actionType: 'PLAY_AUDIO', audioId: audio1.id });
        scheduleService.addAction(s.id, { actionType: 'PLAY_AUDIO', audioId: audio2.id });
      } else {
        scheduleService.addAction(s.id, { actionType: 'PLAY_AUDIO', audioId: audio1.id });
      }
      scheduleService.setScheduleActive(s.id, true);
    }

    schedulerService.start();

    // Advance 10 simulated hours (06:30 -> 16:30) in 1-minute increments
    await clock.advanceMinutes(600);

    const history = schedulerService.listRecentExecutions(20);
    expect(history).toHaveLength(6);
    expect(history.every((item) => item.status === 'SUCCESS')).toBe(true);
    expect(maxConcurrentPlayCount).toBe(1);
    expect(playedFiles).toHaveLength(9); // 4 plays at 07:00 + 1 play each for other 5 schedules

    // Also verify resilience when an audio file is unexpectedly deleted before execution
    const brokenSchedule = scheduleService.createSchedule({
      profileId: profile.id,
      name: 'Bel File Hilang',
      time: '16:35',
      weekdays: [4]
    });
    scheduleService.addAction(brokenSchedule.id, { actionType: 'PLAY_AUDIO', audioId: audio2.id });
    scheduleService.setScheduleActive(brokenSchedule.id, true);
    unlinkSync(scheduleService.resolveAbsolutePath(audio2.relativePath));

    await clock.advanceMinutes(6);
    const afterMissing = schedulerService.listRecentExecutions(1)[0];
    expect(afterMissing.scheduleId).toBe(brokenSchedule.id);
    expect(afterMissing.status).toBe('FAILED');

    await schedulerService.stop();
    dbService.close();
  });
});
