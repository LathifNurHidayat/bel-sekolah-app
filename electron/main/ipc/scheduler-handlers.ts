import { IPC_CHANNELS } from '@shared/constants/ipc';
import type { ExecutionHistoryItem, SchedulerState } from '@shared/contracts/ipc';
import { emptyInputSchema, schedulerExecutionsListInputSchema } from '@shared/schemas/ipc';
import type { SchedulerService } from '../services/scheduler/scheduler-service';
import { registerValidatedHandler } from './ipc-handler';

export interface SchedulerIpcDependencies {
  schedulerService: SchedulerService;
}

export function registerSchedulerHandlers(deps: SchedulerIpcDependencies): void {
  registerValidatedHandler(IPC_CHANNELS.SCHEDULER_GET_STATE, emptyInputSchema, (): SchedulerState =>
    deps.schedulerService.getState()
  );

  registerValidatedHandler(IPC_CHANNELS.SCHEDULER_START, emptyInputSchema, (): SchedulerState =>
    deps.schedulerService.start()
  );

  registerValidatedHandler(
    IPC_CHANNELS.SCHEDULER_STOP,
    emptyInputSchema,
    (): Promise<SchedulerState> => deps.schedulerService.stop()
  );

  registerValidatedHandler(
    IPC_CHANNELS.SCHEDULER_RECALCULATE,
    emptyInputSchema,
    (): SchedulerState => deps.schedulerService.recalculate()
  );

  registerValidatedHandler(
    IPC_CHANNELS.SCHEDULER_LIST_EXECUTIONS,
    schedulerExecutionsListInputSchema,
    (input): ExecutionHistoryItem[] => deps.schedulerService.listRecentExecutions(input?.limit ?? 50)
  );
}
