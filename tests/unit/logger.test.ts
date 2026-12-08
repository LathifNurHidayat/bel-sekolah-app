import { afterEach, describe, expect, it, vi } from 'vitest';
import { appLogger, resetLoggerForTest } from '../../electron/main/services/logging/logger';

afterEach(() => {
  resetLoggerForTest();
});

describe('appLogger', () => {
  it('formats log entries with category and serialized context', () => {
    const info = vi.fn();
    const warn = vi.fn();
    const error = vi.fn();
    const debug = vi.fn();

    resetLoggerForTest({ info, warn, error, debug });

    appLogger.info('APPLICATION', 'Startup ready', { version: '0.1.0' });
    appLogger.warn('DATABASE', 'Slow query');
    appLogger.error('AUDIO', 'Playback failed', { actionId: 42 });

    expect(info).toHaveBeenCalledWith('[APPLICATION] Startup ready {"version":"0.1.0"}');
    expect(warn).toHaveBeenCalledWith('[DATABASE] Slow query');
    expect(error).toHaveBeenCalledWith('[AUDIO] Playback failed {"actionId":42}');
  });
});
