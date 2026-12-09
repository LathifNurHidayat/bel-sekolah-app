import { useEffect, useState, type ReactNode } from 'react';
import {
  BellRing,
  CalendarRange,
  Clock,
  History,
  LayoutDashboard,
  ListMusic,
  Megaphone,
  Music,
  Settings
} from 'lucide-react';
import type { AudioPlaybackState, SchedulerState } from '@shared/contracts/ipc';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import styles from './AppShell.module.css';

export type NavigationSection =
  | 'dashboard'
  | 'schedules'
  | 'profiles'
  | 'library'
  | 'playlists'
  | 'announcements'
  | 'history'
  | 'settings';

export interface AppNotification {
  id: number;
  tone: 'info' | 'success' | 'warning' | 'danger';
  title: string;
  message: string;
}

interface NavCounts {
  schedules: number;
  profiles: number;
  library: number;
  playlists: number;
  announcements: number;
  history: number;
}

interface AppShellProps {
  appName: string;
  schemaVersion: number | null;
  activeSection: NavigationSection;
  onSelectSection: (section: NavigationSection) => void;
  navCounts: NavCounts;
  schedulerState: SchedulerState;
  audioState: AudioPlaybackState;
  timezoneLabel: string;
  notifications: AppNotification[];
  onDismissNotification: (id: number) => void;
  children: ReactNode;
}

const SECTION_META: Array<{
  id: NavigationSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'schedules', label: 'Jadwal Bel', icon: BellRing },
  { id: 'profiles', label: 'Profil & Periode', icon: CalendarRange },
  { id: 'library', label: 'Perpustakaan Audio', icon: Music },
  { id: 'playlists', label: 'Playlist', icon: ListMusic },
  { id: 'announcements', label: 'Pengumuman TTS', icon: Megaphone },
  { id: 'history', label: 'Riwayat Pemutaran', icon: History },
  { id: 'settings', label: 'Pengaturan', icon: Settings }
];

function getSchedulerBadgeTone(
  status: SchedulerState['status']
): 'neutral' | 'success' | 'info' {
  switch (status) {
    case 'running':
      return 'success';
    case 'executing':
      return 'info';
    case 'stopped':
      return 'neutral';
  }
}

function getSchedulerBadgeLabel(status: SchedulerState['status']): string {
  switch (status) {
    case 'running':
      return 'Scheduler: Aktif';
    case 'executing':
      return 'Scheduler: Berbunyi';
    case 'stopped':
      return 'Scheduler: Berhenti';
  }
}

function getAudioBadgeTone(
  status: AudioPlaybackState['status']
): 'neutral' | 'info' | 'warning' | 'danger' {
  switch (status) {
    case 'idle':
      return 'neutral';
    case 'playing':
      return 'info';
    case 'stopping':
      return 'warning';
    case 'error':
      return 'danger';
  }
}

export function AppShell({
  appName,
  schemaVersion,
  activeSection,
  onSelectSection,
  navCounts,
  schedulerState,
  audioState,
  timezoneLabel,
  notifications,
  onDismissNotification,
  children
}: AppShellProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const currentMeta = SECTION_META.find((item) => item.id === activeSection) ?? SECTION_META[0];

  const dateText = now.toLocaleDateString('id-ID', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
  const timeText = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });

  function getCountForSection(id: NavigationSection): number | null {
    switch (id) {
      case 'schedules':
        return navCounts.schedules;
      case 'profiles':
        return navCounts.profiles;
      case 'library':
        return navCounts.library;
      case 'playlists':
        return navCounts.playlists;
      case 'announcements':
        return navCounts.announcements;
      case 'history':
        return navCounts.history;
      default:
        return null;
    }
  }

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar} aria-label="Navigasi Utama">
        <div>
          <div className={styles.brandBlock}>
            <h1 className={styles.brandTitle}>{appName}</h1>
            <p className={styles.brandSubtitle}>Bel Sekolah Otomatis Offline</p>
          </div>

          <nav className={styles.navList}>
            {SECTION_META.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === activeSection;
              const count = getCountForSection(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  className={isActive ? styles.navButtonActive : styles.navButton}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onSelectSection(item.id)}
                >
                  <span className={styles.navLabelGroup}>
                    <Icon size={16} aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  {count !== null ? <span className={styles.navCount}>{count}</span> : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className={styles.sidebarFooter}>
          <span>SQLite: {schemaVersion !== null ? `Schema v${schemaVersion}` : 'Menghubungkan...'}</span>
          <span>Zona Waktu: {timezoneLabel}</span>
        </div>
      </aside>

      <div className={styles.mainColumn}>
        <header className={styles.header}>
          <div className={styles.headerTitleGroup}>
            <h2 className={styles.pageTitle}>{currentMeta.label}</h2>
            <div className={styles.clockRow}>
              <Clock size={14} aria-hidden="true" />
              <span>
                {dateText} &middot; {timeText}
              </span>
            </div>
          </div>

          <div className={styles.headerStatusGroup}>
            <Badge
              tone={getSchedulerBadgeTone(schedulerState.status)}
              dot
              pill
              size="sm"
            >
              {getSchedulerBadgeLabel(schedulerState.status)}
            </Badge>
            <Badge tone={getAudioBadgeTone(audioState.status)} dot pill size="sm">
              Audio: {audioState.status} ({audioState.volume}%)
            </Badge>
          </div>
        </header>

        <main className={styles.contentArea}>
          {notifications.map((note) => (
            <Alert
              key={note.id}
              tone={note.tone}
              title={note.title}
              onDismiss={() => onDismissNotification(note.id)}
            >
              {note.message}
            </Alert>
          ))}
          {children}
        </main>
      </div>
    </div>
  );
}
