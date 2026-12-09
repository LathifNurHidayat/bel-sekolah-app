import type Database from 'better-sqlite3';
import type {
  ExecutionHistoryItem,
  PlaybackLogItem,
  PlaybackLogStatus,
  ScheduleActionType,
  ScheduleExecutionStatus
} from '@shared/contracts/ipc';

interface RawExecutionRow {
  id: number;
  schedule_id: number;
  schedule_name: string;
  profile_name: string;
  schedule_time: string;
  scheduled_at: string;
  started_at: string;
  finished_at: string | null;
  status: ScheduleExecutionStatus;
  error_message: string | null;
}

interface RawPlaybackLogRow {
  id: number;
  execution_id: number;
  action_id: number;
  action_type: ScheduleActionType;
  started_at: string;
  finished_at: string | null;
  status: PlaybackLogStatus;
  error_message: string | null;
}

function isUniqueConstraintError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const withCode = error as Error & { code?: string };
  return (
    withCode.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
    withCode.code === 'SQLITE_CONSTRAINT_PRIMARYKEY' ||
    error.message.includes('UNIQUE constraint failed')
  );
}

export class SchedulerExecutionRepository {
  constructor(private db: Database.Database) {}

  updateConnection(nextDb: Database.Database): void {
    this.db = nextDb;
  }

  recoverInterruptedExecutions(finishedAt: string): number {
    const runTx = this.db.transaction(() => {
      const runningExecutions = this.db
        .prepare("SELECT id FROM dat_schedule_execution WHERE status = 'RUNNING'")
        .all() as Array<{ id: number }>;

      if (runningExecutions.length === 0) {
        return 0;
      }

      const failRunningLogs = this.db.prepare(
        `UPDATE dat_playback_log
         SET status = 'FAILED', finished_at = ?, error_message = COALESCE(error_message, ?)
         WHERE execution_id = ? AND status = 'RUNNING'`
      );
      const countSucceededLogs = this.db.prepare(
        "SELECT COUNT(*) AS count FROM dat_playback_log WHERE execution_id = ? AND status = 'SUCCESS'"
      );
      const updateExecution = this.db.prepare(
        `UPDATE dat_schedule_execution
         SET status = ?, finished_at = ?, error_message = COALESCE(error_message, ?)
         WHERE id = ?`
      );

      for (const row of runningExecutions) {
        failRunningLogs.run(
          finishedAt,
          'Aksi terhenti karena aplikasi ditutup sebelum selesai.',
          row.id
        );

        const successRow = countSucceededLogs.get(row.id) as { count: number };
        const finalStatus: ScheduleExecutionStatus =
          successRow.count > 0 ? 'PARTIAL_FAILED' : 'FAILED';

        updateExecution.run(
          finalStatus,
          finishedAt,
          'Eksekusi jadwal terputus saat aplikasi restart atau berhenti mendadak.',
          row.id
        );
      }

      return runningExecutions.length;
    });

    return runTx();
  }

  tryAcquireExecutionSlot(input: {
    scheduleId: number;
    scheduledAt: string;
    startedAt: string;
    createdAt: string;
  }): number | null {
    try {
      const result = this.db
        .prepare(
          `INSERT INTO dat_schedule_execution (
             schedule_id,
             scheduled_at,
             started_at,
             status,
             created_at
           ) VALUES (?, ?, ?, 'RUNNING', ?)`
        )
        .run(input.scheduleId, input.scheduledAt, input.startedAt, input.createdAt);

      return Number(result.lastInsertRowid);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return null;
      }
      throw error;
    }
  }

  finishExecution(input: {
    executionId: number;
    finishedAt: string;
    status: ScheduleExecutionStatus;
    errorMessage: string | null;
  }): void {
    this.db
      .prepare(
        `UPDATE dat_schedule_execution
         SET finished_at = ?, status = ?, error_message = ?
         WHERE id = ?`
      )
      .run(input.finishedAt, input.status, input.errorMessage, input.executionId);
  }

  createPlaybackLog(input: {
    executionId: number;
    actionId: number;
    actionType: ScheduleActionType;
    startedAt: string;
  }): number {
    const result = this.db
      .prepare(
        `INSERT INTO dat_playback_log (
           execution_id,
           action_id,
           action_type,
           started_at,
           status
         ) VALUES (?, ?, ?, ?, 'RUNNING')`
      )
      .run(input.executionId, input.actionId, input.actionType, input.startedAt);

    return Number(result.lastInsertRowid);
  }

  finishPlaybackLog(input: {
    logId: number;
    finishedAt: string;
    status: PlaybackLogStatus;
    errorMessage: string | null;
  }): void {
    this.db
      .prepare(
        `UPDATE dat_playback_log
         SET finished_at = ?, status = ?, error_message = ?
         WHERE id = ?`
      )
      .run(input.finishedAt, input.status, input.errorMessage, input.logId);
  }

  listRecentExecutions(limit = 50): ExecutionHistoryItem[] {
    const executionRows = this.db
      .prepare(
        `SELECT
           ex.id,
           ex.schedule_id,
           s.name AS schedule_name,
           p.name AS profile_name,
           s.time AS schedule_time,
           ex.scheduled_at,
           ex.started_at,
           ex.finished_at,
           ex.status,
           ex.error_message
         FROM dat_schedule_execution ex
         INNER JOIN dat_schedule s ON s.id = ex.schedule_id
         INNER JOIN mst_schedule_profile p ON p.id = s.profile_id
         ORDER BY ex.started_at DESC, ex.id DESC
         LIMIT ?`
      )
      .all(limit) as RawExecutionRow[];

    if (executionRows.length === 0) {
      return [];
    }

    const ids = executionRows.map((row) => row.id);
    const placeholders = ids.map(() => '?').join(', ');
    const logRows = this.db
      .prepare(
        `SELECT *
         FROM dat_playback_log
         WHERE execution_id IN (${placeholders})
         ORDER BY execution_id ASC, id ASC`
      )
      .all(...ids) as RawPlaybackLogRow[];

    const logsByExecution = new Map<number, PlaybackLogItem[]>();
    for (const rawLog of logRows) {
      const item: PlaybackLogItem = {
        id: rawLog.id,
        executionId: rawLog.execution_id,
        actionId: rawLog.action_id,
        actionType: rawLog.action_type,
        startedAt: rawLog.started_at,
        finishedAt: rawLog.finished_at,
        status: rawLog.status,
        errorMessage: rawLog.error_message
      };
      const existing = logsByExecution.get(item.executionId);
      if (existing) {
        existing.push(item);
      } else {
        logsByExecution.set(item.executionId, [item]);
      }
    }

    return executionRows.map((row) => ({
      executionId: row.id,
      scheduleId: row.schedule_id,
      scheduleName: row.schedule_name,
      profileName: row.profile_name,
      time: row.schedule_time,
      scheduledAt: row.scheduled_at,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      status: row.status,
      errorMessage: row.error_message,
      logs: logsByExecution.get(row.id) ?? []
    }));
  }
}
