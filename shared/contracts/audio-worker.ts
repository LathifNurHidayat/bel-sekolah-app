export interface AudioWorkerPlayPayload {
  playbackId: string;
  url: string;
  volume: number;
}

export interface AudioWorkerAPI {
  notifyReady(): void;
  notifyEnded(playbackId: string): void;
  notifyError(playbackId: string, message: string): void;
  onPlay(callback: (payload: AudioWorkerPlayPayload) => void): () => void;
  onStop(callback: () => void): () => void;
  onSetVolume(callback: (payload: { volume: number }) => void): () => void;
}
