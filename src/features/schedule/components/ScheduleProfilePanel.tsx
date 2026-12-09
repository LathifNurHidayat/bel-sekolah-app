import { useState, type FormEvent } from 'react';
import type {
  ActiveProfileResolution,
  SchedulePeriodItem,
  ScheduleProfileItem
} from '@shared/contracts/ipc';
import styles from '@/app/App.module.css';

interface ScheduleProfilePanelProps {
  profiles: ScheduleProfileItem[];
  resolvedProfile: ActiveProfileResolution | null;
  checkedDate: string;
  onCheckDate: (date: string) => Promise<void>;
  onCreateProfile: (name: string, description: string | null) => Promise<boolean>;
  onUpdateProfile: (id: number, name: string, description: string | null) => Promise<boolean>;
  onToggleProfileActive: (id: number, isActive: boolean) => Promise<void>;
  onDeleteProfile: (profile: ScheduleProfileItem) => Promise<void>;
  onCreatePeriod: (profileId: number, startDate: string, endDate: string) => Promise<boolean>;
  onUpdatePeriod: (
    id: number,
    startDate: string,
    endDate: string,
    isActive: boolean
  ) => Promise<boolean>;
  onTogglePeriodActive: (id: number, isActive: boolean) => Promise<void>;
  onDeletePeriod: (periodId: number) => Promise<void>;
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function validatePeriodInputs(startDate: string, endDate: string): string | null {
  if (!ISO_DATE_PATTERN.test(startDate)) {
    return 'Tanggal mulai harus diisi dengan format YYYY-MM-DD.';
  }
  if (!ISO_DATE_PATTERN.test(endDate)) {
    return 'Tanggal selesai harus diisi dengan format YYYY-MM-DD.';
  }
  if (endDate < startDate) {
    return 'Tanggal selesai tidak boleh lebih kecil dari tanggal mulai.';
  }
  return null;
}

export function ScheduleProfilePanel({
  profiles,
  resolvedProfile,
  checkedDate,
  onCheckDate,
  onCreateProfile,
  onUpdateProfile,
  onToggleProfileActive,
  onDeleteProfile,
  onCreatePeriod,
  onUpdatePeriod,
  onTogglePeriodActive,
  onDeletePeriod
}: ScheduleProfilePanelProps) {
  const [dateDraft, setDateDraft] = useState(checkedDate);
  const [localError, setLocalError] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const [editingProfileId, setEditingProfileId] = useState<number | null>(null);
  const [editProfileName, setEditProfileName] = useState('');
  const [editProfileDesc, setEditProfileDesc] = useState('');

  const [newPeriodStartByProfile, setNewPeriodStartByProfile] = useState<
    Record<number, string | undefined>
  >({});
  const [newPeriodEndByProfile, setNewPeriodEndByProfile] = useState<
    Record<number, string | undefined>
  >({});

  const [editingPeriodId, setEditingPeriodId] = useState<number | null>(null);
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ok = await onCreateProfile(newName, newDesc || null);
    if (ok) {
      setNewName('');
      setNewDesc('');
    }
  }

  function startEditProfile(profile: ScheduleProfileItem) {
    setEditingProfileId(profile.id);
    setEditProfileName(profile.name);
    setEditProfileDesc(profile.description ?? '');
  }

  async function handleEditProfileSubmit(event: FormEvent<HTMLFormElement>, id: number) {
    event.preventDefault();
    const ok = await onUpdateProfile(id, editProfileName, editProfileDesc || null);
    if (ok) {
      setEditingProfileId(null);
    }
  }

  async function handleAddPeriod(event: FormEvent<HTMLFormElement>, profileId: number) {
    event.preventDefault();
    const startDate = newPeriodStartByProfile[profileId] ?? checkedDate;
    const endDate = newPeriodEndByProfile[profileId] ?? checkedDate;

    const validationError = validatePeriodInputs(startDate, endDate);
    if (validationError) {
      setLocalError(validationError);
      return;
    }

    setLocalError(null);
    const ok = await onCreatePeriod(profileId, startDate, endDate);
    if (ok) {
      setNewPeriodStartByProfile((prev) => {
        const next = { ...prev };
        delete next[profileId];
        return next;
      });
      setNewPeriodEndByProfile((prev) => {
        const next = { ...prev };
        delete next[profileId];
        return next;
      });
    }
  }

  function startEditPeriod(period: SchedulePeriodItem) {
    setLocalError(null);
    setEditingPeriodId(period.id);
    setEditStartDate(period.startDate);
    setEditEndDate(period.endDate);
  }

  async function handleEditPeriodSubmit(
    event: FormEvent<HTMLFormElement>,
    period: SchedulePeriodItem
  ) {
    event.preventDefault();
    const validationError = validatePeriodInputs(editStartDate, editEndDate);
    if (validationError) {
      setLocalError(validationError);
      return;
    }

    setLocalError(null);
    const ok = await onUpdatePeriod(period.id, editStartDate, editEndDate, period.isActive);
    if (ok) {
      setEditingPeriodId(null);
    }
  }

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Profil &amp; Periode Jadwal ({profiles.length})</h2>
      </div>

      {localError ? <p className={styles.errorText}>{localError}</p> : null}

      <div className={styles.resolutionBox}>
        <div className={styles.audioInfo}>
          <span className={styles.controlLabel}>
            Profil Berlaku pada {checkedDate}:{' '}
            <strong>
              {resolvedProfile
                ? `${resolvedProfile.profileName} (${resolvedProfile.startDate} s/d ${resolvedProfile.endDate})`
                : 'Tidak ada profil aktif yang berlaku'}
            </strong>
          </span>
        </div>
        <input
          className={styles.dateInput}
          type="date"
          value={dateDraft}
          onChange={(event) => {
            const nextDate = event.target.value;
            setDateDraft(nextDate);
            if (ISO_DATE_PATTERN.test(nextDate)) {
              setLocalError(null);
              void onCheckDate(nextDate);
            }
          }}
        />
      </div>

      <form
        className={styles.playlistCreateForm}
        onSubmit={(event) => void handleCreateSubmit(event)}
      >
        <input
          className={styles.textInput}
          type="text"
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          placeholder="Nama profil (mis. Normal, Ramadan, Ujian)..."
        />
        <input
          className={styles.textInput}
          type="text"
          value={newDesc}
          onChange={(event) => setNewDesc(event.target.value)}
          placeholder="Deskripsi (opsional)"
        />
        <button className={styles.primaryButton} type="submit">
          Buat Profil
        </button>
      </form>

      {profiles.length === 0 ? (
        <p className={styles.emptyState}>
          Belum ada profil jadwal. Buat profil lalu tambahkan rentang tanggal berlakunya.
        </p>
      ) : (
        <div className={styles.playlistStack}>
          {profiles.map((profile) => {
            const startDraft = newPeriodStartByProfile[profile.id] ?? checkedDate;
            const endDraft = newPeriodEndByProfile[profile.id] ?? checkedDate;

            return (
              <article key={profile.id} className={styles.playlistCard}>
                <div className={styles.playlistHeader}>
                  <div className={styles.audioInfo}>
                    {editingProfileId === profile.id ? (
                      <form
                        className={styles.renameForm}
                        onSubmit={(event) => void handleEditProfileSubmit(event, profile.id)}
                      >
                        <input
                          className={styles.renameInput}
                          type="text"
                          value={editProfileName}
                          onChange={(event) => setEditProfileName(event.target.value)}
                          autoFocus
                        />
                        <input
                          className={styles.renameInput}
                          type="text"
                          value={editProfileDesc}
                          onChange={(event) => setEditProfileDesc(event.target.value)}
                          placeholder="Deskripsi"
                        />
                        <button className={styles.primaryButton} type="submit">
                          Simpan
                        </button>
                        <button
                          className={styles.secondaryButton}
                          type="button"
                          onClick={() => setEditingProfileId(null)}
                        >
                          Batal
                        </button>
                      </form>
                    ) : (
                      <>
                        <strong className={styles.audioName}>
                          {profile.name}{' '}
                          <span className={styles.inlineStatus}>
                            ({profile.isActive ? 'Aktif' : 'Nonaktif'})
                          </span>
                        </strong>
                        <span className={styles.audioMeta}>
                          {profile.periodCount} periode &middot; {profile.scheduleCount} jadwal
                          {profile.description ? ` · ${profile.description}` : ''}
                        </span>
                      </>
                    )}
                  </div>

                  <div className={styles.audioActions}>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => void onToggleProfileActive(profile.id, !profile.isActive)}
                    >
                      {profile.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => startEditProfile(profile)}
                    >
                      Edit
                    </button>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => void onDeleteProfile(profile)}
                      disabled={profile.inUse}
                      title={profile.inUse ? 'Masih memiliki periode atau jadwal' : undefined}
                    >
                      Hapus
                    </button>
                  </div>
                </div>

                <form
                  className={styles.addItemRow}
                  onSubmit={(event) => void handleAddPeriod(event, profile.id)}
                >
                  <label className={styles.dateField}>
                    <span className={styles.audioMeta}>Mulai</span>
                    <input
                      className={styles.dateInput}
                      type="date"
                      value={startDraft}
                      onChange={(event) => {
                        setLocalError(null);
                        setNewPeriodStartByProfile((prev) => ({
                          ...prev,
                          [profile.id]: event.target.value
                        }));
                      }}
                    />
                  </label>
                  <label className={styles.dateField}>
                    <span className={styles.audioMeta}>Selesai</span>
                    <input
                      className={styles.dateInput}
                      type="date"
                      value={endDraft}
                      onChange={(event) => {
                        setLocalError(null);
                        setNewPeriodEndByProfile((prev) => ({
                          ...prev,
                          [profile.id]: event.target.value
                        }));
                      }}
                    />
                  </label>
                  <button className={styles.secondaryButton} type="submit">
                    + Tambah Periode
                  </button>
                </form>

                {profile.periods.length === 0 ? (
                  <p className={styles.emptyInline}>Belum ada periode tanggal pada profil ini.</p>
                ) : (
                  <ul className={styles.playlistItems}>
                    {profile.periods.map((period) => (
                      <li key={period.id} className={styles.playlistItemRow}>
                        {editingPeriodId === period.id ? (
                          <form
                            className={styles.renameForm}
                            onSubmit={(event) => void handleEditPeriodSubmit(event, period)}
                          >
                            <input
                              className={styles.dateInput}
                              type="date"
                              value={editStartDate}
                              onChange={(event) => {
                                setLocalError(null);
                                setEditStartDate(event.target.value);
                              }}
                            />
                            <input
                              className={styles.dateInput}
                              type="date"
                              value={editEndDate}
                              onChange={(event) => {
                                setLocalError(null);
                                setEditEndDate(event.target.value);
                              }}
                            />
                            <button className={styles.primaryButton} type="submit">
                              Simpan
                            </button>
                            <button
                              className={styles.secondaryButton}
                              type="button"
                              onClick={() => setEditingPeriodId(null)}
                            >
                              Batal
                            </button>
                          </form>
                        ) : (
                          <>
                            <span className={styles.playlistItemLabel}>
                              {period.startDate} s/d {period.endDate} &middot;{' '}
                              <strong>{period.isActive ? 'Aktif' : 'Nonaktif'}</strong>
                            </span>
                            <div className={styles.audioActions}>
                              <button
                                className={styles.secondaryButton}
                                type="button"
                                onClick={() =>
                                  void onTogglePeriodActive(period.id, !period.isActive)
                                }
                              >
                                {period.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                              </button>
                              <button
                                className={styles.secondaryButton}
                                type="button"
                                onClick={() => startEditPeriod(period)}
                              >
                                Edit
                              </button>
                              <button
                                className={styles.secondaryButton}
                                type="button"
                                onClick={() => void onDeletePeriod(period.id)}
                              >
                                Hapus
                              </button>
                            </div>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
