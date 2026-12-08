import { describe, expect, it, vi } from 'vitest';
import { ApplicationLifecycleService } from '../../electron/main/services/lifecycle/app-lifecycle-service';
import { resetLoggerForTest } from '../../electron/main/services/logging/logger';

describe('ApplicationLifecycleService', () => {
  it('tracks quitting state transitions', () => {
    const lifecycle = new ApplicationLifecycleService();

    expect(lifecycle.isApplicationQuitting()).toBe(false);
    lifecycle.markQuitting();
    expect(lifecycle.isApplicationQuitting()).toBe(true);
  });

  it('executes shutdown hooks once in LIFO order and isolates hook failures', async () => {
    const lifecycle = new ApplicationLifecycleService();
    const order: string[] = [];
    const errorSink = vi.fn();

    resetLoggerForTest({
      info: vi.fn(),
      warn: vi.fn(),
      error: errorSink,
      debug: vi.fn()
    });

    lifecycle.registerShutdownHook('database', () => {
      order.push('database');
    });
    lifecycle.registerShutdownHook('tray', () => {
      order.push('tray');
      throw new Error('tray cleanup error');
    });
    lifecycle.registerShutdownHook('scheduler', async () => {
      order.push('scheduler');
    });

    await lifecycle.runShutdownHooks();
    await lifecycle.runShutdownHooks();

    expect(order).toEqual(['scheduler', 'tray', 'database']);
    expect(errorSink).toHaveBeenCalledOnce();

    resetLoggerForTest();
  });
});
