export interface TtsVoiceOption {
  id: string;
  label: string;
  language: string;
}

export interface SynthesizeInput {
  text: string;
  language: string;
  voiceId?: string;
  speed?: number;
}

export interface SynthesizeResult {
  outputPath: string;
  durationMs: number;
}

/** Offline Text-to-Speech synthesis contract (Main Process only). */
export interface TTSService {
  listVoices(): TtsVoiceOption[];
  synthesize(input: SynthesizeInput): Promise<SynthesizeResult>;
}
