export const IPC_CHANNELS = {
  APP_GET_STATUS: 'app:get-status',
  SYSTEM_PING: 'system:ping'
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
