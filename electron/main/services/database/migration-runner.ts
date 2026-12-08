import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type Database from 'better-sqlite3';
import { appLogger } from '../logging/logger';

const MIGRATION_FILENAME_PATTERN = /^(\d+)_([a-zA-Z0-9_-]+)\.sql$/;

interface MigrationFile {
  version: number;
  name: string;
  filePath: string;
  sql: string;
  checksum: string;
}

interface AppliedMigrationRow {
  version: number;
  name: string;
  checksum: string;
}

export interface MigrationResult {
  currentVersion: number;
  appliedVersions: number[];
}

function computeChecksum(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

function loadMigrationFiles(migrationsDir: string): MigrationFile[] {
  if (!existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }

  const entries = readdirSync(migrationsDir, { withFileTypes: true });
  const migrations: MigrationFile[] = [];
  const seenVersions = new Set<number>();

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.sql')) {
      continue;
    }

    const match = MIGRATION_FILENAME_PATTERN.exec(entry.name);
    if (!match) {
      throw new Error(
        `Invalid migration filename "${entry.name}". Expected pattern "<version>_<name>.sql".`
      );
    }

    const version = Number.parseInt(match[1], 10);
    if (!Number.isInteger(version) || version <= 0) {
      throw new Error(`Invalid migration version in "${entry.name}".`);
    }

    if (seenVersions.has(version)) {
      throw new Error(`Duplicate migration version detected: ${version}.`);
    }
    seenVersions.add(version);

    const filePath = join(migrationsDir, entry.name);
    const sql = readFileSync(filePath, 'utf8');

    migrations.push({
      version,
      name: entry.name,
      filePath,
      sql,
      checksum: computeChecksum(sql)
    });
  }

  migrations.sort((a, b) => a.version - b.version);
  return migrations;
}

/** Runs pending SQL migrations transactionally and records versions in dat_schema_migrations. */
export function runMigrations(db: Database.Database, migrationsDir: string): MigrationResult {
  db.exec(`
    CREATE TABLE IF NOT EXISTS dat_schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      checksum TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db
    .prepare('SELECT version, name, checksum FROM dat_schema_migrations ORDER BY version ASC')
    .all() as AppliedMigrationRow[];

  const appliedByVersion = new Map<number, AppliedMigrationRow>();
  for (const row of appliedRows) {
    appliedByVersion.set(row.version, row);
  }

  const migrationFiles = loadMigrationFiles(migrationsDir);
  const insertMigration = db.prepare(`
    INSERT INTO dat_schema_migrations (version, name, checksum, applied_at)
    VALUES (?, ?, ?, ?)
  `);

  const appliedVersions: number[] = [];

  for (const migration of migrationFiles) {
    const existing = appliedByVersion.get(migration.version);
    if (existing) {
      if (existing.checksum !== migration.checksum) {
        throw new Error(
          `Migration checksum mismatch for version ${migration.version} (${migration.name}). Applied migrations must not be modified.`
        );
      }
      continue;
    }

    const applyInTransaction = db.transaction(() => {
      db.exec(migration.sql);
      insertMigration.run(
        migration.version,
        migration.name,
        migration.checksum,
        new Date().toISOString()
      );
    });

    applyInTransaction();
    appliedVersions.push(migration.version);
    appLogger.info('DATABASE', 'Applied database migration', {
      version: migration.version,
      name: migration.name
    });
  }

  const versionRow = db
    .prepare('SELECT COALESCE(MAX(version), 0) AS current_version FROM dat_schema_migrations')
    .get() as { current_version: number };

  return {
    currentVersion: versionRow.current_version,
    appliedVersions
  };
}
