import { IPC_CHANNELS } from '@shared/constants/ipc';
import type { AudioPlaybackState, ScheduleItem } from '@shared/contracts/ipc';
import {
  scheduleActionAddInputSchema,
  scheduleActionRemoveInputSchema,
  scheduleActionReorderInputSchema,
  scheduleActionUpdateInputSchema,
  scheduleCreateInputSchema,
  scheduleIdInputSchema,
  scheduleListInputSchema,
  scheduleSetActiveInputSchema,
  scheduleUpdateInputSchema
} from '@shared/schemas/ipc';
import type { ScheduleService } from '../services/schedule/schedule-service';
import { registerValidatedHandler } from './ipc-handler';

export interface ScheduleIpcDependencies {
  scheduleService: ScheduleService;
}

export function registerScheduleHandlers(deps: ScheduleIpcDependencies): void {
  registerValidatedHandler(
    IPC_CHANNELS.SCHEDULE_LIST,
    scheduleListInputSchema,
    (input): ScheduleItem[] =>
      deps.scheduleService.listSchedules(
        input?.profileId !== undefined ? { profileId: input.profileId } : undefined
      )
  );

  registerValidatedHandler(
    IPC_CHANNELS.SCHEDULE_CREATE,
    scheduleCreateInputSchema,
    (input): ScheduleItem =>
      deps.scheduleService.createSchedule({
        profileId: input.profileId,
        name: input.name,
        time: input.time,
        description: input.description,
        weekdays: input.weekdays
      })
  );

  registerValidatedHandler(
    IPC_CHANNELS.SCHEDULE_UPDATE,
    scheduleUpdateInputSchema,
    (input): ScheduleItem =>
      deps.scheduleService.updateSchedule({
        id: input.id,
        profileId: input.profileId,
        name: input.name,
        time: input.time,
        description: input.description,
        weekdays: input.weekdays
      })
  );

  registerValidatedHandler(
    IPC_CHANNELS.SCHEDULE_SET_ACTIVE,
    scheduleSetActiveInputSchema,
    (input): ScheduleItem => deps.scheduleService.setScheduleActive(input.id, input.isActive)
  );

  registerValidatedHandler(
    IPC_CHANNELS.SCHEDULE_DELETE,
    scheduleIdInputSchema,
    (input): { id: number } => deps.scheduleService.deleteSchedule(input.id)
  );

  registerValidatedHandler(
    IPC_CHANNELS.SCHEDULE_ACTION_ADD,
    scheduleActionAddInputSchema,
    (input): ScheduleItem => deps.scheduleService.addAction(input.scheduleId, input.action)
  );

  registerValidatedHandler(
    IPC_CHANNELS.SCHEDULE_ACTION_UPDATE,
    scheduleActionUpdateInputSchema,
    (input): ScheduleItem =>
      deps.scheduleService.updateAction(input.scheduleId, input.actionId, input.action)
  );

  registerValidatedHandler(
    IPC_CHANNELS.SCHEDULE_ACTION_REMOVE,
    scheduleActionRemoveInputSchema,
    (input): ScheduleItem => deps.scheduleService.removeAction(input.scheduleId, input.actionId)
  );

  registerValidatedHandler(
    IPC_CHANNELS.SCHEDULE_ACTION_REORDER,
    scheduleActionReorderInputSchema,
    (input): ScheduleItem =>
      deps.scheduleService.reorderActions(input.scheduleId, input.orderedActionIds)
  );

  registerValidatedHandler(
    IPC_CHANNELS.SCHEDULE_PREVIEW_ACTIONS,
    scheduleIdInputSchema,
    (input): Promise<AudioPlaybackState> => deps.scheduleService.previewScheduleActions(input.id)
  );
}
