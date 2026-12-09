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

export const audioIdInputSchema = z.object({
  id: z.number().int().positive('ID audio tidak valid')
});

export type AudioIdInput = z.infer<typeof audioIdInputSchema>;

export const audioRenameInputSchema = z.object({
  id: z.number().int().positive('ID audio tidak valid'),
  name: z
    .string()
    .trim()
    .min(1, 'Nama audio tidak boleh kosong')
    .max(120, 'Nama audio maksimal 120 karakter')
});

export type AudioRenameInput = z.infer<typeof audioRenameInputSchema>;

export const audioSetVolumeInputSchema = z.object({
  volume: z.number().int().min(0).max(100)
});

export type AudioSetVolumeInput = z.infer<typeof audioSetVolumeInputSchema>;
