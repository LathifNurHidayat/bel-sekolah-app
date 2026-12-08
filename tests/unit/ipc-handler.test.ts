import { describe, expect, it, vi } from 'vitest';
import { systemPingInputSchema } from '@shared/schemas/ipc';
import { executeValidatedIpc, OperationalError } from '../../electron/main/ipc/ipc-handler';

describe('executeValidatedIpc', () => {
  it('validates and trims valid input before invoking the handler', async () => {
    const handler = vi.fn((input: { message: string }) => ({ echoed: input.message }));

    const result = await executeValidatedIpc(
      systemPingInputSchema,
      { message: '  Bel masuk siap  ' },
      handler
    );

    expect(handler).toHaveBeenCalledWith({ message: 'Bel masuk siap' });
    expect(result).toEqual({
      ok: true,
      data: { echoed: 'Bel masuk siap' }
    });
  });

  it('returns VALIDATION_ERROR without calling handler for empty or invalid payloads', async () => {
    const handler = vi.fn();

    const emptyResult = await executeValidatedIpc(
      systemPingInputSchema,
      { message: '   ' },
      handler
    );

    expect(handler).not.toHaveBeenCalled();
    expect(emptyResult.ok).toBe(false);
    if (!emptyResult.ok) {
      expect(emptyResult.error.code).toBe('VALIDATION_ERROR');
      expect(emptyResult.error.details?.message).toBeDefined();
    }

    const tooLongResult = await executeValidatedIpc(
      systemPingInputSchema,
      { message: 'a'.repeat(201) },
      handler
    );

    expect(handler).not.toHaveBeenCalled();
    expect(tooLongResult.ok).toBe(false);
    if (!tooLongResult.ok) {
      expect(tooLongResult.error.code).toBe('VALIDATION_ERROR');
      expect(tooLongResult.error.details?.message).toBeDefined();
    }
  });

  it('maps OperationalError to OPERATIONAL_ERROR with its message', async () => {
    const result = await executeValidatedIpc(
      systemPingInputSchema,
      { message: 'test' },
      () => {
        throw new OperationalError('Audio sedang diputar.');
      }
    );

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'OPERATIONAL_ERROR',
        message: 'Audio sedang diputar.'
      }
    });
  });

  it('masks unexpected system errors without leaking internal messages', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await executeValidatedIpc(
      systemPingInputSchema,
      { message: 'test' },
      () => {
        throw new Error('SQLITE_CANTOPEN: /secret/internal/path');
      }
    );

    expect(consoleSpy).toHaveBeenCalledOnce();
    expect(result).toEqual({
      ok: false,
      error: {
        code: 'SYSTEM_ERROR',
        message: 'Terjadi kesalahan internal pada aplikasi.'
      }
    });

    consoleSpy.mockRestore();
  });
});
