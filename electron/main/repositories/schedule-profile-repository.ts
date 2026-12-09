import type Database from 'better-sqlite3';
import { OperationalError } from '../ipc/ipc-handler';

export interface SchedulePeriodRow {
  id: number;
  profileId: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string | null;
}

export interface ScheduleProfileRow {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
  periodCount: number;
  scheduleCount: number;
  inUse: boolean;
  periods: SchedulePeriodRow[];
  createdAt: string;
  updatedAt: string | null;
}

export interface ActiveProfileResolutionRow {
  profileId: number;
  profileName: string;
  profileDescription: string | null;
  periodId: number;
  startDate: string;
  endDate: string;
}

interface RawProfileRow {
  id: number;
  name: string;
  description: string | null;
  is_active: number;
  created_at: string;
  updated_at: string | null;
  period_count: number;
  schedule_count: number;
}

interface RawPeriodRow {
  id: number;
  profile_id: number;
  start_date: string;
  end_date: string;
  is_active: number;
  created_at: string;
  updated_at: string | null;
}

interface OverlappingPeriodRow {
  id: number;
  profile_id: number;
  profile_name: string;
  start_date: string;
  end_date: string;
}

function mapPeriodRow(row: RawPeriodRow): SchedulePeriodRow {
  return {
    id: row.id,
    profileId: row.profile_id,
    startDate: row.start_date,
    endDate: row.end_date,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export class ScheduleProfileRepository {
  constructor(private db: Database.Database) {}

  updateConnection(nextDb: Database.Database): void {
    this.db = nextDb;
  }

  findAllProfilesWithPeriods(): ScheduleProfileRow[] {
    const profileRows = this.db
      .prepare(
        `SELECT
           p.*,
           (SELECT COUNT(*) FROM mst_schedule_period sp WHERE sp.profile_id = p.id) AS period_count,
           (SELECT COUNT(*) FROM dat_schedule s WHERE s.profile_id = p.id) AS schedule_count
         FROM mst_schedule_profile p
         ORDER BY p.is_active DESC, p.created_at DESC, p.id DESC`
      )
      .all() as RawProfileRow[];

    const periodRows = this.db
      .prepare(
        `SELECT *
         FROM mst_schedule_period
         ORDER BY start_date ASC, end_date ASC, id ASC`
      )
      .all() as RawPeriodRow[];

    const periodsByProfile = new Map<number, SchedulePeriodRow[]>();
    for (const rawPeriod of periodRows) {
      const mapped = mapPeriodRow(rawPeriod);
      const list = periodsByProfile.get(mapped.profileId);
      if (list) {
        list.push(mapped);
      } else {
        periodsByProfile.set(mapped.profileId, [mapped]);
      }
    }

    return profileRows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      isActive: row.is_active === 1,
      periodCount: row.period_count,
      scheduleCount: row.schedule_count,
      inUse: row.period_count > 0 || row.schedule_count > 0,
      periods: periodsByProfile.get(row.id) ?? [],
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }));
  }

  findProfileById(id: number): ScheduleProfileRow | null {
    const row = this.db
      .prepare(
        `SELECT
           p.*,
           (SELECT COUNT(*) FROM mst_schedule_period sp WHERE sp.profile_id = p.id) AS period_count,
           (SELECT COUNT(*) FROM dat_schedule s WHERE s.profile_id = p.id) AS schedule_count
         FROM mst_schedule_profile p
         WHERE p.id = ?`
      )
      .get(id) as RawProfileRow | undefined;

    if (!row) {
      return null;
    }

    const periodRows = this.db
      .prepare(
        `SELECT *
         FROM mst_schedule_period
         WHERE profile_id = ?
         ORDER BY start_date ASC, end_date ASC, id ASC`
      )
      .all(id) as RawPeriodRow[];

    return {
      id: row.id,
      name: row.name,
      description: row.description,
      isActive: row.is_active === 1,
      periodCount: row.period_count,
      scheduleCount: row.schedule_count,
      inUse: row.period_count > 0 || row.schedule_count > 0,
      periods: periodRows.map(mapPeriodRow),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  createProfile(input: {
    name: string;
    description: string | null;
    isActive: boolean;
    createdAt: string;
  }): ScheduleProfileRow {
    const result = this.db
      .prepare(
        `INSERT INTO mst_schedule_profile (name, description, is_active, created_at)
         VALUES (?, ?, ?, ?)`
      )
      .run(input.name, input.description, input.isActive ? 1 : 0, input.createdAt);

    const id = Number(result.lastInsertRowid);
    const created = this.findProfileById(id);
    if (!created) {
      throw new Error(`Failed to reload newly created schedule profile ${id}.`);
    }

    return created;
  }

  updateProfile(input: {
    id: number;
    name: string;
    description: string | null;
    updatedAt: string;
  }): ScheduleProfileRow | null {
    const result = this.db
      .prepare(
        `UPDATE mst_schedule_profile
         SET name = ?, description = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(input.name, input.description, input.updatedAt, input.id);

    if (result.changes === 0) {
      return null;
    }

    return this.findProfileById(input.id);
  }

  setProfileActiveTx(id: number, isActive: boolean, updatedAt: string): ScheduleProfileRow {
    const runTx = this.db.transaction(() => {
      const profile = this.findProfileById(id);
      if (!profile) {
        throw new OperationalError('Profil jadwal tidak ditemukan.');
      }

      if (isActive && !profile.isActive) {
        const activePeriodsOfProfile = profile.periods.filter((period) => period.isActive);
        for (const period of activePeriodsOfProfile) {
          const conflict = this.findOverlappingActivePeriod({
            excludeProfileId: id,
            startDate: period.startDate,
            endDate: period.endDate
          });

          if (conflict) {
            throw new OperationalError(
              `Profil tidak dapat diaktifkan karena periode ${period.startDate} s/d ${period.endDate} bertabrakan dengan profil "${conflict.profile_name}" (${conflict.start_date} s/d ${conflict.end_date}).`
            );
          }
        }
      }

      this.db
        .prepare('UPDATE mst_schedule_profile SET is_active = ?, updated_at = ? WHERE id = ?')
        .run(isActive ? 1 : 0, updatedAt, id);
    });

    runTx();
    const updated = this.findProfileById(id);
    if (!updated) {
      throw new Error(`Failed to reload schedule profile ${id}.`);
    }
    return updated;
  }

  deleteProfileById(id: number): boolean {
    const result = this.db.prepare('DELETE FROM mst_schedule_profile WHERE id = ?').run(id);
    return result.changes > 0;
  }

  findPeriodById(id: number): SchedulePeriodRow | null {
    const row = this.db
      .prepare('SELECT * FROM mst_schedule_period WHERE id = ?')
      .get(id) as RawPeriodRow | undefined;

    return row ? mapPeriodRow(row) : null;
  }

  createPeriodTx(input: {
    profileId: number;
    startDate: string;
    endDate: string;
    isActive: boolean;
    createdAt: string;
  }): SchedulePeriodRow {
    const runTx = this.db.transaction(() => {
      const profile = this.findProfileById(input.profileId);
      if (!profile) {
        throw new OperationalError('Profil jadwal tidak ditemukan.');
      }

      if (input.isActive && profile.isActive) {
        this.assertNoActiveOverlap({
          startDate: input.startDate,
          endDate: input.endDate
        });
      }

      const result = this.db
        .prepare(
          `INSERT INTO mst_schedule_period (
             profile_id,
             start_date,
             end_date,
             is_active,
             created_at
           ) VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          input.profileId,
          input.startDate,
          input.endDate,
          input.isActive ? 1 : 0,
          input.createdAt
        );

      return Number(result.lastInsertRowid);
    });

    const periodId = runTx();
    const created = this.findPeriodById(periodId);
    if (!created) {
      throw new Error(`Failed to reload newly created schedule period ${periodId}.`);
    }

    return created;
  }

  updatePeriodTx(input: {
    id: number;
    startDate: string;
    endDate: string;
    isActive: boolean;
    updatedAt: string;
  }): SchedulePeriodRow {
    const runTx = this.db.transaction(() => {
      const existing = this.findPeriodById(input.id);
      if (!existing) {
        throw new OperationalError('Periode jadwal tidak ditemukan.');
      }

      const profile = this.findProfileById(existing.profileId);
      if (!profile) {
        throw new OperationalError('Profil jadwal tidak ditemukan.');
      }

      if (input.isActive && profile.isActive) {
        this.assertNoActiveOverlap({
          excludePeriodId: input.id,
          startDate: input.startDate,
          endDate: input.endDate
        });
      }

      this.db
        .prepare(
          `UPDATE mst_schedule_period
           SET start_date = ?, end_date = ?, is_active = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          input.startDate,
          input.endDate,
          input.isActive ? 1 : 0,
          input.updatedAt,
          input.id
        );
    });

    runTx();
    const updated = this.findPeriodById(input.id);
    if (!updated) {
      throw new Error(`Failed to reload schedule period ${input.id}.`);
    }

    return updated;
  }

  deletePeriodById(id: number): boolean {
    const result = this.db.prepare('DELETE FROM mst_schedule_period WHERE id = ?').run(id);
    return result.changes > 0;
  }

  resolveActiveProfileForDate(localDate: string): ActiveProfileResolutionRow | null {
    const row = this.db
      .prepare(
        `SELECT
           prof.id AS profile_id,
           prof.name AS profile_name,
           prof.description AS profile_description,
           per.id AS period_id,
           per.start_date,
           per.end_date
         FROM mst_schedule_period per
         INNER JOIN mst_schedule_profile prof ON prof.id = per.profile_id
         WHERE per.is_active = 1
           AND prof.is_active = 1
           AND per.start_date <= ?
           AND per.end_date >= ?
         ORDER BY per.id ASC
         LIMIT 1`
      )
      .get(localDate, localDate) as
      | {
          profile_id: number;
          profile_name: string;
          profile_description: string | null;
          period_id: number;
          start_date: string;
          end_date: string;
        }
      | undefined;

    if (!row) {
      return null;
    }

    return {
      profileId: row.profile_id,
      profileName: row.profile_name,
      profileDescription: row.profile_description,
      periodId: row.period_id,
      startDate: row.start_date,
      endDate: row.end_date
    };
  }

  private assertNoActiveOverlap(options: {
    excludePeriodId?: number;
    startDate: string;
    endDate: string;
  }): void {
    const conflict = this.findOverlappingActivePeriod(options);
    if (conflict) {
      throw new OperationalError(
        `Periode tanggal bertabrakan dengan profil aktif "${conflict.profile_name}" (${conflict.start_date} s/d ${conflict.end_date}).`
      );
    }
  }

  private findOverlappingActivePeriod(options: {
    excludePeriodId?: number;
    excludeProfileId?: number;
    startDate: string;
    endDate: string;
  }): OverlappingPeriodRow | null {
    const row = this.db
      .prepare(
        `SELECT
           per.id,
           per.profile_id,
           prof.name AS profile_name,
           per.start_date,
           per.end_date
         FROM mst_schedule_period per
         INNER JOIN mst_schedule_profile prof ON prof.id = per.profile_id
         WHERE per.is_active = 1
           AND prof.is_active = 1
           AND (? IS NULL OR per.id != ?)
           AND (? IS NULL OR per.profile_id != ?)
           AND per.start_date <= ?
           AND per.end_date >= ?
         LIMIT 1`
      )
      .get(
        options.excludePeriodId ?? null,
        options.excludePeriodId ?? null,
        options.excludeProfileId ?? null,
        options.excludeProfileId ?? null,
        options.endDate,
        options.startDate
      ) as OverlappingPeriodRow | undefined;

    return row ?? null;
  }
}
