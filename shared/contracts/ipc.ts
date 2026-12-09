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

export type AudioStatus = 'idle' | 'playing' | 'stopping' | 'error';

export interface AudioPlaybackState {
  status: AudioStatus;
  volume: number;
  currentFilePath: string | null;
  lastError: string | null;
}

export interface AudioItem {
  id: number;
  name: string;
  fileName: string;
  relativePath: string;
  sourceType: 'IMPORTED' | 'GENERATED_TTS';
  mimeType: string;
  fileSize: number;
  durationMs: number;
  checksum: string;
  inUse: boolean;
  fileExists: boolean;
  createdAt: string;
  updatedAt: string | null;
}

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
