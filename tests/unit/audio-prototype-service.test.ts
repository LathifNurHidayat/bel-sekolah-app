import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { AudioPlaybackBackend, AudioPlayRequest } from '../../electron/main/services/audio/audio-backend';
import { AudioPrototypeService } from '../../electron/main/services/audio/audio-prototype-service';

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

describe('AudioPrototypeService', () => {
  it('plays WAV and MP3 sequentially without overlapping', async () => {
    const events: string[] = [];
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

    const service = new AudioPrototypeService(backend);
    await service.initialize();

    const sequencePromise = service.playSequence([SAMPLE_WAV, SAMPLE_MP3]);

    // While first file is still playing, second file must not have started and concurrent play must fail
    await expect(service.play(SAMPLE_MP3)).rejects.toThrow(/sedang diputar/i);
    expect(events).toEqual(['start:audio/wav']);
    expect(service.getStatus()).toBe('playing');

    firstGate.release?.();
    await sequencePromise;

    expect(events).toEqual([
      'start:audio/wav',
      'end:audio/wav',
      'start:audio/mpeg',
      'end:audio/mpeg'
    ]);
    expect(service.getStatus()).toBe('idle');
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

    const service = new AudioPrototypeService(backend);
    await service.initialize();

    const sequencePromise = service.playSequence([SAMPLE_WAV, SAMPLE_MP3]);
    expect(service.getStatus()).toBe('playing');

    await service.stop();
    await sequencePromise;

    expect(played).toEqual([SAMPLE_WAV]);
    expect(service.getStatus()).toBe('idle');
  });

  it('validates volume range and captures backend errors cleanly', async () => {
    const backend = createMockBackend({
      play: vi.fn(async () => {
        throw new Error('Media decode error');
      })
    });

    const service = new AudioPrototypeService(backend);
    await service.initialize();

    await expect(service.setVolume(101)).rejects.toThrow(/0 hingga 100/);
    await expect(service.setVolume(-1)).rejects.toThrow(/0 hingga 100/);
    await service.setVolume(45);
    expect(service.getState().volume).toBe(45);

    await expect(service.play(SAMPLE_MP3)).rejects.toThrow(/Media decode error/);
    expect(service.getStatus()).toBe('error');
    expect(service.getState().lastError).toBe('Media decode error');
  });
});
