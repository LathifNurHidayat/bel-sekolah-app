export type AudioStatus = 'idle' | 'playing' | 'stopping' | 'error';

export type AudioPlaybackStep =
  | { kind: 'audio'; filePath: string }
  | { kind: 'delay'; durationMs: number };

export interface AudioPlaybackState {
  status: AudioStatus;
  volume: number;
  currentFilePath: string | null;
  lastError: string | null;
}

/** Centralized single-playback audio engine contract (Main Process only). */
export interface AudioEngine {
  play(filePath: string): Promise<void>;
  playSequence(filePaths: string[]): Promise<void>;
  playSteps(steps: AudioPlaybackStep[]): Promise<void>;
  stop(): Promise<void>;
  setVolume(volume: number): Promise<void>;
  getStatus(): AudioStatus;
}
