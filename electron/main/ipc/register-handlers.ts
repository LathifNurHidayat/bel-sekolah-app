import {
  registerAnnouncementHandlers,
  type AnnouncementIpcDependencies
} from './announcement-handlers';
import { registerAppHandlers, type AppIpcDependencies } from './app-handlers';
import { registerAudioHandlers, type AudioIpcDependencies } from './audio-handlers';
import { registerPlaylistHandlers, type PlaylistIpcDependencies } from './playlist-handlers';
import {
  registerScheduleProfileHandlers,
  type ScheduleProfileIpcDependencies
} from './schedule-profile-handlers';

export type RootIpcDependencies = AppIpcDependencies &
  AudioIpcDependencies &
  PlaylistIpcDependencies &
  AnnouncementIpcDependencies &
  ScheduleProfileIpcDependencies;

export function registerIpcHandlers(deps: RootIpcDependencies): void {
  registerAppHandlers(deps);
  registerAudioHandlers(deps);
  registerPlaylistHandlers(deps);
  registerAnnouncementHandlers(deps);
  registerScheduleProfileHandlers(deps);
}
