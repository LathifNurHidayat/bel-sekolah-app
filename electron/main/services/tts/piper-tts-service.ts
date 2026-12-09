import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { OperationalError } from '../../ipc/ipc-handler';
import { inspectAudioFile } from '../audio/audio-metadata';
import { appLogger } from '../logging/logger';
import { resolveResourcePath, type ResourcePathOptions } from '../storage/resource-paths';
import type {
  SynthesizeInput,
  SynthesizeResult,
  TTSService,
  TtsVoiceOption
} from './tts-service';

export const DEFAULT_TTS_LANGUAGE = 'id_ID';
export const DEFAULT_TTS_VOICE_ID = 'id_ID-news_tts-medium';
const SYNTHESIS_TIMEOUT_MS = 60_000;

const AVAILABLE_VOICES: readonly TtsVoiceOption[] = [
  {
    id: 'id_ID-news_tts-medium',
    label: 'Bahasa Indonesia — News (Medium)',
    language: 'id_ID'
  }
];

export interface PiperTtsOptions {
  tempDir: string;
  resourceOptions: ResourcePathOptions;
  platform?: NodeJS.Platform;
  timeoutMs?: number;
}

export function resolvePiperBinaryPath(
  resourceOptions: ResourcePathOptions,
  platform: NodeJS.Platform = process.platform
): string {
  const relativeBinary =
    platform === 'win32'
      ? join('tts', 'bin', 'win-x64', 'piper', 'piper.exe')
      : join('tts', 'bin', 'linux-x64', 'piper', 'piper');

  return resolveResourcePath(relativeBinary, resourceOptions);
}

export function resolvePiperModelPath(
  voiceId: string,
  resourceOptions: ResourcePathOptions
): string {
  return resolveResourcePath(join('tts', 'models', voiceId, `${voiceId}.onnx`), resourceOptions);
}

/** Removes stale temporary TTS synthesis files left behind from interrupted runs. */
export function cleanupTempTtsFiles(tempDir: string): number {
  if (!existsSync(tempDir)) {
    return 0;
  }

  let removed = 0;
  for (const entry of readdirSync(tempDir, { withFileTypes: true })) {
    if (!entry.isFile()) {
      continue;
    }
    if (entry.name.startsWith('tts-') && entry.name.endsWith('.wav')) {
      try {
        unlinkSync(join(tempDir, entry.name));
        removed += 1;
      } catch (error) {
        appLogger.warn('TTS', 'Failed to clean stale temporary TTS file', {
          fileName: entry.name,
          reason: error instanceof Error ? error.message : String(error)
        });
      }
    }
  }

  if (removed > 0) {
    appLogger.info('TTS', 'Cleaned stale temporary TTS files', { removed });
  }

  return removed;
}

export class PiperTtsService implements TTSService {
  private isSynthesizing = false;
  private readonly platform: NodeJS.Platform;
  private readonly timeoutMs: number;

  constructor(private readonly options: PiperTtsOptions) {
    this.platform = options.platform ?? process.platform;
    this.timeoutMs = options.timeoutMs ?? SYNTHESIS_TIMEOUT_MS;
  }

  listVoices(): TtsVoiceOption[] {
    return [...AVAILABLE_VOICES];
  }

  async synthesize(input: SynthesizeInput): Promise<SynthesizeResult> {
    if (this.isSynthesizing) {
      throw new OperationalError('Proses sintesis TTS lain sedang berjalan. Harap tunggu.');
    }

    const trimmedText = input.text.trim();
    if (!trimmedText) {
      throw new OperationalError('Teks pengumuman tidak boleh kosong.');
    }

    if (input.language !== DEFAULT_TTS_LANGUAGE) {
      throw new OperationalError(`Bahasa TTS tidak didukung: ${input.language}.`);
    }

    const voiceId = input.voiceId?.trim() || DEFAULT_TTS_VOICE_ID;
    const voiceExists = AVAILABLE_VOICES.some(
      (voice) => voice.id === voiceId && voice.language === input.language
    );
    if (!voiceExists) {
      throw new OperationalError(`Voice model TTS tidak dikenal: ${voiceId}.`);
    }

    const speed = input.speed ?? 1.0;
    if (!Number.isFinite(speed) || speed < 0.5 || speed > 2.0) {
      throw new OperationalError('Kecepatan suara TTS harus berada di antara 0.5 hingga 2.0.');
    }

    const binaryPath = resolvePiperBinaryPath(this.options.resourceOptions, this.platform);
    const modelPath = resolvePiperModelPath(voiceId, this.options.resourceOptions);

    if (!existsSync(binaryPath)) {
      throw new OperationalError(
        `Engine Piper TTS tidak ditemukan di ${binaryPath}. Jalankan setup TTS terlebih dahulu.`
      );
    }

    if (!existsSync(modelPath)) {
      throw new OperationalError(
        `Model suara Indonesia (${voiceId}) tidak ditemukan di ${modelPath}.`
      );
    }

    mkdirSync(this.options.tempDir, { recursive: true });
    const tempWavPath = join(this.options.tempDir, `tts-${randomUUID()}.wav`);
    const lengthScale = (1 / speed).toFixed(3);

    this.isSynthesizing = true;
    try {
      await this.runPiperProcess(binaryPath, modelPath, tempWavPath, trimmedText, lengthScale);
      const metadata = await inspectAudioFile(tempWavPath);
      return {
        outputPath: tempWavPath,
        durationMs: metadata.durationMs
      };
    } catch (error) {
      if (existsSync(tempWavPath)) {
        try {
          unlinkSync(tempWavPath);
        } catch {
          // Best-effort cleanup of invalid temp output
        }
      }

      if (error instanceof OperationalError) {
        throw error;
      }

      const reason = error instanceof Error ? error.message : String(error);
      appLogger.error('TTS', 'Piper synthesis failed', { voiceId, speed, reason });
      throw new OperationalError(`Sintesis suara TTS gagal: ${reason}`);
    } finally {
      this.isSynthesizing = false;
    }
  }

  private runPiperProcess(
    binaryPath: string,
    modelPath: string,
    outputPath: string,
    text: string,
    lengthScale: string
  ): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const child = spawn(
        binaryPath,
        ['--model', modelPath, '--output_file', outputPath, '--length_scale', lengthScale],
        {
          cwd: dirname(binaryPath),
          stdio: ['pipe', 'pipe', 'pipe']
        }
      );

      let stderr = '';
      let settled = false;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          child.kill('SIGKILL');
          reject(new Error(`Proses sintesis TTS melebihi batas waktu ${this.timeoutMs} ms.`));
        }
      }, this.timeoutMs);

      child.stderr.on('data', (chunk: Buffer | string) => {
        stderr += String(chunk);
      });

      child.on('error', (error) => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(error);
        }
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        if (settled) {
          return;
        }
        settled = true;

        if (code !== 0) {
          reject(new Error(`Piper exited with code ${code}: ${stderr.trim() || 'unknown error'}`));
          return;
        }

        resolve();
      });

      child.stdin.write(`${text}\n`);
      child.stdin.end();
    });
  }
}
