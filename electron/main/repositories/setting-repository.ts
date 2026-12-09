import type Database from 'better-sqlite3';

export const SETTING_KEYS = {
  MASTER_VOLUME: 'master_volume'
} as const;

export class SettingRepository {
  constructor(private readonly db: Database.Database) {}

  get(key: string): string | null {
    const row = this.db
      .prepare('SELECT value FROM mst_setting WHERE key = ?')
      .get(key) as { value: string } | undefined;

    return row?.value ?? null;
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
