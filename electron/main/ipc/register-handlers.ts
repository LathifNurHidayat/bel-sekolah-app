import { registerAppHandlers, type AppIpcDependencies } from './app-handlers';

export function registerIpcHandlers(deps: AppIpcDependencies): void {
  registerAppHandlers(deps);
}
