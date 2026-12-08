import { join } from 'node:path';

export type LogCategory =
  | 'APPLICATION'
  | 'DATABASE'
  | 'SCHEDULER'
  | 'AUDIO'
  | 'TTS'
  | 'BACKUP';

export interface LogContext {
  [key: string]: unknown;
}

interface LogSink {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
  debug(message: string): void;
}

const consoleSink: LogSink = {
  info: (message) => console.info(message),
  warn: (message) => console.warn(message),
  error: (message) => console.error(message),
  debug: (message) => console.debug(message)
};

let activeSink: LogSink = consoleSink;

function formatLogMessage(category: LogCategory, message: string, context?: LogContext): string {
  if (!context || Object.keys(context).length === 0) {
    return `[${category}] ${message}`;
  }

  try {
    return `[${category}] ${message} ${JSON.stringify(context)}`;
  } catch {
    return `[${category}] ${message} [unserializable-context]`;
  }
}

/**
 * Configures electron-log for the Electron Main Process.
 * Loaded dynamically so unit tests running under ELECTRON_RUN_AS_NODE can import logger safely.
 */
export async function initializeLogger(logsDir: string, isPackaged: boolean): Promise<void> {
  const { default: electronLog } = await import('electron-log/main');

  electronLog.initialize();
  electronLog.transports.file.resolvePathFn = () => join(logsDir, 'main.log');
  electronLog.transports.file.maxSize = 5 * 1024 * 1024;
  electronLog.transports.file.level = isPackaged ? 'info' : 'debug';
  electronLog.transports.console.level = isPackaged ? 'warn' : 'debug';

  activeSink = electronLog;
}

/** Resets logger sink to console (primarily for isolated testing). */
export function resetLoggerForTest(customSink?: LogSink): void {
  activeSink = customSink ?? consoleSink;
}

export const appLogger = {
  info(category: LogCategory, message: string, context?: LogContext): void {
    activeSink.info(formatLogMessage(category, message, context));
  },
  warn(category: LogCategory, message: string, context?: LogContext): void {
    activeSink.warn(formatLogMessage(category, message, context));
  },
  error(category: LogCategory, message: string, context?: LogContext): void {
    activeSink.error(formatLogMessage(category, message, context));
  },
  debug(category: LogCategory, message: string, context?: LogContext): void {
    activeSink.debug(formatLogMessage(category, message, context));
  }
};
