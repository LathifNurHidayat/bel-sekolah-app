import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ScheduleProfileRepository } from '../../electron/main/repositories/schedule-profile-repository';
import { DatabaseService } from '../../electron/main/services/database/database-service';
import { getIsoWeekdayFromDate } from '../../electron/main/services/schedule/date-utils';
import { ScheduleProfileService } from '../../electron/main/services/schedule/schedule-profile-service';
import { ensureAppStoragePaths } from '../../electron/main/services/storage/app-paths';

const MIGRATIONS_DIR = join(process.cwd(), 'migrations');
const tempDirs: string[] = [];

function createTestContext() {
  const userDataDir = mkdtempSync(join(tmpdir(), 'bel-sekolah-profile-'));
  tempDirs.push(userDataDir);

  const storagePaths = ensureAppStoragePaths(userDataDir);
  const dbService = new DatabaseService({
    databaseFile: storagePaths.databaseFile,
    migrationsDir: MIGRATIONS_DIR
  });
  dbService.initialize();

  const repository = new ScheduleProfileRepository(dbService.getConnection());
  const service = new ScheduleProfileService(repository);

  return { dbService, repository, service };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('ScheduleProfileService', () => {
  it('supports profile CRUD, multiple non-overlapping periods, and delete protection', () => {
    const { dbService, service } = createTestContext();

    const normal = service.createProfile({ name: 'Normal', description: 'Jadwal reguler' });
    const ramadan = service.createProfile({ name: 'Ramadan' });
    const unused = service.createProfile({ name: 'Sementara' });

    const renamed = service.updateProfile({
      id: normal.id,
      name: 'Jadwal Normal',
      description: 'Senin - Jumat'
    });
    expect(renamed.name).toBe('Jadwal Normal');

    service.createPeriod({ profileId: normal.id, startDate: '2026-01-01', endDate: '2026-02-28' });
    service.createPeriod({ profileId: ramadan.id, startDate: '2026-03-01', endDate: '2026-03-30' });
    service.createPeriod({ profileId: normal.id, startDate: '2026-03-31', endDate: '2026-12-31' });

    expect(service.resolveActiveProfileForDate('2026-02-28')?.profileName).toBe('Jadwal Normal');
    expect(service.resolveActiveProfileForDate('2026-03-01')?.profileName).toBe('Ramadan');
    expect(service.resolveActiveProfileForDate('2026-03-30')?.profileName).toBe('Ramadan');
    expect(service.resolveActiveProfileForDate('2026-03-31')?.profileName).toBe('Jadwal Normal');
    expect(service.resolveActiveProfileForDate('2027-01-01')).toBeNull();

    // Profile with periods cannot be deleted
    expect(() => service.deleteProfile(normal.id)).toThrow(/masih memiliki periode atau jadwal/i);

    // Unused profile can be deleted
    expect(service.deleteProfile(unused.id)).toEqual({ id: unused.id });

    dbService.close();
  });

  it('rejects invalid calendar dates, reversed ranges, and inclusive overlaps across create, update, and reactivation', () => {
    const { dbService, service } = createTestContext();

    const normal = service.createProfile({ name: 'Normal' });
    const exam = service.createProfile({ name: 'Ujian' });

    expect(() =>
      service.createPeriod({ profileId: normal.id, startDate: '2026-02-30', endDate: '2026-03-01' })
    ).toThrow(/tanggal kalender yang valid/i);

    expect(() =>
      service.createPeriod({ profileId: normal.id, startDate: '2026-04-10', endDate: '2026-04-01' })
    ).toThrow(/lebih kecil/i);

    const normalPeriod = service.createPeriod({
      profileId: normal.id,
      startDate: '2026-05-01',
      endDate: '2026-05-20'
    });

    // Exact boundary date overlap (2026-05-20) must be rejected
    expect(() =>
      service.createPeriod({ profileId: exam.id, startDate: '2026-05-20', endDate: '2026-05-30' })
    ).toThrow(/bertabrakan/i);

    // Inactive period can overlap while inactive, but cannot be activated while conflict exists
    const inactiveExamPeriod = service.createPeriod({
      profileId: exam.id,
      startDate: '2026-05-10',
      endDate: '2026-05-25',
      isActive: false
    });
    expect(() => service.setPeriodActive(inactiveExamPeriod.id, true)).toThrow(/bertabrakan/i);

    // Deactivating Normal allows activating Exam period, and reactivating Normal must then fail
    service.setProfileActive(normal.id, false);
    expect(service.resolveActiveProfileForDate('2026-05-15')).toBeNull();

    const activatedExam = service.setPeriodActive(inactiveExamPeriod.id, true);
    expect(activatedExam.isActive).toBe(true);
    expect(service.resolveActiveProfileForDate('2026-05-15')?.profileName).toBe('Ujian');

    expect(() => service.setProfileActive(normal.id, true)).toThrow(/bertabrakan/i);

    // Moving Exam period out of May allows reactivating Normal
    service.updatePeriod({
      id: activatedExam.id,
      startDate: '2026-06-01',
      endDate: '2026-06-10',
      isActive: true
    });
    const reactivatedNormal = service.setProfileActive(normal.id, true);
    expect(reactivatedNormal.isActive).toBe(true);
    expect(normalPeriod.id).toBeGreaterThan(0);

    // Verify ISO weekday helper (2026-12-09 is Wednesday = 3)
    expect(getIsoWeekdayFromDate('2026-12-09')).toBe(3);

    dbService.close();
  });
});
