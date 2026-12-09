import { z } from 'zod';

export const emptyInputSchema = z.undefined().optional();

export const systemPingInputSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Pesan tidak boleh kosong')
    .max(200, 'Pesan maksimal 200 karakter')
});

export type SystemPingInput = z.infer<typeof systemPingInputSchema>;

export const audioPrototypePlaySampleSchema = z.object({
  sample: z.enum(['wav', 'mp3', 'corrupt'])
});

export type AudioPrototypePlaySampleInput = z.infer<typeof audioPrototypePlaySampleSchema>;

export const audioPrototypeSetVolumeSchema = z.object({
  volume: z.number().int().min(0).max(100)
});

export type AudioPrototypeSetVolumeInput = z.infer<typeof audioPrototypeSetVolumeSchema>;
