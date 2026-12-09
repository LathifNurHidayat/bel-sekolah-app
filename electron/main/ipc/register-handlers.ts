import { registerAppHandlers, type AppIpcDependencies } from './app-handlers';
import {
  registerAudioPrototypeHandlers,
  type AudioPrototypeIpcDependencies
} from './audio-prototype-handlers';

export type RootIpcDependencies = AppIpcDependencies & AudioPrototypeIpcDependencies;

export function registerIpcHandlers(deps: RootIpcDependencies): void {
  registerAppHandlers(deps);
  registerAudioPrototypeHandlers(deps);
}
