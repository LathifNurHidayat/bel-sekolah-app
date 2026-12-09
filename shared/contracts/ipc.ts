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

export interface TtsVoiceItem {
  id: string;
  label: string;
  language: string;
}

export type AnnouncementGenerationStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface AnnouncementItem {
  id: number;
  name: string;
  textContent: string;
  language: string;
  voiceId: string | null;
  speed: number;
  generatedAudioId: number | null;
  generationStatus: AnnouncementGenerationStatus;
  audioDurationMs: number | null;
  audioExists: boolean;
  inUse: boolean;
  createdAt: string;
  updatedAt: string | null;
}

export interface SchedulePeriodItem {
  id: number;
  profileId: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string | null;
}

export interface ScheduleProfileItem {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
  periodCount: number;
  scheduleCount: number;
  inUse: boolean;
  periods: SchedulePeriodItem[];
  createdAt: string;
  updatedAt: string | null;
}

export interface ActiveProfileResolution {
  date: string;
  profileId: number;
  profileName: string;
  profileDescription: string | null;
  periodId: number;
  startDate: string;
  endDate: string;
}

export type ScheduleActionType =
  | 'PLAY_AUDIO'
  | 'PLAY_PLAYLIST'
  | 'PLAY_ANNOUNCEMENT'
  | 'DELAY';

export interface ScheduleActionItem {
  id: number;
  scheduleId: number;
  sequence: number;
  actionType: ScheduleActionType;
  audioId: number | null;
  playlistId: number | null;
  announcementId: number | null;
  durationMs: number | null;
  targetName: string | null;
  isValidReference: boolean;
  validationIssue: string | null;
  createdAt: string;
}

export interface ScheduleItem {
  id: number;
  profileId: number;
  profileName: string;
  profileIsActive: boolean;
  profileHasValidPeriod: boolean;
  name: string;
  time: string;
  description: string | null;
  isActive: boolean;
  weekdays: number[];
  actions: ScheduleActionItem[];
  hasExecutionHistory: boolean;
  isReadyToActivate: boolean;
  validationIssues: string[];
  createdAt: string;
  updatedAt: string | null;
}
