import { accessSync, constants, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type {
  ScheduleActionItem,
  ScheduleActionType,
  ScheduleItem
} from '@shared/contracts/ipc';
import { OperationalError } from '../../ipc/ipc-handler';
import type { AnnouncementRepository } from '../../repositories/announcement-repository';
import type { AudioRepository } from '../../repositories/audio-repository';
import type { PlaylistRepository } from '../../repositories/playlist-repository';
import {
  ScheduleRepository,
  type ScheduleActionColumns,
  type ScheduleActionRow,
  type ScheduleWithDetailsRow
} from '../../repositories/schedule-repository';
import type { AudioPlaybackState, AudioPlaybackStep } from '../audio/audio-engine';
import type { AudioEngineService } from '../audio/audio-engine-service';
import { appLogger } from '../logging/logger';
import type { AppStoragePaths } from '../storage/app-paths';
import {
  assertValidTimeString,
  getTodayLocalDateString,
  normalizeAndValidateWeekdays
} from './date-utils';

export const MAX_SCHEDULE_DELAY_MS = 300_000;

interface EvaluatedActionResult {
  targetName: string | null;
  isValidReference: boolean;
  validationIssue: string | null;
  playbackSteps: AudioPlaybackStep[];
}

export class ScheduleService {
  constructor(
    private readonly scheduleRepository: ScheduleRepository,
    private readonly audioRepository: AudioRepository,
    private readonly playlistRepository: PlaylistRepository,
    private readonly announcementRepository: AnnouncementRepository,
    private readonly audioEngine: AudioEngineService,
    private readonly storagePaths: AppStoragePaths,
    private readonly onConfigurationChanged: () => void = () => {}
  ) {}

  resolveAbsolutePath(relativePath: string): string {
    return join(this.storagePaths.storageDir, ...relativePath.split('/'));
  }

  listSchedules(filter?: { profileId?: number }): ScheduleItem[] {
    const today = getTodayLocalDateString();
    return this.scheduleRepository
      .findAllWithDetails(filter)
      .map((row) => this.toScheduleItem(row, today));
  }

  createSchedule(input: {
    profileId: number;
    name: string;
    time: string;
    description?: string | null;
    weekdays: number[];
  }): ScheduleItem {
    const name = normalizeRequiredName(input.name);
    const time = assertValidTimeString(input.time);
    const weekdays = normalizeAndValidateWeekdays(input.weekdays);
    if (weekdays.length === 0) {
      throw new OperationalError('Pilih minimal satu hari berlaku untuk jadwal.');
    }

    const created = this.scheduleRepository.createScheduleTx({
      profileId: input.profileId,
      name,
      time,
      description: normalizeDescription(input.description),
      weekdays,
      createdAt: new Date().toISOString()
    });

    appLogger.info('SCHEDULER', 'Created bell schedule draft', {
      scheduleId: created.id,
      profileId: created.profileId,
      time: created.time,
      weekdays: created.weekdays
    });
    this.onConfigurationChanged();

    return this.toScheduleItem(created, getTodayLocalDateString());
  }

  updateSchedule(input: {
    id: number;
    profileId: number;
    name: string;
    time: string;
    description?: string | null;
    weekdays: number[];
  }): ScheduleItem {
    const name = normalizeRequiredName(input.name);
    const time = assertValidTimeString(input.time);
    const weekdays = normalizeAndValidateWeekdays(input.weekdays);
    if (weekdays.length === 0) {
      throw new OperationalError('Pilih minimal satu hari berlaku untuk jadwal.');
    }

    const today = getTodayLocalDateString();
    const updated = this.scheduleRepository.updateScheduleTx({
      id: input.id,
      profileId: input.profileId,
      name,
      time,
      description: normalizeDescription(input.description),
      weekdays,
      todayLocalDate: today,
      updatedAt: new Date().toISOString()
    });

    appLogger.info('SCHEDULER', 'Updated bell schedule', {
      scheduleId: updated.id,
      profileId: updated.profileId,
      time: updated.time,
      weekdays: updated.weekdays,
      isActive: updated.isActive
    });
    this.onConfigurationChanged();

    return this.toScheduleItem(updated, today);
  }

  setScheduleActive(id: number, isActive: boolean): ScheduleItem {
    const today = getTodayLocalDateString();
    const updated = this.scheduleRepository.setScheduleActiveTx({
      id,
      isActive,
      todayLocalDate: today,
      updatedAt: new Date().toISOString(),
      assertActionsValid: (schedule) => {
        for (const action of schedule.actions) {
          const evaluated = this.evaluateAction(action);
          if (!evaluated.isValidReference) {
            throw new OperationalError(
              evaluated.validationIssue ??
                `Aksi urutan ${action.sequence} (${action.actionType}) tidak valid.`
            );
          }
        }
      }
    });

    appLogger.info('SCHEDULER', 'Updated bell schedule active status', {
      scheduleId: updated.id,
      isActive: updated.isActive
    });
    this.onConfigurationChanged();

    return this.toScheduleItem(updated, today);
  }

  deleteSchedule(id: number): { id: number } {
    const existing = this.scheduleRepository.findByIdWithDetails(id);
    if (!existing) {
      throw new OperationalError('Jadwal tidak ditemukan.');
    }

    const result = this.scheduleRepository.deleteScheduleTx(id);
    appLogger.info('SCHEDULER', 'Deleted bell schedule', {
      scheduleId: id,
      name: existing.name
    });
    this.onConfigurationChanged();

    return result;
  }

  addAction(scheduleId: number, action: ScheduleActionColumns): ScheduleItem {
    const schedule = this.scheduleRepository.findByIdWithDetails(scheduleId);
    if (!schedule) {
      throw new OperationalError('Jadwal tidak ditemukan.');
    }

    this.assertActionTargetExists(action, schedule.isActive);

    const updated = this.scheduleRepository.addActionTx({
      scheduleId,
      action,
      createdAt: new Date().toISOString()
    });

    appLogger.info('SCHEDULER', 'Added schedule action', {
      scheduleId,
      actionType: action.actionType,
      actionCount: updated.actions.length
    });
    this.onConfigurationChanged();

    return this.toScheduleItem(updated, getTodayLocalDateString());
  }

  updateAction(
    scheduleId: number,
    actionId: number,
    action: ScheduleActionColumns
  ): ScheduleItem {
    const schedule = this.scheduleRepository.findByIdWithDetails(scheduleId);
    if (!schedule) {
      throw new OperationalError('Jadwal tidak ditemukan.');
    }

    this.assertActionTargetExists(action, schedule.isActive);

    const updated = this.scheduleRepository.updateActionTx({
      scheduleId,
      actionId,
      action,
      updatedAt: new Date().toISOString()
    });

    appLogger.info('SCHEDULER', 'Updated schedule action', {
      scheduleId,
      actionId,
      actionType: action.actionType
    });
    this.onConfigurationChanged();

    return this.toScheduleItem(updated, getTodayLocalDateString());
  }

  removeAction(scheduleId: number, actionId: number): ScheduleItem {
    const updated = this.scheduleRepository.removeActionAndCompactTx({
      scheduleId,
      actionId,
      updatedAt: new Date().toISOString()
    });

    appLogger.info('SCHEDULER', 'Removed schedule action', {
      scheduleId,
      actionId,
      remainingActions: updated.actions.length
    });
    this.onConfigurationChanged();

    return this.toScheduleItem(updated, getTodayLocalDateString());
  }

  reorderActions(scheduleId: number, orderedActionIds: number[]): ScheduleItem {
    const updated = this.scheduleRepository.reorderActionsTx({
      scheduleId,
      orderedActionIds,
      updatedAt: new Date().toISOString()
    });

    appLogger.info('SCHEDULER', 'Reordered schedule actions', {
      scheduleId,
      orderedActionIds
    });
    this.onConfigurationChanged();

    return this.toScheduleItem(updated, getTodayLocalDateString());
  }

  async previewScheduleActions(scheduleId: number): Promise<AudioPlaybackState> {
    const schedule = this.scheduleRepository.findByIdWithDetails(scheduleId);
    if (!schedule) {
      throw new OperationalError('Jadwal tidak ditemukan.');
    }

    if (schedule.actions.length === 0) {
      throw new OperationalError('Jadwal belum memiliki aksi untuk dipreview.');
    }

    const allSteps: AudioPlaybackStep[] = [];
    for (const action of schedule.actions) {
      const evaluated = this.evaluateAction(action);
      if (!evaluated.isValidReference) {
        throw new OperationalError(
          evaluated.validationIssue ??
            `Aksi urutan ${action.sequence} (${action.actionType}) tidak dapat diputar.`
        );
      }
      allSteps.push(...evaluated.playbackSteps);
    }

    await this.audioEngine.playSteps(allSteps);
    return this.audioEngine.getState();
  }

  private assertActionTargetExists(action: ScheduleActionColumns, requireReadyForPlayback: boolean): void {
    switch (action.actionType) {
      case 'PLAY_AUDIO': {
        const audio = this.audioRepository.findById(action.audioId);
        if (!audio) {
          throw new OperationalError('File audio yang dipilih tidak ditemukan.');
        }
        if (requireReadyForPlayback) {
          const check = this.checkAudioFileReadable(audio.name, audio.relativePath);
          if (check) {
            throw new OperationalError(check);
          }
        }
        return;
      }
      case 'PLAY_PLAYLIST': {
        const playlist = this.playlistRepository.findByIdWithItems(action.playlistId);
        if (!playlist) {
          throw new OperationalError('Playlist yang dipilih tidak ditemukan.');
        }
        if (requireReadyForPlayback) {
          const check = this.validatePlaylistReference(playlist.name, playlist.id);
          if (check.validationIssue) {
            throw new OperationalError(check.validationIssue);
          }
        }
        return;
      }
      case 'PLAY_ANNOUNCEMENT': {
        const announcement = this.announcementRepository.findByIdWithDetails(action.announcementId);
        if (!announcement) {
          throw new OperationalError('Pengumuman TTS yang dipilih tidak ditemukan.');
        }
        if (requireReadyForPlayback) {
          if (
            announcement.generationStatus !== 'COMPLETED' ||
            !announcement.generatedAudioId ||
            !announcement.audioRelativePath
          ) {
            throw new OperationalError(
              `Pengumuman "${announcement.name}" belum memiliki hasil audio TTS yang siap diputar.`
            );
          }
          const check = this.checkAudioFileReadable(
            announcement.name,
            announcement.audioRelativePath
          );
          if (check) {
            throw new OperationalError(check);
          }
        }
        return;
      }
      case 'DELAY': {
        if (
          !Number.isInteger(action.durationMs) ||
          action.durationMs < 1 ||
          action.durationMs > MAX_SCHEDULE_DELAY_MS
        ) {
          throw new OperationalError(
            `Durasi jeda harus bilangan bulat antara 1 hingga ${MAX_SCHEDULE_DELAY_MS} ms.`
          );
        }
      }
    }
  }

  private evaluateAction(action: ScheduleActionRow): EvaluatedActionResult {
    switch (action.actionType) {
      case 'PLAY_AUDIO':
        return this.evaluateAudioAction(action);
      case 'PLAY_PLAYLIST':
        return this.evaluatePlaylistAction(action);
      case 'PLAY_ANNOUNCEMENT':
        return this.evaluateAnnouncementAction(action);
      case 'DELAY':
        return this.evaluateDelayAction(action);
    }
  }

  private evaluateAudioAction(action: ScheduleActionRow): EvaluatedActionResult {
    const label = action.audioName ?? `Audio #${action.audioId ?? '-'}`;
    if (!action.audioId || !action.audioActive || !action.audioRelativePath) {
      return {
        targetName: label,
        isValidReference: false,
        validationIssue: `Referensi audio "${label}" tidak aktif atau tidak ditemukan.`,
        playbackSteps: []
      };
    }

    const fileIssue = this.checkAudioFileReadable(label, action.audioRelativePath);
    if (fileIssue) {
      return {
        targetName: label,
        isValidReference: false,
        validationIssue: fileIssue,
        playbackSteps: []
      };
    }

    return {
      targetName: label,
      isValidReference: true,
      validationIssue: null,
      playbackSteps: [{ kind: 'audio', filePath: this.resolveAbsolutePath(action.audioRelativePath) }]
    };
  }

  private evaluatePlaylistAction(action: ScheduleActionRow): EvaluatedActionResult {
    const label = action.playlistName ?? `Playlist #${action.playlistId ?? '-'}`;
    if (!action.playlistId || !action.playlistActive) {
      return {
        targetName: label,
        isValidReference: false,
        validationIssue: `Referensi playlist "${label}" tidak aktif atau tidak ditemukan.`,
        playbackSteps: []
      };
    }

    const validated = this.validatePlaylistReference(label, action.playlistId);
    return {
      targetName: label,
      isValidReference: validated.validationIssue === null,
      validationIssue: validated.validationIssue,
      playbackSteps: validated.playbackSteps
    };
  }

  private validatePlaylistReference(
    playlistName: string,
    playlistId: number
  ): { validationIssue: string | null; playbackSteps: AudioPlaybackStep[] } {
    const playlist = this.playlistRepository.findByIdWithItems(playlistId);
    if (!playlist) {
      return {
        validationIssue: `Playlist "${playlistName}" tidak ditemukan atau nonaktif.`,
        playbackSteps: []
      };
    }

    if (playlist.items.length === 0) {
      return {
        validationIssue: `Playlist "${playlist.name}" kosong dan belum memiliki item audio.`,
        playbackSteps: []
      };
    }

    const steps: AudioPlaybackStep[] = [];
    for (const item of playlist.items) {
      const fileIssue = this.checkAudioFileReadable(item.audioName, item.relativePath);
      if (fileIssue) {
        return {
          validationIssue: `Playlist "${playlist.name}": ${fileIssue}`,
          playbackSteps: []
        };
      }
      steps.push({ kind: 'audio', filePath: this.resolveAbsolutePath(item.relativePath) });
    }

    return {
      validationIssue: null,
      playbackSteps: steps
    };
  }

  private evaluateAnnouncementAction(action: ScheduleActionRow): EvaluatedActionResult {
    const label = action.announcementName ?? `Pengumuman #${action.announcementId ?? '-'}`;
    if (!action.announcementId || !action.announcementActive) {
      return {
        targetName: label,
        isValidReference: false,
        validationIssue: `Pengumuman "${label}" tidak aktif atau tidak ditemukan.`,
        playbackSteps: []
      };
    }

    if (
      action.announcementGenerationStatus !== 'COMPLETED' ||
      !action.announcementAudioId ||
      !action.announcementAudioRelativePath
    ) {
      return {
        targetName: label,
        isValidReference: false,
        validationIssue: `Pengumuman "${label}" belum memiliki hasil TTS berstatus COMPLETED.`,
        playbackSteps: []
      };
    }

    const fileIssue = this.checkAudioFileReadable(label, action.announcementAudioRelativePath);
    if (fileIssue) {
      return {
        targetName: label,
        isValidReference: false,
        validationIssue: fileIssue,
        playbackSteps: []
      };
    }

    return {
      targetName: label,
      isValidReference: true,
      validationIssue: null,
      playbackSteps: [
        {
          kind: 'audio',
          filePath: this.resolveAbsolutePath(action.announcementAudioRelativePath)
        }
      ]
    };
  }

  private evaluateDelayAction(action: ScheduleActionRow): EvaluatedActionResult {
    const durationMs = action.durationMs ?? 0;
    if (
      !Number.isInteger(durationMs) ||
      durationMs < 1 ||
      durationMs > MAX_SCHEDULE_DELAY_MS
    ) {
      return {
        targetName: `${durationMs} ms`,
        isValidReference: false,
        validationIssue: `Durasi jeda harus antara 1 hingga ${MAX_SCHEDULE_DELAY_MS} ms.`,
        playbackSteps: []
      };
    }

    return {
      targetName: `${durationMs} ms`,
      isValidReference: true,
      validationIssue: null,
      playbackSteps: [{ kind: 'delay', durationMs }]
    };
  }

  private checkAudioFileReadable(label: string, relativePath: string): string | null {
    const absPath = this.resolveAbsolutePath(relativePath);
    if (!existsSync(absPath)) {
      return `File audio "${label}" tidak ditemukan di penyimpanan.`;
    }

    const stat = statSync(absPath);
    if (!stat.isFile() || stat.size === 0) {
      return `File audio "${label}" kosong atau rusak.`;
    }

    try {
      accessSync(absPath, constants.R_OK);
    } catch {
      return `File audio "${label}" tidak memiliki izin baca.`;
    }

    return null;
  }

  private toScheduleItem(row: ScheduleWithDetailsRow, todayLocalDate: string): ScheduleItem {
    const profileHasValidPeriod = this.scheduleRepository.hasValidActivePeriodForProfile(
      row.profileId,
      todayLocalDate
    );
    const validationIssues: string[] = [];

    if (row.weekdays.length === 0) {
      validationIssues.push('Belum ada hari berlaku yang dipilih.');
    }

    if (row.actions.length === 0) {
      validationIssues.push('Belum ada aksi pemutaran audio.');
    }

    if (!profileHasValidPeriod) {
      validationIssues.push(
        `Profil "${row.profileName}" tidak aktif atau belum memiliki periode aktif yang masih berlaku.`
      );
    }

    const conflict = this.scheduleRepository.findActiveConflicts({
      profileId: row.profileId,
      time: row.time,
      weekdays: row.weekdays,
      excludeScheduleId: row.id
    });
    if (conflict) {
      validationIssues.push(
        `Konflik dengan jadwal aktif "${conflict.name}" pada pukul ${conflict.time}.`
      );
    }

    const mappedActions: ScheduleActionItem[] = row.actions.map((action) => {
      const evaluated = this.evaluateAction(action);
      if (!evaluated.isValidReference && evaluated.validationIssue) {
        validationIssues.push(`Aksi #${action.sequence}: ${evaluated.validationIssue}`);
      }

      return {
        id: action.id,
        scheduleId: action.scheduleId,
        sequence: action.sequence,
        actionType: action.actionType as ScheduleActionType,
        audioId: action.audioId,
        playlistId: action.playlistId,
        announcementId: action.announcementId,
        durationMs: action.durationMs,
        targetName: evaluated.targetName,
        isValidReference: evaluated.isValidReference,
        validationIssue: evaluated.validationIssue,
        createdAt: action.createdAt
      };
    });

    return {
      id: row.id,
      profileId: row.profileId,
      profileName: row.profileName,
      profileIsActive: row.profileIsActive,
      profileHasValidPeriod,
      name: row.name,
      time: row.time,
      description: row.description,
      isActive: row.isActive,
      weekdays: row.weekdays,
      actions: mappedActions,
      hasExecutionHistory: row.hasExecutionHistory,
      isReadyToActivate: validationIssues.length === 0,
      validationIssues,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    };
  }
}

function normalizeRequiredName(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed) {
    throw new OperationalError('Nama jadwal tidak boleh kosong.');
  }
  return trimmed;
}

function normalizeDescription(description?: string | null): string | null {
  if (description === undefined || description === null) {
    return null;
  }
  const trimmed = description.trim();
  return trimmed.length > 0 ? trimmed : null;
}
