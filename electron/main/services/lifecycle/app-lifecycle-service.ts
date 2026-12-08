import { appLogger } from '../logging/logger';

export interface ShutdownHook {
  name: string;
  handler: () => Promise<void> | void;
}

/** Coordinates application quitting state and ordered resource teardown. */
export class ApplicationLifecycleService {
  private quitting = false;
  private shutdownPromise: Promise<void> | null = null;
  private readonly shutdownHooks: ShutdownHook[] = [];

  isApplicationQuitting(): boolean {
    return this.quitting;
  }

  markQuitting(): void {
    this.quitting = true;
  }

  /** Registers a cleanup hook; hooks run in LIFO order during shutdown. */
  registerShutdownHook(name: string, handler: () => Promise<void> | void): void {
    this.shutdownHooks.push({ name, handler });
  }

  /** Executes registered shutdown hooks once in LIFO order, isolating individual hook errors. */
  async runShutdownHooks(): Promise<void> {
    if (this.shutdownPromise) {
      return this.shutdownPromise;
    }

    this.shutdownPromise = (async () => {
      const hooks = [...this.shutdownHooks].reverse();

      for (const hook of hooks) {
        try {
          await hook.handler();
        } catch (error) {
          appLogger.error('APPLICATION', 'Shutdown hook failed', {
            hook: hook.name,
            reason: error instanceof Error ? error.message : String(error)
          });
        }
      }
    })();

    return this.shutdownPromise;
  }
}
