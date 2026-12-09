import { IPC_CHANNELS } from '@shared/constants/ipc';
import type { AudioPrototypeSampleKey, AudioPrototypeState } from '@shared/contracts/ipc';
import {
  audioPrototypePlaySampleSchema,
  audioPrototypeSetVolumeSchema,
  emptyInputSchema
} from '@shared/schemas/ipc';
import type { AudioPrototypeService } from '../services/audio/audio-prototype-service';
import { resolveResourcePath, type ResourcePathOptions } from '../services/storage/resource-paths';
import { registerValidatedHandler } from './ipc-handler';

const SAMPLE_FILE_NAMES: Record<AudioPrototypeSampleKey, string> = {
  wav: 'samples/sample-bell.wav',
  mp3: 'samples/sample-chime.mp3',
  corrupt: 'samples/corrupt.mp3'
};

export interface AudioPrototypeIpcDependencies {
  audioPrototypeService: AudioPrototypeService;
  resourceOptions: ResourcePathOptions;
}

export function registerAudioPrototypeHandlers(deps: AudioPrototypeIpcDependencies): void {
  const resolveSample = (key: AudioPrototypeSampleKey): string =>
    resolveResourcePath(SAMPLE_FILE_NAMES[key], deps.resourceOptions);

  registerValidatedHandler(
    IPC_CHANNELS.AUDIO_PROTOTYPE_GET_STATE,
    emptyInputSchema,
    (): AudioPrototypeState => deps.audioPrototypeService.getState()
  );

  registerValidatedHandler(
    IPC_CHANNELS.AUDIO_PROTOTYPE_PLAY_SAMPLE,
    audioPrototypePlaySampleSchema,
    async (input): Promise<AudioPrototypeState> => {
      await deps.audioPrototypeService.play(resolveSample(input.sample));
      return deps.audioPrototypeService.getState();
    }
  );

  registerValidatedHandler(
    IPC_CHANNELS.AUDIO_PROTOTYPE_PLAY_SEQUENCE,
    emptyInputSchema,
    async (): Promise<AudioPrototypeState> => {
      await deps.audioPrototypeService.playSequence([resolveSample('wav'), resolveSample('mp3')]);
      return deps.audioPrototypeService.getState();
    }
  );

  registerValidatedHandler(
    IPC_CHANNELS.AUDIO_PROTOTYPE_STOP,
    emptyInputSchema,
    async (): Promise<AudioPrototypeState> => {
      await deps.audioPrototypeService.stop();
      return deps.audioPrototypeService.getState();
    }
  );

  registerValidatedHandler(
    IPC_CHANNELS.AUDIO_PROTOTYPE_SET_VOLUME,
    audioPrototypeSetVolumeSchema,
    async (input): Promise<AudioPrototypeState> => {
      await deps.audioPrototypeService.setVolume(input.volume);
      return deps.audioPrototypeService.getState();
    }
  );
}
