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
import { registerScheduleHandlers, type ScheduleIpcDependencies } from './schedule-handlers';
import { registerBackupHandlers, type BackupIpcDependencies } from './backup-handlers';
import { registerSchedulerHandlers, type SchedulerIpcDependencies } from './scheduler-handlers';
import { registerSettingsHandlers, type SettingsIpcDependencies } from './settings-handlers';

export type RootIpcDependencies = AppIpcDependencies &
  AudioIpcDependencies &
  PlaylistIpcDependencies &
  AnnouncementIpcDependencies &
  ScheduleProfileIpcDependencies &
  ScheduleIpcDependencies &
  SchedulerIpcDependencies &
  SettingsIpcDependencies &
  BackupIpcDependencies;

export function registerIpcHandlers(deps: RootIpcDependencies): void {
  registerAppHandlers(deps);
  registerAudioHandlers(deps);
  registerPlaylistHandlers(deps);
  registerAnnouncementHandlers(deps);
  registerScheduleProfileHandlers(deps);
  registerScheduleHandlers(deps);
  registerSchedulerHandlers(deps);
  registerSettingsHandlers(deps);
  registerBackupHandlers(deps);
}
