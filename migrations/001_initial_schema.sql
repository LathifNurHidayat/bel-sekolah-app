-- 001_initial_schema.sql
-- Initial MVP database schema based on .agent/database-design.md

CREATE TABLE IF NOT EXISTS mst_schedule_profile (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS mst_schedule_period (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL REFERENCES mst_schedule_profile(id) ON DELETE RESTRICT,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT,
  CHECK (end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS dat_schedule (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL REFERENCES mst_schedule_profile(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  time TEXT NOT NULL,
  description TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS dat_schedule_day (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  schedule_id INTEGER NOT NULL REFERENCES dat_schedule(id) ON DELETE RESTRICT,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  UNIQUE (schedule_id, weekday)
);

CREATE TABLE IF NOT EXISTS mst_audio (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  file_name TEXT NOT NULL,
  relative_path TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('IMPORTED', 'GENERATED_TTS')),
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size >= 0),
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
  checksum TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS mst_playlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS dat_playlist_item (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  playlist_id INTEGER NOT NULL REFERENCES mst_playlist(id) ON DELETE RESTRICT,
  audio_id INTEGER NOT NULL REFERENCES mst_audio(id) ON DELETE RESTRICT,
  sequence INTEGER NOT NULL CHECK (sequence >= 1),
  created_at TEXT NOT NULL,
  UNIQUE (playlist_id, sequence)
);

CREATE TABLE IF NOT EXISTS dat_announcement (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  text_content TEXT NOT NULL,
  language TEXT NOT NULL,
  voice_id TEXT,
  speed REAL NOT NULL DEFAULT 1.0 CHECK (speed > 0),
  generated_audio_id INTEGER REFERENCES mst_audio(id) ON DELETE RESTRICT,
  generation_status TEXT NOT NULL CHECK (generation_status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS dat_schedule_action (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  schedule_id INTEGER NOT NULL REFERENCES dat_schedule(id) ON DELETE RESTRICT,
  sequence INTEGER NOT NULL CHECK (sequence >= 1),
  action_type TEXT NOT NULL CHECK (action_type IN ('PLAY_AUDIO', 'PLAY_PLAYLIST', 'PLAY_ANNOUNCEMENT', 'DELAY')),
  audio_id INTEGER REFERENCES mst_audio(id) ON DELETE RESTRICT,
  playlist_id INTEGER REFERENCES mst_playlist(id) ON DELETE RESTRICT,
  announcement_id INTEGER REFERENCES dat_announcement(id) ON DELETE RESTRICT,
  duration_ms INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE (schedule_id, sequence),
  CHECK (
    (action_type = 'PLAY_AUDIO' AND audio_id IS NOT NULL AND playlist_id IS NULL AND announcement_id IS NULL AND duration_ms IS NULL) OR
    (action_type = 'PLAY_PLAYLIST' AND audio_id IS NULL AND playlist_id IS NOT NULL AND announcement_id IS NULL AND duration_ms IS NULL) OR
    (action_type = 'PLAY_ANNOUNCEMENT' AND audio_id IS NULL AND playlist_id IS NULL AND announcement_id IS NOT NULL AND duration_ms IS NULL) OR
    (action_type = 'DELAY' AND audio_id IS NULL AND playlist_id IS NULL AND announcement_id IS NULL AND duration_ms IS NOT NULL AND duration_ms > 0)
  )
);

CREATE TABLE IF NOT EXISTS dat_schedule_execution (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  schedule_id INTEGER NOT NULL REFERENCES dat_schedule(id) ON DELETE RESTRICT,
  scheduled_at TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('RUNNING', 'SUCCESS', 'PARTIAL_FAILED', 'FAILED', 'SKIPPED')),
  error_message TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (schedule_id, scheduled_at)
);

CREATE TABLE IF NOT EXISTS dat_playback_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  execution_id INTEGER NOT NULL REFERENCES dat_schedule_execution(id) ON DELETE RESTRICT,
  action_id INTEGER NOT NULL REFERENCES dat_schedule_action(id) ON DELETE RESTRICT,
  action_type TEXT NOT NULL CHECK (action_type IN ('PLAY_AUDIO', 'PLAY_PLAYLIST', 'PLAY_ANNOUNCEMENT', 'DELAY')),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('RUNNING', 'SUCCESS', 'FAILED', 'SKIPPED')),
  error_message TEXT
);

CREATE TABLE IF NOT EXISTS mst_setting (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,
  value TEXT NOT NULL,
  updated_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_schedule_period_range
  ON mst_schedule_period (start_date, end_date, is_active);

CREATE INDEX IF NOT EXISTS idx_schedule_profile_active_time
  ON dat_schedule (profile_id, is_active, time);

CREATE INDEX IF NOT EXISTS idx_schedule_execution_status_time
  ON dat_schedule_execution (status, scheduled_at);

CREATE INDEX IF NOT EXISTS idx_playback_log_execution
  ON dat_playback_log (execution_id);
