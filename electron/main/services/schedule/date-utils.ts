import { format, getISODay, isValid, parseISO } from 'date-fns';
import { OperationalError } from '../../ipc/ipc-handler';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24H_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Validates YYYY-MM-DD syntax and real calendar existence (e.g. rejects 2026-02-30). */
export function assertValidIsoDate(dateStr: string, fieldLabel = 'Tanggal'): string {
  const trimmed = dateStr.trim();
  if (!ISO_DATE_PATTERN.test(trimmed)) {
    throw new OperationalError(`${fieldLabel} harus berformat YYYY-MM-DD.`);
  }

  const parsed = parseISO(trimmed);
  if (!isValid(parsed) || format(parsed, 'yyyy-MM-dd') !== trimmed) {
    throw new OperationalError(`${fieldLabel} bukan tanggal kalender yang valid (${trimmed}).`);
  }

  return trimmed;
}

/** Validates 24-hour HH:mm time string (00:00 through 23:59). */
export function assertValidTimeString(timeStr: string): string {
  const trimmed = timeStr.trim();
  if (!TIME_24H_PATTERN.test(trimmed)) {
    throw new OperationalError('Format jam jadwal harus HH:mm (00:00 s/d 23:59).');
  }
  return trimmed;
}

/** Validates, deduplicates, and sorts ISO weekdays (1 = Senin through 7 = Minggu). */
export function normalizeAndValidateWeekdays(weekdays: number[]): number[] {
  const uniqueSorted = [...new Set(weekdays)].sort((a, b) => a - b);
  for (const day of uniqueSorted) {
    if (!Number.isInteger(day) || day < 1 || day > 7) {
      throw new OperationalError('Hari jadwal harus bernilai antara 1 (Senin) hingga 7 (Minggu).');
    }
  }
  return uniqueSorted;
}

/** Returns current local calendar date as YYYY-MM-DD. */
export function getTodayLocalDateString(now = new Date()): string {
  return format(now, 'yyyy-MM-dd');
}

/** Returns ISO weekday 1 (Monday) through 7 (Sunday) matching dat_schedule_day convention. */
export function getIsoWeekdayFromDate(dateStr: string): number {
  const validated = assertValidIsoDate(dateStr);
  return getISODay(parseISO(validated));
}
