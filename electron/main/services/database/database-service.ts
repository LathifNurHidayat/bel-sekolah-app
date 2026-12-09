import { dirname, join } from 'node:path';
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import Database from 'better-sqlite3';
import { appLogger } from '../logging/logger';
import { runMigrations } from './migration-runner';

export interface DatabaseOptions {
  databaseFile: string;
  migrationsDir: string;
}

/** Resolves the SQL migrations folder for both development and packaged Electron builds. */
export function resolveMigrationsDir(options: {
  isPackaged: boolean;
  appPath: string;
  resourcesPath: string;
}): string {
  if (options.isPackaged) {
    return join(options.resourcesPath, 'migrations');
  }
  return join(options.appPath, 'migrations');
}

export class DatabaseService {
  private db: Database.Database | null = null;
  private schemaVersion = 0;

  constructor(private readonly options: DatabaseOptions) {}

  /** Opens SQLite connection, enforces required PRAGMAs, and executes pending migrations. */
  initialize(): void {
    if (this.db) {
      return;
    }

    mkdirSync(dirname(this.options.databaseFile), { recursive: true });

    const connection = new Database(this.options.databaseFile);

    try {
      connection.pragma('foreign_keys = ON');
      connection.pragma('journal_mode = WAL');
      connection.pragma('busy_timeout = 5000');

      const fkEnabled = connection.pragma('foreign_keys', { simple: true }) as number;
      if (fkEnabled !== 1) {
        throw new Error('Failed to enable SQLite foreign_keys PRAGMA.');
      }

      const migrationResult = runMigrations(connection, this.options.migrationsDir);

      this.db = connection;
      this.schemaVersion = migrationResult.currentVersion;

      appLogger.info('DATABASE', 'SQLite database initialized', {
        databaseFile: this.options.databaseFile,
        schemaVersion: this.schemaVersion,
        appliedMigrations: migrationResult.appliedVersions
      });
    } catch (error) {
      connection.close();
      appLogger.error('DATABASE', 'Failed to initialize SQLite database', {
        databaseFile: this.options.databaseFile,
        reason: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  getConnection(): Database.Database {
    if (!this.db) {
      throw new Error('Database has not been initialized.');
    }
    return this.db;
  }

  isReady(): boolean {
    return this.db !== null && this.db.open;
  }

  getSchemaVersion(): number {
    return this.schemaVersion;
  }

  /** Creates a consistent online backup snapshot even while WAL mode is active. */
  async backupToFile(destinationPath: string): Promise<void> {
    const db = this.getConnection();
    mkdirSync(dirname(destinationPath), { recursive: true });
    await db.backup(destinationPath);
  }

  /** Replaces the database file safely (checkpoint/close -> swap -> reopen with migrations). */
  replaceDatabaseFromFile(sourceDbPath: string): Database.Database {
    if (!existsSync(sourceDbPath)) {
      throw new Error(`Validated restore database file not found: ${sourceDbPath}`);
    }

    this.close();

    for (const sidecar of [
      `${this.options.databaseFile}-wal`,
      `${this.options.databaseFile}-shm`
    ]) {
      if (existsSync(sidecar)) {
        rmSync(sidecar, { force: true });
      }
    }

    mkdirSync(dirname(this.options.databaseFile), { recursive: true });
    copyFileSync(sourceDbPath, this.options.databaseFile);
    this.initialize();
    return this.getConnection();
  }

  close(): void {
    if (!this.db) {
      return;
    }

    try {
      this.db.pragma('wal_checkpoint(TRUNCATE)');
    } catch (error) {
      appLogger.warn('DATABASE', 'WAL checkpoint failed during shutdown', {
        reason: error instanceof Error ? error.message : String(error)
      });
    } finally {
      this.db.close();
      this.db = null;
      appLogger.info('DATABASE', 'SQLite database connection closed');
    }
  }
}
