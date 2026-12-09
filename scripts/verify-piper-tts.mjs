import { spawn } from 'node:child_process';
import console from 'node:console';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import process from 'node:process';
import { parseFile } from 'music-metadata';

const SAMPLES = [
  {
    id: 'bel-masuk',
    speed: 1.0,
    text: 'Selamat pagi. Bel masuk pelajaran pertama telah berbunyi. Seluruh siswa dimohon memasuki ruang kelas dengan tertib.'
  },
  {
    id: 'istirahat-cepat',
    speed: 1.15,
    text: 'Perhatian. Waktu istirahat telah tiba. Silakan beristirahat dan kembali tepat waktu.'
  },
  {
    id: 'upacara-lambat',
    speed: 0.9,
    text: 'Pengumuman. Upacara bendera hari Senin akan segera dimulai di lapangan utama.'
  }
];

function getPiperBinaryPath() {
  if (process.platform === 'win32') {
    return join(process.cwd(), 'resources', 'tts', 'bin', 'win-x64', 'piper', 'piper.exe');
  }
  return join(process.cwd(), 'resources', 'tts', 'bin', 'linux-x64', 'piper', 'piper');
}

function runPiperSynthesis(binaryPath, modelPath, outputWavPath, text, speed) {
  return new Promise((resolve, reject) => {
    const lengthScale = (1 / speed).toFixed(3);
    const args = ['--model', modelPath, '--output_file', outputWavPath, '--length_scale', lengthScale];

    const startedAt = performance.now();
    const child = spawn(binaryPath, args, {
      stdio: ['pipe', 'pipe', 'pipe']
    });

    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });

    child.on('error', (error) => {
      reject(error);
    });

    child.on('close', (code) => {
      const elapsedMs = Math.round(performance.now() - startedAt);
      if (code !== 0) {
        reject(new Error(`Piper exited with code ${code}: ${stderr.trim()}`));
        return;
      }
      resolve({ elapsedMs, stderr: stderr.trim() });
    });

    child.stdin.write(`${text}\n`);
    child.stdin.end();
  });
}

async function main() {
  const binaryPath = getPiperBinaryPath();
  const modelPath = join(
    process.cwd(),
    'resources',
    'tts',
    'models',
    'id_ID-news_tts-medium',
    'id_ID-news_tts-medium.onnx'
  );

  if (!existsSync(binaryPath)) {
    throw new Error(`Piper binary not found at ${binaryPath}. Run "npm run tts:setup" first.`);
  }
  if (!existsSync(modelPath)) {
    throw new Error(`Indonesian model not found at ${modelPath}. Run "npm run tts:setup" first.`);
  }

  const outputDir = join(process.cwd(), 'resources', 'tts', 'verification-output');
  mkdirSync(outputDir, { recursive: true });

  console.info(`[tts-verify] Using Piper binary: ${binaryPath}`);
  console.info(`[tts-verify] Using Indonesian model: ${modelPath}`);

  for (const sample of SAMPLES) {
    const outputFile = join(outputDir, `${sample.id}.wav`);
    const { elapsedMs } = await runPiperSynthesis(
      binaryPath,
      modelPath,
      outputFile,
      sample.text,
      sample.speed
    );

    const fileSize = statSync(outputFile).size;
    const metadata = await parseFile(outputFile, { duration: true });
    const durationMs = Math.round((metadata.format.duration ?? 0) * 1000);
    const rtf = durationMs > 0 ? (elapsedMs / durationMs).toFixed(3) : 'n/a';

    if (metadata.format.container !== 'WAVE' || durationMs <= 0) {
      throw new Error(`Invalid synthesized WAV output for ${sample.id}`);
    }

    console.info(
      `[tts-verify] ${sample.id} (speed=${sample.speed}): synth=${elapsedMs}ms, audio=${durationMs}ms, rtf=${rtf}, size=${(fileSize / 1024).toFixed(1)}KB, sampleRate=${metadata.format.sampleRate}Hz -> ${outputFile}`
    );
  }
}

await main();
