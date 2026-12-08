import { ipcMain } from 'electron';
import { z } from 'zod';
import type { IpcChannel } from '@shared/constants/ipc';
import type { IpcResponse } from '@shared/contracts/ipc';
import { appLogger } from '../services/logging/logger';

/** Represents expected business or operational failures safe to display to the user. */
export class OperationalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OperationalError';
  }
}

function formatZodIssues(issues: readonly z.core.$ZodIssue[]): Record<string, string[]> {
  const details: Record<string, string[]> = {};

  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_root';
    const existing = details[key];
    if (existing) {
      existing.push(issue.message);
    } else {
      details[key] = [issue.message];
    }
  }

  return details;
}

/** Validates an IPC payload with Zod and maps errors into a structured IpcResponse. */
export async function executeValidatedIpc<TSchema extends z.ZodType, TOutput>(
  schema: TSchema,
  rawInput: unknown,
  handler: (input: z.infer<TSchema>) => Promise<TOutput> | TOutput
): Promise<IpcResponse<TOutput>> {
  const parsed = schema.safeParse(rawInput);

  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Input tidak valid.',
        details: formatZodIssues(parsed.error.issues)
      }
    };
  }

  try {
    const data = await handler(parsed.data);
    return { ok: true, data };
  } catch (error) {
    if (error instanceof OperationalError) {
      return {
        ok: false,
        error: {
          code: 'OPERATIONAL_ERROR',
          message: error.message
        }
      };
    }

    appLogger.error('APPLICATION', 'Unhandled IPC internal error', {
      reason: error instanceof Error ? error.message : String(error)
    });
    return {
      ok: false,
      error: {
        code: 'SYSTEM_ERROR',
        message: 'Terjadi kesalahan internal pada aplikasi.'
      }
    };
  }
}

/** Registers an ipcMain.handle endpoint backed by Zod input validation. */
export function registerValidatedHandler<TSchema extends z.ZodType, TOutput>(
  channel: IpcChannel,
  schema: TSchema,
  handler: (input: z.infer<TSchema>) => Promise<TOutput> | TOutput
): void {
  ipcMain.handle(channel, (_event, rawInput: unknown) =>
    executeValidatedIpc(schema, rawInput, handler)
  );
}
