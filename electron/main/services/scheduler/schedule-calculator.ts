import { addDays, format, getISODay } from 'date-fns';
import type { NextScheduledEventItem } from '@shared/contracts/ipc';

export interface CalculatorPeriodInput {
  id: number;
  profileId: number;
  profileName: string;
  startDate: string;
  endDate: string;
}

export interface CalculatorScheduleInput {
  id: number;
  profileId: number;
  profileName: string;
  name: string;
  time: string;
  weekdays: number[];
  actionCount: number;
}

export const DEFAULT_SCHEDULE_LOOKAHEAD_DAYS = 366;

/** Builds a Date in the local timezone for YYYY-MM-DD and HH:mm. */
export function buildLocalDateTime(localDateStr: string, timeStr: string): Date {
  const [yearStr, monthStr, dayStr] = localDateStr.split('-');
  const [hourStr, minuteStr] = timeStr.split(':');
  return new Date(
    Number.parseInt(yearStr, 10),
    Number.parseInt(monthStr, 10) - 1,
    Number.parseInt(dayStr, 10),
    Number.parseInt(hourStr, 10),
    Number.parseInt(minuteStr, 10),
    0,
    0
  );
}

/** Formats local datetime to ISO 8601 with explicit local timezone offset (e.g. 2026-12-10T07:00:00+07:00). */
export function formatScheduledAtIsoWithOffset(date: Date): string {
  return format(date, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

/**
 * Pure calculator computing the earliest upcoming scheduled event strictly after `now`,
 * respecting daily active period -> active profile resolution and schedule weekday filters.
 */
export function calculateNextScheduledEvent(params: {
  now: Date;
  activePeriods: CalculatorPeriodInput[];
  activeSchedules: CalculatorScheduleInput[];
  horizonDays?: number;
}): NextScheduledEventItem | null {
  const { now, activePeriods, activeSchedules, horizonDays = DEFAULT_SCHEDULE_LOOKAHEAD_DAYS } =
    params;

  if (activePeriods.length === 0 || activeSchedules.length === 0) {
    return null;
  }

  const orderedPeriods = [...activePeriods].sort((a, b) => a.id - b.id);
  const schedulesByProfile = new Map<number, CalculatorScheduleInput[]>();
  for (const schedule of activeSchedules) {
    if (schedule.weekdays.length === 0 || schedule.actionCount <= 0) {
      continue;
    }
    const existing = schedulesByProfile.get(schedule.profileId);
    if (existing) {
      existing.push(schedule);
    } else {
      schedulesByProfile.set(schedule.profileId, [schedule]);
    }
  }

  if (schedulesByProfile.size === 0) {
    return null;
  }

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const nowMs = now.getTime();

  for (let offset = 0; offset <= horizonDays; offset += 1) {
    const dayDate = addDays(startOfToday, offset);
    const localDateStr = format(dayDate, 'yyyy-MM-dd');
    const isoWeekday = getISODay(dayDate);

    const matchingPeriod = orderedPeriods.find(
      (period) => period.startDate <= localDateStr && period.endDate >= localDateStr
    );
    if (!matchingPeriod) {
      continue;
    }

    const profileSchedules = schedulesByProfile.get(matchingPeriod.profileId);
    if (!profileSchedules || profileSchedules.length === 0) {
      continue;
    }

    const candidates: NextScheduledEventItem[] = [];
    for (const schedule of profileSchedules) {
      if (!schedule.weekdays.includes(isoWeekday)) {
        continue;
      }

      const occurrence = buildLocalDateTime(localDateStr, schedule.time);
      const occurrenceMs = occurrence.getTime();
      if (occurrenceMs <= nowMs) {
        continue;
      }

      candidates.push({
        scheduleId: schedule.id,
        scheduleName: schedule.name,
        profileId: schedule.profileId,
        profileName: schedule.profileName,
        time: schedule.time,
        scheduledAt: formatScheduledAtIsoWithOffset(occurrence),
        scheduledTimestampMs: occurrenceMs,
        actionCount: schedule.actionCount
      });
    }

    if (candidates.length > 0) {
      candidates.sort(
        (a, b) => a.scheduledTimestampMs - b.scheduledTimestampMs || a.scheduleId - b.scheduleId
      );
      return candidates[0];
    }
  }

  return null;
}
