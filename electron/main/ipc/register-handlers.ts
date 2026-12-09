import { registerAppHandlers, type AppIpcDependencies } from './app-handlers';
import { registerAudioHandlers, type AudioIpcDependencies } from './audio-handlers';

export type RootIpcDependencies = AppIpcDependencies & AudioIpcDependencies;

export function registerIpcHandlers(deps: RootIpcDependencies): void {
  registerAppHandlers(deps);
  registerAudioHandlers(deps);
}
