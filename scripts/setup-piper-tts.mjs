import { spawnSync } from 'node:child_process';
import console from 'node:console';
import {
  chmodSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync
} from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const PIPER_RELEASE_TAG = '2023.11.14-2';

const ASSETS = {
  linux: {
    url: `https://github.com/rhasspy/piper/releases/download/${PIPER_RELEASE_TAG}/piper_linux_x86_64.tar.gz`,
    archiveName: 'piper_linux_x86_64.tar.gz',
    targetDir: join('resources', 'tts', 'bin', 'linux-x64'),
    binaryRelativePath: join('piper', 'piper')
  },
  win: {
    url: `https://github.com/rhasspy/piper/releases/download/${PIPER_RELEASE_TAG}/piper_windows_amd64.zip`,
    archiveName: 'piper_windows_amd64.zip',
    targetDir: join('resources', 'tts', 'bin', 'win-x64'),
    binaryRelativePath: join('piper', 'piper.exe')
  },
  modelFiles: [
    {
      url: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/id/id_ID/news_tts/medium/id_ID-news_tts-medium.onnx',
      fileName: 'id_ID-news_tts-medium.onnx'
    },
    {
      url: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/id/id_ID/news_tts/medium/id_ID-news_tts-medium.onnx.json',
      fileName: 'id_ID-news_tts-medium.onnx.json'
    },
    {
      url: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/id/id_ID/news_tts/medium/MODEL_CARD',
      fileName: 'MODEL_CARD'
    }
  ]
};

function parseArgs(argv) {
  let platform = 'all';
  let force = false;

  for (const arg of argv) {
    if (arg === '--force') {
      force = true;
    } else if (arg.startsWith('--platform=')) {
      const value = arg.slice('--platform='.length);
      if (value === 'linux' || value === 'win' || value === 'all') {
        platform = value;
      } else {
        throw new Error(`Invalid --platform value: ${value}. Use linux, win, or all.`);
      }
    }
  }

  return { platform, force };
}

async function downloadFile(url, destinationPath) {
  const response = await globalThis.fetch(url, { redirect: 'follow' });
  if (!response.ok || !response.body) {
    throw new Error(`Failed to download ${url}: HTTP ${response.status} ${response.statusText}`);
  }

  const nodeStream = Readable.fromWeb(response.body);
  await pipeline(nodeStream, createWriteStream(destinationPath));
}

function runExtract(archivePath, outputDir) {
  mkdirSync(outputDir, { recursive: true });

  if (archivePath.endsWith('.tar.gz')) {
    const res = spawnSync('tar', ['-xzf', archivePath, '-C', outputDir], { stdio: 'inherit' });
    if (res.status !== 0) {
      throw new Error(`Failed to extract ${archivePath} with tar.`);
    }
    return;
  }

  if (archivePath.endsWith('.zip')) {
    if (process.platform === 'win32') {
      const res = spawnSync('tar', ['-xf', archivePath, '-C', outputDir], { stdio: 'inherit' });
      if (res.status === 0) {
        return;
      }
    } else {
      const unzipRes = spawnSync('unzip', ['-q', '-o', archivePath, '-d', outputDir], {
        stdio: 'inherit'
      });
      if (unzipRes.status === 0) {
        return;
      }
      const pyRes = spawnSync('python3', ['-m', 'zipfile', '-e', archivePath, outputDir], {
        stdio: 'inherit'
      });
      if (pyRes.status === 0) {
        return;
      }
    }
    throw new Error(`Failed to extract ${archivePath}. Ensure unzip, python3, or tar is available.`);
  }
}

async function ensureEngineBinary(platformKey, tempDir, force) {
  const asset = ASSETS[platformKey];
  const rootDir = process.cwd();
  const targetDir = join(rootDir, asset.targetDir);
  const binaryPath = join(targetDir, asset.binaryRelativePath);

  if (!force && existsSync(binaryPath)) {
    console.info(`[tts-setup] Piper (${platformKey}) already present at ${binaryPath}`);
    return;
  }

  if (force && existsSync(targetDir)) {
    rmSync(targetDir, { recursive: true, force: true });
  }

  const archivePath = join(tempDir, asset.archiveName);
  console.info(`[tts-setup] Downloading Piper (${platformKey}) from ${asset.url}...`);
  await downloadFile(asset.url, archivePath);

  console.info(`[tts-setup] Extracting ${asset.archiveName}...`);
  runExtract(archivePath, targetDir);

  if (!existsSync(binaryPath)) {
    throw new Error(`Expected Piper binary not found after extraction: ${binaryPath}`);
  }

  if (platformKey === 'linux' && process.platform !== 'win32') {
    chmodSync(binaryPath, 0o755);
  }

  console.info(
    `[tts-setup] Piper (${platformKey}) ready (${readdirSync(join(targetDir, 'piper')).length} top-level entries).`
  );
}

async function ensureIndonesianModel(force) {
  const modelDir = join(process.cwd(), 'resources', 'tts', 'models', 'id_ID-news_tts-medium');
  mkdirSync(modelDir, { recursive: true });

  for (const file of ASSETS.modelFiles) {
    const dest = join(modelDir, file.fileName);
    if (!force && existsSync(dest) && statSync(dest).size > 0) {
      console.info(`[tts-setup] Model file already present: ${file.fileName}`);
      continue;
    }

    console.info(`[tts-setup] Downloading ${file.fileName}...`);
    await downloadFile(file.url, dest);
    console.info(
      `[tts-setup] Saved ${file.fileName} (${(statSync(dest).size / (1024 * 1024)).toFixed(2)} MB)`
    );
  }
}

async function main() {
  const { platform, force } = parseArgs(process.argv.slice(2));
  const tempDir = join(process.cwd(), 'resources', 'tts', '.tmp');
  mkdirSync(tempDir, { recursive: true });

  try {
    if (platform === 'linux' || platform === 'all') {
      await ensureEngineBinary('linux', tempDir, force);
    }
    if (platform === 'win' || platform === 'all') {
      await ensureEngineBinary('win', tempDir, force);
    }
    await ensureIndonesianModel(force);
    console.info('[tts-setup] All requested Piper TTS assets are ready.');
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

await main();
