import { BrowserWindow, dialog } from 'electron';
import { IPC_CHANNELS } from '@shared/constants/ipc';
import type { AudioItem, AudioPlaybackState } from '@shared/contracts/ipc';
import {
  audioIdInputSchema,
  audioRenameInputSchema,
  audioSetVolumeInputSchema,
  emptyInputSchema
} from '@shared/schemas/ipc';
import type { AudioEngineService } from '../services/audio/audio-engine-service';
import type { AudioLibraryService } from '../services/audio/audio-library-service';
import { registerValidatedHandler } from './ipc-handler';

export interface AudioIpcDependencies {
  audioLibraryService: AudioLibraryService;
  audioEngineService: AudioEngineService;
  getMainWindow: () => BrowserWindow | null;
}

export function registerAudioHandlers(deps: AudioIpcDependencies): void {
  registerValidatedHandler(IPC_CHANNELS.AUDIO_LIST, emptyInputSchema, (): AudioItem[] =>
    deps.audioLibraryService.listAudio()
  );

  registerValidatedHandler(
    IPC_CHANNELS.AUDIO_IMPORT,
    emptyInputSchema,
    async (): Promise<AudioItem | null> => {
      const parentWindow = deps.getMainWindow();
      const dialogOptions: Electron.OpenDialogOptions = {
        title: 'Impor File Audio (MP3 / WAV)',
        properties: ['openFile'],
        filters: [{ name: 'Audio Files (MP3, WAV)', extensions: ['mp3', 'wav'] }]
      };

      const result = parentWindow
        ? await dialog.showOpenDialog(parentWindow, dialogOptions)
        : await dialog.showOpenDialog(dialogOptions);

      if (result.canceled || result.filePaths.length === 0) {
        return null;
      }

      const selectedFilePath = result.filePaths[0];
      if (!selectedFilePath) {
        return null;
      }

      return deps.audioLibraryService.importAudio(selectedFilePath);
    }
  );

  registerValidatedHandler(
    IPC_CHANNELS.AUDIO_RENAME,
    audioRenameInputSchema,
    (input): AudioItem => deps.audioLibraryService.renameAudio(input.id, input.name)
  );

  registerValidatedHandler(
    IPC_CHANNELS.AUDIO_DELETE,
    audioIdInputSchema,
    (input): { id: number } => deps.audioLibraryService.deleteAudio(input.id)
  );

  registerValidatedHandler(
    IPC_CHANNELS.AUDIO_PREVIEW,
    audioIdInputSchema,
    (input): Promise<AudioPlaybackState> => deps.audioLibraryService.previewAudio(input.id)
  );

  registerValidatedHandler(
    IPC_CHANNELS.AUDIO_STOP,
    emptyInputSchema,
    (): Promise<AudioPlaybackState> => deps.audioLibraryService.stopPreview()
  );

  registerValidatedHandler(
    IPC_CHANNELS.AUDIO_SET_VOLUME,
    audioSetVolumeInputSchema,
    (input): Promise<AudioPlaybackState> =>
      deps.audioLibraryService.setMasterVolume(input.volume)
  );

  registerValidatedHandler(
    IPC_CHANNELS.AUDIO_GET_STATE,
    emptyInputSchema,
    (): AudioPlaybackState => deps.audioEngineService.getState()
  );
}
