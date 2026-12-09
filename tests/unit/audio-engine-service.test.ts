import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { AudioPlaybackBackend, AudioPlayRequest } from '../../electron/main/services/audio/audio-backend';
import type { AudioPlaybackState } from '../../electron/main/services/audio/audio-engine';
import { AudioEngineService } from '../../electron/main/services/audio/audio-engine-service';

const SAMPLE_WAV = join(process.cwd(), 'resources', 'samples', 'sample-bell.wav');
const SAMPLE_MP3 = join(process.cwd(), 'resources', 'samples', 'sample-chime.mp3');

function createMockBackend(overrides: Partial<AudioPlaybackBackend> = {}): AudioPlaybackBackend {
  return {
    initialize: vi.fn(async () => {}),
    play: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    setVolume: vi.fn(async () => {}),
    destroy: vi.fn(async () => {}),
    ...overrides
  };
}

describe('AudioEngineService', () => {
  it('plays WAV and MP3 sequentially, broadcasts state transitions, and blocks overlap', async () => {
    const events: string[] = [];
    const observedStatuses: string[] = [];
    const firstGate: { release: (() => void) | null } = { release: null };

    const backend = createMockBackend({
      play: vi.fn(
        (req: AudioPlayRequest) =>
          new Promise<void>((resolve) => {
            events.push(`start:${req.mimeType}`);
            if (req.mimeType === 'audio/wav') {
              firstGate.release = () => {
                events.push(`end:${req.mimeType}`);
                resolve();
              };
            } else {
              events.push(`end:${req.mimeType}`);
              resolve();
            }
          })
      )
    });

    const engine = new AudioEngineService(backend, 75);
    const unsubscribe = engine.onStateChange((state: AudioPlaybackState) => {
      observedStatuses.push(state.status);
    });

    await engine.initialize();
    expect(backend.setVolume).toHaveBeenCalledWith(75);

    const sequencePromise = engine.playSequence([SAMPLE_WAV, SAMPLE_MP3]);

    await expect(engine.play(SAMPLE_MP3)).rejects.toThrow(/sedang diputar/i);
    expect(events).toEqual(['start:audio/wav']);
    expect(engine.getStatus()).toBe('playing');

    firstGate.release?.();
    await sequencePromise;

    expect(events).toEqual([
      'start:audio/wav',
      'end:audio/wav',
      'start:audio/mpeg',
      'end:audio/mpeg'
    ]);
    expect(engine.getStatus()).toBe('idle');
    expect(observedStatuses).toContain('playing');
    expect(observedStatuses[observedStatuses.length - 1]).toBe('idle');

    unsubscribe();
  });

  it('stops active sequence playback without starting subsequent items', async () => {
    const played: string[] = [];
    let releaseFirst: (() => void) | null = null;

    const backend = createMockBackend({
      play: vi.fn(
        (req: AudioPlayRequest) =>
          new Promise<void>((resolve) => {
            played.push(req.filePath);
            releaseFirst = resolve;
          })
      ),
      stop: vi.fn(async () => {
        releaseFirst?.();
      })
    });

    const engine = new AudioEngineService(backend);
    await engine.initialize();

    const sequencePromise = engine.playSequence([SAMPLE_WAV, SAMPLE_MP3]);
    expect(engine.getStatus()).toBe('playing');

    await engine.stop();
    await sequencePromise;

    expect(played).toEqual([SAMPLE_WAV]);
    expect(engine.getStatus()).toBe('idle');
  });

  it('validates volume range and captures backend playback errors cleanly', async () => {
    const backend = createMockBackend({
      play: vi.fn(async () => {
        throw new Error('Media decode error');
      })
    });

    const engine = new AudioEngineService(backend);
    await engine.initialize();

    await expect(engine.setVolume(101)).rejects.toThrow(/0 hingga 100/);
    await expect(engine.setVolume(-1)).rejects.toThrow(/0 hingga 100/);
    await engine.setVolume(45);
    expect(engine.getState().volume).toBe(45);

    await expect(engine.play(SAMPLE_MP3)).rejects.toThrow(/Media decode error/);
    expect(engine.getStatus()).toBe('error');
    expect(engine.getState().lastError).toBe('Media decode error');
  });

  it('executes sequential audio and delay steps and cancels active delay cleanly on stop', async () => {
    const played: string[] = [];
    const backend = createMockBackend({
      play: vi.fn(async (req: AudioPlayRequest) => {
        played.push(req.filePath);
      })
    });

    const engine = new AudioEngineService(backend);
    await engine.initialize();

    await engine.playSteps([
      { kind: 'audio', filePath: SAMPLE_WAV },
      { kind: 'delay', durationMs: 15 },
      { kind: 'audio', filePath: SAMPLE_MP3 }
    ]);

    expect(played).toEqual([SAMPLE_WAV, SAMPLE_MP3]);
    expect(engine.getStatus()).toBe('idle');

    // Start a long delay and abort cleanly via stop()
    played.length = 0;
    const abortedPromise = engine.playSteps([
      { kind: 'audio', filePath: SAMPLE_WAV },
      { kind: 'delay', durationMs: 60_000 },
      { kind: 'audio', filePath: SAMPLE_MP3 }
    ]);

    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(engine.getStatus()).toBe('playing');

    await engine.stop();
    await abortedPromise;

    expect(played).toEqual([SAMPLE_WAV]);
    expect(engine.getStatus()).toBe('idle');
  });
});
