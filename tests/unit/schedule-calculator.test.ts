import { describe, expect, it } from 'vitest';
import {
  buildLocalDateTime,
  calculateNextScheduledEvent,
  formatScheduledAtIsoWithOffset
} from '../../electron/main/services/scheduler/schedule-calculator';

describe('schedule-calculator', () => {
  it('selects earliest upcoming event today, skips passed times, and bridges weekends across profile periods', () => {
    const activePeriods = [
      {
        id: 1,
        profileId: 10,
        profileName: 'Normal',
        startDate: '2026-12-01',
        endDate: '2026-12-18'
      },
      {
        id: 2,
        profileId: 20,
        profileName: 'Ujian',
        startDate: '2026-12-21',
        endDate: '2026-12-24'
      }
    ];

    const activeSchedules = [
      {
        id: 1,
        profileId: 10,
        profileName: 'Normal',
        name: 'Bel Masuk',
        time: '07:00',
        weekdays: [1, 2, 3, 4, 5],
        actionCount: 1
      },
      {
        id: 2,
        profileId: 10,
        profileName: 'Normal',
        name: 'Istirahat',
        time: '10:00',
        weekdays: [1, 2, 3, 4, 5],
        actionCount: 1
      },
      {
        id: 3,
        profileId: 20,
        profileName: 'Ujian',
        name: 'Mulai Ujian',
        time: '08:00',
        weekdays: [1, 2, 3, 4],
        actionCount: 1
      }
    ];

    // Friday Dec 18, 2026 at 07:05 -> skips passed 07:00 and picks 10:00 today
    const morningNext = calculateNextScheduledEvent({
      now: buildLocalDateTime('2026-12-18', '07:05'),
      activePeriods,
      activeSchedules
    });
    expect(morningNext?.scheduleName).toBe('Istirahat');
    expect(morningNext?.scheduledAt).toBe(
      formatScheduledAtIsoWithOffset(buildLocalDateTime('2026-12-18', '10:00'))
    );

    // Friday Dec 18, 2026 at 10:00:00 exact -> strictly > now, so skips 10:00, skips Dec 19-20 (gap),
    // and resolves Monday Dec 21 under profile Ujian at 08:00
    const afternoonNext = calculateNextScheduledEvent({
      now: buildLocalDateTime('2026-12-18', '10:00'),
      activePeriods,
      activeSchedules
    });
    expect(afternoonNext?.scheduleName).toBe('Mulai Ujian');
    expect(afternoonNext?.profileName).toBe('Ujian');
    expect(afternoonNext?.scheduledAt).toBe(
      formatScheduledAtIsoWithOffset(buildLocalDateTime('2026-12-21', '08:00'))
    );
  });

  it('returns null when no active periods or actionable schedules match within lookahead', () => {
    expect(
      calculateNextScheduledEvent({
        now: buildLocalDateTime('2026-12-10', '08:00'),
        activePeriods: [],
        activeSchedules: []
      })
    ).toBeNull();
  });
});
