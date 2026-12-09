import { useState, type FormEvent } from 'react';
import type {
  AnnouncementItem,
  AudioItem,
  PlaylistSummary,
  ScheduleActionItem,
  ScheduleActionType,
  ScheduleItem
} from '@shared/contracts/ipc';
import type { ScheduleActionPayloadInput } from '@shared/schemas/ipc';
import styles from '@/app/App.module.css';

interface ScheduleActionEditorProps {
  schedule: ScheduleItem;
  audioItems: AudioItem[];
  playlists: PlaylistSummary[];
  announcements: AnnouncementItem[];
  onAddAction: (scheduleId: number, action: ScheduleActionPayloadInput) => Promise<boolean>;
  onUpdateAction: (
    scheduleId: number,
    actionId: number,
    action: ScheduleActionPayloadInput
  ) => Promise<boolean>;
  onRemoveAction: (scheduleId: number, actionId: number) => Promise<void>;
  onReorderActions: (scheduleId: number, orderedActionIds: number[]) => Promise<void>;
}

const ACTION_TYPE_LABELS: Record<ScheduleActionType, string> = {
  PLAY_AUDIO: 'Play Audio',
  PLAY_PLAYLIST: 'Play Playlist',
  PLAY_ANNOUNCEMENT: 'Play Pengumuman',
  DELAY: 'Jeda (Delay)'
};

const DELAY_PRESETS = [1000, 2000, 5000] as const;

interface ActionDraftState {
  actionType: ScheduleActionType;
  audioId: string;
  playlistId: string;
  announcementId: string;
  durationMs: string;
}

function buildPayloadFromDraft(
  draft: ActionDraftState,
  onError: (message: string) => void
): ScheduleActionPayloadInput | null {
  switch (draft.actionType) {
    case 'PLAY_AUDIO': {
      const audioId = Number.parseInt(draft.audioId, 10);
      if (!Number.isInteger(audioId) || audioId <= 0) {
        onError('Pilih file audio yang akan diputar.');
        return null;
      }
      return { actionType: 'PLAY_AUDIO', audioId };
    }
    case 'PLAY_PLAYLIST': {
      const playlistId = Number.parseInt(draft.playlistId, 10);
      if (!Number.isInteger(playlistId) || playlistId <= 0) {
        onError('Pilih playlist yang akan diputar.');
        return null;
      }
      return { actionType: 'PLAY_PLAYLIST', playlistId };
    }
    case 'PLAY_ANNOUNCEMENT': {
      const announcementId = Number.parseInt(draft.announcementId, 10);
      if (!Number.isInteger(announcementId) || announcementId <= 0) {
        onError('Pilih pengumuman TTS yang akan diputar.');
        return null;
      }
      return { actionType: 'PLAY_ANNOUNCEMENT', announcementId };
    }
    case 'DELAY': {
      const durationMs = Number.parseInt(draft.durationMs, 10);
      if (!Number.isInteger(durationMs) || durationMs < 1 || durationMs > 300_000) {
        onError('Durasi jeda harus bilangan bulat antara 1 hingga 300.000 ms.');
        return null;
      }
      return { actionType: 'DELAY', durationMs };
    }
  }
}

export function ScheduleActionEditor({
  schedule,
  audioItems,
  playlists,
  announcements,
  onAddAction,
  onUpdateAction,
  onRemoveAction,
  onReorderActions
}: ScheduleActionEditorProps) {
  const [localError, setLocalError] = useState<string | null>(null);
  const [newDraft, setNewDraft] = useState<ActionDraftState>({
    actionType: 'PLAY_AUDIO',
    audioId: audioItems[0] ? String(audioItems[0].id) : '',
    playlistId: playlists[0] ? String(playlists[0].id) : '',
    announcementId: announcements[0] ? String(announcements[0].id) : '',
    durationMs: '2000'
  });

  const [editingActionId, setEditingActionId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<ActionDraftState>({
    actionType: 'PLAY_AUDIO',
    audioId: '',
    playlistId: '',
    announcementId: '',
    durationMs: '2000'
  });

  const effectiveNewAudioId = newDraft.audioId || (audioItems[0] ? String(audioItems[0].id) : '');
  const effectiveNewPlaylistId =
    newDraft.playlistId || (playlists[0] ? String(playlists[0].id) : '');
  const effectiveNewAnnouncementId =
    newDraft.announcementId || (announcements[0] ? String(announcements[0].id) : '');

  async function handleAddSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = buildPayloadFromDraft(
      {
        ...newDraft,
        audioId: effectiveNewAudioId,
        playlistId: effectiveNewPlaylistId,
        announcementId: effectiveNewAnnouncementId
      },
      setLocalError
    );
    if (!payload) {
      return;
    }

    setLocalError(null);
    const ok = await onAddAction(schedule.id, payload);
    if (ok && newDraft.actionType === 'DELAY') {
      setNewDraft((prev) => ({ ...prev, durationMs: '2000' }));
    }
  }

  function startEditAction(action: ScheduleActionItem) {
    setLocalError(null);
    setEditingActionId(action.id);
    setEditDraft({
      actionType: action.actionType,
      audioId: action.audioId ? String(action.audioId) : audioItems[0] ? String(audioItems[0].id) : '',
      playlistId: action.playlistId
        ? String(action.playlistId)
        : playlists[0]
          ? String(playlists[0].id)
          : '',
      announcementId: action.announcementId
        ? String(action.announcementId)
        : announcements[0]
          ? String(announcements[0].id)
          : '',
      durationMs: action.durationMs ? String(action.durationMs) : '2000'
    });
  }

  async function handleEditSubmit(event: FormEvent<HTMLFormElement>, actionId: number) {
    event.preventDefault();
    const payload = buildPayloadFromDraft(editDraft, setLocalError);
    if (!payload) {
      return;
    }

    setLocalError(null);
    const ok = await onUpdateAction(schedule.id, actionId, payload);
    if (ok) {
      setEditingActionId(null);
    }
  }

  function moveAction(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= schedule.actions.length) {
      return;
    }

    const nextIds = schedule.actions.map((item) => item.id);
    const [moved] = nextIds.splice(index, 1);
    nextIds.splice(targetIndex, 0, moved);
    void onReorderActions(schedule.id, nextIds);
  }

  function renderTargetInputs(
    draft: ActionDraftState,
    onChange: (updater: (prev: ActionDraftState) => ActionDraftState) => void,
    resolvedAudioId: string,
    resolvedPlaylistId: string,
    resolvedAnnouncementId: string
  ) {
    switch (draft.actionType) {
      case 'PLAY_AUDIO':
        return (
          <select
            className={styles.selectInput}
            value={resolvedAudioId}
            onChange={(event) => onChange((prev) => ({ ...prev, audioId: event.target.value }))}
          >
            {audioItems.length === 0 ? (
              <option value="">(Belum ada file audio)</option>
            ) : (
              audioItems.map((audio) => (
                <option key={audio.id} value={audio.id}>
                  {audio.name}
                </option>
              ))
            )}
          </select>
        );
      case 'PLAY_PLAYLIST':
        return (
          <select
            className={styles.selectInput}
            value={resolvedPlaylistId}
            onChange={(event) => onChange((prev) => ({ ...prev, playlistId: event.target.value }))}
          >
            {playlists.length === 0 ? (
              <option value="">(Belum ada playlist)</option>
            ) : (
              playlists.map((playlist) => (
                <option key={playlist.id} value={playlist.id}>
                  {playlist.name} ({playlist.itemCount} item)
                </option>
              ))
            )}
          </select>
        );
      case 'PLAY_ANNOUNCEMENT':
        return (
          <select
            className={styles.selectInput}
            value={resolvedAnnouncementId}
            onChange={(event) =>
              onChange((prev) => ({ ...prev, announcementId: event.target.value }))
            }
          >
            {announcements.length === 0 ? (
              <option value="">(Belum ada pengumuman)</option>
            ) : (
              announcements.map((announcement) => (
                <option key={announcement.id} value={announcement.id}>
                  {announcement.name} ({announcement.generationStatus})
                </option>
              ))
            )}
          </select>
        );
      case 'DELAY':
        return (
          <div className={styles.delayControls}>
            <input
              className={styles.delayInput}
              type="number"
              min={1}
              max={300000}
              step={100}
              value={draft.durationMs}
              onChange={(event) => onChange((prev) => ({ ...prev, durationMs: event.target.value }))}
              placeholder="Durasi (ms)"
            />
            {DELAY_PRESETS.map((presetMs) => (
              <button
                key={presetMs}
                className={styles.secondaryButton}
                type="button"
                onClick={() => onChange((prev) => ({ ...prev, durationMs: String(presetMs) }))}
              >
                {presetMs / 1000}s
              </button>
            ))}
          </div>
        );
    }
  }

  return (
    <div className={styles.actionEditorBlock}>
      <div className={styles.actionEditorHeader}>
        <span className={styles.audioMeta}>Rangkaian Aksi ({schedule.actions.length})</span>
      </div>

      {localError ? <p className={styles.errorText}>{localError}</p> : null}

      {schedule.actions.length === 0 ? (
        <p className={styles.emptyInline}>
          Belum ada aksi. Tambahkan minimal 1 aksi sebelum jadwal dapat diaktifkan.
        </p>
      ) : (
        <ol className={styles.playlistItems}>
          {schedule.actions.map((action, index) => (
            <li key={action.id} className={styles.playlistItemRow}>
              {editingActionId === action.id ? (
                <form
                  className={styles.addItemRow}
                  onSubmit={(event) => void handleEditSubmit(event, action.id)}
                >
                  <select
                    className={styles.speedSelect}
                    value={editDraft.actionType}
                    onChange={(event) =>
                      setEditDraft((prev) => ({
                        ...prev,
                        actionType: event.target.value as ScheduleActionType
                      }))
                    }
                  >
                    {Object.entries(ACTION_TYPE_LABELS).map(([type, label]) => (
                      <option key={type} value={type}>
                        {label}
                      </option>
                    ))}
                  </select>
                  {renderTargetInputs(
                    editDraft,
                    setEditDraft,
                    editDraft.audioId,
                    editDraft.playlistId,
                    editDraft.announcementId
                  )}
                  <button className={styles.primaryButton} type="submit">
                    Simpan
                  </button>
                  <button
                    className={styles.secondaryButton}
                    type="button"
                    onClick={() => setEditingActionId(null)}
                  >
                    Batal
                  </button>
                </form>
              ) : (
                <>
                  <div className={styles.audioInfo}>
                    <span className={styles.playlistItemLabel}>
                      {action.sequence}. <strong>{ACTION_TYPE_LABELS[action.actionType]}</strong> —{' '}
                      {action.targetName ?? '-'}
                    </span>
                    {!action.isValidReference && action.validationIssue ? (
                      <span className={styles.actionErrorInline}>{action.validationIssue}</span>
                    ) : null}
                  </div>
                  <div className={styles.audioActions}>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => moveAction(index, -1)}
                      disabled={index === 0}
                    >
                      &uarr;
                    </button>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => moveAction(index, 1)}
                      disabled={index === schedule.actions.length - 1}
                    >
                      &darr;
                    </button>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => startEditAction(action)}
                    >
                      Edit
                    </button>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => void onRemoveAction(schedule.id, action.id)}
                      disabled={schedule.isActive && schedule.actions.length <= 1}
                      title={
                        schedule.isActive && schedule.actions.length <= 1
                          ? 'Nonaktifkan jadwal sebelum menghapus aksi terakhir'
                          : undefined
                      }
                    >
                      Hapus
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ol>
      )}

      <form className={styles.addItemRow} onSubmit={(event) => void handleAddSubmit(event)}>
        <select
          className={styles.speedSelect}
          value={newDraft.actionType}
          onChange={(event) => {
            setLocalError(null);
            setNewDraft((prev) => ({
              ...prev,
              actionType: event.target.value as ScheduleActionType
            }));
          }}
        >
          {Object.entries(ACTION_TYPE_LABELS).map(([type, label]) => (
            <option key={type} value={type}>
              {label}
            </option>
          ))}
        </select>

        {renderTargetInputs(
          newDraft,
          (updater) => {
            setLocalError(null);
            setNewDraft(updater);
          },
          effectiveNewAudioId,
          effectiveNewPlaylistId,
          effectiveNewAnnouncementId
        )}

        <button className={styles.secondaryButton} type="submit">
          + Tambah Aksi
        </button>
      </form>
    </div>
  );
}
