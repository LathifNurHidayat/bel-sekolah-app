import { accessSync, constants, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type {
  ActiveProfileResolution,
  ExecutionHistoryItem,
  ExecutionSummaryItem,
  NextScheduledEventItem,
  ScheduleExecutionStatus,
  SchedulerEngineStatus,
  SchedulerState
} from '@shared/contracts/ipc';
import type { AnnouncementRepository } from '../../repositories/announcement-repository';
import type { AudioRepository } from '../../repositories/audio-repository';
import type { PlaylistRepository } from '../../repositories/playlist-repository';
import type { ScheduleProfileRepository } from '../../repositories/schedule-profile-repository';
import type { ScheduleActionRow, ScheduleRepository } from '../../repositories/schedule-repository';
import type { SchedulerExecutionRepository } from '../../repositories/scheduler-execution-repository';
import type { AudioEngineService } from '../audio/audio-engine-service';
import { appLogger } from '../logging/logger';
import { getIsoWeekdayFromDate, getTodayLocalDateString } from '../schedule/date-utils';
import type { AppStoragePaths } from '../storage/app-paths';
import {
  calculateNextScheduledEvent,
  type CalculatorPeriodInput,
  type CalculatorScheduleInput
} from './schedule-calculator';

export const MAX_WAIT_CHUNK_MS = 60_000;
export const CLOCK_JUMP_THRESHOLD_MS = 5_000;
export const EXECUTION_GRACE_WINDOW_MS = 60_000;

export interface SchedulerClock {
  now(): number;
  monotonicNow(): number;
  setTimeout(callback: () => void, delayMs: number): ReturnType<typeof setTimeout>;
  clearTimeout(handle: ReturnType<typeof setTimeout>): void;
}

const DEFAULT_CLOCK: SchedulerClock = {
  now: () => Date.now(),
  monotonicNow: () => performance.now(),
  setTimeout: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimeout: (handle) => clearTimeout(handle)
};

export type SchedulerStateListener = (state: SchedulerState) => void;

export class SchedulerService {
  private status: SchedulerEngineStatus = 'stopped';
  private activeProfileForToday: ActiveProfileResolution | null = null;
  private nextEvent: NextScheduledEventItem | null = null;
  private lastExecution: ExecutionSummaryItem | null = null;
  private recoveredInterruptedCount = 0;
  private lastCalculatedAt: string | null = null;
  private lastError: string | null = null;

  private waitTimer: ReturnType<typeof setTimeout> | null = null;
  private waitGeneration = 0;
  private executingPromise: Promise<void> | null = null;
  private stopRequestedDuringExecution = false;
  private activeDelayTimer: ReturnType<typeof setTimeout> | null = null;
  private activeDelayResolver: (() => void) | null = null;
  private readonly listeners = new Set<SchedulerStateListener>();
  private readonly clock: SchedulerClock;

  constructor(
    private readonly profileRepository: ScheduleProfileRepository,
    private readonly scheduleRepository: ScheduleRepository,
    private readonly executionRepository: SchedulerExecutionRepository,
    private readonly audioRepository: AudioRepository,
    private readonly playlistRepository: PlaylistRepository,
    private readonly announcementRepository: AnnouncementRepository,
    private readonly audioEngine: AudioEngineService,
    private readonly storagePaths: AppStoragePaths,
    clock?: SchedulerClock
  ) {
    this.clock = clock ?? DEFAULT_CLOCK;
  }

  getState(): SchedulerState {
    return {
      status: this.status,
      activeProfileForToday: this.activeProfileForToday,
      nextEvent: this.nextEvent,
      lastExecution: this.lastExecution,
      recoveredInterruptedCount: this.recoveredInterruptedCount,
      lastCalculatedAt: this.lastCalculatedAt,
      lastError: this.lastError
    };
  }

  isExecuting(): boolean {
    return this.status === 'executing' || this.executingPromise !== null;
  }

  onStateChange(listener: SchedulerStateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  listRecentExecutions(limit = 50): ExecutionHistoryItem[] {
    return this.executionRepository.listRecentExecutions(limit);
  }

  start(): SchedulerState {
    if (this.status === 'running' || this.status === 'executing') {
      return this.getState();
    }

    const nowIso = new Date(this.clock.now()).toISOString();
    const recovered = this.executionRepository.recoverInterruptedExecutions(nowIso);
    this.recoveredInterruptedCount = recovered;

    if (recovered > 0) {
      appLogger.warn('SCHEDULER', 'Recovered interrupted schedule executions on startup', {
        recoveredCount: recovered
      });
    }

    const recent = this.executionRepository.listRecentExecutions(1);
    if (recent.length > 0 && !this.lastExecution) {
      const latest = recent[0];
      this.lastExecution = {
        executionId: latest.executionId,
        scheduleId: latest.scheduleId,
        scheduleName: latest.scheduleName,
        scheduledAt: latest.scheduledAt,
        startedAt: latest.startedAt,
        finishedAt: latest.finishedAt,
        status: latest.status,
        errorMessage: latest.errorMessage
      };
    }

    this.stopRequestedDuringExecution = false;
    this.status = 'running';
    this.lastError = null;
    appLogger.info('SCHEDULER', 'Scheduler service started', { recoveredCount: recovered });

    return this.recalculate();
  }

  async stop(): Promise<SchedulerState> {
    this.waitGeneration += 1;
    this.clearPendingTimer();

    if (this.status === 'stopped') {
      return this.getState();
    }

    this.stopRequestedDuringExecution = true;
    this.cancelActiveDelay();

    if (this.executingPromise) {
      try {
        await this.audioEngine.stop();
      } catch (error) {
        appLogger.warn('SCHEDULER', 'Failed to stop audio engine while stopping scheduler', {
          reason: error instanceof Error ? error.message : String(error)
        });
      }
      await this.executingPromise;
    }

    this.status = 'stopped';
    this.nextEvent = null;
    this.emitStateChange();
    appLogger.info('SCHEDULER', 'Scheduler service stopped');
    return this.getState();
  }

  async restart(): Promise<SchedulerState> {
    await this.stop();
    return this.start();
  }

  recalculate(): SchedulerState {
    if (this.status === 'stopped') {
      return this.getState();
    }

    // Do not disturb active execution; next cycle will recalculate right after finishing.
    if (this.status === 'executing') {
      return this.getState();
    }

    this.waitGeneration += 1;
    this.clearPendingTimer();

    const nowDate = new Date(this.clock.now());
    const today = getTodayLocalDateString(nowDate);
    const resolvedToday = this.profileRepository.resolveActiveProfileForDate(today);

    this.activeProfileForToday = resolvedToday
      ? {
          date: today,
          ...resolvedToday
        }
      : null;

    if (!this.activeProfileForToday) {
      appLogger.info('SCHEDULER', 'No active profile period applies for current local date', {
        date: today
      });
    }

    const profiles = this.profileRepository.findAllProfilesWithPeriods();
    const activePeriods: CalculatorPeriodInput[] = [];
    for (const profile of profiles) {
      if (!profile.isActive) {
        continue;
      }
      for (const period of profile.periods) {
        if (period.isActive) {
          activePeriods.push({
            id: period.id,
            profileId: profile.id,
            profileName: profile.name,
            startDate: period.startDate,
            endDate: period.endDate
          });
        }
      }
    }

    const allSchedules = this.scheduleRepository.findAllWithDetails();
    const activeSchedules: CalculatorScheduleInput[] = allSchedules
      .filter((s) => s.isActive && s.profileIsActive && s.weekdays.length > 0 && s.actions.length > 0)
      .map((s) => ({
        id: s.id,
        profileId: s.profileId,
        profileName: s.profileName,
        name: s.name,
        time: s.time,
        weekdays: s.weekdays,
        actionCount: s.actions.length
      }));

    this.nextEvent = calculateNextScheduledEvent({
      now: nowDate,
      activePeriods,
      activeSchedules
    });
    this.lastCalculatedAt = nowDate.toISOString();

    if (this.nextEvent) {
      appLogger.info('SCHEDULER', 'Calculated next scheduled event', {
        scheduleId: this.nextEvent.scheduleId,
        scheduleName: this.nextEvent.scheduleName,
        scheduledAt: this.nextEvent.scheduledAt
      });
    } else {
      appLogger.info('SCHEDULER', 'No upcoming scheduled events found within lookahead window', {
        date: today
      });
    }

    this.armWaitChunk(this.waitGeneration);
    this.emitStateChange();
    return this.getState();
  }

  handleSystemResumeOrClockChange(): SchedulerState {
    if (this.status !== 'running') {
      return this.getState();
    }

    appLogger.info('SCHEDULER', 'System resume or clock adjustment detected; recalculating scheduler');
    return this.recalculate();
  }

  private armWaitChunk(generation: number): void {
    this.clearPendingTimer();

    if (this.status !== 'running' || generation !== this.waitGeneration) {
      return;
    }

    const nowMs = this.clock.now();
    const targetEvent = this.nextEvent;

    if (targetEvent) {
      const remainingMs = targetEvent.scheduledTimestampMs - nowMs;
      if (remainingMs <= 0) {
        const lateMs = -remainingMs;
        if (lateMs <= EXECUTION_GRACE_WINDOW_MS) {
          void this.runDueEvent(targetEvent, generation);
        } else {
          appLogger.warn('SCHEDULER', 'Skipped missed scheduled event beyond grace window', {
            scheduleId: targetEvent.scheduleId,
            scheduledAt: targetEvent.scheduledAt,
            lateMs
          });
          this.recalculate();
        }
        return;
      }
    }

    const delayMs = targetEvent
      ? Math.min(targetEvent.scheduledTimestampMs - nowMs, MAX_WAIT_CHUNK_MS)
      : MAX_WAIT_CHUNK_MS;
    const startWallMs = nowMs;
    const startMonoMs = this.clock.monotonicNow();

    this.waitTimer = this.clock.setTimeout(() => {
      this.waitTimer = null;
      if (generation !== this.waitGeneration || this.status !== 'running') {
        return;
      }

      const wakeWallMs = this.clock.now();
      const wakeMonoMs = this.clock.monotonicNow();
      const wallElapsed = wakeWallMs - startWallMs;
      const monoElapsed = wakeMonoMs - startMonoMs;
      const clockDrift = Math.abs(wallElapsed - monoElapsed);

      if (clockDrift > CLOCK_JUMP_THRESHOLD_MS) {
        appLogger.warn(
          'SCHEDULER',
          'Detected wall-clock jump or system sleep interval; recalculating',
          { wallElapsed, monoElapsed, clockDrift }
        );
        this.recalculate();
        return;
      }

      this.armWaitChunk(generation);
    }, delayMs);
  }

  private async runDueEvent(event: NextScheduledEventItem, generation: number): Promise<void> {
    if (this.executingPromise || this.status !== 'running' || generation !== this.waitGeneration) {
      return;
    }

    const executionWork = this.executeDueEventInternal(event);
    this.executingPromise = executionWork;
    try {
      await executionWork;
    } finally {
      if (this.executingPromise === executionWork) {
        this.executingPromise = null;
      }
      if (!this.stopRequestedDuringExecution) {
        this.status = 'running';
        this.recalculate();
      }
    }
  }

  private async executeDueEventInternal(event: NextScheduledEventItem): Promise<void> {
    this.waitGeneration += 1;
    this.clearPendingTimer();
    this.stopRequestedDuringExecution = false;
    this.status = 'executing';
    this.emitStateChange();

    const nowDate = new Date(this.clock.now());
    const today = getTodayLocalDateString(nowDate);
    const weekday = getIsoWeekdayFromDate(today);

    const resolvedToday = this.profileRepository.resolveActiveProfileForDate(today);
    if (!resolvedToday || resolvedToday.profileId !== event.profileId) {
      appLogger.warn('SCHEDULER', 'Pre-execution revalidation failed: active profile mismatch', {
        scheduleId: event.scheduleId,
        expectedProfileId: event.profileId,
        resolvedProfileId: resolvedToday?.profileId ?? null,
        date: today
      });
      return;
    }

    const schedule = this.scheduleRepository.findByIdWithDetails(event.scheduleId);
    if (
      !schedule ||
      !schedule.isActive ||
      !schedule.profileIsActive ||
      !schedule.weekdays.includes(weekday) ||
      schedule.time !== event.time ||
      schedule.actions.length === 0
    ) {
      appLogger.warn('SCHEDULER', 'Pre-execution revalidation failed: schedule no longer eligible', {
        scheduleId: event.scheduleId,
        date: today,
        weekday,
        found: Boolean(schedule),
        isActive: schedule?.isActive ?? false
      });
      return;
    }

    const startedAtIso = nowDate.toISOString();
    const executionId = this.executionRepository.tryAcquireExecutionSlot({
      scheduleId: schedule.id,
      scheduledAt: event.scheduledAt,
      startedAt: startedAtIso,
      createdAt: startedAtIso
    });

    if (executionId === null) {
      appLogger.warn('SCHEDULER', 'Skipped duplicate schedule execution via idempotency constraint', {
        scheduleId: schedule.id,
        scheduledAt: event.scheduledAt
      });
      return;
    }

    appLogger.info('SCHEDULER', 'Starting scheduled bell execution', {
      executionId,
      scheduleId: schedule.id,
      scheduleName: schedule.name,
      scheduledAt: event.scheduledAt,
      actionCount: schedule.actions.length
    });

    let succeededCount = 0;
    let failedCount = 0;
    let firstError: string | null = null;

    for (const action of schedule.actions) {
      if (this.stopRequestedDuringExecution) {
        break;
      }

      const actionStartedAt = new Date(this.clock.now()).toISOString();
      const logId = this.executionRepository.createPlaybackLog({
        executionId,
        actionId: action.id,
        actionType: action.actionType,
        startedAt: actionStartedAt
      });

      try {
        await this.executeSingleAction(schedule.id, action);

        if (this.stopRequestedDuringExecution) {
          this.executionRepository.finishPlaybackLog({
            logId,
            finishedAt: new Date(this.clock.now()).toISOString(),
            status: 'FAILED',
            errorMessage: 'Eksekusi aksi dihentikan sebelum selesai.'
          });
          failedCount += 1;
          firstError ??= 'Eksekusi dihentikan oleh scheduler stop.';
          break;
        }

        this.executionRepository.finishPlaybackLog({
          logId,
          finishedAt: new Date(this.clock.now()).toISOString(),
          status: 'SUCCESS',
          errorMessage: null
        });
        succeededCount += 1;
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        failedCount += 1;
        firstError ??= reason;

        appLogger.error('SCHEDULER', 'Schedule action execution failed', {
          executionId,
          scheduleId: schedule.id,
          actionId: action.id,
          actionType: action.actionType,
          sequence: action.sequence,
          reason
        });

        this.executionRepository.finishPlaybackLog({
          logId,
          finishedAt: new Date(this.clock.now()).toISOString(),
          status: 'FAILED',
          errorMessage: reason
        });
      }
    }

    const finishedAtIso = new Date(this.clock.now()).toISOString();
    let finalStatus: ScheduleExecutionStatus;
    if (this.stopRequestedDuringExecution) {
      finalStatus = succeededCount > 0 ? 'PARTIAL_FAILED' : 'FAILED';
    } else if (failedCount === 0) {
      finalStatus = 'SUCCESS';
    } else if (succeededCount > 0) {
      finalStatus = 'PARTIAL_FAILED';
    } else {
      finalStatus = 'FAILED';
    }

    const summaryError =
      finalStatus === 'SUCCESS'
        ? null
        : firstError ?? 'Satu atau lebih aksi jadwal gagal dijalankan.';

    this.executionRepository.finishExecution({
      executionId,
      finishedAt: finishedAtIso,
      status: finalStatus,
      errorMessage: summaryError
    });

    this.lastExecution = {
      executionId,
      scheduleId: schedule.id,
      scheduleName: schedule.name,
      scheduledAt: event.scheduledAt,
      startedAt: startedAtIso,
      finishedAt: finishedAtIso,
      status: finalStatus,
      errorMessage: summaryError
    };
    this.lastError = summaryError;

    appLogger.info('SCHEDULER', 'Completed scheduled bell execution', {
      executionId,
      scheduleId: schedule.id,
      status: finalStatus,
      succeededCount,
      failedCount
    });

    this.emitStateChange();
  }

  private async executeSingleAction(scheduleId: number, action: ScheduleActionRow): Promise<void> {
    switch (action.actionType) {
      case 'PLAY_AUDIO': {
        if (!action.audioId) {
          throw new Error(`Aksi ${action.id} tidak memiliki referensi audio.`);
        }
        const audio = this.audioRepository.findById(action.audioId);
        if (!audio) {
          throw new Error(`Audio ID ${action.audioId} tidak ditemukan atau tidak aktif.`);
        }
        const absPath = this.resolveReadableAudioPath(audio.name, audio.relativePath);
        await this.ensureAudioEngineIdleForSchedule(scheduleId, action.id);
        await this.audioEngine.play(absPath);
        return;
      }
      case 'PLAY_PLAYLIST': {
        if (!action.playlistId) {
          throw new Error(`Aksi ${action.id} tidak memiliki referensi playlist.`);
        }
        const playlist = this.playlistRepository.findByIdWithItems(action.playlistId);
        if (!playlist) {
          throw new Error(`Playlist ID ${action.playlistId} tidak ditemukan atau tidak aktif.`);
        }
        if (playlist.items.length === 0) {
          throw new Error(`Playlist "${playlist.name}" kosong dan tidak memiliki item audio.`);
        }
        const filePaths = playlist.items.map((item) =>
          this.resolveReadableAudioPath(item.audioName, item.relativePath)
        );
        await this.ensureAudioEngineIdleForSchedule(scheduleId, action.id);
        await this.audioEngine.playSequence(filePaths);
        return;
      }
      case 'PLAY_ANNOUNCEMENT': {
        if (!action.announcementId) {
          throw new Error(`Aksi ${action.id} tidak memiliki referensi pengumuman.`);
        }
        const announcement = this.announcementRepository.findByIdWithDetails(action.announcementId);
        if (!announcement) {
          throw new Error(`Pengumuman ID ${action.announcementId} tidak ditemukan atau tidak aktif.`);
        }
        if (
          announcement.generationStatus !== 'COMPLETED' ||
          !announcement.generatedAudioId ||
          !announcement.audioRelativePath
        ) {
          throw new Error(`Pengumuman "${announcement.name}" belum memiliki hasil TTS COMPLETED.`);
        }
        const absPath = this.resolveReadableAudioPath(
          announcement.name,
          announcement.audioRelativePath
        );
        await this.ensureAudioEngineIdleForSchedule(scheduleId, action.id);
        await this.audioEngine.play(absPath);
        return;
      }
      case 'DELAY': {
        const durationMs = action.durationMs ?? 0;
        if (!Number.isInteger(durationMs) || durationMs <= 0) {
          throw new Error(`Durasi jeda pada aksi ${action.id} tidak valid (${durationMs} ms).`);
        }
        await this.waitActionDelay(durationMs);
      }
    }
  }

  private async ensureAudioEngineIdleForSchedule(
    scheduleId: number,
    actionId: number
  ): Promise<void> {
    if (this.audioEngine.getStatus() !== 'idle') {
      appLogger.info('SCHEDULER', 'Stopping active audio preview before executing scheduled bell', {
        scheduleId,
        actionId,
        previousStatus: this.audioEngine.getStatus()
      });
      await this.audioEngine.stop();
    }
  }

  private resolveReadableAudioPath(label: string, relativePath: string): string {
    const absPath = join(this.storagePaths.storageDir, ...relativePath.split('/'));
    if (!existsSync(absPath)) {
      throw new Error(`File audio "${label}" tidak ditemukan (${relativePath}).`);
    }
    const stat = statSync(absPath);
    if (!stat.isFile() || stat.size === 0) {
      throw new Error(`File audio "${label}" kosong atau rusak (${relativePath}).`);
    }
    try {
      accessSync(absPath, constants.R_OK);
    } catch {
      throw new Error(`File audio "${label}" tidak memiliki izin baca (${relativePath}).`);
    }
    return absPath;
  }

  private async waitActionDelay(durationMs: number): Promise<void> {
    await new Promise<void>((resolve) => {
      this.activeDelayResolver = resolve;
      this.activeDelayTimer = this.clock.setTimeout(() => {
        this.activeDelayTimer = null;
        this.activeDelayResolver = null;
        resolve();
      }, durationMs);
    });
  }

  private cancelActiveDelay(): void {
    if (this.activeDelayTimer !== null) {
      this.clock.clearTimeout(this.activeDelayTimer);
      this.activeDelayTimer = null;
    }
    if (this.activeDelayResolver) {
      const resolve = this.activeDelayResolver;
      this.activeDelayResolver = null;
      resolve();
    }
  }

  private clearPendingTimer(): void {
    if (this.waitTimer !== null) {
      this.clock.clearTimeout(this.waitTimer);
      this.waitTimer = null;
    }
  }

  private emitStateChange(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch (error) {
        appLogger.error('SCHEDULER', 'Scheduler state listener failed', {
          reason: error instanceof Error ? error.message : String(error)
        });
      }
    }
  }
}
