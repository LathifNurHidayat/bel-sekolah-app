import { IPC_CHANNELS } from '@shared/constants/ipc';
import type {
  ActiveProfileResolution,
  SchedulePeriodItem,
  ScheduleProfileItem
} from '@shared/contracts/ipc';
import {
  emptyInputSchema,
  periodCreateInputSchema,
  periodIdInputSchema,
  periodSetActiveInputSchema,
  periodUpdateInputSchema,
  profileCreateInputSchema,
  profileIdInputSchema,
  profileResolveForDateInputSchema,
  profileSetActiveInputSchema,
  profileUpdateInputSchema
} from '@shared/schemas/ipc';
import type { ScheduleProfileService } from '../services/schedule/schedule-profile-service';
import { registerValidatedHandler } from './ipc-handler';

export interface ScheduleProfileIpcDependencies {
  scheduleProfileService: ScheduleProfileService;
}

export function registerScheduleProfileHandlers(deps: ScheduleProfileIpcDependencies): void {
  registerValidatedHandler(IPC_CHANNELS.PROFILE_LIST, emptyInputSchema, (): ScheduleProfileItem[] =>
    deps.scheduleProfileService.listProfiles()
  );

  registerValidatedHandler(
    IPC_CHANNELS.PROFILE_CREATE,
    profileCreateInputSchema,
    (input): ScheduleProfileItem =>
      deps.scheduleProfileService.createProfile({
        name: input.name,
        description: input.description,
        isActive: input.isActive
      })
  );

  registerValidatedHandler(
    IPC_CHANNELS.PROFILE_UPDATE,
    profileUpdateInputSchema,
    (input): ScheduleProfileItem =>
      deps.scheduleProfileService.updateProfile({
        id: input.id,
        name: input.name,
        description: input.description
      })
  );

  registerValidatedHandler(
    IPC_CHANNELS.PROFILE_SET_ACTIVE,
    profileSetActiveInputSchema,
    (input): ScheduleProfileItem =>
      deps.scheduleProfileService.setProfileActive(input.id, input.isActive)
  );

  registerValidatedHandler(
    IPC_CHANNELS.PROFILE_DELETE,
    profileIdInputSchema,
    (input): { id: number } => deps.scheduleProfileService.deleteProfile(input.id)
  );

  registerValidatedHandler(
    IPC_CHANNELS.PROFILE_RESOLVE_FOR_DATE,
    profileResolveForDateInputSchema,
    (input): ActiveProfileResolution | null =>
      deps.scheduleProfileService.resolveActiveProfileForDate(input?.date)
  );

  registerValidatedHandler(
    IPC_CHANNELS.PERIOD_CREATE,
    periodCreateInputSchema,
    (input): SchedulePeriodItem =>
      deps.scheduleProfileService.createPeriod({
        profileId: input.profileId,
        startDate: input.startDate,
        endDate: input.endDate,
        isActive: input.isActive
      })
  );

  registerValidatedHandler(
    IPC_CHANNELS.PERIOD_UPDATE,
    periodUpdateInputSchema,
    (input): SchedulePeriodItem =>
      deps.scheduleProfileService.updatePeriod({
        id: input.id,
        startDate: input.startDate,
        endDate: input.endDate,
        isActive: input.isActive
      })
  );

  registerValidatedHandler(
    IPC_CHANNELS.PERIOD_SET_ACTIVE,
    periodSetActiveInputSchema,
    (input): SchedulePeriodItem =>
      deps.scheduleProfileService.setPeriodActive(input.id, input.isActive)
  );

  registerValidatedHandler(
    IPC_CHANNELS.PERIOD_DELETE,
    periodIdInputSchema,
    (input): { id: number } => deps.scheduleProfileService.deletePeriod(input.id)
  );
}
