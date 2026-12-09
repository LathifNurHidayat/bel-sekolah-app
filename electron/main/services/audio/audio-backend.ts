import type { AudioStatus } from './audio-engine';

export type { AudioStatus };

export interface AudioPlayRequest {
  filePath: string;
  mimeType: string;
  volume: number;
}

/** Internal audio output abstraction separating playback orchestration from output backend. */
export interface AudioPlaybackBackend {
  initialize(): Promise<void>;
  play(request: AudioPlayRequest): Promise<void>;
  stop(): Promise<void>;
  setVolume(volume: number): Promise<void>;
  destroy(): Promise<void>;
}
