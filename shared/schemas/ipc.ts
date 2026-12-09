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

export const announcementIdInputSchema = z.object({
  id: z.number().int().positive('ID pengumuman tidak valid')
});

export type AnnouncementIdInput = z.infer<typeof announcementIdInputSchema>;

export const announcementCreateInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama pengumuman tidak boleh kosong')
    .max(120, 'Nama pengumuman maksimal 120 karakter'),
  textContent: z
    .string()
    .trim()
    .min(1, 'Teks pengumuman tidak boleh kosong')
    .max(2000, 'Teks pengumuman maksimal 2000 karakter'),
  language: z.string().trim().min(2).max(20).optional(),
  voiceId: z.string().trim().min(1).max(120).nullable().optional(),
  speed: z.number().min(0.5, 'Kecepatan minimal 0.5x').max(2.0, 'Kecepatan maksimal 2.0x').optional()
});

export type AnnouncementCreateInput = z.infer<typeof announcementCreateInputSchema>;

export const announcementUpdateInputSchema = announcementCreateInputSchema.extend({
  id: z.number().int().positive('ID pengumuman tidak valid')
});

export type AnnouncementUpdateInput = z.infer<typeof announcementUpdateInputSchema>;

const isoDateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD');

export const profileIdInputSchema = z.object({
  id: z.number().int().positive('ID profil tidak valid')
});

export type ProfileIdInput = z.infer<typeof profileIdInputSchema>;

export const profileCreateInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama profil tidak boleh kosong')
    .max(120, 'Nama profil maksimal 120 karakter'),
  description: z.string().trim().max(300, 'Deskripsi maksimal 300 karakter').nullable().optional(),
  isActive: z.boolean().optional()
});

export type ProfileCreateInput = z.infer<typeof profileCreateInputSchema>;

export const profileUpdateInputSchema = z.object({
  id: z.number().int().positive('ID profil tidak valid'),
  name: z
    .string()
    .trim()
    .min(1, 'Nama profil tidak boleh kosong')
    .max(120, 'Nama profil maksimal 120 karakter'),
  description: z.string().trim().max(300, 'Deskripsi maksimal 300 karakter').nullable().optional()
});

export type ProfileUpdateInput = z.infer<typeof profileUpdateInputSchema>;

export const profileSetActiveInputSchema = z.object({
  id: z.number().int().positive('ID profil tidak valid'),
  isActive: z.boolean()
});

export type ProfileSetActiveInput = z.infer<typeof profileSetActiveInputSchema>;

export const profileResolveForDateInputSchema = z
  .object({
    date: isoDateStringSchema.optional()
  })
  .optional();

export type ProfileResolveForDateInput = z.infer<typeof profileResolveForDateInputSchema>;

export const periodIdInputSchema = z.object({
  id: z.number().int().positive('ID periode tidak valid')
});

export type PeriodIdInput = z.infer<typeof periodIdInputSchema>;

export const periodCreateInputSchema = z
  .object({
    profileId: z.number().int().positive('ID profil tidak valid'),
    startDate: isoDateStringSchema,
    endDate: isoDateStringSchema,
    isActive: z.boolean().optional()
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: 'Tanggal selesai tidak boleh lebih kecil dari tanggal mulai',
    path: ['endDate']
  });

export type PeriodCreateInput = z.infer<typeof periodCreateInputSchema>;

export const periodUpdateInputSchema = z
  .object({
    id: z.number().int().positive('ID periode tidak valid'),
    startDate: isoDateStringSchema,
    endDate: isoDateStringSchema,
    isActive: z.boolean()
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: 'Tanggal selesai tidak boleh lebih kecil dari tanggal mulai',
    path: ['endDate']
  });

export type PeriodUpdateInput = z.infer<typeof periodUpdateInputSchema>;

export const periodSetActiveInputSchema = z.object({
  id: z.number().int().positive('ID periode tidak valid'),
  isActive: z.boolean()
});

export type PeriodSetActiveInput = z.infer<typeof periodSetActiveInputSchema>;

const scheduleTimeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format jam harus HH:mm (00:00 s/d 23:59)');

const weekdayListSchema = z
  .array(z.number().int().min(1, 'Hari tidak valid').max(7, 'Hari tidak valid'))
  .min(1, 'Pilih minimal satu hari berlaku')
  .max(7, 'Maksimal 7 hari dalam seminggu');

export const scheduleActionPayloadSchema = z.discriminatedUnion('actionType', [
  z.object({
    actionType: z.literal('PLAY_AUDIO'),
    audioId: z.number().int().positive('Pilih file audio yang valid')
  }),
  z.object({
    actionType: z.literal('PLAY_PLAYLIST'),
    playlistId: z.number().int().positive('Pilih playlist yang valid')
  }),
  z.object({
    actionType: z.literal('PLAY_ANNOUNCEMENT'),
    announcementId: z.number().int().positive('Pilih pengumuman yang valid')
  }),
  z.object({
    actionType: z.literal('DELAY'),
    durationMs: z
      .number()
      .int('Durasi jeda harus bilangan bulat (ms)')
      .min(1, 'Durasi jeda minimal 1 ms')
      .max(300_000, 'Durasi jeda maksimal 300.000 ms (5 menit)')
  })
]);

export type ScheduleActionPayloadInput = z.infer<typeof scheduleActionPayloadSchema>;

export const scheduleListInputSchema = z
  .object({
    profileId: z.number().int().positive('ID profil tidak valid').optional()
  })
  .optional();

export type ScheduleListInput = z.infer<typeof scheduleListInputSchema>;

export const scheduleIdInputSchema = z.object({
  id: z.number().int().positive('ID jadwal tidak valid')
});

export type ScheduleIdInput = z.infer<typeof scheduleIdInputSchema>;

export const scheduleCreateInputSchema = z.object({
  profileId: z.number().int().positive('Pilih profil jadwal yang valid'),
  name: z
    .string()
    .trim()
    .min(1, 'Nama jadwal tidak boleh kosong')
    .max(120, 'Nama jadwal maksimal 120 karakter'),
  time: scheduleTimeSchema,
  description: z.string().trim().max(300, 'Deskripsi maksimal 300 karakter').nullable().optional(),
  weekdays: weekdayListSchema
});

export type ScheduleCreateInput = z.infer<typeof scheduleCreateInputSchema>;

export const scheduleUpdateInputSchema = scheduleCreateInputSchema.extend({
  id: z.number().int().positive('ID jadwal tidak valid')
});

export type ScheduleUpdateInput = z.infer<typeof scheduleUpdateInputSchema>;

export const scheduleSetActiveInputSchema = z.object({
  id: z.number().int().positive('ID jadwal tidak valid'),
  isActive: z.boolean()
});

export type ScheduleSetActiveInput = z.infer<typeof scheduleSetActiveInputSchema>;

export const scheduleActionAddInputSchema = z.object({
  scheduleId: z.number().int().positive('ID jadwal tidak valid'),
  action: scheduleActionPayloadSchema
});

export type ScheduleActionAddInput = z.infer<typeof scheduleActionAddInputSchema>;

export const scheduleActionUpdateInputSchema = z.object({
  scheduleId: z.number().int().positive('ID jadwal tidak valid'),
  actionId: z.number().int().positive('ID aksi tidak valid'),
  action: scheduleActionPayloadSchema
});

export type ScheduleActionUpdateInput = z.infer<typeof scheduleActionUpdateInputSchema>;

export const scheduleActionRemoveInputSchema = z.object({
  scheduleId: z.number().int().positive('ID jadwal tidak valid'),
  actionId: z.number().int().positive('ID aksi tidak valid')
});

export type ScheduleActionRemoveInput = z.infer<typeof scheduleActionRemoveInputSchema>;

export const scheduleActionReorderInputSchema = z.object({
  scheduleId: z.number().int().positive('ID jadwal tidak valid'),
  orderedActionIds: z
    .array(z.number().int().positive('ID aksi tidak valid'))
    .min(1, 'Daftar urutan aksi tidak boleh kosong')
});

export type ScheduleActionReorderInput = z.infer<typeof scheduleActionReorderInputSchema>;

export const schedulerExecutionsListInputSchema = z
  .object({
    limit: z.number().int().min(1).max(200).optional()
  })
  .optional();

export type SchedulerExecutionsListInput = z.infer<typeof schedulerExecutionsListInputSchema>;

export const settingsUpdateInputSchema = z.object({
  masterVolume: z.number().int('Volume harus bilangan bulat').min(0).max(100),
  timezone: z.string().trim().min(1, 'Zona waktu tidak boleh kosong').max(80),
  startMinimized: z.boolean(),
  minimizeToTray: z.boolean(),
  autostart: z.boolean()
});

export type SettingsUpdateInput = z.infer<typeof settingsUpdateInputSchema>;

export const backupCreateInputSchema = z
  .object({
    label: z.string().trim().min(1).max(80).optional()
  })
  .optional();

export type BackupCreateInput = z.infer<typeof backupCreateInputSchema>;

export const backupFileNameInputSchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(1, 'Nama file backup tidak valid')
    .max(255)
    .refine((val) => !val.includes('/') && !val.includes('\\') && !val.includes('..'), {
      message: 'Nama file backup tidak valid'
    })
});

export type BackupFileNameInput = z.infer<typeof backupFileNameInputSchema>;

export const backupRestoreInputSchema = z.object({
  filePath: z.string().trim().min(1, 'Lokasi file backup tidak boleh kosong')
});

export type BackupRestoreInput = z.infer<typeof backupRestoreInputSchema>;
