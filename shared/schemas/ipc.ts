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

export const playlistIdInputSchema = z.object({
  id: z.number().int().positive('ID playlist tidak valid')
});

export type PlaylistIdInput = z.infer<typeof playlistIdInputSchema>;

export const playlistCreateInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama playlist tidak boleh kosong')
    .max(120, 'Nama playlist maksimal 120 karakter'),
  description: z.string().trim().max(300, 'Deskripsi maksimal 300 karakter').nullable().optional()
});

export type PlaylistCreateInput = z.infer<typeof playlistCreateInputSchema>;

export const playlistUpdateInputSchema = z.object({
  id: z.number().int().positive('ID playlist tidak valid'),
  name: z
    .string()
    .trim()
    .min(1, 'Nama playlist tidak boleh kosong')
    .max(120, 'Nama playlist maksimal 120 karakter'),
  description: z.string().trim().max(300, 'Deskripsi maksimal 300 karakter').nullable().optional()
});

export type PlaylistUpdateInput = z.infer<typeof playlistUpdateInputSchema>;

export const playlistAddItemInputSchema = z.object({
  playlistId: z.number().int().positive('ID playlist tidak valid'),
  audioId: z.number().int().positive('ID audio tidak valid')
});

export type PlaylistAddItemInput = z.infer<typeof playlistAddItemInputSchema>;

export const playlistRemoveItemInputSchema = z.object({
  playlistId: z.number().int().positive('ID playlist tidak valid'),
  itemId: z.number().int().positive('ID item playlist tidak valid')
});

export type PlaylistRemoveItemInput = z.infer<typeof playlistRemoveItemInputSchema>;

export const playlistReorderItemsInputSchema = z.object({
  playlistId: z.number().int().positive('ID playlist tidak valid'),
  orderedItemIds: z.array(z.number().int().positive()).min(1, 'Daftar item tidak boleh kosong')
});

export type PlaylistReorderItemsInput = z.infer<typeof playlistReorderItemsInputSchema>;
