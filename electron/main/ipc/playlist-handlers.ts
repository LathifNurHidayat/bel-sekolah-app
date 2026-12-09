import { IPC_CHANNELS } from '@shared/constants/ipc';
import type { AudioPlaybackState, PlaylistSummary } from '@shared/contracts/ipc';
import {
  emptyInputSchema,
  playlistAddItemInputSchema,
  playlistCreateInputSchema,
  playlistIdInputSchema,
  playlistRemoveItemInputSchema,
  playlistReorderItemsInputSchema,
  playlistUpdateInputSchema
} from '@shared/schemas/ipc';
import type { PlaylistService } from '../services/audio/playlist-service';
import { registerValidatedHandler } from './ipc-handler';

export interface PlaylistIpcDependencies {
  playlistService: PlaylistService;
}

export function registerPlaylistHandlers(deps: PlaylistIpcDependencies): void {
  registerValidatedHandler(IPC_CHANNELS.PLAYLIST_LIST, emptyInputSchema, (): PlaylistSummary[] =>
    deps.playlistService.listPlaylists()
  );

  registerValidatedHandler(
    IPC_CHANNELS.PLAYLIST_CREATE,
    playlistCreateInputSchema,
    (input): PlaylistSummary => deps.playlistService.createPlaylist(input.name, input.description)
  );

  registerValidatedHandler(
    IPC_CHANNELS.PLAYLIST_UPDATE,
    playlistUpdateInputSchema,
    (input): PlaylistSummary =>
      deps.playlistService.updatePlaylist(input.id, input.name, input.description)
  );

  registerValidatedHandler(
    IPC_CHANNELS.PLAYLIST_DELETE,
    playlistIdInputSchema,
    (input): { id: number } => deps.playlistService.deletePlaylist(input.id)
  );

  registerValidatedHandler(
    IPC_CHANNELS.PLAYLIST_ADD_ITEM,
    playlistAddItemInputSchema,
    (input): PlaylistSummary => deps.playlistService.addItem(input.playlistId, input.audioId)
  );

  registerValidatedHandler(
    IPC_CHANNELS.PLAYLIST_REMOVE_ITEM,
    playlistRemoveItemInputSchema,
    (input): PlaylistSummary => deps.playlistService.removeItem(input.playlistId, input.itemId)
  );

  registerValidatedHandler(
    IPC_CHANNELS.PLAYLIST_REORDER_ITEMS,
    playlistReorderItemsInputSchema,
    (input): PlaylistSummary =>
      deps.playlistService.reorderItems(input.playlistId, input.orderedItemIds)
  );

  registerValidatedHandler(
    IPC_CHANNELS.PLAYLIST_PREVIEW,
    playlistIdInputSchema,
    (input): Promise<AudioPlaybackState> => deps.playlistService.previewPlaylist(input.id)
  );
}
