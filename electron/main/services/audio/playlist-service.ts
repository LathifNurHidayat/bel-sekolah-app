import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { OperationalError } from '../../ipc/ipc-handler';
import type { AudioRepository } from '../../repositories/audio-repository';
import {
  PlaylistRepository,
  type PlaylistWithItemsRow
} from '../../repositories/playlist-repository';
import { appLogger } from '../logging/logger';
import type { AppStoragePaths } from '../storage/app-paths';
import type { AudioPlaybackState } from './audio-engine';
import type { AudioEngineService } from './audio-engine-service';

export interface PlaylistItemDetail {
  id: number;
  playlistId: number;
  audioId: number;
  sequence: number;
  audioName: string;
  mimeType: string;
  durationMs: number;
  fileExists: boolean;
}

export interface PlaylistSummary {
  id: number;
  name: string;
  description: string | null;
  inUse: boolean;
  itemCount: number;
  totalDurationMs: number;
  items: PlaylistItemDetail[];
  createdAt: string;
  updatedAt: string | null;
}

export class PlaylistService {
  constructor(
    private readonly playlistRepository: PlaylistRepository,
    private readonly audioRepository: AudioRepository,
    private readonly audioEngine: AudioEngineService,
    private readonly storagePaths: AppStoragePaths
  ) {}

  resolveAbsolutePath(relativePath: string): string {
    return join(this.storagePaths.storageDir, ...relativePath.split('/'));
  }

  listPlaylists(): PlaylistSummary[] {
    return this.playlistRepository.findAllWithItems().map((row) => this.toSummary(row));
  }

  createPlaylist(name: string, description?: string | null): PlaylistSummary {
    const trimmedName = name.trim();
    if (!trimmedName) {
      throw new OperationalError('Nama playlist tidak boleh kosong.');
    }

    const normalizedDesc = normalizeDescription(description);
    const created = this.playlistRepository.create(
      trimmedName,
      normalizedDesc,
      new Date().toISOString()
    );

    appLogger.info('AUDIO', 'Created playlist', {
      playlistId: created.id,
      name: created.name
    });

    return this.toSummary(created);
  }

  updatePlaylist(id: number, name: string, description?: string | null): PlaylistSummary {
    const trimmedName = name.trim();
    if (!trimmedName) {
      throw new OperationalError('Nama playlist tidak boleh kosong.');
    }

    const normalizedDesc = normalizeDescription(description);
    const updated = this.playlistRepository.update(
      id,
      trimmedName,
      normalizedDesc,
      new Date().toISOString()
    );

    if (!updated) {
      throw new OperationalError('Playlist tidak ditemukan.');
    }

    appLogger.info('AUDIO', 'Updated playlist', {
      playlistId: updated.id,
      name: updated.name
    });

    return this.toSummary(updated);
  }

  deletePlaylist(id: number): { id: number } {
    const existing = this.playlistRepository.findByIdWithItems(id);
    if (!existing) {
      throw new OperationalError('Playlist tidak ditemukan.');
    }

    if (this.playlistRepository.isReferencedInSchedules(id)) {
      throw new OperationalError(
        'Playlist tidak dapat dihapus karena masih digunakan pada jadwal.'
      );
    }

    const deleted = this.playlistRepository.deleteById(id);
    if (!deleted) {
      throw new OperationalError('Playlist tidak ditemukan.');
    }

    appLogger.info('AUDIO', 'Deleted playlist', {
      playlistId: id,
      name: existing.name
    });

    return { id };
  }

  addItem(playlistId: number, audioId: number): PlaylistSummary {
    const playlist = this.playlistRepository.findByIdWithItems(playlistId);
    if (!playlist) {
      throw new OperationalError('Playlist tidak ditemukan.');
    }

    const audio = this.audioRepository.findById(audioId);
    if (!audio) {
      throw new OperationalError('File audio tidak ditemukan.');
    }

    const absolutePath = this.resolveAbsolutePath(audio.relativePath);
    if (!existsSync(absolutePath)) {
      throw new OperationalError(`File fisik audio "${audio.name}" tidak ditemukan.`);
    }

    const updated = this.playlistRepository.addItem(
      playlistId,
      audioId,
      new Date().toISOString()
    );

    appLogger.info('AUDIO', 'Added audio item to playlist', {
      playlistId,
      audioId,
      itemCount: updated.items.length
    });

    return this.toSummary(updated);
  }

  removeItem(playlistId: number, itemId: number): PlaylistSummary {
    const playlist = this.playlistRepository.findByIdWithItems(playlistId);
    if (!playlist) {
      throw new OperationalError('Playlist tidak ditemukan.');
    }

    const updated = this.playlistRepository.removeItemAndCompact(
      playlistId,
      itemId,
      new Date().toISOString()
    );

    appLogger.info('AUDIO', 'Removed item from playlist', {
      playlistId,
      itemId,
      itemCount: updated.items.length
    });

    return this.toSummary(updated);
  }

  reorderItems(playlistId: number, orderedItemIds: number[]): PlaylistSummary {
    const playlist = this.playlistRepository.findByIdWithItems(playlistId);
    if (!playlist) {
      throw new OperationalError('Playlist tidak ditemukan.');
    }

    const updated = this.playlistRepository.reorderItems(
      playlistId,
      orderedItemIds,
      new Date().toISOString()
    );

    appLogger.info('AUDIO', 'Reordered playlist items', {
      playlistId,
      orderedItemIds
    });

    return this.toSummary(updated);
  }

  /** Validates non-empty playlist & file availability and returns ordered absolute file paths. */
  resolvePlayableFilePaths(id: number): string[] {
    const playlist = this.playlistRepository.findByIdWithItems(id);
    if (!playlist) {
      throw new OperationalError('Playlist tidak ditemukan.');
    }

    if (playlist.items.length === 0) {
      throw new OperationalError('Playlist kosong tidak dapat diputar.');
    }

    const filePaths: string[] = [];
    for (const item of playlist.items) {
      const absolutePath = this.resolveAbsolutePath(item.relativePath);
      if (!existsSync(absolutePath)) {
        throw new OperationalError(
          `File audio "${item.audioName}" pada urutan ${item.sequence} tidak ditemukan.`
        );
      }
      filePaths.push(absolutePath);
    }

    return filePaths;
  }

  async previewPlaylist(id: number): Promise<AudioPlaybackState> {
    // Snapshot ordered paths upfront so subsequent playlist edits do not mutate active playback.
    const filePaths = this.resolvePlayableFilePaths(id);
    await this.audioEngine.playSequence(filePaths);
    return this.audioEngine.getState();
  }

  private toSummary(row: PlaylistWithItemsRow): PlaylistSummary {
    let totalDurationMs = 0;
    const items: PlaylistItemDetail[] = row.items.map((item) => {
      totalDurationMs += item.durationMs;
      return {
        id: item.id,
        playlistId: item.playlistId,
        audioId: item.audioId,
        sequence: item.sequence,
        audioName: item.audioName,
        mimeType: item.mimeType,
        durationMs: item.durationMs,
        fileExists: existsSync(this.resolveAbsolutePath(item.relativePath))
      };
    });

    return {
      id: row.id,
      name: row.name,
      description: row.description,
      inUse: row.inUse,
      itemCount: items.length,
      totalDurationMs,
      items,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    };
  }
}

function normalizeDescription(description?: string | null): string | null {
  if (description === undefined || description === null) {
    return null;
  }
  const trimmed = description.trim();
  return trimmed.length > 0 ? trimmed : null;
}
