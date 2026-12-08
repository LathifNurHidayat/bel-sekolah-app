import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DatabaseService } from '../../electron/main/services/database/database-service';
import { runMigrations } from '../../electron/main/services/database/migration-runner';

const tempDirs: string[] = [];
const repoMigrationsDir = join(process.cwd(), 'migrations');

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('DatabaseService & Migration Runner', () => {
  it('enables foreign keys, WAL mode, busy_timeout, and applies 001_initial_schema.sql', () => {
    const dir = createTempDir('bel-sekolah-db-');
    const dbFile = join(dir, 'school-bell.sqlite');

    const service = new DatabaseService({
      databaseFile: dbFile,
      migrationsDir: repoMigrationsDir
    });
    service.initialize();

    expect(service.isReady()).toBe(true);
    expect(service.getSchemaVersion()).toBe(1);

    const db = service.getConnection();
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(db.pragma('busy_timeout', { simple: true })).toBe(5000);

    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as Array<{ name: string }>;
    const tableNames = tables.map((row) => row.name);

    expect(tableNames).toContain('dat_schema_migrations');
    expect(tableNames).toContain('mst_schedule_profile');
    expect(tableNames).toContain('mst_schedule_period');
    expect(tableNames).toContain('dat_schedule');
    expect(tableNames).toContain('dat_schedule_day');
    expect(tableNames).toContain('mst_audio');
    expect(tableNames).toContain('mst_playlist');
    expect(tableNames).toContain('dat_playlist_item');
    expect(tableNames).toContain('dat_announcement');
    expect(tableNames).toContain('dat_schedule_action');
    expect(tableNames).toContain('dat_schedule_execution');
    expect(tableNames).toContain('dat_playback_log');
    expect(tableNames).toContain('mst_setting');

    // Re-running migrations should be idempotent
    const secondRun = runMigrations(db, repoMigrationsDir);
    expect(secondRun).toEqual({ currentVersion: 1, appliedVersions: [] });

    service.close();
    expect(service.isReady()).toBe(false);
  });

  it('enforces foreign keys (ON DELETE RESTRICT), CHECK constraints, and execution idempotency', () => {
    const dir = createTempDir('bel-sekolah-constraints-');
    const dbFile = join(dir, 'school-bell.sqlite');
    const service = new DatabaseService({
      databaseFile: dbFile,
      migrationsDir: repoMigrationsDir
    });
    service.initialize();

    const db = service.getConnection();
    const now = '2026-12-09T00:00:00+07:00';

    const profileId = db
      .prepare('INSERT INTO mst_schedule_profile (name, created_at) VALUES (?, ?)')
      .run('Normal', now).lastInsertRowid;

    // Invalid period (end_date < start_date) must fail CHECK constraint
    expect(() =>
      db
        .prepare(
          'INSERT INTO mst_schedule_period (profile_id, start_date, end_date, created_at) VALUES (?, ?, ?, ?)'
        )
        .run(profileId, '2026-12-10', '2026-12-01', now)
    ).toThrow();

    const scheduleId = db
      .prepare('INSERT INTO dat_schedule (profile_id, name, time, created_at) VALUES (?, ?, ?, ?)')
      .run(profileId, 'Bel Masuk', '07:00', now).lastInsertRowid;

    const audioId = db
      .prepare(
        `INSERT INTO mst_audio
         (name, file_name, relative_path, source_type, mime_type, file_size, duration_ms, checksum, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run('Bel 1', 'bel-1.mp3', 'audio/imported/bel-1.mp3', 'IMPORTED', 'audio/mpeg', 1024, 3000, 'abc', now)
      .lastInsertRowid;

    // Invalid action_type/column pairing must fail CHECK constraint
    expect(() =>
      db
        .prepare(
          'INSERT INTO dat_schedule_action (schedule_id, sequence, action_type, duration_ms, created_at) VALUES (?, ?, ?, ?, ?)'
        )
        .run(scheduleId, 1, 'PLAY_AUDIO', 1000, now)
    ).toThrow();

    // Valid PLAY_AUDIO action succeeds
    db.prepare(
      'INSERT INTO dat_schedule_action (schedule_id, sequence, action_type, audio_id, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(scheduleId, 1, 'PLAY_AUDIO', audioId, now);

    // Deleting referenced audio must be blocked by ON DELETE RESTRICT
    expect(() => db.prepare('DELETE FROM mst_audio WHERE id = ?').run(audioId)).toThrow();

    // Idempotency key (schedule_id, scheduled_at) rejects duplicate execution record
    db.prepare(
      'INSERT INTO dat_schedule_execution (schedule_id, scheduled_at, started_at, status, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(scheduleId, '2026-12-09T07:00:00+07:00', now, 'RUNNING', now);

    expect(() =>
      db
        .prepare(
          'INSERT INTO dat_schedule_execution (schedule_id, scheduled_at, started_at, status, created_at) VALUES (?, ?, ?, ?, ?)'
        )
        .run(scheduleId, '2026-12-09T07:00:00+07:00', now, 'RUNNING', now)
    ).toThrow();

    service.close();
  });

  it('rejects checksum modification on already-applied migrations and rolls back failed migrations', () => {
    const dir = createTempDir('bel-sekolah-mig-fail-');
    const migrationsDir = join(dir, 'migrations');
    cpSync(repoMigrationsDir, migrationsDir, { recursive: true });

    const dbFile = join(dir, 'school-bell.sqlite');
    const service = new DatabaseService({ databaseFile: dbFile, migrationsDir });
    service.initialize();
    service.close();

    // Tamper with 001_initial_schema.sql after it was applied
    writeFileSync(join(migrationsDir, '001_initial_schema.sql'), '-- modified', 'utf8');
    const tamperedService = new DatabaseService({ databaseFile: dbFile, migrationsDir });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => tamperedService.initialize()).toThrow(/checksum mismatch/i);
    consoleErrorSpy.mockRestore();

    // Test rollback on failing 002 migration
    const cleanDir = createTempDir('bel-sekolah-mig-rollback-');
    const cleanMigrationsDir = join(cleanDir, 'migrations');
    cpSync(repoMigrationsDir, cleanMigrationsDir, { recursive: true });
    writeFileSync(
      join(cleanMigrationsDir, '002_broken.sql'),
      'CREATE TABLE temp_partial (id INTEGER PRIMARY KEY);\nINVALID SQL SYNTAX HERE;',
      'utf8'
    );

    const rollbackDbFile = join(cleanDir, 'school-bell.sqlite');
    const rollbackService = new DatabaseService({
      databaseFile: rollbackDbFile,
      migrationsDir: cleanMigrationsDir
    });
    const rollbackErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => rollbackService.initialize()).toThrow();
    rollbackErrorSpy.mockRestore();

    // Only 001 should remain applied, temp_partial must have been rolled back
    const verifyService = new DatabaseService({
      databaseFile: rollbackDbFile,
      migrationsDir: repoMigrationsDir
    });
    verifyService.initialize();
    expect(verifyService.getSchemaVersion()).toBe(1);
    const partialTable = verifyService
      .getConnection()
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'temp_partial'")
      .get();
    expect(partialTable).toBeUndefined();
    verifyService.close();
  });
});
