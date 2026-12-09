export const IPC_CHANNELS = {
  APP_GET_STATUS: 'app:get-status',
  SYSTEM_PING: 'system:ping',
  AUDIO_LIST: 'audio:list',
  AUDIO_IMPORT: 'audio:import',
  AUDIO_RENAME: 'audio:rename',
  AUDIO_DELETE: 'audio:delete',
  AUDIO_PREVIEW: 'audio:preview',
  AUDIO_STOP: 'audio:stop',
  AUDIO_SET_VOLUME: 'audio:set-volume',
  AUDIO_GET_STATE: 'audio:get-state',
  AUDIO_STATE_CHANGED: 'audio:state-changed',
  PLAYLIST_LIST: 'playlist:list',
  PLAYLIST_CREATE: 'playlist:create',
  PLAYLIST_UPDATE: 'playlist:update',
  PLAYLIST_DELETE: 'playlist:delete',
  PLAYLIST_ADD_ITEM: 'playlist:add-item',
  PLAYLIST_REMOVE_ITEM: 'playlist:remove-item',
  PLAYLIST_REORDER_ITEMS: 'playlist:reorder-items',
  PLAYLIST_PREVIEW: 'playlist:preview'
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
