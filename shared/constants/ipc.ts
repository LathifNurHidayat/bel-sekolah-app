export const IPC_CHANNELS = {
  APP_GET_STATUS: 'app:get-status',
  SYSTEM_PING: 'system:ping',
  AUDIO_PROTOTYPE_GET_STATE: 'audio-prototype:get-state',
  AUDIO_PROTOTYPE_PLAY_SAMPLE: 'audio-prototype:play-sample',
  AUDIO_PROTOTYPE_PLAY_SEQUENCE: 'audio-prototype:play-sequence',
  AUDIO_PROTOTYPE_STOP: 'audio-prototype:stop',
  AUDIO_PROTOTYPE_SET_VOLUME: 'audio-prototype:set-volume'
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
