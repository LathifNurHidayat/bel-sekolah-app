import type Database from 'better-sqlite3';
import type { ScheduleActionType } from '@shared/contracts/ipc';
import { OperationalError } from '../ipc/ipc-handler';

const SEQUENCE_REORDER_OFFSET = 1_000_000;

const WEEKDAY_NAMES_ID: Record<number, string> = {
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: 'Jumat',
  6: 'Sabtu',
  7: 'Minggu'
};

export interface ScheduleActionRow {
  id: number;
  scheduleId: number;
  sequence: number;
  actionType: ScheduleActionType;
  audioId: number | null;
  playlistId: number | null;
  announcementId: number | null;
  durationMs: number | null;
  createdAt: string;
  audioName: string | null;
  audioActive: boolean | null;
  audioRelativePath: string | null;
  playlistName: string | null;
  playlistActive: boolean | null;
  announcementName: string | null;
  announcementActive: boolean | null;
  announcementGenerationStatus: string | null;
  announcementAudioId: number | null;
  announcementAudioRelativePath: string | null;
}

export interface ScheduleWithDetailsRow {
  id: number;
  profileId: number;
  profileName: string;
  profileIsActive: boolean;
  name: string;
  time: string;
  description: string | null;
  isActive: boolean;
  hasExecutionHistory: boolean;
  weekdays: number[];
  actions: ScheduleActionRow[];
  createdAt: string;
  updatedAt: string | null;
}

export interface ScheduleConflictRow {
  scheduleId: number;
  name: string;
  time: string;
  weekdays: number[];
}

export type ScheduleActionColumns =
  | { actionType: 'PLAY_AUDIO'; audioId: number }
  | { actionType: 'PLAY_PLAYLIST'; playlistId: number }
  | { actionType: 'PLAY_ANNOUNCEMENT'; announcementId: number }
  | { actionType: 'DELAY'; durationMs: number };

interface RawScheduleRow {
  id: number;
  profile_id: number;
  profile_name: string;
  profile_is_active: number;
  name: string;
  time: string;
  description: string | null;
  is_active: number;
  has_execution_history: number;
  created_at: string;
  updated_at: string | null;
}

interface RawScheduleDayRow {
  schedule_id: number;
  weekday: number;
}

interface RawScheduleActionRow {
  id: number;
  schedule_id: number;
  sequence: number;
  action_type: ScheduleActionType;
  audio_id: number | null;
  playlist_id: number | null;
  announcement_id: number | null;
  duration_ms: number | null;
  created_at: string;
  audio_name: string | null;
  audio_active: number | null;
  audio_relative_path: string | null;
  playlist_name: string | null;
  playlist_active: number | null;
  announcement_name: string | null;
  announcement_active: number | null;
  announcement_generation_status: string | null;
  announcement_audio_id: number | null;
  announcement_audio_relative_path: string | null;
}

function mapActionRow(row: RawScheduleActionRow): ScheduleActionRow {
  return {
    id: row.id,
    scheduleId: row.schedule_id,
    sequence: row.sequence,
    actionType: row.action_type,
    audioId: row.audio_id,
    playlistId: row.playlist_id,
    announcementId: row.announcement_id,
    durationMs: row.duration_ms,
    createdAt: row.created_at,
    audioName: row.audio_name,
    audioActive: row.audio_active === null ? null : row.audio_active === 1,
    audioRelativePath: row.audio_relative_path,
    playlistName: row.playlist_name,
    playlistActive: row.playlist_active === null ? null : row.playlist_active === 1,
    announcementName: row.announcement_name,
    announcementActive: row.announcement_active === null ? null : row.announcement_active === 1,
    announcementGenerationStatus: row.announcement_generation_status,
    announcementAudioId: row.announcement_audio_id,
    announcementAudioRelativePath: row.announcement_audio_relative_path
  };
}

function resolveActionColumnTuple(
  action: ScheduleActionColumns
): [ScheduleActionType, number | null, number | null, number | null, number | null] {
  switch (action.actionType) {
    case 'PLAY_AUDIO':
      return ['PLAY_AUDIO', action.audioId, null, null, null];
    case 'PLAY_PLAYLIST':
      return ['PLAY_PLAYLIST', null, action.playlistId, null, null];
    case 'PLAY_ANNOUNCEMENT':
      return ['PLAY_ANNOUNCEMENT', null, null, action.announcementId, null];
    case 'DELAY':
      return ['DELAY', null, null, null, action.durationMs];
  }
}

export class ScheduleRepository {
  constructor(private db: Database.Database) {}

  updateConnection(nextDb: Database.Database): void {
    this.db = nextDb;
  }

  findAllWithDetails(filter?: { profileId?: number }): ScheduleWithDetailsRow[] {
    const scheduleRows = (
      filter?.profileId !== undefined
        ? this.db
            .prepare(
              `SELECT
                 s.*,
                 p.name AS profile_name,
                 p.is_active AS profile_is_active,
                 EXISTS (
                   SELECT 1 FROM dat_schedule_execution se WHERE se.schedule_id = s.id
                 ) AS has_execution_history
               FROM dat_schedule s
               INNER JOIN mst_schedule_profile p ON p.id = s.profile_id
               WHERE s.profile_id = ?
               ORDER BY s.time ASC, s.id ASC`
            )
            .all(filter.profileId)
        : this.db
            .prepare(
              `SELECT
                 s.*,
                 p.name AS profile_name,
                 p.is_active AS profile_is_active,
                 EXISTS (
                   SELECT 1 FROM dat_schedule_execution se WHERE se.schedule_id = s.id
                 ) AS has_execution_history
               FROM dat_schedule s
               INNER JOIN mst_schedule_profile p ON p.id = s.profile_id
               ORDER BY s.time ASC, s.id ASC`
            )
            .all()
    ) as RawScheduleRow[];

    if (scheduleRows.length === 0) {
      return [];
    }

    const dayRows = this.db
      .prepare('SELECT schedule_id, weekday FROM dat_schedule_day ORDER BY schedule_id ASC, weekday ASC')
      .all() as RawScheduleDayRow[];

    const actionRows = this.db
      .prepare(
        `SELECT
           sa.*,
           a.name AS audio_name,
           a.is_active AS audio_active,
           a.relative_path AS audio_relative_path,
           pl.name AS playlist_name,
           pl.is_active AS playlist_active,
           an.name AS announcement_name,
           an.is_active AS announcement_active,
           an.generation_status AS announcement_generation_status,
           an.generated_audio_id AS announcement_audio_id,
           ana.relative_path AS announcement_audio_relative_path
         FROM dat_schedule_action sa
         LEFT JOIN mst_audio a ON a.id = sa.audio_id
         LEFT JOIN mst_playlist pl ON pl.id = sa.playlist_id
         LEFT JOIN dat_announcement an ON an.id = sa.announcement_id
         LEFT JOIN mst_audio ana ON ana.id = an.generated_audio_id
         ORDER BY sa.schedule_id ASC, sa.sequence ASC`
      )
      .all() as RawScheduleActionRow[];

    const daysBySchedule = new Map<number, number[]>();
    for (const dayRow of dayRows) {
      const list = daysBySchedule.get(dayRow.schedule_id);
      if (list) {
        list.push(dayRow.weekday);
      } else {
        daysBySchedule.set(dayRow.schedule_id, [dayRow.weekday]);
      }
    }

    const actionsBySchedule = new Map<number, ScheduleActionRow[]>();
    for (const actionRow of actionRows) {
      const mapped = mapActionRow(actionRow);
      const list = actionsBySchedule.get(mapped.scheduleId);
      if (list) {
        list.push(mapped);
      } else {
        actionsBySchedule.set(mapped.scheduleId, [mapped]);
      }
    }

    return scheduleRows.map((row) => ({
      id: row.id,
      profileId: row.profile_id,
      profileName: row.profile_name,
      profileIsActive: row.profile_is_active === 1,
      name: row.name,
      time: row.time,
      description: row.description,
      isActive: row.is_active === 1,
      hasExecutionHistory: row.has_execution_history === 1,
      weekdays: daysBySchedule.get(row.id) ?? [],
      actions: actionsBySchedule.get(row.id) ?? [],
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }));
  }

  findByIdWithDetails(id: number): ScheduleWithDetailsRow | null {
    const row = this.db
      .prepare(
        `SELECT
           s.*,
           p.name AS profile_name,
           p.is_active AS profile_is_active,
           EXISTS (
             SELECT 1 FROM dat_schedule_execution se WHERE se.schedule_id = s.id
           ) AS has_execution_history
         FROM dat_schedule s
         INNER JOIN mst_schedule_profile p ON p.id = s.profile_id
         WHERE s.id = ?`
      )
      .get(id) as RawScheduleRow | undefined;

    if (!row) {
      return null;
    }

    const dayRows = this.db
      .prepare('SELECT schedule_id, weekday FROM dat_schedule_day WHERE schedule_id = ? ORDER BY weekday ASC')
      .all(id) as RawScheduleDayRow[];

    const actionRows = this.db
      .prepare(
        `SELECT
           sa.*,
           a.name AS audio_name,
           a.is_active AS audio_active,
           a.relative_path AS audio_relative_path,
           pl.name AS playlist_name,
           pl.is_active AS playlist_active,
           an.name AS announcement_name,
           an.is_active AS announcement_active,
           an.generation_status AS announcement_generation_status,
           an.generated_audio_id AS announcement_audio_id,
           ana.relative_path AS announcement_audio_relative_path
         FROM dat_schedule_action sa
         LEFT JOIN mst_audio a ON a.id = sa.audio_id
         LEFT JOIN mst_playlist pl ON pl.id = sa.playlist_id
         LEFT JOIN dat_announcement an ON an.id = sa.announcement_id
         LEFT JOIN mst_audio ana ON ana.id = an.generated_audio_id
         WHERE sa.schedule_id = ?
         ORDER BY sa.sequence ASC`
      )
      .all(id) as RawScheduleActionRow[];

    return {
      id: row.id,
      profileId: row.profile_id,
      profileName: row.profile_name,
      profileIsActive: row.profile_is_active === 1,
      name: row.name,
      time: row.time,
      description: row.description,
      isActive: row.is_active === 1,
      hasExecutionHistory: row.has_execution_history === 1,
      weekdays: dayRows.map((d) => d.weekday),
      actions: actionRows.map(mapActionRow),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  hasValidActivePeriodForProfile(profileId: number, todayLocalDate: string): boolean {
    const row = this.db
      .prepare(
        `SELECT EXISTS (
           SELECT 1
           FROM mst_schedule_period per
           INNER JOIN mst_schedule_profile prof ON prof.id = per.profile_id
           WHERE prof.id = ?
             AND prof.is_active = 1
             AND per.is_active = 1
             AND per.end_date >= ?
         ) AS has_valid`
      )
      .get(profileId, todayLocalDate) as { has_valid: number };

    return row.has_valid === 1;
  }

  findActiveConflicts(input: {
    profileId: number;
    time: string;
    weekdays: number[];
    excludeScheduleId?: number;
  }): ScheduleConflictRow | null {
    if (input.weekdays.length === 0) {
      return null;
    }

    const placeholders = input.weekdays.map(() => '?').join(', ');
    const rows = this.db
      .prepare(
        `SELECT s.id AS schedule_id, s.name, s.time, d.weekday
         FROM dat_schedule s
         INNER JOIN dat_schedule_day d ON d.schedule_id = s.id
         WHERE s.profile_id = ?
           AND s.time = ?
           AND s.is_active = 1
           AND d.weekday IN (${placeholders})
           AND (? IS NULL OR s.id != ?)
         ORDER BY s.id ASC, d.weekday ASC`
      )
      .all(
        input.profileId,
        input.time,
        ...input.weekdays,
        input.excludeScheduleId ?? null,
        input.excludeScheduleId ?? null
      ) as Array<{ schedule_id: number; name: string; time: string; weekday: number }>;

    if (rows.length === 0) {
      return null;
    }

    const firstId = rows[0].schedule_id;
    const firstRows = rows.filter((r) => r.schedule_id === firstId);
    return {
      scheduleId: firstId,
      name: firstRows[0].name,
      time: firstRows[0].time,
      weekdays: firstRows.map((r) => r.weekday)
    };
  }

  createScheduleTx(input: {
    profileId: number;
    name: string;
    time: string;
    description: string | null;
    weekdays: number[];
    createdAt: string;
  }): ScheduleWithDetailsRow {
    const runTx = this.db.transaction(() => {
      const profileExists = this.db
        .prepare('SELECT id FROM mst_schedule_profile WHERE id = ?')
        .get(input.profileId) as { id: number } | undefined;
      if (!profileExists) {
        throw new OperationalError('Profil jadwal tidak ditemukan.');
      }

      const result = this.db
        .prepare(
          `INSERT INTO dat_schedule (profile_id, name, time, description, is_active, created_at)
           VALUES (?, ?, ?, ?, 0, ?)`
        )
        .run(input.profileId, input.name, input.time, input.description, input.createdAt);

      const scheduleId = Number(result.lastInsertRowid);
      const insertDay = this.db.prepare(
        'INSERT INTO dat_schedule_day (schedule_id, weekday) VALUES (?, ?)'
      );
      for (const weekday of input.weekdays) {
        insertDay.run(scheduleId, weekday);
      }

      return scheduleId;
    });

    const scheduleId = runTx();
    const created = this.findByIdWithDetails(scheduleId);
    if (!created) {
      throw new Error(`Failed to reload newly created schedule ${scheduleId}.`);
    }
    return created;
  }

  updateScheduleTx(input: {
    id: number;
    profileId: number;
    name: string;
    time: string;
    description: string | null;
    weekdays: number[];
    todayLocalDate: string;
    updatedAt: string;
  }): ScheduleWithDetailsRow {
    const runTx = this.db.transaction(() => {
      const existing = this.findByIdWithDetails(input.id);
      if (!existing) {
        throw new OperationalError('Jadwal tidak ditemukan.');
      }

      const profileExists = this.db
        .prepare('SELECT id FROM mst_schedule_profile WHERE id = ?')
        .get(input.profileId) as { id: number } | undefined;
      if (!profileExists) {
        throw new OperationalError('Profil jadwal tidak ditemukan.');
      }

      if (existing.isActive) {
        if (input.weekdays.length === 0) {
          throw new OperationalError('Jadwal aktif harus memiliki minimal satu hari berlaku.');
        }

        if (!this.hasValidActivePeriodForProfile(input.profileId, input.todayLocalDate)) {
          throw new OperationalError(
            'Jadwal aktif hanya dapat dipindahkan ke profil yang aktif dan memiliki periode berlaku.'
          );
        }

        this.assertNoActiveScheduleConflict({
          profileId: input.profileId,
          time: input.time,
          weekdays: input.weekdays,
          excludeScheduleId: input.id
        });
      }

      this.db
        .prepare(
          `UPDATE dat_schedule
           SET profile_id = ?, name = ?, time = ?, description = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(input.profileId, input.name, input.time, input.description, input.updatedAt, input.id);

      this.db.prepare('DELETE FROM dat_schedule_day WHERE schedule_id = ?').run(input.id);
      const insertDay = this.db.prepare(
        'INSERT INTO dat_schedule_day (schedule_id, weekday) VALUES (?, ?)'
      );
      for (const weekday of input.weekdays) {
        insertDay.run(input.id, weekday);
      }
    });

    runTx();
    const updated = this.findByIdWithDetails(input.id);
    if (!updated) {
      throw new Error(`Failed to reload schedule ${input.id}.`);
    }
    return updated;
  }

  setScheduleActiveTx(input: {
    id: number;
    isActive: boolean;
    todayLocalDate: string;
    updatedAt: string;
    assertActionsValid?: (schedule: ScheduleWithDetailsRow) => void;
  }): ScheduleWithDetailsRow {
    const runTx = this.db.transaction(() => {
      const existing = this.findByIdWithDetails(input.id);
      if (!existing) {
        throw new OperationalError('Jadwal tidak ditemukan.');
      }

      if (input.isActive) {
        if (existing.weekdays.length === 0) {
          throw new OperationalError('Jadwal tidak dapat diaktifkan karena belum memiliki hari berlaku.');
        }

        if (existing.actions.length === 0) {
          throw new OperationalError('Jadwal tidak dapat diaktifkan karena belum memiliki aksi.');
        }

        if (!this.hasValidActivePeriodForProfile(existing.profileId, input.todayLocalDate)) {
          throw new OperationalError(
            `Jadwal tidak dapat diaktifkan karena profil "${existing.profileName}" tidak aktif atau belum memiliki periode aktif yang masih berlaku.`
          );
        }

        input.assertActionsValid?.(existing);

        this.assertNoActiveScheduleConflict({
          profileId: existing.profileId,
          time: existing.time,
          weekdays: existing.weekdays,
          excludeScheduleId: existing.id
        });
      }

      this.db
        .prepare('UPDATE dat_schedule SET is_active = ?, updated_at = ? WHERE id = ?')
        .run(input.isActive ? 1 : 0, input.updatedAt, input.id);
    });

    runTx();
    const updated = this.findByIdWithDetails(input.id);
    if (!updated) {
      throw new Error(`Failed to reload schedule ${input.id}.`);
    }
    return updated;
  }

  deleteScheduleTx(id: number): { id: number } {
    const runTx = this.db.transaction(() => {
      const existing = this.findByIdWithDetails(id);
      if (!existing) {
        throw new OperationalError('Jadwal tidak ditemukan.');
      }

      if (existing.hasExecutionHistory) {
        throw new OperationalError(
          'Jadwal tidak dapat dihapus karena sudah memiliki riwayat eksekusi. Nonaktifkan jadwal jika tidak digunakan.'
        );
      }

      this.db.prepare('DELETE FROM dat_schedule_action WHERE schedule_id = ?').run(id);
      this.db.prepare('DELETE FROM dat_schedule_day WHERE schedule_id = ?').run(id);
      this.db.prepare('DELETE FROM dat_schedule WHERE id = ?').run(id);
    });

    runTx();
    return { id };
  }

  addActionTx(input: {
    scheduleId: number;
    action: ScheduleActionColumns;
    createdAt: string;
  }): ScheduleWithDetailsRow {
    const [actionType, audioId, playlistId, announcementId, durationMs] =
      resolveActionColumnTuple(input.action);

    const runTx = this.db.transaction(() => {
      const schedule = this.db
        .prepare('SELECT id FROM dat_schedule WHERE id = ?')
        .get(input.scheduleId) as { id: number } | undefined;
      if (!schedule) {
        throw new OperationalError('Jadwal tidak ditemukan.');
      }

      const row = this.db
        .prepare('SELECT COALESCE(MAX(sequence), 0) AS max_seq FROM dat_schedule_action WHERE schedule_id = ?')
        .get(input.scheduleId) as { max_seq: number };

      this.db
        .prepare(
          `INSERT INTO dat_schedule_action (
             schedule_id,
             sequence,
             action_type,
             audio_id,
             playlist_id,
             announcement_id,
             duration_ms,
             created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.scheduleId,
          row.max_seq + 1,
          actionType,
          audioId,
          playlistId,
          announcementId,
          durationMs,
          input.createdAt
        );
    });

    runTx();
    const updated = this.findByIdWithDetails(input.scheduleId);
    if (!updated) {
      throw new Error(`Failed to reload schedule ${input.scheduleId}.`);
    }
    return updated;
  }

  updateActionTx(input: {
    scheduleId: number;
    actionId: number;
    action: ScheduleActionColumns;
    updatedAt: string;
  }): ScheduleWithDetailsRow {
    const [actionType, audioId, playlistId, announcementId, durationMs] =
      resolveActionColumnTuple(input.action);

    const runTx = this.db.transaction(() => {
      const result = this.db
        .prepare(
          `UPDATE dat_schedule_action
           SET
             action_type = ?,
             audio_id = ?,
             playlist_id = ?,
             announcement_id = ?,
             duration_ms = ?
           WHERE id = ? AND schedule_id = ?`
        )
        .run(
          actionType,
          audioId,
          playlistId,
          announcementId,
          durationMs,
          input.actionId,
          input.scheduleId
        );

      if (result.changes === 0) {
        throw new OperationalError('Aksi jadwal tidak ditemukan.');
      }

      this.db
        .prepare('UPDATE dat_schedule SET updated_at = ? WHERE id = ?')
        .run(input.updatedAt, input.scheduleId);
    });

    runTx();
    const updated = this.findByIdWithDetails(input.scheduleId);
    if (!updated) {
      throw new Error(`Failed to reload schedule ${input.scheduleId}.`);
    }
    return updated;
  }

  removeActionAndCompactTx(input: {
    scheduleId: number;
    actionId: number;
    updatedAt: string;
  }): ScheduleWithDetailsRow {
    const runTx = this.db.transaction(() => {
      const schedule = this.findByIdWithDetails(input.scheduleId);
      if (!schedule) {
        throw new OperationalError('Jadwal tidak ditemukan.');
      }

      const targetExists = schedule.actions.some((action) => action.id === input.actionId);
      if (!targetExists) {
        throw new OperationalError('Aksi jadwal tidak ditemukan.');
      }

      if (schedule.isActive && schedule.actions.length <= 1) {
        throw new OperationalError(
          'Tidak dapat menghapus aksi terakhir pada jadwal yang sedang aktif. Nonaktifkan jadwal terlebih dahulu.'
        );
      }

      this.db
        .prepare('DELETE FROM dat_schedule_action WHERE id = ? AND schedule_id = ?')
        .run(input.actionId, input.scheduleId);

      const remaining = this.db
        .prepare('SELECT id FROM dat_schedule_action WHERE schedule_id = ? ORDER BY sequence ASC')
        .all(input.scheduleId) as Array<{ id: number }>;

      this.resequenceActionsInTx(
        input.scheduleId,
        remaining.map((item) => item.id)
      );

      this.db
        .prepare('UPDATE dat_schedule SET updated_at = ? WHERE id = ?')
        .run(input.updatedAt, input.scheduleId);
    });

    runTx();
    const updated = this.findByIdWithDetails(input.scheduleId);
    if (!updated) {
      throw new Error(`Failed to reload schedule ${input.scheduleId}.`);
    }
    return updated;
  }

  reorderActionsTx(input: {
    scheduleId: number;
    orderedActionIds: number[];
    updatedAt: string;
  }): ScheduleWithDetailsRow {
    const runTx = this.db.transaction(() => {
      const existing = this.db
        .prepare('SELECT id FROM dat_schedule_action WHERE schedule_id = ? ORDER BY sequence ASC')
        .all(input.scheduleId) as Array<{ id: number }>;

      if (existing.length === 0) {
        throw new OperationalError('Jadwal belum memiliki aksi untuk diurutkan.');
      }

      const existingIds = new Set(existing.map((row) => row.id));
      const requestedIds = new Set(input.orderedActionIds);
      if (
        existingIds.size !== requestedIds.size ||
        input.orderedActionIds.length !== existing.length ||
        input.orderedActionIds.some((id) => !existingIds.has(id))
      ) {
        throw new OperationalError('Daftar urutan aksi tidak cocok dengan isi jadwal.');
      }

      this.resequenceActionsInTx(input.scheduleId, input.orderedActionIds);

      this.db
        .prepare('UPDATE dat_schedule SET updated_at = ? WHERE id = ?')
        .run(input.updatedAt, input.scheduleId);
    });

    runTx();
    const updated = this.findByIdWithDetails(input.scheduleId);
    if (!updated) {
      throw new Error(`Failed to reload schedule ${input.scheduleId}.`);
    }
    return updated;
  }

  private assertNoActiveScheduleConflict(input: {
    profileId: number;
    time: string;
    weekdays: number[];
    excludeScheduleId?: number;
  }): void {
    const conflict = this.findActiveConflicts(input);
    if (conflict) {
      const weekdayNames = conflict.weekdays
        .map((day) => WEEKDAY_NAMES_ID[day] ?? `Hari ${day}`)
        .join(', ');
      throw new OperationalError(
        `Konflik jadwal: "${conflict.name}" sudah aktif pada profil ini pukul ${conflict.time} (${weekdayNames}).`
      );
    }
  }

  private resequenceActionsInTx(scheduleId: number, orderedIds: number[]): void {
    if (orderedIds.length === 0) {
      return;
    }

    // Offset sequences first to avoid transient UNIQUE (schedule_id, sequence) collisions.
    this.db
      .prepare('UPDATE dat_schedule_action SET sequence = sequence + ? WHERE schedule_id = ?')
      .run(SEQUENCE_REORDER_OFFSET, scheduleId);

    const updateSeq = this.db.prepare(
      'UPDATE dat_schedule_action SET sequence = ? WHERE id = ? AND schedule_id = ?'
    );
    orderedIds.forEach((actionId, index) => {
      updateSeq.run(index + 1, actionId, scheduleId);
    });
  }
}
