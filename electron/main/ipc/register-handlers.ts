import {
  registerAnnouncementHandlers,
  type AnnouncementIpcDependencies
} from './announcement-handlers';
import { registerAppHandlers, type AppIpcDependencies } from './app-handlers';
import { registerAudioHandlers, type AudioIpcDependencies } from './audio-handlers';
import { registerPlaylistHandlers, type PlaylistIpcDependencies } from './playlist-handlers';

export type RootIpcDependencies = AppIpcDependencies &
  AudioIpcDependencies &
  PlaylistIpcDependencies &
  AnnouncementIpcDependencies;

export function registerIpcHandlers(deps: RootIpcDependencies): void {
  registerAppHandlers(deps);
  registerAudioHandlers(deps);
  registerPlaylistHandlers(deps);
  registerAnnouncementHandlers(deps);
}
