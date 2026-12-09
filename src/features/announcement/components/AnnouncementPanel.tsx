import { useState, type FormEvent } from 'react';
import type { AnnouncementItem, AudioStatus, TtsVoiceItem } from '@shared/contracts/ipc';
import { formatDuration } from '@/lib/format';
import styles from '@/app/App.module.css';

interface AnnouncementPanelProps {
  announcements: AnnouncementItem[];
  voices: TtsVoiceItem[];
  audioStatus: AudioStatus;
  generatingId: number | null;
  onCreate: (input: {
    name: string;
    textContent: string;
    language: string;
    voiceId: string;
    speed: number;
  }) => Promise<boolean>;
  onUpdate: (input: {
    id: number;
    name: string;
    textContent: string;
    language: string;
    voiceId: string;
    speed: number;
  }) => Promise<boolean>;
  onGenerate: (item: AnnouncementItem) => Promise<void>;
  onPreview: (item: AnnouncementItem) => Promise<void>;
  onDelete: (item: AnnouncementItem) => Promise<void>;
}

const SPEED_OPTIONS = [0.8, 0.9, 1.0, 1.1, 1.25, 1.5];

export function AnnouncementPanel({
  announcements,
  voices,
  audioStatus,
  generatingId,
  onCreate,
  onUpdate,
  onGenerate,
  onPreview,
  onDelete
}: AnnouncementPanelProps) {
  const defaultVoiceId = voices[0]?.id ?? 'id_ID-news_tts-medium';
  const defaultLanguage = voices[0]?.language ?? 'id_ID';

  const [name, setName] = useState('');
  const [textContent, setTextContent] = useState('');
  const [voiceId, setVoiceId] = useState(defaultVoiceId);
  const [speed, setSpeed] = useState(1.0);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editText, setEditText] = useState('');
  const [editVoiceId, setEditVoiceId] = useState(defaultVoiceId);
  const [editSpeed, setEditSpeed] = useState(1.0);

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ok = await onCreate({
      name,
      textContent,
      language: defaultLanguage,
      voiceId,
      speed
    });
    if (ok) {
      setName('');
      setTextContent('');
      setSpeed(1.0);
    }
  }

  function startEdit(item: AnnouncementItem) {
    setEditingId(item.id);
    setEditName(item.name);
    setEditText(item.textContent);
    setEditVoiceId(item.voiceId ?? defaultVoiceId);
    setEditSpeed(item.speed);
  }

  async function handleEditSubmit(event: FormEvent<HTMLFormElement>, item: AnnouncementItem) {
    event.preventDefault();
    const ok = await onUpdate({
      id: item.id,
      name: editName,
      textContent: editText,
      language: item.language,
      voiceId: editVoiceId,
      speed: editSpeed
    });
    if (ok) {
      setEditingId(null);
    }
  }

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Pengumuman TTS Offline ({announcements.length})</h2>
      </div>

      <form className={styles.announcementForm} onSubmit={(event) => void handleCreateSubmit(event)}>
        <div className={styles.announcementRow}>
          <input
            className={styles.textInput}
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Judul pengumuman (mis. Pengumuman Upacara)..."
          />
          <select
            className={styles.selectInput}
            value={voiceId}
            onChange={(event) => setVoiceId(event.target.value)}
          >
            {voices.map((voice) => (
              <option key={voice.id} value={voice.id}>
                {voice.label}
              </option>
            ))}
          </select>
          <select
            className={styles.speedSelect}
            value={speed}
            onChange={(event) => setSpeed(Number.parseFloat(event.target.value))}
          >
            {SPEED_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                Kecepatan {opt.toFixed(2)}x
              </option>
            ))}
          </select>
        </div>

        <textarea
          className={styles.textareaInput}
          rows={3}
          value={textContent}
          onChange={(event) => setTextContent(event.target.value)}
          placeholder="Tulis teks pengumuman bahasa Indonesia di sini..."
        />

        <div className={styles.formSubmitRow}>
          <button className={styles.primaryButton} type="submit">
            Simpan Pengumuman
          </button>
        </div>
      </form>

      {announcements.length === 0 ? (
        <p className={styles.emptyState}>
          Belum ada pengumuman. Buat pengumuman teks bahasa Indonesia lalu klik Generate Audio.
        </p>
      ) : (
        <div className={styles.playlistStack}>
          {announcements.map((item) => {
            const isGeneratingThis = generatingId === item.id || item.generationStatus === 'PROCESSING';
            const canPreview =
              item.generatedAudioId !== null && item.audioExists && audioStatus !== 'playing';

            return (
              <article key={item.id} className={styles.playlistCard}>
                {editingId === item.id ? (
                  <form
                    className={styles.announcementForm}
                    onSubmit={(event) => void handleEditSubmit(event, item)}
                  >
                    <div className={styles.announcementRow}>
                      <input
                        className={styles.textInput}
                        type="text"
                        value={editName}
                        onChange={(event) => setEditName(event.target.value)}
                        autoFocus
                      />
                      <select
                        className={styles.selectInput}
                        value={editVoiceId}
                        onChange={(event) => setEditVoiceId(event.target.value)}
                      >
                        {voices.map((voice) => (
                          <option key={voice.id} value={voice.id}>
                            {voice.label}
                          </option>
                        ))}
                      </select>
                      <select
                        className={styles.speedSelect}
                        value={editSpeed}
                        onChange={(event) => setEditSpeed(Number.parseFloat(event.target.value))}
                      >
                        {SPEED_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt.toFixed(2)}x
                          </option>
                        ))}
                      </select>
                    </div>
                    <textarea
                      className={styles.textareaInput}
                      rows={3}
                      value={editText}
                      onChange={(event) => setEditText(event.target.value)}
                    />
                    <div className={styles.audioActions}>
                      <button className={styles.primaryButton} type="submit">
                        Simpan Perubahan
                      </button>
                      <button
                        className={styles.secondaryButton}
                        type="button"
                        onClick={() => setEditingId(null)}
                      >
                        Batal
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className={styles.playlistHeader}>
                      <div className={styles.audioInfo}>
                        <strong className={styles.audioName}>{item.name}</strong>
                        <span className={styles.audioMeta}>
                          Status: <strong>{item.generationStatus}</strong> &middot; Kecepatan{' '}
                          {item.speed.toFixed(2)}x
                          {item.audioDurationMs ? ` · Durasi ${formatDuration(item.audioDurationMs)}` : ''}
                          {item.inUse ? ' · Digunakan jadwal' : ''}
                        </span>
                      </div>

                      <div className={styles.audioActions}>
                        <button
                          className={styles.primaryButton}
                          type="button"
                          onClick={() => void onGenerate(item)}
                          disabled={generatingId !== null || audioStatus === 'playing'}
                        >
                          {isGeneratingThis
                            ? 'Mensintesis...'
                            : item.generatedAudioId
                              ? 'Regenerate Audio'
                              : 'Generate Audio'}
                        </button>
                        <button
                          className={styles.secondaryButton}
                          type="button"
                          onClick={() => void onPreview(item)}
                          disabled={!canPreview}
                        >
                          Preview
                        </button>
                        <button
                          className={styles.secondaryButton}
                          type="button"
                          onClick={() => startEdit(item)}
                        >
                          Edit
                        </button>
                        <button
                          className={styles.secondaryButton}
                          type="button"
                          onClick={() => void onDelete(item)}
                          disabled={item.inUse}
                        >
                          Hapus
                        </button>
                      </div>
                    </div>

                    <p className={styles.announcementBody}>{item.textContent}</p>
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
