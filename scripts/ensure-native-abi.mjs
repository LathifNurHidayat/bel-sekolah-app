import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import console from 'node:console';
import { closeSync, existsSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';

const NATIVE_MODULE_PATH = join(
  process.cwd(),
  'node_modules',
  'better-sqlite3',
  'build',
  'Release',
  'better_sqlite3.node'
);

function isHostCompatibleBinary(filePath) {
  if (!existsSync(filePath)) {
    return false;
  }

  const header = Buffer.alloc(4);
  const fd = openSync(filePath, 'r');
  try {
    const bytesRead = readSync(fd, header, 0, 4, 0);
    if (bytesRead < 4) {
      return false;
    }
  } finally {
    closeSync(fd);
  }

  if (process.platform === 'linux') {
    return header[0] === 0x7f && header[1] === 0x45 && header[2] === 0x4c && header[3] === 0x46;
  }

  if (process.platform === 'win32') {
    return header[0] === 0x4d && header[1] === 0x5a;
  }

  if (process.platform === 'darwin') {
    const magic = header.readUInt32BE(0);
    return (
      magic === 0xfeedfacf ||
      magic === 0xcffaedfe ||
      magic === 0xfeedface ||
      magic === 0xcefaedfe ||
      magic === 0xcafebabe ||
      magic === 0xbebafeca
    );
  }

  return true;
}

function runCommand(command, args) {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32'
  });

  if (result.error) {
    throw result.error;
  }

  return result.status ?? 1;
}

if (!isHostCompatibleBinary(NATIVE_MODULE_PATH)) {
  console.info(
    `[native-abi] Restoring better-sqlite3 binary for host platform (${process.platform})...`
  );

  let status = runCommand('npx', ['electron-builder', 'install-app-deps']);
  if (status !== 0 || !isHostCompatibleBinary(NATIVE_MODULE_PATH)) {
    status = runCommand('npx', ['electron-rebuild', '-f', '-w', 'better-sqlite3']);
  }

  if (status !== 0 || !isHostCompatibleBinary(NATIVE_MODULE_PATH)) {
    console.error('[native-abi] Failed to restore host-compatible better-sqlite3 binary.');
    process.exit(1);
  }
}
