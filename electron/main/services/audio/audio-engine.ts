export type AudioStatus = 'idle' | 'playing' | 'stopping' | 'error';

export interface AudioPlaybackState {
  status: AudioStatus;
  volume: number;
  currentFilePath: string | null;
  lastError: string | null;
}

/** Centralized single-playback audio engine contract (Main Process only). */
export interface AudioEngine {
  play(filePath: string): Promise<void>;
  stop(): Promise<void>;
  setVolume(volume: number): Promise<void>;
  getStatus(): AudioStatus;
}
