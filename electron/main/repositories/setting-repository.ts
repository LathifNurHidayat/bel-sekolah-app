import type Database from 'better-sqlite3';

export const SETTING_KEYS = {
  MASTER_VOLUME: 'master_volume',
  TIMEZONE: 'timezone',
  START_MINIMIZED: 'start_minimized',
  MINIMIZE_TO_TRAY: 'minimize_to_tray',
  AUTOSTART: 'autostart'
} as const;

export class SettingRepository {
  constructor(private db: Database.Database) {}

  updateConnection(nextDb: Database.Database): void {
    this.db = nextDb;
  }

  get(key: string): string | null {
    const row = this.db
      .prepare('SELECT value FROM mst_setting WHERE key = ?')
      .get(key) as { value: string } | undefined;

    return row?.value ?? null;
  }

  getAll(): Record<string, string> {
    const rows = this.db.prepare('SELECT key, value FROM mst_setting').all() as Array<{
      key: string;
      value: string;
    }>;

    const record: Record<string, string> = {};
    for (const row of rows) {
      record[row.key] = row.value;
    }
    return record;
  }

  set(key: string, value: string, updatedAt = new Date().toISOString()): void {
    this.db
      .prepare(
        `INSERT INTO mst_setting (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value,
           updated_at = excluded.updated_at`
      )
      .run(key, value, updatedAt);
  }
}
