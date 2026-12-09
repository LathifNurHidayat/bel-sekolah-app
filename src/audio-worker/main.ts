import type { AudioWorkerAPI, AudioWorkerPlayPayload } from '@shared/contracts/audio-worker';

declare global {
  interface Window {
    audioWorkerAPI?: AudioWorkerAPI;
  }
}

function getWorkerApi(): AudioWorkerAPI {
  if (!window.audioWorkerAPI) {
    throw new Error('audioWorkerAPI preload bridge is not available.');
  }
  return window.audioWorkerAPI;
}

const workerApi = getWorkerApi();
const audioElement = new Audio();
audioElement.preload = 'auto';
audioElement.muted = false;

let currentVolume = 80;
let activePlaybackId: string | null = null;
let ignoringResetError = false;

function applyVolume(volume: number): void {
  const clamped = Math.max(0, Math.min(100, volume));
  currentVolume = clamped;
  audioElement.muted = false;
  audioElement.volume = clamped / 100;
}

function stopCurrentPlayback(): void {
  activePlaybackId = null;
  ignoringResetError = true;
  audioElement.pause();
  audioElement.currentTime = 0;
  audioElement.removeAttribute('src');
  audioElement.load();
  queueMicrotask(() => {
    ignoringResetError = false;
  });
}

audioElement.addEventListener('ended', () => {
  const finishedId = activePlaybackId;
  activePlaybackId = null;
  if (finishedId) {
    workerApi.notifyEnded(finishedId);
  }
});

audioElement.addEventListener('error', () => {
  if (ignoringResetError || !activePlaybackId) {
    return;
  }
  const failedId = activePlaybackId;
  activePlaybackId = null;
  const mediaError = audioElement.error;
  const message =
    mediaError?.message || `Audio decode/playback error (code ${mediaError?.code ?? 'unknown'})`;
  workerApi.notifyError(failedId, message);
});

async function handlePlay(payload: AudioWorkerPlayPayload): Promise<void> {
  stopCurrentPlayback();

  applyVolume(payload.volume);
  activePlaybackId = payload.playbackId;
  ignoringResetError = false;
  audioElement.src = payload.url;

  try {
    await audioElement.play();
  } catch (error) {
    if (activePlaybackId === payload.playbackId) {
      activePlaybackId = null;
      const message = error instanceof Error ? error.message : String(error);
      workerApi.notifyError(payload.playbackId, message);
    }
  }
}

workerApi.onPlay((payload) => {
  void handlePlay(payload);
});

workerApi.onStop(() => {
  stopCurrentPlayback();
});

workerApi.onSetVolume(({ volume }) => {
  applyVolume(volume);
});

applyVolume(currentVolume);
workerApi.notifyReady();
