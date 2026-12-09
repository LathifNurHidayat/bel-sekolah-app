import { format, getISODay, isValid, parseISO } from 'date-fns';
import { OperationalError } from '../../ipc/ipc-handler';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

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

/** Returns current local calendar date as YYYY-MM-DD. */
export function getTodayLocalDateString(now = new Date()): string {
  return format(now, 'yyyy-MM-dd');
}

/** Returns ISO weekday 1 (Monday) through 7 (Sunday) matching dat_schedule_day convention. */
export function getIsoWeekdayFromDate(dateStr: string): number {
  const validated = assertValidIsoDate(dateStr);
  return getISODay(parseISO(validated));
}
