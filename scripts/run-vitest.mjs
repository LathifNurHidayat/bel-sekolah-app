import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import process from 'node:process';

const require = createRequire(import.meta.url);
const electronBinaryPath = require('electron');

if (typeof electronBinaryPath !== 'string' || electronBinaryPath.length === 0) {
  throw new Error('Electron binary path could not be resolved.');
}

const result = spawnSync(
  electronBinaryPath,
  ['node_modules/vitest/vitest.mjs', ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1'
    }
  }
);

if (result.error) {
  throw result.error;
}

process.exit(result.status ?? 1);
