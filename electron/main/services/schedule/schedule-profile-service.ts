import type {
  ActiveProfileResolution,
  SchedulePeriodItem,
  ScheduleProfileItem
} from '@shared/contracts/ipc';
import { OperationalError } from '../../ipc/ipc-handler';
import {
  ScheduleProfileRepository,
  type SchedulePeriodRow,
  type ScheduleProfileRow
} from '../../repositories/schedule-profile-repository';
import { appLogger } from '../logging/logger';
import { assertValidIsoDate, getTodayLocalDateString } from './date-utils';

export class ScheduleProfileService {
  constructor(
    private readonly repository: ScheduleProfileRepository,
    private readonly onConfigurationChanged: () => void = () => {}
  ) {}

  listProfiles(): ScheduleProfileItem[] {
    return this.repository.findAllProfilesWithPeriods().map((row) => this.toProfileItem(row));
  }

  createProfile(input: {
    name: string;
    description?: string | null;
    isActive?: boolean;
  }): ScheduleProfileItem {
    const name = input.name.trim();
    if (!name) {
      throw new OperationalError('Nama profil jadwal tidak boleh kosong.');
    }

    const created = this.repository.createProfile({
      name,
      description: normalizeDescription(input.description),
      isActive: input.isActive ?? true,
      createdAt: new Date().toISOString()
    });

    appLogger.info('SCHEDULER', 'Created schedule profile', {
      profileId: created.id,
      name: created.name
    });
    this.onConfigurationChanged();

    return this.toProfileItem(created);
  }

  updateProfile(input: {
    id: number;
    name: string;
    description?: string | null;
  }): ScheduleProfileItem {
    const name = input.name.trim();
    if (!name) {
      throw new OperationalError('Nama profil jadwal tidak boleh kosong.');
    }

    const updated = this.repository.updateProfile({
      id: input.id,
      name,
      description: normalizeDescription(input.description),
      updatedAt: new Date().toISOString()
    });

    if (!updated) {
      throw new OperationalError('Profil jadwal tidak ditemukan.');
    }

    appLogger.info('SCHEDULER', 'Updated schedule profile', {
      profileId: updated.id,
      name: updated.name
    });
    this.onConfigurationChanged();

    return this.toProfileItem(updated);
  }

  setProfileActive(id: number, isActive: boolean): ScheduleProfileItem {
    const updated = this.repository.setProfileActiveTx(id, isActive, new Date().toISOString());

    appLogger.info('SCHEDULER', 'Updated schedule profile active status', {
      profileId: id,
      isActive
    });
    this.onConfigurationChanged();

    return this.toProfileItem(updated);
  }

  deleteProfile(id: number): { id: number } {
    const existing = this.repository.findProfileById(id);
    if (!existing) {
      throw new OperationalError('Profil jadwal tidak ditemukan.');
    }

    if (existing.inUse) {
      throw new OperationalError(
        'Profil tidak dapat dihapus karena masih memiliki periode atau jadwal. Nonaktifkan profil jika tidak digunakan.'
      );
    }

    const deleted = this.repository.deleteProfileById(id);
    if (!deleted) {
      throw new OperationalError('Profil jadwal tidak ditemukan.');
    }

    appLogger.info('SCHEDULER', 'Deleted schedule profile', {
      profileId: id,
      name: existing.name
    });
    this.onConfigurationChanged();

    return { id };
  }

  createPeriod(input: {
    profileId: number;
    startDate: string;
    endDate: string;
    isActive?: boolean;
  }): SchedulePeriodItem {
    const { startDate, endDate } = validateDateRange(input.startDate, input.endDate);

    const created = this.repository.createPeriodTx({
      profileId: input.profileId,
      startDate,
      endDate,
      isActive: input.isActive ?? true,
      createdAt: new Date().toISOString()
    });

    appLogger.info('SCHEDULER', 'Created schedule period', {
      periodId: created.id,
      profileId: created.profileId,
      startDate: created.startDate,
      endDate: created.endDate
    });
    this.onConfigurationChanged();

    return this.toPeriodItem(created);
  }

  updatePeriod(input: {
    id: number;
    startDate: string;
    endDate: string;
    isActive: boolean;
  }): SchedulePeriodItem {
    const { startDate, endDate } = validateDateRange(input.startDate, input.endDate);

    const updated = this.repository.updatePeriodTx({
      id: input.id,
      startDate,
      endDate,
      isActive: input.isActive,
      updatedAt: new Date().toISOString()
    });

    appLogger.info('SCHEDULER', 'Updated schedule period', {
      periodId: updated.id,
      startDate: updated.startDate,
      endDate: updated.endDate,
      isActive: updated.isActive
    });
    this.onConfigurationChanged();

    return this.toPeriodItem(updated);
  }

  setPeriodActive(id: number, isActive: boolean): SchedulePeriodItem {
    const existing = this.repository.findPeriodById(id);
    if (!existing) {
      throw new OperationalError('Periode jadwal tidak ditemukan.');
    }

    return this.updatePeriod({
      id,
      startDate: existing.startDate,
      endDate: existing.endDate,
      isActive
    });
  }

  deletePeriod(id: number): { id: number } {
    const existing = this.repository.findPeriodById(id);
    if (!existing) {
      throw new OperationalError('Periode jadwal tidak ditemukan.');
    }

    const deleted = this.repository.deletePeriodById(id);
    if (!deleted) {
      throw new OperationalError('Periode jadwal tidak ditemukan.');
    }

    appLogger.info('SCHEDULER', 'Deleted schedule period', {
      periodId: id,
      profileId: existing.profileId
    });
    this.onConfigurationChanged();

    return { id };
  }

  resolveActiveProfileForDate(localDate?: string): ActiveProfileResolution | null {
    const targetDate = localDate ? assertValidIsoDate(localDate, 'Tanggal') : getTodayLocalDateString();
    const resolved = this.repository.resolveActiveProfileForDate(targetDate);
    if (!resolved) {
      return null;
    }

    return {
      date: targetDate,
      ...resolved
    };
  }

  private toProfileItem(row: ScheduleProfileRow): ScheduleProfileItem {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      isActive: row.isActive,
      periodCount: row.periodCount,
      scheduleCount: row.scheduleCount,
      inUse: row.inUse,
      periods: row.periods.map((period) => this.toPeriodItem(period)),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    };
  }

  private toPeriodItem(row: SchedulePeriodRow): SchedulePeriodItem {
    return {
      id: row.id,
      profileId: row.profileId,
      startDate: row.startDate,
      endDate: row.endDate,
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    };
  }
}

function validateDateRange(startInput: string, endInput: string): {
  startDate: string;
  endDate: string;
} {
  const startDate = assertValidIsoDate(startInput, 'Tanggal mulai');
  const endDate = assertValidIsoDate(endInput, 'Tanggal selesai');

  if (endDate < startDate) {
    throw new OperationalError('Tanggal selesai tidak boleh lebih kecil dari tanggal mulai.');
  }

  return { startDate, endDate };
}

function normalizeDescription(description?: string | null): string | null {
  if (description === undefined || description === null) {
    return null;
  }
  const trimmed = description.trim();
  return trimmed.length > 0 ? trimmed : null;
}
