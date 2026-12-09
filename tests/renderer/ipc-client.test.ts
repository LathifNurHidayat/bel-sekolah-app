import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SchoolBellAPI } from '@shared/contracts/api';
import { ipcClient, isIpcBridgeAvailable } from '@/lib/ipc-client';

const globalWithWindow = globalThis as unknown as { window?: { schoolBellAPI?: SchoolBellAPI } };
const originalWindow = globalWithWindow.window;

afterEach(() => {
  if (originalWindow === undefined) {
    delete globalWithWindow.window;
  } else {
    globalWithWindow.window = originalWindow;
  }
});

describe('ipcClient', () => {
  it('returns SYSTEM_ERROR when Electron preload bridge is unavailable', async () => {
    delete globalWithWindow.window;

    expect(isIpcBridgeAvailable()).toBe(false);
    expect(ipcClient.app.getRuntimeInfo()).toBeNull();

    const status = await ipcClient.app.getStatus();
    expect(status).toEqual({
      ok: false,
      error: {
        code: 'SYSTEM_ERROR',
        message: 'Electron preload bridge tidak tersedia.'
      }
    });

    const ping = await ipcClient.system.ping({ message: 'halo' });
    expect(ping).toEqual({
      ok: false,
      error: {
        code: 'SYSTEM_ERROR',
        message: 'Electron preload bridge tidak tersedia.'
      }
    });
  });

  it('forwards requests to window.schoolBellAPI when available', async () => {
    const idleState = {
      status: 'idle' as const,
      volume: 80,
      currentFilePath: null,
      lastError: null
    };

    const mockApi: SchoolBellAPI = {
      app: {
        getRuntimeInfo: vi.fn(() => ({
          name: 'School Bell Scheduler',
          platform: 'linux' as const,
          versions: { electron: '39.8.10', chrome: '142.0.0.0', node: '22.0.0' }
        })),
        getStatus: vi.fn(async () => ({
          ok: true as const,
          data: {
            appName: 'School Bell Scheduler',
            version: '0.1.0',
            platform: 'linux' as const,
            isPackaged: false,
            userDataPath: '/tmp/school-bell',
            logsDir: '/tmp/school-bell/logs',
            databaseReady: true,
            schemaVersion: 1,
            uptimeSeconds: 12
          }
        }))
      },
      system: {
        ping: vi.fn(async (input) => ({
          ok: true as const,
          data: {
            reply: `Main process menerima: ${input.message}`,
            receivedAt: '2026-12-09T00:00:00.000Z'
          }
        }))
      },
      audio: {
        list: vi.fn(async () => ({ ok: true as const, data: [] })),
        import: vi.fn(async () => ({ ok: true as const, data: null })),
        rename: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not found' }
        })),
        delete: vi.fn(async () => ({ ok: true as const, data: { id: 1 } })),
        preview: vi.fn(async () => ({ ok: true as const, data: idleState })),
        stop: vi.fn(async () => ({ ok: true as const, data: idleState })),
        setVolume: vi.fn(async () => ({ ok: true as const, data: idleState })),
        getState: vi.fn(async () => ({ ok: true as const, data: idleState })),
        onStateChanged: vi.fn(() => () => {})
      },
      playlist: {
        list: vi.fn(async () => ({ ok: true as const, data: [] })),
        create: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        update: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        delete: vi.fn(async () => ({ ok: true as const, data: { id: 1 } })),
        addItem: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        removeItem: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        reorderItems: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        preview: vi.fn(async () => ({ ok: true as const, data: idleState }))
      },
      announcement: {
        list: vi.fn(async () => ({ ok: true as const, data: [] })),
        listVoices: vi.fn(async () => ({ ok: true as const, data: [] })),
        create: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        update: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        delete: vi.fn(async () => ({ ok: true as const, data: { id: 1 } })),
        generate: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        preview: vi.fn(async () => ({ ok: true as const, data: idleState }))
      },
      scheduleProfile: {
        list: vi.fn(async () => ({ ok: true as const, data: [] })),
        create: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        update: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        setActive: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        delete: vi.fn(async () => ({ ok: true as const, data: { id: 1 } })),
        resolveForDate: vi.fn(async () => ({ ok: true as const, data: null })),
        createPeriod: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        updatePeriod: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        setPeriodActive: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        deletePeriod: vi.fn(async () => ({ ok: true as const, data: { id: 1 } }))
      },
      schedule: {
        list: vi.fn(async () => ({ ok: true as const, data: [] })),
        create: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        update: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        setActive: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        delete: vi.fn(async () => ({ ok: true as const, data: { id: 1 } })),
        addAction: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        updateAction: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        removeAction: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        reorderActions: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        previewActions: vi.fn(async () => ({ ok: true as const, data: idleState }))
      },
      scheduler: {
        getState: vi.fn(async () => ({
          ok: true as const,
          data: {
            status: 'stopped' as const,
            activeProfileForToday: null,
            nextEvent: null,
            lastExecution: null,
            recoveredInterruptedCount: 0,
            lastCalculatedAt: null,
            lastError: null
          }
        })),
        start: vi.fn(async () => ({
          ok: true as const,
          data: {
            status: 'running' as const,
            activeProfileForToday: null,
            nextEvent: null,
            lastExecution: null,
            recoveredInterruptedCount: 0,
            lastCalculatedAt: null,
            lastError: null
          }
        })),
        stop: vi.fn(async () => ({
          ok: true as const,
          data: {
            status: 'stopped' as const,
            activeProfileForToday: null,
            nextEvent: null,
            lastExecution: null,
            recoveredInterruptedCount: 0,
            lastCalculatedAt: null,
            lastError: null
          }
        })),
        recalculate: vi.fn(async () => ({
          ok: true as const,
          data: {
            status: 'running' as const,
            activeProfileForToday: null,
            nextEvent: null,
            lastExecution: null,
            recoveredInterruptedCount: 0,
            lastCalculatedAt: null,
            lastError: null
          }
        })),
        listExecutions: vi.fn(async () => ({ ok: true as const, data: [] })),
        onStateChanged: vi.fn(() => () => {})
      },
      settings: {
        get: vi.fn(async () => ({
          ok: true as const,
          data: {
            masterVolume: 80,
            timezone: 'Asia/Jakarta',
            systemTimezone: 'Asia/Jakarta',
            startMinimized: false,
            minimizeToTray: true,
            autostart: false
          }
        })),
        update: vi.fn(async () => ({
          ok: true as const,
          data: {
            masterVolume: 75,
            timezone: 'Asia/Jakarta',
            systemTimezone: 'Asia/Jakarta',
            startMinimized: false,
            minimizeToTray: true,
            autostart: false
          }
        })),
        getStorageInfo: vi.fn(async () => ({
          ok: true as const,
          data: {
            userDataPath: '/tmp/school-bell',
            databaseFile: '/tmp/school-bell/database/school-bell.sqlite',
            databaseBytes: 4096,
            audioBytes: 0,
            importedAudioCount: 0,
            generatedTtsCount: 0,
            backupBytes: 0,
            backupCount: 0,
            logsBytes: 0,
            totalBytes: 4096,
            audioCount: 0,
            announcementCount: 0
          }
        }))
      },
      backup: {
        list: vi.fn(async () => ({ ok: true as const, data: [] })),
        create: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        exportToFile: vi.fn(async () => ({ ok: true as const, data: null })),
        selectAndInspect: vi.fn(async () => ({ ok: true as const, data: null })),
        inspectLocal: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        restore: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'OPERATIONAL_ERROR' as const, message: 'Not implemented' }
        })),
        delete: vi.fn(async () => ({ ok: true as const, data: { fileName: 'test.zip' } }))
      }
    };

    globalWithWindow.window = { schoolBellAPI: mockApi };

    expect(isIpcBridgeAvailable()).toBe(true);
    expect(ipcClient.app.getRuntimeInfo()?.name).toBe('School Bell Scheduler');

    const status = await ipcClient.app.getStatus();
    expect(status.ok).toBe(true);

    const ping = await ipcClient.system.ping({ message: 'tes' });
    expect(mockApi.system.ping).toHaveBeenCalledWith({ message: 'tes' });
    expect(ping.ok).toBe(true);

    const list = await ipcClient.audio.list();
    expect(list).toEqual({ ok: true, data: [] });

    const schedules = await ipcClient.schedule.list({ profileId: 1 });
    expect(mockApi.schedule.list).toHaveBeenCalledWith({ profileId: 1 });
    expect(schedules).toEqual({ ok: true, data: [] });

    const schedState = await ipcClient.scheduler.getState();
    expect(schedState.ok).toBe(true);

    const settingsRes = await ipcClient.settings.get();
    expect(settingsRes.ok).toBe(true);

    const backupListRes = await ipcClient.backup.list();
    expect(backupListRes).toEqual({ ok: true, data: [] });
  });
});
