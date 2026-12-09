import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { app, BrowserWindow, ipcMain, protocol } from 'electron';
import { appLogger } from '../logging/logger';
import type { AudioPlaybackBackend, AudioPlayRequest } from './audio-backend';

export const AUDIO_MEDIA_SCHEME = 'school-bell-media';

export const AUDIO_WORKER_CHANNELS = {
  READY: 'audio-worker:ready',
  PLAY: 'audio-worker:play',
  STOP: 'audio-worker:stop',
  SET_VOLUME: 'audio-worker:set-volume',
  ENDED: 'audio-worker:ended',
  ERROR: 'audio-worker:error'
} as const;

interface ActivePlayback {
  playbackId: string;
  streamToken: string;
  resolve: () => void;
  reject: (error: Error) => void;
}

interface AuthorizedStream {
  filePath: string;
  mimeType: string;
}

function parseByteRange(rangeHeader: string, fileSize: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) {
    return null;
  }

  const startStr = match[1];
  const endStr = match[2];

  let start = startStr ? Number.parseInt(startStr, 10) : 0;
  let end = endStr ? Number.parseInt(endStr, 10) : fileSize - 1;

  if (!startStr && endStr) {
    const suffixLength = Number.parseInt(endStr, 10);
    start = Math.max(0, fileSize - suffixLength);
    end = fileSize - 1;
  }

  if (
    Number.isNaN(start) ||
    Number.isNaN(end) ||
    start < 0 ||
    end >= fileSize ||
    start > end
  ) {
    return null;
  }

  return { start, end };
}

/**
 * Audio output backend powered by a hidden, sandboxed Electron BrowserWindow
 * using Chromium's native MP3/WAV decoder + Web Audio GainNode.
 */
export class ChromiumAudioBackend implements AudioPlaybackBackend {
  private workerWindow: BrowserWindow | null = null;
  private readyPromise: Promise<void> | null = null;
  private resolveReady: (() => void) | null = null;
  private activePlayback: ActivePlayback | null = null;
  private readonly authorizedStreams = new Map<string, AuthorizedStream>();
  private protocolRegistered = false;
  private listenersRegistered = false;
  private destroyed = false;

  async initialize(): Promise<void> {
    this.destroyed = false;
    this.ensureProtocolHandler();
    this.ensureIpcListeners();
    await this.ensureWorkerReady();
  }

  async play(request: AudioPlayRequest): Promise<void> {
    if (this.destroyed) {
      throw new Error('Audio backend sudah dihentikan.');
    }
    if (this.activePlayback) {
      throw new Error('Playback lain masih berjalan.');
    }

    await this.ensureWorkerReady();
    const worker = this.workerWindow;
    if (!worker || worker.isDestroyed()) {
      throw new Error('Audio worker window tidak tersedia.');
    }

    const playbackId = randomUUID();
    const streamToken = randomUUID();
    this.authorizedStreams.set(streamToken, {
      filePath: request.filePath,
      mimeType: request.mimeType
    });

    return new Promise<void>((resolve, reject) => {
      this.activePlayback = {
        playbackId,
        streamToken,
        resolve: () => {
          this.cleanupPlayback(playbackId);
          resolve();
        },
        reject: (err: Error) => {
          this.cleanupPlayback(playbackId);
          reject(err);
        }
      };

      worker.webContents.send(AUDIO_WORKER_CHANNELS.PLAY, {
        playbackId,
        url: `${AUDIO_MEDIA_SCHEME}://audio/${streamToken}`,
        volume: request.volume
      });
    });
  }

  async stop(): Promise<void> {
    const active = this.activePlayback;
    if (this.workerWindow && !this.workerWindow.isDestroyed()) {
      this.workerWindow.webContents.send(AUDIO_WORKER_CHANNELS.STOP);
    }

    if (active) {
      active.resolve();
    }
  }

  async setVolume(volume: number): Promise<void> {
    if (this.workerWindow && !this.workerWindow.isDestroyed()) {
      this.workerWindow.webContents.send(AUDIO_WORKER_CHANNELS.SET_VOLUME, { volume });
    }
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
    await this.stop();
    this.authorizedStreams.clear();

    if (this.listenersRegistered) {
      ipcMain.removeAllListeners(AUDIO_WORKER_CHANNELS.READY);
      ipcMain.removeAllListeners(AUDIO_WORKER_CHANNELS.ENDED);
      ipcMain.removeAllListeners(AUDIO_WORKER_CHANNELS.ERROR);
      this.listenersRegistered = false;
    }

    if (this.workerWindow && !this.workerWindow.isDestroyed()) {
      this.workerWindow.destroy();
    }
    this.workerWindow = null;
    this.readyPromise = null;
    this.resolveReady = null;
  }

  private cleanupPlayback(playbackId: string): void {
    if (this.activePlayback?.playbackId === playbackId) {
      this.authorizedStreams.delete(this.activePlayback.streamToken);
      this.activePlayback = null;
    }
  }

  private ensureProtocolHandler(): void {
    if (this.protocolRegistered) {
      return;
    }

    protocol.handle(AUDIO_MEDIA_SCHEME, (request) => {
      const url = new URL(request.url);
      if (url.hostname !== 'audio') {
        return new Response('Forbidden', { status: 403 });
      }

      const token = url.pathname.replace(/^\/+/, '');
      const entry = this.authorizedStreams.get(token);
      if (!entry) {
        return new Response('Forbidden', { status: 403 });
      }

      if (!existsSync(entry.filePath)) {
        return new Response('Not Found', { status: 404 });
      }

      const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Range',
        'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges'
      };

      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders });
      }

      const stat = statSync(entry.filePath);
      const fileSize = stat.size;
      const rangeHeader = request.headers.get('range');

      if (rangeHeader) {
        const range = parseByteRange(rangeHeader, fileSize);
        if (!range) {
          return new Response('Range Not Satisfiable', {
            status: 416,
            headers: {
              ...corsHeaders,
              'Content-Range': `bytes */${fileSize}`
            }
          });
        }

        const chunkSize = range.end - range.start + 1;
        const stream = Readable.toWeb(
          createReadStream(entry.filePath, { start: range.start, end: range.end })
        ) as ReadableStream<Uint8Array>;

        return new Response(stream, {
          status: 206,
          headers: {
            ...corsHeaders,
            'Content-Type': entry.mimeType,
            'Content-Length': String(chunkSize),
            'Content-Range': `bytes ${range.start}-${range.end}/${fileSize}`,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-store'
          }
        });
      }

      const stream = Readable.toWeb(createReadStream(entry.filePath)) as ReadableStream<Uint8Array>;
      return new Response(stream, {
        status: 200,
        headers: {
          ...corsHeaders,
          'Content-Type': entry.mimeType,
          'Content-Length': String(fileSize),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store'
        }
      });
    });

    this.protocolRegistered = true;
  }

  private ensureIpcListeners(): void {
    if (this.listenersRegistered) {
      return;
    }

    ipcMain.on(AUDIO_WORKER_CHANNELS.READY, (event) => {
      if (this.workerWindow && event.sender === this.workerWindow.webContents) {
        this.resolveReady?.();
      }
    });

    ipcMain.on(AUDIO_WORKER_CHANNELS.ENDED, (event, payload: { playbackId?: string }) => {
      if (!this.workerWindow || event.sender !== this.workerWindow.webContents) {
        return;
      }
      if (this.activePlayback && payload?.playbackId === this.activePlayback.playbackId) {
        this.activePlayback.resolve();
      }
    });

    ipcMain.on(
      AUDIO_WORKER_CHANNELS.ERROR,
      (event, payload: { playbackId?: string; message?: string }) => {
        if (!this.workerWindow || event.sender !== this.workerWindow.webContents) {
          return;
        }
        if (this.activePlayback && payload?.playbackId === this.activePlayback.playbackId) {
          this.activePlayback.reject(
            new Error(payload?.message || 'Gagal memutar file audio di worker.')
          );
        }
      }
    );

    this.listenersRegistered = true;
  }

  private async ensureWorkerReady(): Promise<void> {
    if (this.workerWindow && !this.workerWindow.isDestroyed() && this.readyPromise) {
      return this.readyPromise;
    }

    this.readyPromise = new Promise<void>((resolve) => {
      this.resolveReady = resolve;
    });

    const worker = new BrowserWindow({
      width: 200,
      height: 200,
      show: false,
      skipTaskbar: true,
      focusable: false,
      webPreferences: {
        preload: join(__dirname, '../preload/audio-worker.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false
      }
    });

    worker.webContents.setAudioMuted(false);

    const rendererDevUrl = process.env['ELECTRON_RENDERER_URL'];
    const isDev = !app.isPackaged && Boolean(rendererDevUrl);
    const csp = isDev
      ? [
          "default-src 'self'",
          `script-src 'self' 'unsafe-inline' ${rendererDevUrl}`,
          `media-src 'self' ${AUDIO_MEDIA_SCHEME}:`,
          `connect-src 'self' ${rendererDevUrl} ws://localhost:* ws://127.0.0.1:*`
        ].join('; ')
      : [
          "default-src 'self'",
          "script-src 'self'",
          `media-src 'self' ${AUDIO_MEDIA_SCHEME}:`,
          "connect-src 'self'"
        ].join('; ');

    worker.webContents.session.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [csp]
        }
      });
    });

    worker.webContents.on('render-process-gone', (_event, details) => {
      appLogger.error('AUDIO', 'Audio worker process exited unexpectedly', {
        reason: details.reason
      });
      if (this.activePlayback) {
        this.activePlayback.reject(new Error(`Audio worker terminated (${details.reason})`));
      }
      this.workerWindow = null;
      this.readyPromise = null;
      this.resolveReady = null;
    });

    this.workerWindow = worker;

    if (isDev && rendererDevUrl) {
      void worker.loadURL(`${rendererDevUrl}/audio-worker/index.html`);
    } else {
      void worker.loadFile(join(__dirname, '../renderer/audio-worker/index.html'));
    }

    return this.readyPromise;
  }
}
