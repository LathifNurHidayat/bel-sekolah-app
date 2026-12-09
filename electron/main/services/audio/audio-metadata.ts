import { createHash } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname } from 'node:path';
import { OperationalError } from '../../ipc/ipc-handler';

export type SupportedAudioExtension = '.mp3' | '.wav';

export interface AudioMetadataResult {
  extension: SupportedAudioExtension;
  mimeType: string;
  fileSize: number;
  durationMs: number;
  checksum: string;
}

const FORMAT_RULES: Record<
  SupportedAudioExtension,
  { mimeType: string; expectedContainer: string }
> = {
  '.mp3': { mimeType: 'audio/mpeg', expectedContainer: 'MPEG' },
  '.wav': { mimeType: 'audio/wav', expectedContainer: 'WAVE' }
};

async function computeFileChecksum(filePath: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);

    stream.on('data', (chunk) => {
      hash.update(chunk);
    });
    stream.on('end', () => {
      resolve(hash.digest('hex'));
    });
    stream.on('error', (error) => {
      reject(error);
    });
  });
}

/**
 * Validates audio format, decodes container metadata & duration via music-metadata,
 * and computes SHA-256 checksum for duplicate/corruption detection.
 */
export async function inspectAudioFile(filePath: string): Promise<AudioMetadataResult> {
  if (!existsSync(filePath)) {
    throw new OperationalError('File audio sumber tidak ditemukan.');
  }

  const stat = statSync(filePath);
  if (!stat.isFile() || stat.size <= 0) {
    throw new OperationalError('File audio tidak valid atau berukuran kosong.');
  }

  const ext = extname(filePath).toLowerCase();
  if (ext !== '.mp3' && ext !== '.wav') {
    throw new OperationalError(
      `Format file tidak didukung (${ext || 'tanpa ekstensi'}). Gunakan file MP3 atau WAV.`
    );
  }

  const rule = FORMAT_RULES[ext];

  // Dynamic import keeps ESM-only music-metadata compatible with CommonJS Main Process output.
  const { parseFile } = await import('music-metadata');
  let metadata;
  try {
    metadata = await parseFile(filePath, { duration: true });
  } catch {
    throw new OperationalError('File audio rusak atau tidak dapat dibaca.');
  }

  const container = metadata.format.container;
  const durationSeconds = metadata.format.duration;

  if (container !== rule.expectedContainer) {
    throw new OperationalError(
      `Isi file tidak sesuai format ${ext.toUpperCase().slice(1)} atau file rusak.`
    );
  }

  if (
    typeof durationSeconds !== 'number' ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0
  ) {
    throw new OperationalError('Durasi audio tidak valid atau file audio rusak.');
  }

  const checksum = await computeFileChecksum(filePath);

  return {
    extension: ext,
    mimeType: rule.mimeType,
    fileSize: stat.size,
    durationMs: Math.max(1, Math.round(durationSeconds * 1000)),
    checksum
  };
}
