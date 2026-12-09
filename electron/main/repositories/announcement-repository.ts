import type Database from 'better-sqlite3';
import type { CreateAudioInput } from './audio-repository';

export type AnnouncementGenerationStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface AnnouncementRow {
  id: number;
  name: string;
  textContent: string;
  language: string;
  voiceId: string | null;
  speed: number;
  generatedAudioId: number | null;
  generationStatus: AnnouncementGenerationStatus;
  isActive: boolean;
  createdAt: string;
  updatedAt: string | null;
  audioRelativePath: string | null;
  audioDurationMs: number | null;
  inUse: boolean;
}

interface RawAnnouncementRow {
  id: number;
  name: string;
  text_content: string;
  language: string;
  voice_id: string | null;
  speed: number;
  generated_audio_id: number | null;
  generation_status: AnnouncementGenerationStatus;
  is_active: number;
  created_at: string;
  updated_at: string | null;
  audio_relative_path: string | null;
  audio_duration_ms: number | null;
  in_use: number;
}

function mapAnnouncementRow(row: RawAnnouncementRow): AnnouncementRow {
  return {
    id: row.id,
    name: row.name,
    textContent: row.text_content,
    language: row.language,
    voiceId: row.voice_id,
    speed: row.speed,
    generatedAudioId: row.generated_audio_id,
    generationStatus: row.generation_status,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    audioRelativePath: row.audio_relative_path,
    audioDurationMs: row.audio_duration_ms,
    inUse: row.in_use === 1
  };
}

const BASE_SELECT_SQL = `
  SELECT
    an.*,
    a.relative_path AS audio_relative_path,
    a.duration_ms AS audio_duration_ms,
    EXISTS (SELECT 1 FROM dat_schedule_action sa WHERE sa.announcement_id = an.id) AS in_use
  FROM dat_announcement an
  LEFT JOIN mst_audio a ON a.id = an.generated_audio_id
`;

export class AnnouncementRepository {
  constructor(private db: Database.Database) {}

  updateConnection(nextDb: Database.Database): void {
    this.db = nextDb;
  }

  findAllWithDetails(): AnnouncementRow[] {
    const rows = this.db
      .prepare(
        `${BASE_SELECT_SQL}
         WHERE an.is_active = 1
         ORDER BY an.created_at DESC, an.id DESC`
      )
      .all() as RawAnnouncementRow[];

    return rows.map(mapAnnouncementRow);
  }

  findByIdWithDetails(id: number): AnnouncementRow | null {
    const row = this.db
      .prepare(
        `${BASE_SELECT_SQL}
         WHERE an.id = ? AND an.is_active = 1`
      )
      .get(id) as RawAnnouncementRow | undefined;

    return row ? mapAnnouncementRow(row) : null;
  }

  create(input: {
    name: string;
    textContent: string;
    language: string;
    voiceId: string | null;
    speed: number;
    createdAt: string;
  }): AnnouncementRow {
    const result = this.db
      .prepare(
        `INSERT INTO dat_announcement (
           name,
           text_content,
           language,
           voice_id,
           speed,
           generated_audio_id,
           generation_status,
           is_active,
           created_at
         ) VALUES (?, ?, ?, ?, ?, NULL, 'PENDING', 1, ?)`
      )
      .run(
        input.name,
        input.textContent,
        input.language,
        input.voiceId,
        input.speed,
        input.createdAt
      );

    const id = Number(result.lastInsertRowid);
    const created = this.findByIdWithDetails(id);
    if (!created) {
      throw new Error(`Failed to reload newly created announcement ${id}.`);
    }

    return created;
  }

  updateDetails(input: {
    id: number;
    name: string;
    textContent: string;
    language: string;
    voiceId: string | null;
    speed: number;
    resetGeneration: boolean;
    updatedAt: string;
  }): AnnouncementRow | null {
    const result = this.db
      .prepare(
        `UPDATE dat_announcement
         SET
           name = ?,
           text_content = ?,
           language = ?,
           voice_id = ?,
           speed = ?,
           generation_status = CASE WHEN ? = 1 THEN 'PENDING' ELSE generation_status END,
           updated_at = ?
         WHERE id = ? AND is_active = 1`
      )
      .run(
        input.name,
        input.textContent,
        input.language,
        input.voiceId,
        input.speed,
        input.resetGeneration ? 1 : 0,
        input.updatedAt,
        input.id
      );

    if (result.changes === 0) {
      return null;
    }

    return this.findByIdWithDetails(input.id);
  }

  setGenerationStatus(
    id: number,
    status: AnnouncementGenerationStatus,
    updatedAt: string
  ): AnnouncementRow | null {
    const result = this.db
      .prepare(
        `UPDATE dat_announcement
         SET generation_status = ?, updated_at = ?
         WHERE id = ? AND is_active = 1`
      )
      .run(status, updatedAt, id);

    if (result.changes === 0) {
      return null;
    }

    return this.findByIdWithDetails(id);
  }

  /**
   * Registers newly synthesized TTS audio in mst_audio and swaps generated_audio_id
   * atomically inside one SQLite transaction.
   */
  completeGenerationTx(input: {
    announcementId: number;
    audioInput: CreateAudioInput;
    completedAt: string;
  }): { announcement: AnnouncementRow; previousAudioId: number | null } {
    const runTx = this.db.transaction(() => {
      const currentRow = this.db
        .prepare(
          'SELECT generated_audio_id FROM dat_announcement WHERE id = ? AND is_active = 1'
        )
        .get(input.announcementId) as { generated_audio_id: number | null } | undefined;

      if (!currentRow) {
        throw new Error(`Announcement ${input.announcementId} not found during TTS completion.`);
      }

      const audioInsert = this.db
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
          input.audioInput.name,
          input.audioInput.fileName,
          input.audioInput.relativePath,
          input.audioInput.sourceType,
          input.audioInput.mimeType,
          input.audioInput.fileSize,
          input.audioInput.durationMs,
          input.audioInput.checksum,
          input.audioInput.createdAt
        );

      const newAudioId = Number(audioInsert.lastInsertRowid);

      this.db
        .prepare(
          `UPDATE dat_announcement
           SET
             generated_audio_id = ?,
             generation_status = 'COMPLETED',
             updated_at = ?
           WHERE id = ?`
        )
        .run(newAudioId, input.completedAt, input.announcementId);

      return currentRow.generated_audio_id;
    });

    const previousAudioId = runTx();
    const announcement = this.findByIdWithDetails(input.announcementId);
    if (!announcement) {
      throw new Error(`Failed to reload announcement ${input.announcementId} after TTS generation.`);
    }

    return { announcement, previousAudioId };
  }

  isReferencedInSchedules(id: number): boolean {
    const row = this.db
      .prepare('SELECT EXISTS (SELECT 1 FROM dat_schedule_action WHERE announcement_id = ?) AS in_use')
      .get(id) as { in_use: number };

    return row.in_use === 1;
  }

  deleteById(id: number): boolean {
    const result = this.db.prepare('DELETE FROM dat_announcement WHERE id = ?').run(id);
    return result.changes > 0;
  }
}
