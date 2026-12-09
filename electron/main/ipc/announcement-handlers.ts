import { IPC_CHANNELS } from '@shared/constants/ipc';
import type { AnnouncementItem, AudioPlaybackState, TtsVoiceItem } from '@shared/contracts/ipc';
import {
  announcementCreateInputSchema,
  announcementIdInputSchema,
  announcementUpdateInputSchema,
  emptyInputSchema
} from '@shared/schemas/ipc';
import type { AnnouncementService } from '../services/tts/announcement-service';
import { registerValidatedHandler } from './ipc-handler';

export interface AnnouncementIpcDependencies {
  announcementService: AnnouncementService;
}

export function registerAnnouncementHandlers(deps: AnnouncementIpcDependencies): void {
  registerValidatedHandler(
    IPC_CHANNELS.ANNOUNCEMENT_LIST,
    emptyInputSchema,
    (): AnnouncementItem[] => deps.announcementService.listAnnouncements()
  );

  registerValidatedHandler(
    IPC_CHANNELS.ANNOUNCEMENT_VOICES,
    emptyInputSchema,
    (): TtsVoiceItem[] => deps.announcementService.listVoices()
  );

  registerValidatedHandler(
    IPC_CHANNELS.ANNOUNCEMENT_CREATE,
    announcementCreateInputSchema,
    (input): AnnouncementItem =>
      deps.announcementService.createAnnouncement({
        name: input.name,
        textContent: input.textContent,
        language: input.language,
        voiceId: input.voiceId,
        speed: input.speed
      })
  );

  registerValidatedHandler(
    IPC_CHANNELS.ANNOUNCEMENT_UPDATE,
    announcementUpdateInputSchema,
    (input): AnnouncementItem =>
      deps.announcementService.updateAnnouncement({
        id: input.id,
        name: input.name,
        textContent: input.textContent,
        language: input.language,
        voiceId: input.voiceId,
        speed: input.speed
      })
  );

  registerValidatedHandler(
    IPC_CHANNELS.ANNOUNCEMENT_DELETE,
    announcementIdInputSchema,
    (input): { id: number } => deps.announcementService.deleteAnnouncement(input.id)
  );

  registerValidatedHandler(
    IPC_CHANNELS.ANNOUNCEMENT_GENERATE,
    announcementIdInputSchema,
    (input): Promise<AnnouncementItem> =>
      deps.announcementService.generateAnnouncementAudio(input.id)
  );

  registerValidatedHandler(
    IPC_CHANNELS.ANNOUNCEMENT_PREVIEW,
    announcementIdInputSchema,
    (input): Promise<AudioPlaybackState> => deps.announcementService.previewAnnouncement(input.id)
  );
}
