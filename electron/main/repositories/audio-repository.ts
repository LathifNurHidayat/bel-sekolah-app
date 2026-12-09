import type Database from 'better-sqlite3';

export type AudioSourceType = 'IMPORTED' | 'GENERATED_TTS';

export interface AudioRecord {
  id: number;
  name: string;
  fileName: string;
  relativePath: string;
  sourceType: AudioSourceType;
  mimeType: string;
  fileSize: number;
  durationMs: number;
  checksum: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string | null;
}

export interface AudioWithUsageRecord extends AudioRecord {
  inUse: boolean;
}

export interface CreateAudioInput {
  name: string;
  fileName: string;
  relativePath: string;
  sourceType: AudioSourceType;
  mimeType: string;
  fileSize: number;
  durationMs: number;
  checksum: string;
  createdAt: string;
}

interface RawAudioRow {
  id: number;
  name: string;
  file_name: string;
  relative_path: string;
  source_type: AudioSourceType;
  mime_type: string;
  file_size: number;
  duration_ms: number;
  checksum: string;
  is_active: number;
  created_at: string;
  updated_at: string | null;
  in_use?: number;
}

function mapRowToRecord(row: RawAudioRow): AudioRecord {
  return {
    id: row.id,
    name: row.name,
    fileName: row.file_name,
    relativePath: row.relative_path,
    sourceType: row.source_type,
    mimeType: row.mime_type,
    fileSize: row.file_size,
    durationMs: row.duration_ms,
    checksum: row.checksum,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export class AudioRepository {
  constructor(private db: Database.Database) {}

  updateConnection(nextDb: Database.Database): void {
    this.db = nextDb;
  }

  findAllWithUsage(): AudioWithUsageRecord[] {
    const rows = this.db
      .prepare(
        `SELECT
           a.*,
           (
             EXISTS (SELECT 1 FROM dat_playlist_item pi WHERE pi.audio_id = a.id)
             OR EXISTS (SELECT 1 FROM dat_schedule_action sa WHERE sa.audio_id = a.id)
             OR EXISTS (SELECT 1 FROM dat_announcement an WHERE an.generated_audio_id = a.id)
           ) AS in_use
         FROM mst_audio a
         WHERE a.is_active = 1
         ORDER BY a.created_at DESC, a.id DESC`
      )
      .all() as RawAudioRow[];

    return rows.map((row) => ({
      ...mapRowToRecord(row),
      inUse: row.in_use === 1
    }));
  }

  findById(id: number): AudioRecord | null {
    const row = this.db
      .prepare('SELECT * FROM mst_audio WHERE id = ? AND is_active = 1')
      .get(id) as RawAudioRow | undefined;

    return row ? mapRowToRecord(row) : null;
  }

  findByChecksum(checksum: string): AudioRecord | null {
    const row = this.db
      .prepare('SELECT * FROM mst_audio WHERE checksum = ? AND is_active = 1 LIMIT 1')
      .get(checksum) as RawAudioRow | undefined;

    return row ? mapRowToRecord(row) : null;
  }

  create(input: CreateAudioInput): AudioRecord {
    const result = this.db
      .prepare(
        `INSERT INTO mst_audio (
           name,
           file_name,
           relative_path,
           source_type,
           mime_type,
           file_size,
           duration_ms,
           checksum,
           is_active,
           created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
      )
      .run(
        input.name,
        input.fileName,
        input.relativePath,
        input.sourceType,
        input.mimeType,
        input.fileSize,
        input.durationMs,
        input.checksum,
        input.createdAt
      );

    const insertedId = Number(result.lastInsertRowid);
    const created = this.findById(insertedId);
    if (!created) {
      throw new Error(`Failed to reload newly created audio record ${insertedId}.`);
    }

    return created;
  }

  updateName(id: number, name: string, updatedAt: string): AudioRecord | null {
    const result = this.db
      .prepare('UPDATE mst_audio SET name = ?, updated_at = ? WHERE id = ? AND is_active = 1')
      .run(name, updatedAt, id);

    if (result.changes === 0) {
      return null;
    }

    return this.findById(id);
  }

  isReferenced(id: number): boolean {
    const row = this.db
      .prepare(
        `SELECT (
           EXISTS (SELECT 1 FROM dat_playlist_item WHERE audio_id = ?)
           OR EXISTS (SELECT 1 FROM dat_schedule_action WHERE audio_id = ?)
           OR EXISTS (SELECT 1 FROM dat_announcement WHERE generated_audio_id = ?)
         ) AS referenced`
      )
      .get(id, id, id) as { referenced: number };

    return row.referenced === 1;
  }

  deleteById(id: number): boolean {
    const result = this.db.prepare('DELETE FROM mst_audio WHERE id = ?').run(id);
    return result.changes > 0;
  }
}
