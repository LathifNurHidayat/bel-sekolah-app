import { useState, type FormEvent } from 'react';
import type {
  AnnouncementItem,
  AudioItem,
  AudioPlaybackState,
  PlaylistSummary,
  ScheduleItem,
  ScheduleProfileItem
} from '@shared/contracts/ipc';
import type {
  ScheduleActionPayloadInput,
  ScheduleCreateInput,
  ScheduleUpdateInput
} from '@shared/schemas/ipc';
import styles from '@/app/App.module.css';
import { ScheduleActionEditor } from './ScheduleActionEditor';

interface SchedulePanelProps {
  schedules: ScheduleItem[];
  profiles: ScheduleProfileItem[];
  audioItems: AudioItem[];
  playlists: PlaylistSummary[];
  announcements: AnnouncementItem[];
  audioStatus: AudioPlaybackState['status'];
  onCreateSchedule: (input: ScheduleCreateInput) => Promise<boolean>;
  onUpdateSchedule: (input: ScheduleUpdateInput) => Promise<boolean>;
  onToggleScheduleActive: (id: number, isActive: boolean) => Promise<void>;
  onDeleteSchedule: (schedule: ScheduleItem) => Promise<void>;
  onPreviewActions: (schedule: ScheduleItem) => Promise<void>;
  onAddAction: (scheduleId: number, action: ScheduleActionPayloadInput) => Promise<boolean>;
  onUpdateAction: (
    scheduleId: number,
    actionId: number,
    action: ScheduleActionPayloadInput
  ) => Promise<boolean>;
  onRemoveAction: (scheduleId: number, actionId: number) => Promise<void>;
  onReorderActions: (scheduleId: number, orderedActionIds: number[]) => Promise<void>;
}

const WEEKDAY_OPTIONS = [
  { value: 1, short: 'Sen', full: 'Senin' },
  { value: 2, short: 'Sel', full: 'Selasa' },
  { value: 3, short: 'Rab', full: 'Rabu' },
  { value: 4, short: 'Kam', full: 'Kamis' },
  { value: 5, short: 'Jum', full: 'Jumat' },
  { value: 6, short: 'Sab', full: 'Sabtu' },
  { value: 7, short: 'Min', full: 'Minggu' }
] as const;

const WEEKDAY_SHORT_MAP: Record<number, string> = {
  1: 'Sen',
  2: 'Sel',
  3: 'Rab',
  4: 'Kam',
  5: 'Jum',
  6: 'Sab',
  7: 'Min'
};

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function formatWeekdaysLabel(weekdays: number[]): string {
  if (weekdays.length === 0) {
    return 'Belum ada hari';
  }
  if (weekdays.join(',') === '1,2,3,4,5') {
    return 'Senin–Jumat';
  }
  if (weekdays.join(',') === '1,2,3,4,5,6') {
    return 'Senin–Sabtu';
  }
  if (weekdays.join(',') === '1,2,3,4,5,6,7') {
    return 'Setiap Hari';
  }
  return weekdays.map((day) => WEEKDAY_SHORT_MAP[day] ?? String(day)).join(', ');
}

function toggleWeekdayValue(current: number[], day: number): number[] {
  const exists = current.includes(day);
  const next = exists ? current.filter((item) => item !== day) : [...current, day];
  return next.sort((a, b) => a - b);
}

export function SchedulePanel({
  schedules,
  profiles,
  audioItems,
  playlists,
  announcements,
  audioStatus,
  onCreateSchedule,
  onUpdateSchedule,
  onToggleScheduleActive,
  onDeleteSchedule,
  onPreviewActions,
  onAddAction,
  onUpdateAction,
  onRemoveAction,
  onReorderActions
}: SchedulePanelProps) {
  const [filterProfileId, setFilterProfileId] = useState<string>('ALL');
  const [filterWeekday, setFilterWeekday] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [localError, setLocalError] = useState<string | null>(null);

  const [newProfileId, setNewProfileId] = useState<string>('');
  const [newName, setNewName] = useState('');
  const [newTime, setNewTime] = useState('07:00');
  const [newDesc, setNewDesc] = useState('');
  const [newWeekdays, setNewWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);

  const [editingScheduleId, setEditingScheduleId] = useState<number | null>(null);
  const [editProfileId, setEditProfileId] = useState<string>('');
  const [editName, setEditName] = useState('');
  const [editTime, setEditTime] = useState('07:00');
  const [editDesc, setEditDesc] = useState('');
  const [editWeekdays, setEditWeekdays] = useState<number[]>([]);

  const effectiveNewProfileId = newProfileId || (profiles[0] ? String(profiles[0].id) : '');

  const visibleSchedules = schedules.filter((schedule) => {
    if (filterProfileId !== 'ALL' && schedule.profileId !== Number.parseInt(filterProfileId, 10)) {
      return false;
    }
    if (
      filterWeekday !== 'ALL' &&
      !schedule.weekdays.includes(Number.parseInt(filterWeekday, 10))
    ) {
      return false;
    }
    if (filterStatus === 'ACTIVE' && !schedule.isActive) {
      return false;
    }
    if (filterStatus === 'INACTIVE' && schedule.isActive) {
      return false;
    }
    return true;
  });

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const profileId = Number.parseInt(effectiveNewProfileId, 10);
    if (!Number.isInteger(profileId) || profileId <= 0) {
      setLocalError('Buat profil jadwal terlebih dahulu.');
      return;
    }
    if (!newName.trim()) {
      setLocalError('Nama jadwal tidak boleh kosong.');
      return;
    }
    if (!TIME_PATTERN.test(newTime)) {
      setLocalError('Format jam jadwal harus HH:mm.');
      return;
    }
    if (newWeekdays.length === 0) {
      setLocalError('Pilih minimal satu hari berlaku.');
      return;
    }

    setLocalError(null);
    const ok = await onCreateSchedule({
      profileId,
      name: newName,
      time: newTime,
      description: newDesc.trim() || null,
      weekdays: newWeekdays
    });
    if (ok) {
      setNewName('');
      setNewDesc('');
    }
  }

  function startEdit(schedule: ScheduleItem) {
    setLocalError(null);
    setEditingScheduleId(schedule.id);
    setEditProfileId(String(schedule.profileId));
    setEditName(schedule.name);
    setEditTime(schedule.time);
    setEditDesc(schedule.description ?? '');
    setEditWeekdays(schedule.weekdays);
  }

  async function handleEditSubmit(event: FormEvent<HTMLFormElement>, scheduleId: number) {
    event.preventDefault();
    const profileId = Number.parseInt(editProfileId, 10);
    if (!Number.isInteger(profileId) || profileId <= 0) {
      setLocalError('Pilih profil jadwal yang valid.');
      return;
    }
    if (!editName.trim()) {
      setLocalError('Nama jadwal tidak boleh kosong.');
      return;
    }
    if (!TIME_PATTERN.test(editTime)) {
      setLocalError('Format jam jadwal harus HH:mm.');
      return;
    }
    if (editWeekdays.length === 0) {
      setLocalError('Pilih minimal satu hari berlaku.');
      return;
    }

    setLocalError(null);
    const ok = await onUpdateSchedule({
      id: scheduleId,
      profileId,
      name: editName,
      time: editTime,
      description: editDesc.trim() || null,
      weekdays: editWeekdays
    });
    if (ok) {
      setEditingScheduleId(null);
    }
  }

  function renderWeekdaySelector(
    selectedDays: number[],
    onUpdateDays: (next: number[]) => void
  ) {
    return (
      <div className={styles.weekdayRow}>
        <div className={styles.weekdayChips}>
          {WEEKDAY_OPTIONS.map((option) => {
            const checked = selectedDays.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                className={checked ? styles.weekdayChipActive : styles.weekdayChip}
                onClick={() => onUpdateDays(toggleWeekdayValue(selectedDays, option.value))}
                title={option.full}
              >
                {option.short}
              </button>
            );
          })}
        </div>
        <div className={styles.weekdayPresets}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => onUpdateDays([1, 2, 3, 4, 5])}
          >
            Sen&ndash;Jum
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => onUpdateDays([1, 2, 3, 4, 5, 6])}
          >
            Sen&ndash;Sab
          </button>
        </div>
      </div>
    );
  }

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Jadwal Bel ({schedules.length})</h2>
        <div className={styles.audioActions}>
          <select
            className={styles.speedSelect}
            value={filterProfileId}
            onChange={(event) => setFilterProfileId(event.target.value)}
            aria-label="Filter Profil"
          >
            <option value="ALL">Semua Profil</option>
            {profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name}
              </option>
            ))}
          </select>
          <select
            className={styles.speedSelect}
            value={filterWeekday}
            onChange={(event) => setFilterWeekday(event.target.value)}
            aria-label="Filter Hari"
          >
            <option value="ALL">Semua Hari</option>
            {WEEKDAY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.full}
              </option>
            ))}
          </select>
          <select
            className={styles.speedSelect}
            value={filterStatus}
            onChange={(event) =>
              setFilterStatus(event.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')
            }
            aria-label="Filter Status"
          >
            <option value="ALL">Semua Status</option>
            <option value="ACTIVE">Aktif</option>
            <option value="INACTIVE">Nonaktif / Draft</option>
          </select>
        </div>
      </div>

      {localError ? <p className={styles.errorText}>{localError}</p> : null}

      {profiles.length === 0 ? (
        <p className={styles.emptyState}>
          Buat profil jadwal terlebih dahulu pada tab <strong>Profil &amp; Periode</strong> sebelum
          menambahkan jadwal bel.
        </p>
      ) : (
        <form
          className={styles.scheduleCreateForm}
          onSubmit={(event) => void handleCreateSubmit(event)}
        >
          <div className={styles.announcementRow}>
            <select
              className={styles.speedSelect}
              value={effectiveNewProfileId}
              onChange={(event) => {
                setLocalError(null);
                setNewProfileId(event.target.value);
              }}
            >
              {profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.name} {!profile.isActive ? '(Nonaktif)' : ''}
                </option>
              ))}
            </select>
            <input
              className={styles.dateInput}
              type="time"
              value={newTime}
              onChange={(event) => {
                setLocalError(null);
                setNewTime(event.target.value);
              }}
            />
            <input
              className={styles.textInput}
              type="text"
              value={newName}
              onChange={(event) => {
                setLocalError(null);
                setNewName(event.target.value);
              }}
              placeholder="Nama jadwal (mis. Bel Masuk, Istirahat)..."
            />
            <input
              className={styles.textInput}
              type="text"
              value={newDesc}
              onChange={(event) => setNewDesc(event.target.value)}
              placeholder="Keterangan (opsional)"
            />
          </div>

          {renderWeekdaySelector(newWeekdays, (next) => {
            setLocalError(null);
            setNewWeekdays(next);
          })}

          <div className={styles.scheduleCreateFooter}>
            <span className={styles.audioMeta}>
              Jadwal baru dibuat sebagai Draft (Nonaktif) sampai rangkaian aksi ditambahkan.
            </span>
            <button className={styles.primaryButton} type="submit">
              Buat Jadwal
            </button>
          </div>
        </form>
      )}

      {visibleSchedules.length === 0 ? (
        <p className={styles.emptyState}>
          Belum ada jadwal yang sesuai filter. Buat jadwal lalu tambahkan rangkaian aksi audio.
        </p>
      ) : (
        <div className={styles.playlistStack}>
          {visibleSchedules.map((schedule) => (
            <article key={schedule.id} className={styles.playlistCard}>
              {editingScheduleId === schedule.id ? (
                <form
                  className={styles.scheduleCreateForm}
                  onSubmit={(event) => void handleEditSubmit(event, schedule.id)}
                >
                  <div className={styles.announcementRow}>
                    <select
                      className={styles.speedSelect}
                      value={editProfileId}
                      onChange={(event) => setEditProfileId(event.target.value)}
                    >
                      {profiles.map((profile) => (
                        <option key={profile.id} value={profile.id}>
                          {profile.name}
                        </option>
                      ))}
                    </select>
                    <input
                      className={styles.dateInput}
                      type="time"
                      value={editTime}
                      onChange={(event) => setEditTime(event.target.value)}
                    />
                    <input
                      className={styles.textInput}
                      type="text"
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                    />
                    <input
                      className={styles.textInput}
                      type="text"
                      value={editDesc}
                      onChange={(event) => setEditDesc(event.target.value)}
                      placeholder="Keterangan"
                    />
                  </div>
                  {renderWeekdaySelector(editWeekdays, setEditWeekdays)}
                  <div className={styles.formSubmitRow}>
                    <div className={styles.audioActions}>
                      <button className={styles.primaryButton} type="submit">
                        Simpan
                      </button>
                      <button
                        className={styles.secondaryButton}
                        type="button"
                        onClick={() => setEditingScheduleId(null)}
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                <div className={styles.playlistHeader}>
                  <div className={styles.audioInfo}>
                    <strong className={styles.audioName}>
                      [{schedule.time}] {schedule.name}{' '}
                      <span className={styles.inlineStatus}>
                        ({schedule.isActive ? 'Aktif' : 'Draft / Nonaktif'})
                      </span>
                    </strong>
                    <span className={styles.audioMeta}>
                      Profil: {schedule.profileName} &middot; {formatWeekdaysLabel(schedule.weekdays)}{' '}
                      &middot; {schedule.actions.length} aksi
                      {schedule.description ? ` · ${schedule.description}` : ''}
                    </span>
                  </div>

                  <div className={styles.audioActions}>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => void onPreviewActions(schedule)}
                      disabled={audioStatus !== 'idle' || schedule.actions.length === 0}
                    >
                      Preview Aksi
                    </button>
                    <button
                      className={schedule.isActive ? styles.secondaryButton : styles.primaryButton}
                      type="button"
                      onClick={() => void onToggleScheduleActive(schedule.id, !schedule.isActive)}
                    >
                      {schedule.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => startEdit(schedule)}
                    >
                      Edit
                    </button>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => void onDeleteSchedule(schedule)}
                      disabled={schedule.hasExecutionHistory}
                      title={
                        schedule.hasExecutionHistory
                          ? 'Jadwal sudah memiliki riwayat eksekusi; nonaktifkan saja'
                          : undefined
                      }
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              )}

              {schedule.validationIssues.length > 0 ? (
                <div className={styles.validationBanner}>
                  <strong>Catatan Kesiapan:</strong>{' '}
                  {schedule.validationIssues.join(' · ')}
                </div>
              ) : null}

              <ScheduleActionEditor
                schedule={schedule}
                audioItems={audioItems}
                playlists={playlists}
                announcements={announcements}
                onAddAction={onAddAction}
                onUpdateAction={onUpdateAction}
                onRemoveAction={onRemoveAction}
                onReorderActions={onReorderActions}
              />
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
