import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  cleanupTempTtsFiles,
  DEFAULT_TTS_LANGUAGE,
  DEFAULT_TTS_VOICE_ID,
  PiperTtsService,
  resolvePiperBinaryPath,
  resolvePiperModelPath
} from '../../electron/main/services/tts/piper-tts-service';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'bel-sekolah-piper-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

const resourceOptions = {
  isPackaged: false,
  appPath: process.cwd(),
  resourcesPath: join(process.cwd(), 'resources')
};

const hasLocalPiperAssets =
  existsSync(resolvePiperBinaryPath(resourceOptions)) &&
  existsSync(resolvePiperModelPath(DEFAULT_TTS_VOICE_ID, resourceOptions));

describe('PiperTtsService', () => {
  it('validates input parameters and cleans stale temp TTS files', async () => {
    const tempDir = createTempDir();
    writeFileSync(join(tempDir, 'tts-stale.wav'), 'stale', 'utf8');
    writeFileSync(join(tempDir, 'keep.txt'), 'keep', 'utf8');

    expect(cleanupTempTtsFiles(tempDir)).toBe(1);
    expect(existsSync(join(tempDir, 'tts-stale.wav'))).toBe(false);
    expect(existsSync(join(tempDir, 'keep.txt'))).toBe(true);

    const service = new PiperTtsService({ tempDir, resourceOptions });

    await expect(
      service.synthesize({ text: '   ', language: DEFAULT_TTS_LANGUAGE })
    ).rejects.toThrow(/tidak boleh kosong/i);

    await expect(
      service.synthesize({ text: 'Tes', language: 'en_US' })
    ).rejects.toThrow(/Bahasa TTS tidak didukung/i);

    await expect(
      service.synthesize({ text: 'Tes', language: DEFAULT_TTS_LANGUAGE, speed: 3.0 })
    ).rejects.toThrow(/0\.5 hingga 2\.0/);
  });

  it.skipIf(!hasLocalPiperAssets)(
    'synthesizes real Indonesian speech WAV offline using bundled Piper assets',
    async () => {
      const tempDir = createTempDir();
      const service = new PiperTtsService({ tempDir, resourceOptions });

      const result = await service.synthesize({
        text: 'Bel istirahat telah berbunyi.',
        language: DEFAULT_TTS_LANGUAGE,
        voiceId: DEFAULT_TTS_VOICE_ID,
        speed: 1.0
      });

      expect(existsSync(result.outputPath)).toBe(true);
      expect(result.durationMs).toBeGreaterThan(1000);
    }
  );
});
