export type IpcErrorCode = 'VALIDATION_ERROR' | 'OPERATIONAL_ERROR' | 'SYSTEM_ERROR';

export interface IpcError {
  code: IpcErrorCode;
  message: string;
  details?: Record<string, string[]>;
}

export type IpcResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: IpcError };

export interface AppStatus {
  appName: string;
  version: string;
  platform: NodeJS.Platform;
  isPackaged: boolean;
  userDataPath: string;
  logsDir: string;
  databaseReady: boolean;
  schemaVersion: number;
  uptimeSeconds: number;
}

export interface SystemPingResult {
  reply: string;
  receivedAt: string;
}

export type AudioPrototypeStatus = 'idle' | 'playing' | 'stopping' | 'error';

export type AudioPrototypeSampleKey = 'wav' | 'mp3' | 'corrupt';

export interface AudioPrototypeState {
  status: AudioPrototypeStatus;
  volume: number;
  currentFile: string | null;
  lastError: string | null;
}
