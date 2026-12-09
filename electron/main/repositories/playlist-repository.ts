import type Database from 'better-sqlite3';
import { OperationalError } from '../ipc/ipc-handler';

const SEQUENCE_REORDER_OFFSET = 1_000_000;

export interface PlaylistRow {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string | null;
}

export interface PlaylistItemRow {
  id: number;
  playlistId: number;
  audioId: number;
  sequence: number;
  audioName: string;
  relativePath: string;
  mimeType: string;
  durationMs: number;
  createdAt: string;
}

export interface PlaylistWithItemsRow extends PlaylistRow {
  inUse: boolean;
  items: PlaylistItemRow[];
}

interface RawPlaylistRow {
  id: number;
  name: string;
  description: string | null;
  is_active: number;
  created_at: string;
  updated_at: string | null;
  in_use?: number;
}

interface RawPlaylistItemRow {
  id: number;
  playlist_id: number;
  audio_id: number;
  sequence: number;
  audio_name: string;
  relative_path: string;
  mime_type: string;
  duration_ms: number;
  created_at: string;
}

function mapPlaylistRow(row: RawPlaylistRow): PlaylistRow {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapPlaylistItemRow(row: RawPlaylistItemRow): PlaylistItemRow {
  return {
    id: row.id,
    playlistId: row.playlist_id,
    audioId: row.audio_id,
    sequence: row.sequence,
    audioName: row.audio_name,
    relativePath: row.relative_path,
    mimeType: row.mime_type,
    durationMs: row.duration_ms,
    createdAt: row.created_at
  };
}

export class PlaylistRepository {
  constructor(private db: Database.Database) {}

  updateConnection(nextDb: Database.Database): void {
    this.db = nextDb;
  }

  findAllWithItems(): PlaylistWithItemsRow[] {
    const playlistRows = this.db
      .prepare(
        `SELECT
           p.*,
           EXISTS (SELECT 1 FROM dat_schedule_action sa WHERE sa.playlist_id = p.id) AS in_use
         FROM mst_playlist p
         WHERE p.is_active = 1
         ORDER BY p.created_at DESC, p.id DESC`
      )
      .all() as RawPlaylistRow[];

    const itemRows = this.db
      .prepare(
        `SELECT
           pi.id,
           pi.playlist_id,
           pi.audio_id,
           pi.sequence,
           pi.created_at,
           a.name AS audio_name,
           a.relative_path,
           a.mime_type,
           a.duration_ms
         FROM dat_playlist_item pi
         INNER JOIN mst_audio a ON a.id = pi.audio_id
         INNER JOIN mst_playlist p ON p.id = pi.playlist_id
         WHERE p.is_active = 1
         ORDER BY pi.playlist_id ASC, pi.sequence ASC`
      )
      .all() as RawPlaylistItemRow[];

    const itemsByPlaylist = new Map<number, PlaylistItemRow[]>();
    for (const rawItem of itemRows) {
      const mapped = mapPlaylistItemRow(rawItem);
      const list = itemsByPlaylist.get(mapped.playlistId);
      if (list) {
        list.push(mapped);
      } else {
        itemsByPlaylist.set(mapped.playlistId, [mapped]);
      }
    }

    return playlistRows.map((row) => ({
      ...mapPlaylistRow(row),
      inUse: row.in_use === 1,
      items: itemsByPlaylist.get(row.id) ?? []
    }));
  }

  findByIdWithItems(id: number): PlaylistWithItemsRow | null {
    const playlistRow = this.db
      .prepare(
        `SELECT
           p.*,
           EXISTS (SELECT 1 FROM dat_schedule_action sa WHERE sa.playlist_id = p.id) AS in_use
         FROM mst_playlist p
         WHERE p.id = ? AND p.is_active = 1`
      )
      .get(id) as RawPlaylistRow | undefined;

    if (!playlistRow) {
      return null;
    }

    const itemRows = this.db
      .prepare(
        `SELECT
           pi.id,
           pi.playlist_id,
           pi.audio_id,
           pi.sequence,
           pi.created_at,
           a.name AS audio_name,
           a.relative_path,
           a.mime_type,
           a.duration_ms
         FROM dat_playlist_item pi
         INNER JOIN mst_audio a ON a.id = pi.audio_id
         WHERE pi.playlist_id = ?
         ORDER BY pi.sequence ASC`
      )
      .all(id) as RawPlaylistItemRow[];

    return {
      ...mapPlaylistRow(playlistRow),
      inUse: playlistRow.in_use === 1,
      items: itemRows.map(mapPlaylistItemRow)
    };
  }

  create(name: string, description: string | null, createdAt: string): PlaylistWithItemsRow {
    const result = this.db
      .prepare(
        `INSERT INTO mst_playlist (name, description, is_active, created_at)
         VALUES (?, ?, 1, ?)`
      )
      .run(name, description, createdAt);

    const id = Number(result.lastInsertRowid);
    const created = this.findByIdWithItems(id);
    if (!created) {
      throw new Error(`Failed to reload newly created playlist ${id}.`);
    }

    return created;
  }

  update(
    id: number,
    name: string,
    description: string | null,
    updatedAt: string
  ): PlaylistWithItemsRow | null {
    const result = this.db
      .prepare(
        `UPDATE mst_playlist
         SET name = ?, description = ?, updated_at = ?
         WHERE id = ? AND is_active = 1`
      )
      .run(name, description, updatedAt, id);

    if (result.changes === 0) {
      return null;
    }

    return this.findByIdWithItems(id);
  }

  isReferencedInSchedules(id: number): boolean {
    const row = this.db
      .prepare('SELECT EXISTS (SELECT 1 FROM dat_schedule_action WHERE playlist_id = ?) AS in_use')
      .get(id) as { in_use: number };

    return row.in_use === 1;
  }

  deleteById(id: number): boolean {
    const runDelete = this.db.transaction(() => {
      this.db.prepare('DELETE FROM dat_playlist_item WHERE playlist_id = ?').run(id);
      const result = this.db.prepare('DELETE FROM mst_playlist WHERE id = ?').run(id);
      return result.changes > 0;
    });

    return runDelete();
  }

  addItem(playlistId: number, audioId: number, timestamp: string): PlaylistWithItemsRow {
    const runAdd = this.db.transaction(() => {
      const row = this.db
        .prepare(
          'SELECT COALESCE(MAX(sequence), 0) AS max_seq FROM dat_playlist_item WHERE playlist_id = ?'
        )
        .get(playlistId) as { max_seq: number };

      const nextSequence = row.max_seq + 1;

      this.db
        .prepare(
          `INSERT INTO dat_playlist_item (playlist_id, audio_id, sequence, created_at)
           VALUES (?, ?, ?, ?)`
        )
        .run(playlistId, audioId, nextSequence, timestamp);

      this.db
        .prepare('UPDATE mst_playlist SET updated_at = ? WHERE id = ?')
        .run(timestamp, playlistId);
    });

    runAdd();

    const updated = this.findByIdWithItems(playlistId);
    if (!updated) {
      throw new Error(`Playlist ${playlistId} not found after adding item.`);
    }

    return updated;
  }

  removeItemAndCompact(playlistId: number, itemId: number, updatedAt: string): PlaylistWithItemsRow {
    const runRemove = this.db.transaction(() => {
      const deleted = this.db
        .prepare('DELETE FROM dat_playlist_item WHERE id = ? AND playlist_id = ?')
        .run(itemId, playlistId);

      if (deleted.changes === 0) {
        throw new OperationalError('Item playlist tidak ditemukan.');
      }

      const remainingRows = this.db
        .prepare('SELECT id FROM dat_playlist_item WHERE playlist_id = ? ORDER BY sequence ASC')
        .all(playlistId) as Array<{ id: number }>;

      this.assignSequentialOrder(
        playlistId,
        remainingRows.map((row) => row.id),
        updatedAt
      );
    });

    runRemove();

    const updated = this.findByIdWithItems(playlistId);
    if (!updated) {
      throw new Error(`Playlist ${playlistId} not found after removing item.`);
    }

    return updated;
  }

  reorderItems(
    playlistId: number,
    orderedItemIds: number[],
    updatedAt: string
  ): PlaylistWithItemsRow {
    const runReorder = this.db.transaction(() => {
      const currentRows = this.db
        .prepare('SELECT id FROM dat_playlist_item WHERE playlist_id = ? ORDER BY sequence ASC')
        .all(playlistId) as Array<{ id: number }>;

      const currentIds = new Set(currentRows.map((row) => row.id));
      const uniqueRequested = new Set(orderedItemIds);

      if (
        orderedItemIds.length !== currentIds.size ||
        uniqueRequested.size !== currentIds.size ||
        orderedItemIds.some((id) => !currentIds.has(id))
      ) {
        throw new OperationalError('Daftar urutan item playlist tidak valid atau tidak lengkap.');
      }

      this.assignSequentialOrder(playlistId, orderedItemIds, updatedAt);
    });

    runReorder();

    const updated = this.findByIdWithItems(playlistId);
    if (!updated) {
      throw new Error(`Playlist ${playlistId} not found after reordering.`);
    }

    return updated;
  }

  private assignSequentialOrder(
    playlistId: number,
    orderedItemIds: number[],
    updatedAt: string
  ): void {
    if (orderedItemIds.length > 0) {
      // Shift sequences into a disjoint positive range first so UNIQUE(playlist_id, sequence) and CHECK(sequence >= 1) both hold.
      this.db
        .prepare(
          'UPDATE dat_playlist_item SET sequence = sequence + ? WHERE playlist_id = ?'
        )
        .run(SEQUENCE_REORDER_OFFSET, playlistId);

      const updateStmt = this.db.prepare(
        'UPDATE dat_playlist_item SET sequence = ? WHERE id = ? AND playlist_id = ?'
      );

      for (let index = 0; index < orderedItemIds.length; index++) {
        const itemId = orderedItemIds[index];
        if (itemId !== undefined) {
          updateStmt.run(index + 1, itemId, playlistId);
        }
      }
    }

    this.db
      .prepare('UPDATE mst_playlist SET updated_at = ? WHERE id = ?')
      .run(updatedAt, playlistId);
  }
}
