import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import {
  Activity,
  BarChart3,
  CalendarDays,
  Camera,
  ChevronDown,
  Clock,
  CloudRain,
  Database,
  Droplets,
  Feather,
  Flower2,
  Folder as FolderIcon,
  FolderOpen,
  Grid3x3,
  Headphones,
  Home,
  Keyboard,
  Lock,
  Menu,
  Moon,
  Network,
  Plus,
  Search,
  Settings,
  Smartphone,
  Star,
  StickyNote,
  Sun,
  Trash2,
  Type,
  Upload,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MeghjhanpiLogo } from './components/MeghjhanpiLogo';
import {
  MeghjhanpiWordmark,
  readStoredWordmarkStyle,
  WORDMARK_STYLE_OPTIONS,
  type WordmarkStyle,
} from './components/MeghjhanpiWordmark';
import { MonsoonSkyAmbient } from './components/MonsoonSkyAmbient';
import { LoginScreen } from './components/LoginScreen';
import { UploadQueueDrawer } from './components/UploadQueueDrawer';
import { FolderModal } from './components/FolderModal';
import { CreateTextFileModal } from './components/CreateTextFileModal';
import { FilePreviewModal } from './components/FilePreviewModal';
import { ToastStack } from './components/ToastStack';
import { OfflineBanner } from './components/OfflineBanner';
import { PWAInstallButton } from './components/PWAInstallButton';
import { MonsoonStudioDrawer } from './components/MonsoonStudioDrawer';
import { monsoonAudio, type MonsoonMix } from './utils/monsoonAudio';
import {
  pickRandomWalkFile,
  readStoredSkySeason,
  type SkySeason,
} from './utils/gardenHelpers';
import { generateMediaMetadata } from './utils/thumbnailGenerator';
import { cacheFileOffline, removeOfflineCachedFile } from './utils/offlineCache';
import { consumePendingShareTarget, parseRelativeFolderPath } from './utils/shareTarget';
import { DashboardPage } from './pages/DashboardPage';
import { FileManagerPage } from './pages/FileManagerPage';

const CommandPalette = React.lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const ShortcutsModal = React.lazy(() =>
  import('./components/ShortcutsModal').then((m) => ({ default: m.ShortcutsModal }))
);
const CaptureStudioModal = React.lazy(() =>
  import('./components/CaptureStudioModal').then((m) => ({ default: m.CaptureStudioModal }))
);
const RoomsStudioModal = React.lazy(() =>
  import('./components/RoomsStudioModal').then((m) => ({ default: m.RoomsStudioModal }))
);
const NotesPage = React.lazy(() => import('./pages/NotesPage').then((m) => ({ default: m.NotesPage })));
const ConstellationMapPage = React.lazy(() =>
  import('./pages/ConstellationMapPage').then((m) => ({ default: m.ConstellationMapPage }))
);
const SeasonsPage = React.lazy(() => import('./pages/SeasonsPage').then((m) => ({ default: m.SeasonsPage })));
const TrashPage = React.lazy(() => import('./pages/TrashPage').then((m) => ({ default: m.TrashPage })));
const ActivityPage = React.lazy(() => import('./pages/ActivityPage').then((m) => ({ default: m.ActivityPage })));
const StorageAnalyticsPage = React.lazy(() =>
  import('./pages/StorageAnalyticsPage').then((m) => ({ default: m.StorageAnalyticsPage }))
);
const StorageHubPage = React.lazy(() =>
  import('./pages/StorageHubPage').then((m) => ({ default: m.StorageHubPage }))
);
const DevicesPage = React.lazy(() => import('./pages/DevicesPage').then((m) => ({ default: m.DevicesPage })));
const SettingsPage = React.lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const KanthaPage = React.lazy(() => import('./pages/KanthaPage').then((m) => ({ default: m.KanthaPage })));
const PublicShareView = React.lazy(() =>
  import('./components/PublicShareView').then((m) => ({ default: m.PublicShareView }))
);
import { SkyCameraFlight } from './components/SkyCameraFlight';
import {
  CALM_MODE_STORAGE_KEY,
  computeCameraFlight,
  QUICK_MODE_STORAGE_KEY,
  readStoredBooleanFlag,
  shouldAnimateCameraFlight,
  writeStoredBooleanFlag,
  type CameraFlightSpec,
} from './utils/worldMap';
import { prefersReducedMotion } from './utils/themeRuntime';
import {
  bulkMoveVaultFiles,
  bulkTrashVaultFiles,
  clearVaultActivities,
  createQuickNote,
  createStarterFolders,
  createTextFile,
  createVaultFolder,
  deleteQuickNote,
  deleteVaultFile,
  deleteVaultFolder,
  downloadFilesAsZip,
  downloadVaultFile,
  emptyVaultTrash,
  fetchB2CorsConfig,
  fetchFileBlob,
  fetchFileBlobUrl,
  fetchPublicConfig,
  fetchSignedDownloadUrl,
  fetchStorageAccounts,
  fetchVaultState,
  getLocalDeviceId,
  importB2MigrationToD1,
  listPendingMultipartResumeRecords,
  removeMultipartResumeRecord,
  revokeVaultDevice,
  saveFileIndexedText,
  saveVaultPreferences,
  UnauthorizedError,
  updateQuickNote,
  updateVaultFile,
  updateVaultFolder,
  uploadVaultFile,
  type MigrationNeededInfo,
  type StorageAccountItem,
} from './services/vaultApi';
import { extractDroppedEntries, type PendingResumeEntry } from './utils/uploadResilience';
import type {
  ActivityLog,
  AutoLockMinutes,
  BnFontStyle,
  DeviceSession,
  FileCategory,
  FileItem,
  Folder,
  FolderColor,
  FolderIconName,
  NavSection,
  NoteColor,
  QuickNote,
  ThemeMode,
  ToastNotice,
  UploadTask,
  UserPreferences,
  ViewMode,
} from './types/cloud';
import {
  computeStorageStats,
  DEFAULT_STORAGE_QUOTA_BYTES,
  generateEntityId,
  resolveDuplicateName,
} from './utils/fileHelpers';
import { JhanpiBox3D } from './components/JhanpiBox3D';
import { formatBytesBn, formatNumberBn, formatPercentBn } from './utils/formatBn';

const PRIMARY_NAV: Array<{
  id: NavSection;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'আকাশ', icon: Home },
  { id: 'files', label: 'ঝাঁপি', icon: FolderOpen },
  { id: 'seasons', label: 'সময়ের নদী', icon: Waves },
  { id: 'map', label: 'তারামণ্ডল', icon: Network },
  { id: 'kantha', label: 'নকশি কাঁথা', icon: Grid3x3 },
  { id: 'storage', label: 'জলঘর', icon: Droplets },
  { id: 'notes', label: 'পদ্মপুকুর', icon: Flower2 },
  { id: 'trash', label: 'শিউলিতলা', icon: Trash2 },
];

const JHANPI_SUB_TABS: Array<{
  id: NavSection;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'files', label: 'সব ফাইল', icon: FolderOpen },
  { id: 'folders', label: 'খোপ', icon: FolderIcon },
  { id: 'recent', label: 'সাম্প্রতিক', icon: Clock },
  { id: 'favourites', label: 'প্রিয়', icon: Star },
];

const HISAB_SUB_TABS: Array<{
  id: NavSection;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'storage', label: 'জলঘর', icon: BarChart3 },
  { id: 'storage-pools', label: 'স্টোরেজ হাব', icon: Database },
  { id: 'map', label: 'তারামণ্ডল', icon: Network },
];

const FONT_QUICK_OPTIONS: Array<{ id: BnFontStyle; label: string }> = [
  { id: 'shishir', label: 'শিশির' },
  { id: 'tatsama', label: 'তৎসম' },
  { id: 'sorolota', label: 'সরলতা' },
];

const JHANPI_SECTIONS = new Set<NavSection>(['files', 'folders', 'recent', 'favourites']);
const HISAB_SECTIONS = new Set<NavSection>(['storage', 'storage-pools']);

function getActivePrimaryNav(section: NavSection): NavSection {
  if (JHANPI_SECTIONS.has(section)) return 'files';
  if (section === 'storage' || section === 'storage-pools') return 'storage';
  if (
    section === 'seasons' ||
    section === 'map' ||
    section === 'kantha' ||
    section === 'notes' ||
    section === 'trash'
  ) {
    return section;
  }
  return 'dashboard';
}

const ENABLE_STORAGE_POOLS_UI = true;

const MOBILE_TABS: Array<{ id: NavSection; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'dashboard', label: 'আকাশ', icon: Home },
  { id: 'files', label: 'ঝাঁপি', icon: FolderOpen },
  { id: 'kantha', label: 'কাঁথা', icon: Grid3x3 },
  { id: 'storage', label: 'জলঘর', icon: Droplets },
];

const PAGE_TITLES: Record<NavSection, string> = {
  dashboard: 'আকাশ',
  files: 'ঝাঁপি',
  folders: 'খোপ',
  recent: 'সাম্প্রতিক',
  favourites: 'প্রিয়',
  notes: 'পদ্মপুকুর',
  seasons: 'সময়ের নদী',
  kantha: 'নকশি কাঁথা',
  map: 'তারামণ্ডল',
  activity: 'কাজের ইতিহাস',
  trash: 'শিউলিতলা',
  storage: 'জলঘর',
  'storage-pools': 'স্টোরেজ হাব',
  devices: 'আমার ডিভাইস',
  settings: 'সেটিংস',
};

function applyThemeClass(theme: ThemeMode): void {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'dark' ? '#0B1026' : '#F6F1E7');
  }
}

const MeghjhanpiWorkspace: React.FC = () => {
  const {
    session,
    authError,
    signingIn,
    signInWithPin,
    lockOrLogout,
    changePin,
    updateDisplayNameLocally,
    clearError,
    forceExpireSession,
  } = useAuth();

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('meghjhanpi_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [ambientEnabled, setAmbientEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('meghjhanpi_ambient') !== 'off';
    } catch {
      return true;
    }
  });
  const [bnFont, setBnFont] = useState<BnFontStyle>(() => {
    try {
      const saved = localStorage.getItem('meghjhanpi_bn_font');
      const allowed: BnFontStyle[] = ['shishir', 'tatsama', 'sorolota'];
      return saved && allowed.includes(saved as BnFontStyle) ? (saved as BnFontStyle) : 'shishir';
    } catch {
      return 'shishir';
    }
  });
  const [tvMode, setTvMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('meghjhanpi_tv_mode') === 'on';
    } catch {
      return false;
    }
  });
  const [quickMode, setQuickMode] = useState<boolean>(() =>
    readStoredBooleanFlag(QUICK_MODE_STORAGE_KEY, false)
  );
  const [calmMode, setCalmMode] = useState<boolean>(() =>
    readStoredBooleanFlag(CALM_MODE_STORAGE_KEY, false)
  );
  const [cameraFlight, setCameraFlight] = useState<CameraFlightSpec | null>(null);
  const [wordmarkStyle, setWordmarkStyle] = useState<WordmarkStyle>(() => readStoredWordmarkStyle());
  const [skySeason, setSkySeason] = useState<SkySeason>(() => readStoredSkySeason());
  const [studioOpen, setStudioOpen] = useState(false);
  const [soundPlaying, setSoundPlaying] = useState(false);
  const [soundMix, setSoundMix] = useState<MonsoonMix>({
    rain: 0.55,
    wind: 0.25,
    thunder: 0.15,
  });
  const [section, setSection] = useState<NavSection>('dashboard');
  const [currentFolderId, setCurrentFolderId] = useState('');
  const [initialCategory, setInitialCategory] = useState<FileCategory | 'all'>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [profileMenuOpen]);

  const [folders, setFolders] = useState<Folder[]>([]);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [notes, setNotes] = useState<QuickNote[]>([]);
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [devices, setDevices] = useState<DeviceSession[]>([]);
  const [storageAccounts, setStorageAccounts] = useState<StorageAccountItem[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [migrationNeeded, setMigrationNeeded] = useState<MigrationNeededInfo | null>(null);
  const [migratingB2, setMigratingB2] = useState(false);
  const [storageBackend, setStorageBackend] = useState<'b2' | 'local' | 'unconfigured'>('local');
  const [currentDeviceId] = useState(() => getLocalDeviceId());

  useEffect(() => {
    void fetchPublicConfig()
      .then((cfg) => {
        if (cfg.storageBackend) setStorageBackend(cfg.storageBackend);
      })
      .catch(() => {});
  }, []);

  const [uploads, setUploads] = useState<UploadTask[]>([]);
  const [uploadMinimized, setUploadMinimized] = useState(false);
  const [pendingResumes, setPendingResumes] = useState<PendingResumeEntry[]>(() =>
    listPendingMultipartResumeRecords()
  );

  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null);
  const [textFileModalOpen, setTextFileModalOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const [previewState, setPreviewState] = useState<{ file: FileItem; list: FileItem[] } | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [roomsOpen, setRoomsOpen] = useState(false);
  const [globalDragOver, setGlobalDragOver] = useState(false);
  const dragDepthRef = useRef(0);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const activeUploadHandles = useRef<Map<string, { cancel: () => void; pause: () => void }>>(new Map());
  const lastActivityRef = useRef<number>(Date.now());
  const thumbBackfillAttemptedRef = useRef<Set<string>>(new Set());
  const thumbBackfillBusyRef = useRef(false);
  const shareTargetCheckedRef = useRef(false);

  const pushToast = useCallback(
    (message: string, tone: ToastNotice['tone'] = 'info', action?: ToastNotice['action']) => {
      const id = generateEntityId('tst');
      setToasts((prev) => [...prev.slice(-3), { id, message, tone, action }]);
      const durationMs = action ? 6500 : 4500;
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
    },
    []
  );

  const handleApiError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof UnauthorizedError) {
        forceExpireSession();
        pushToast(err.message, 'warning');
        return;
      }
      pushToast(err instanceof Error ? err.message : fallbackMessage, 'error');
    },
    [forceExpireSession, pushToast]
  );

  const refreshVault = useCallback(
    async (token: string, showSpinner = false) => {
      if (showSpinner) setDataLoading(true);
      try {
        const state = await fetchVaultState(token);
        setFolders(state.folders);
        setFiles(state.files);
        setNotes(state.notes);
        setActivities(state.activities);
        setDevices(state.devices);
        setPreferences(state.preferences);
        setTheme(state.preferences.theme);
        setMigrationNeeded(state.migrationNeeded || null);
        setDataError(null);
        void fetchStorageAccounts(token)
          .then((res) => setStorageAccounts(res.accounts))
          .catch(() => undefined);
      } catch (err) {
        if (showSpinner) {
          setDataError(err instanceof Error ? err.message : 'ভল্টের তথ্য লোড করা যায়নি।');
        }
        handleApiError(err, 'ভল্টের তথ্য লোড করা যায়নি।');
      } finally {
        if (showSpinner) setDataLoading(false);
      }
    },
    [handleApiError]
  );

  useEffect(() => {
    applyThemeClass(theme);
    try {
      localStorage.setItem('meghjhanpi_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-bn-font', bnFont);
    try {
      localStorage.setItem('meghjhanpi_bn_font', bnFont);
    } catch {
      // ignore storage errors
    }
  }, [bnFont]);

  useEffect(() => {
    document.documentElement.setAttribute('data-tv-mode', tvMode ? 'on' : 'off');
    try {
      localStorage.setItem('meghjhanpi_tv_mode', tvMode ? 'on' : 'off');
    } catch {
      // ignore storage errors
    }
  }, [tvMode]);

  useEffect(() => {
    document.documentElement.setAttribute('data-quick-mode', quickMode ? 'on' : 'off');
    writeStoredBooleanFlag(QUICK_MODE_STORAGE_KEY, quickMode);
  }, [quickMode]);

  useEffect(() => {
    document.documentElement.setAttribute('data-calm-mode', calmMode ? 'on' : 'off');
    writeStoredBooleanFlag(CALM_MODE_STORAGE_KEY, calmMode);
  }, [calmMode]);

  useEffect(() => {
    try {
      localStorage.setItem('meghjhanpi_wordmark_style', wordmarkStyle);
    } catch {
      // ignore storage errors
    }
  }, [wordmarkStyle]);

  useEffect(() => {
    document.documentElement.setAttribute('data-sky-season', skySeason);
    try {
      localStorage.setItem('meghjhanpi_sky_season', skySeason);
    } catch {
      // ignore storage errors
    }
  }, [skySeason]);

  useEffect(() => {
    return () => {
      monsoonAudio.stop();
    };
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundPlaying((prev) => {
      if (prev) {
        monsoonAudio.stop();
        return false;
      }
      monsoonAudio.start(soundMix);
      return true;
    });
  }, [soundMix]);

  const handleChangeMix = useCallback((next: MonsoonMix) => {
    setSoundMix(next);
    monsoonAudio.setMix(next);
  }, []);

  const handleRandomWalk = useCallback(() => {
    const pick = pickRandomWalkFile(files, previewState?.file.id);
    if (!pick) {
      pushToast('হঠাৎ ভ্রমণের জন্য প্রথমে অন্তত একটি ফাইল আপলোড করুন।', 'info');
      return;
    }
    setPreviewState({ file: pick, list: files.filter((f) => !f.trashed) });
  }, [files, previewState?.file.id, pushToast]);

  const toggleAmbient = useCallback(() => {
    setAmbientEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('meghjhanpi_ambient', next ? 'on' : 'off');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  // Load vault state whenever authenticated session changes
  useEffect(() => {
    if (!session?.token) {
      setFolders([]);
      setFiles([]);
      setNotes([]);
      setActivities([]);
      setDevices([]);
      setPreviewState(null);
      setCommandOpen(false);
      setTextFileModalOpen(false);
      setShortcutsOpen(false);
      setFolderModalOpen(false);
      return;
    }
    lastActivityRef.current = Date.now();
    void refreshVault(session.token, true);
  }, [session?.token, refreshVault]);

  // Open ?file=<id> handoff link after vault loads
  useEffect(() => {
    if (!session || files.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const targetFileId = params.get('file');
    if (!targetFileId) return;
    const matched = files.find((f) => f.id === targetFileId && !f.trashed);
    if (matched) {
      setPreviewState({ file: matched, list: files.filter((f) => !f.trashed) });
      params.delete('file');
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [session, files]);

  // Auto-lock idle timer when user enables autoLockMinutes > 0
  useEffect(() => {
    if (!session) return;
    const lockMins = preferences?.autoLockMinutes ?? 15;
    if (lockMins <= 0) return;

    const markActive = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener('pointerdown', markActive, { passive: true });
    window.addEventListener('keydown', markActive, { passive: true });
    window.addEventListener('scroll', markActive, { passive: true });

    const interval = window.setInterval(() => {
      const idleMs = Date.now() - lastActivityRef.current;
      if (idleMs >= lockMins * 60 * 1000) {
        void lockOrLogout();
        pushToast('নিরাপত্তার জন্য ভল্ট স্বয়ংক্রিয়ভাবে লক করা হয়েছে।', 'info');
      }
    }, 15_000);

    return () => {
      window.removeEventListener('pointerdown', markActive);
      window.removeEventListener('keydown', markActive);
      window.removeEventListener('scroll', markActive);
      window.clearInterval(interval);
    };
  }, [session, preferences?.autoLockMinutes, lockOrLogout, pushToast]);

  // Global keyboard shortcuts
  useEffect(() => {
    if (!session) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (previewState || folderModalOpen || textFileModalOpen || commandOpen) {
        if (e.key === 'Escape') {
          setCommandOpen(false);
          setShortcutsOpen(false);
        }
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setEditingFolder(null);
        setFolderModalOpen(true);
      } else if (e.key.toLowerCase() === 'u') {
        e.preventDefault();
        fileInputRef.current?.click();
      } else if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        void lockOrLogout();
        pushToast('ভল্ট লক করা হয়েছে।', 'info');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandOpen, folderModalOpen, lockOrLogout, previewState, pushToast, session, textFileModalOpen]);

  const stats = useMemo(
    () =>
      computeStorageStats(
        files,
        folders,
        preferences?.storageQuotaBytes || DEFAULT_STORAGE_QUOTA_BYTES
      ),
    [files, folders, preferences?.storageQuotaBytes]
  );

  const toggleTheme = useCallback(async () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (session?.token) {
      setPreferences((prev) => (prev ? { ...prev, theme: next } : prev));
      await saveVaultPreferences(session.token, { theme: next }).catch(() => {
        // non-fatal
      });
    }
  }, [theme, session?.token]);

  const handleUpdateTheme = async (next: ThemeMode) => {
    setTheme(next);
    if (!session?.token) return;
    try {
      const prefs = await saveVaultPreferences(session.token, { theme: next });
      setPreferences(prefs);
      pushToast(next === 'dark' ? 'মেঘরাত থিম চালু হয়েছে।' : 'কাগজবেলা থিম চালু হয়েছে।', 'success');
    } catch (err) {
      handleApiError(err, 'থিম সংরক্ষণ করা যায়নি।');
    }
  };

  const handleUpdateViewMode = async (mode: ViewMode) => {
    if (!session?.token) return;
    setPreferences((prev) => (prev ? { ...prev, defaultView: mode } : prev));
    await saveVaultPreferences(session.token, { defaultView: mode }).catch(() => {});
  };

  const handleUpdateAiConsent = async (consent: boolean) => {
    if (!session?.token) return;
    try {
      const prefs = await saveVaultPreferences(session.token, { aiSearchConsent: consent });
      setPreferences(prefs);
      pushToast(
        consent ? 'AI মেটাডেটা খোঁজের অনুমতি দেওয়া হয়েছে।' : 'AI খোঁজের অনুমতি বন্ধ করা হয়েছে।',
        'info'
      );
    } catch (err) {
      handleApiError(err, 'সেটিংস হালনাগাদ করা যায়নি।');
    }
  };

  const handleUpdateAutoLock = async (minutes: AutoLockMinutes) => {
    if (!session?.token) return;
    try {
      const prefs = await saveVaultPreferences(session.token, { autoLockMinutes: minutes });
      setPreferences(prefs);
      pushToast('অটো-লক সময় হালনাগাদ হয়েছে।', 'success');
    } catch (err) {
      handleApiError(err, 'অটো-লক সময় সংরক্ষণ করা যায়নি।');
    }
  };

  const handleUpdateDisplayName = async (name: string) => {
    if (!session?.token) return;
    try {
      const prefs = await saveVaultPreferences(session.token, { ownerDisplayName: name });
      setPreferences(prefs);
      updateDisplayNameLocally(name);
      pushToast('নাম সংরক্ষিত হয়েছে।', 'success');
    } catch (err) {
      handleApiError(err, 'নাম সংরক্ষণ করা যায়নি।');
    }
  };

  const refreshPendingResumes = useCallback(() => {
    setPendingResumes(listPendingMultipartResumeRecords());
  }, []);

  // Real authenticated upload pipeline
  const enqueueUploadTask = useCallback(
    (file: File, targetFolderId: string, existingTaskId?: string) => {
      if (!session?.token) return;
      const taskId = existingTaskId || generateEntityId('upl');

      const existingNames = files
        .filter((f) => !f.trashed && f.folderId === targetFolderId)
        .map((f) => f.name);
      const existingTask = existingTaskId ? uploads.find((t) => t.id === existingTaskId) : undefined;
      const resolvedName = existingTask?.resolvedName || resolveDuplicateName(file.name, existingNames);

      const newTask: UploadTask = {
        id: taskId,
        file,
        targetFolderId,
        resolvedName,
        progress: existingTask?.status === 'paused' ? existingTask.progress : 0,
        bytesTransferred: existingTask?.status === 'paused' ? existingTask.bytesTransferred : 0,
        totalBytes: file.size,
        status: 'uploading',
        createdAt: existingTask?.createdAt || Date.now(),
      };

      setUploadMinimized(false);
      setUploads((prev) =>
        existingTaskId ? prev.map((t) => (t.id === existingTaskId ? newTask : t)) : [newTask, ...prev]
      );

      const token = session.token;
      const handle = uploadVaultFile(
        token,
        file,
        resolvedName,
        targetFolderId,
        (info) => {
          setUploads((prev) =>
            prev.map((t) =>
              t.id === taskId
                ? {
                    ...t,
                    progress: info.progress,
                    bytesTransferred: info.bytesTransferred,
                    totalBytes: info.totalBytes,
                    status: 'uploading',
                  }
                : t
            )
          );
        },
        { useMultipart: storageBackend === 'b2' }
      );

      activeUploadHandles.current.set(taskId, { cancel: handle.cancel, pause: handle.pause });

      handle.promise
        .then((savedFile) => {
          activeUploadHandles.current.delete(taskId);
          refreshPendingResumes();
          setUploads((prev) =>
            prev.map((t) => (t.id === taskId ? { ...t, progress: 100, status: 'completed' } : t))
          );
          setFiles((prev) => [savedFile, ...prev]);
          thumbBackfillAttemptedRef.current.add(savedFile.id);
          const isLargeUpload = file.size >= 10 * 1024 * 1024 || savedFile.size >= 10 * 1024 * 1024;
          pushToast(
            isLargeUpload
              ? `"${resolvedName}" আকাশে উঠেছে — মেঘের কোণে রংধনু উঠেছে।`
              : `"${resolvedName}" সফলভাবে ভল্টে সংরক্ষিত হয়েছে।`,
            'success'
          );
          void refreshVault(token);

          // Generate compact thumbnail, dominant color, dimensions, and EXIF capture date quietly
          void generateMediaMetadata(file, {
            category: savedFile.category,
            extension: savedFile.extension,
            mimeType: savedFile.mimeType,
          })
            .then(async (meta) => {
              if (
                !meta.thumbDataUrl &&
                !meta.dominantColor &&
                !meta.capturedAt &&
                !meta.width &&
                !meta.height
              ) {
                return;
              }
              const updated = await updateVaultFile(token, savedFile.id, meta);
              setFiles((prev) => prev.map((f) => (f.id === savedFile.id ? updated : f)));
            })
            .catch(() => {
              // non-fatal: upload already succeeded
            });
        })
        .catch((err) => {
          activeUploadHandles.current.delete(taskId);
          refreshPendingResumes();
          if (err instanceof UnauthorizedError) {
            forceExpireSession();
            pushToast(err.message, 'warning');
            return;
          }
          const code = (err as { code?: string })?.code;
          const isPaused = code === 'upload/paused';
          const isCancelled = code === 'upload/canceled';
          const message = err instanceof Error ? err.message : 'আপলোড ব্যর্থ হয়েছে।';
          setUploads((prev) =>
            prev.map((t) =>
              t.id === taskId
                ? {
                    ...t,
                    status: isPaused ? 'paused' : isCancelled ? 'cancelled' : 'error',
                    errorMessage: isPaused || isCancelled ? undefined : message,
                    errorCode: isPaused ? undefined : code,
                  }
                : t
            )
          );
          if (!isCancelled && !isPaused) pushToast(message, 'error');
        });
    },
    [
      files,
      forceExpireSession,
      pushToast,
      refreshPendingResumes,
      refreshVault,
      session?.token,
      storageBackend,
      uploads,
    ]
  );

  const handleUploadFiles = useCallback(
    (fileList: FileList | File[], targetFolderId?: string) => {
      const dest = targetFolderId !== undefined ? targetFolderId : section === 'files' ? currentFolderId : '';
      Array.from(fileList).forEach((file) => enqueueUploadTask(file, dest));
    },
    [currentFolderId, enqueueUploadTask, section]
  );

  const uploadWithFolderPaths = useCallback(
    async (entries: Array<{ file: File; folderSegments: string[] }>) => {
      const token = session?.token;
      if (!token || entries.length === 0) return;

      const baseParentId = section === 'files' ? currentFolderId : '';
      const folderIdCache = new Map<string, string>();
      const localFolders = [...folders.filter((f) => !f.trashed)];

      const ensureFolderPath = async (segments: string[]): Promise<string> => {
        let parentId = baseParentId;
        let pathKey = baseParentId || '__root__';
        for (const rawName of segments) {
          const name = rawName.trim();
          if (!name) continue;
          pathKey = `${pathKey}/${name.toLowerCase()}`;
          const cached = folderIdCache.get(pathKey);
          if (cached) {
            parentId = cached;
            continue;
          }
          const existing = localFolders.find(
            (f) => !f.trashed && (f.parentId || '') === parentId && f.name.toLowerCase() === name.toLowerCase()
          );
          if (existing) {
            folderIdCache.set(pathKey, existing.id);
            parentId = existing.id;
            continue;
          }
          const created = await createVaultFolder(token, {
            name,
            color: 'indigo',
            icon: 'folder',
            parentId,
          });
          localFolders.push(created);
          setFolders((prev) => [created, ...prev]);
          folderIdCache.set(pathKey, created.id);
          parentId = created.id;
        }
        return parentId;
      };

      pushToast(`${formatNumberBn(entries.length)} টি ফাইল ফোল্ডার কাঠামোসহ আপলোড শুরু হয়েছে।`, 'info');
      for (const entry of entries) {
        try {
          const destFolderId =
            entry.folderSegments.length > 0 ? await ensureFolderPath(entry.folderSegments) : baseParentId;
          enqueueUploadTask(entry.file, destFolderId);
        } catch (err) {
          handleApiError(err, 'ফোল্ডার তৈরি করা যায়নি।');
        }
      }
    },
    [currentFolderId, enqueueUploadTask, folders, handleApiError, pushToast, section, session?.token]
  );

  const handleFolderUpload = useCallback(
    async (fileList: FileList | File[]) => {
      const arr = Array.from(fileList);
      if (arr.length === 0) return;
      const entries = arr.map((file) => {
        const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
        return { file, folderSegments: parseRelativeFolderPath(relPath) };
      });
      await uploadWithFolderPaths(entries);
    },
    [uploadWithFolderPaths]
  );

  const handleDropDataTransfer = useCallback(
    async (dataTransfer: DataTransfer | null | undefined) => {
      if (!dataTransfer) return;
      const entries = await extractDroppedEntries(dataTransfer);
      if (entries.length === 0) return;
      if (entries.some((item) => item.folderSegments.length > 0)) {
        await uploadWithFolderPaths(entries);
      } else {
        handleUploadFiles(entries.map((item) => item.file));
      }
    },
    [handleUploadFiles, uploadWithFolderPaths]
  );

  // Global paste-to-upload listener (ignores text inputs)
  useEffect(() => {
    if (!session?.token) return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const items = e.clipboardData?.items;
      if (!items || items.length === 0) return;
      const pastedFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) {
            const hasRealName = file.name && file.name !== 'image.png' && file.name !== 'blob';
            if (hasRealName) {
              pastedFiles.push(file);
            } else {
              const ext = file.type.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'png';
              const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
              pastedFiles.push(new File([file], `clipboard-${stamp}.${ext}`, { type: file.type || 'image/png' }));
            }
          }
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        pushToast('ক্লিপবোর্ড থেকে ফাইল আপলোড হচ্ছে।', 'info');
        handleUploadFiles(pastedFiles);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleUploadFiles, pushToast, session?.token]);

  // Consume incoming PWA Share Target payloads (POST /?shared=1 -> SW cache)
  useEffect(() => {
    const token = session?.token;
    if (!token || dataLoading || shareTargetCheckedRef.current) return;
    shareTargetCheckedRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const hasPendingFlag = params.has('share-pending');

    void consumePendingShareTarget()
      .then(async (payload) => {
        if (hasPendingFlag) {
          params.delete('share-pending');
          const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
          window.history.replaceState({}, '', nextUrl);
        }
        if (!payload) return;

        if (payload.files.length > 0) {
          payload.files.forEach((f) => enqueueUploadTask(f, ''));
          pushToast(
            `${formatNumberBn(payload.files.length)} টি শেয়ার করা ফাইল মূল ঝাঁপিতে আপলোড হচ্ছে।`,
            'success'
          );
        }
        const sharedText = [payload.text, payload.url].filter(Boolean).join('\n');
        if (payload.title || sharedText) {
          try {
            const note = await createQuickNote(token, {
              title: payload.title || 'শেয়ার করা নোট',
              content: sharedText || payload.title,
              color: 'indigo',
            });
            setNotes((prev) => [note, ...prev]);
            pushToast('শেয়ার করা লেখাটি দ্রুত নোটে সংরক্ষিত হয়েছে।', 'success');
          } catch {
            // non-fatal
          }
        }
      })
      .catch(() => {
        // ignore if caches unavailable
      });
  }, [dataLoading, enqueueUploadTask, pushToast, session?.token]);

  const handleCancelUpload = (taskId: string) => {
    const handle = activeUploadHandles.current.get(taskId);
    if (handle) {
      handle.cancel();
      return;
    }
    const task = uploads.find((t) => t.id === taskId);
    if (task && task.status === 'paused') {
      const resumeKey = `${task.file.name}|${task.file.size}|${task.file.lastModified}|${task.targetFolderId || ''}`;
      removeMultipartResumeRecord(resumeKey);
      refreshPendingResumes();
    }
    setUploads((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: 'cancelled' } : t)));
  };

  const handlePauseUpload = (taskId: string) => {
    const handle = activeUploadHandles.current.get(taskId);
    if (handle) handle.pause();
  };

  const handleResumeUpload = (taskId: string) => {
    const task = uploads.find((t) => t.id === taskId);
    if (!task) return;
    enqueueUploadTask(task.file, task.targetFolderId, taskId);
  };

  const handleRetryUpload = (taskId: string) => {
    const task = uploads.find((t) => t.id === taskId);
    if (!task) return;
    enqueueUploadTask(task.file, task.targetFolderId, taskId);
  };

  const handleResumePendingFile = (entry: PendingResumeEntry, file: File) => {
    if (file.name !== entry.name || file.size !== entry.size) {
      pushToast(`সঠিক ফাইলটি বেছে নিন: "${entry.name}" (${formatBytesBn(entry.size)})।`, 'warning');
      return;
    }
    if (file.lastModified !== entry.lastModified) {
      pushToast('ফাইলটি পরিবর্তিত মনে হচ্ছে—সুরক্ষার জন্য একই মূল ফাইল বেছে নিন।', 'warning');
      return;
    }
    enqueueUploadTask(file, entry.folderId);
    refreshPendingResumes();
  };

  const handleDismissPending = (resumeKey: string) => {
    removeMultipartResumeRecord(resumeKey);
    refreshPendingResumes();
  };

  const hasActiveUpload = uploads.some((t) => t.status === 'uploading' || t.status === 'queued');
  const hasPausedUpload = uploads.some((t) => t.status === 'paused');

  // Keep screen awake during active uploads (mobile & tablet resilience)
  useEffect(() => {
    if (!hasActiveUpload || typeof navigator === 'undefined') return;
    const wakeLockApi = (
      navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      }
    ).wakeLock;
    if (!wakeLockApi) return;

    let sentinel: { release: () => Promise<void> } | null = null;
    let disposed = false;

    const acquire = async () => {
      try {
        if (disposed || document.visibilityState !== 'visible') return;
        sentinel = await wakeLockApi.request('screen');
      } catch {
        // unsupported or denied by battery saver
      }
    };

    void acquire();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (sentinel) void sentinel.release().catch(() => {});
    };
  }, [hasActiveUpload]);

  // Warn before closing or reloading tab during active uploads
  useEffect(() => {
    if (!hasActiveUpload) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasActiveUpload]);

  // Auto-pause active uploads when connection drops; notify when back online
  useEffect(() => {
    const onOffline = () => {
      if (activeUploadHandles.current.size === 0) return;
      activeUploadHandles.current.forEach((handle) => handle.pause());
      pushToast('ইন্টারনেট সংযোগ বিচ্ছিন্ন হয়েছে—আপলোড বিরতিতে রাখা হয়েছে।', 'warning');
    };
    const onOnline = () => {
      if (hasPausedUpload) {
        pushToast('সংযোগ ফিরেছে। আপলোড কিউ থেকে বিরত থাকা ফাইলগুলো চালু করতে পারেন।', 'info');
      }
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [hasPausedUpload, pushToast]);

  const visiblePendingResumes = useMemo(() => {
    if (pendingResumes.length === 0) return [];
    const activeKeys = new Set(
      uploads
        .filter((t) => t.status === 'uploading' || t.status === 'queued' || t.status === 'paused')
        .map((t) => `${t.file.name}|${t.file.size}|${t.file.lastModified}|${t.targetFolderId || ''}`)
    );
    return pendingResumes.filter((entry) => !activeKeys.has(entry.resumeKey));
  }, [pendingResumes, uploads]);

  const handleNavigate = (next: NavSection, folderId?: string, category?: FileCategory) => {
    const allowFlight = shouldAnimateCameraFlight({
      fromSection: section,
      toSection: next,
      quickMode,
      calmMode,
      reducedMotion: prefersReducedMotion(),
    });
    if (allowFlight) {
      const spec = computeCameraFlight(section, next);
      if (spec) {
        setCameraFlight(spec);
      }
    }
    setSection(next);
    if (folderId !== undefined) setCurrentFolderId(folderId);
    else if (next !== 'files') setCurrentFolderId('');
    setInitialCategory(category || 'all');
    setMobileMenuOpen(false);
  };

  const handleCreateStarterFolders = async () => {
    if (!session?.token) return;
    try {
      const created = await createStarterFolders(session.token);
      if (created.length > 0) {
        pushToast(`${created.length} টি প্রাথমিক খোপ তৈরি হয়েছে।`, 'success');
      } else {
        pushToast('প্রাথমিক খোপগুলো আগেই তৈরি আছে।', 'info');
      }
      await refreshVault(session.token);
    } catch (err) {
      handleApiError(err, 'নমুনা খোপ তৈরি করা যায়নি।');
    }
  };

  const handleSubmitFolder = async (payload: {
    name: string;
    description: string;
    color: FolderColor;
    icon: FolderIconName;
    parentId: string;
  }) => {
    if (!session?.token) return;
    if (editingFolder) {
      await updateVaultFolder(session.token, editingFolder.id, payload);
      pushToast(`"${payload.name}" খোপটি হালনাগাদ হয়েছে।`, 'success');
    } else {
      await createVaultFolder(session.token, payload);
      pushToast(`"${payload.name}" নতুন খোপ তৈরি হয়েছে।`, 'success');
    }
    setEditingFolder(null);
    await refreshVault(session.token);
  };

  const handleCreateTextFile = async (payload: { name: string; content: string; folderId: string }) => {
    if (!session?.token) return;
    const saved = await createTextFile(session.token, payload);
    setFiles((prev) => [saved, ...prev]);
    pushToast(`"${saved.name}" তৈরি হয়েছে।`, 'success');
    void refreshVault(session.token);
  };

  const handleDownloadFile = async (file: FileItem) => {
    if (!session?.token) return;
    try {
      await downloadVaultFile(session.token, file);
    } catch (err) {
      handleApiError(err, 'ফাইল নামিয়ে নেওয়া যায়নি।');
    }
  };

  const handleDownloadZip = async (targetFiles: FileItem[], zipName: string) => {
    if (!session?.token || targetFiles.length === 0) return;
    try {
      pushToast(`${formatNumberBn(targetFiles.length)} টি ফাইল নিয়ে ZIP তৈরি হচ্ছে…`, 'info');
      await downloadFilesAsZip(session.token, targetFiles, zipName);
      pushToast('ZIP ফাইলটি সফলভাবে নামানো হয়েছে।', 'success');
    } catch (err) {
      handleApiError(err, 'ZIP ফাইল তৈরি করা যায়নি।');
    }
  };

  const handleDownloadFolderZip = async (folder: Folder) => {
    const folderFiles = files.filter((f) => !f.trashed && f.folderId === folder.id);
    if (folderFiles.length === 0) {
      pushToast('এই খোপে নামানোর মতো কোনো ফাইল নেই।', 'info');
      return;
    }
    await handleDownloadZip(folderFiles, `${folder.name}.zip`);
  };

  const handleToggleOfflinePin = async (file: FileItem) => {
    if (!session?.token) return;
    const nextPinned = !file.offlinePinned;
    try {
      if (nextPinned) {
        const blob = await fetchFileBlob(session.token, file.id, false);
        const cached = await cacheFileOffline(file.id, blob, file.mimeType);
        if (!cached) {
          pushToast('এই ব্রাউজারে অফলাইন ক্যাশ সংরক্ষণ করা যায়নি।', 'warning');
          return;
        }
      } else {
        await removeOfflineCachedFile(file.id);
      }
      const updated = await updateVaultFile(session.token, file.id, { offlinePinned: nextPinned });
      setFiles((prev) => prev.map((f) => (f.id === file.id ? updated : f)));
      setPreviewState((prev) => (prev && prev.file.id === file.id ? { ...prev, file: updated } : prev));
      pushToast(
        nextPinned
          ? `"${file.name}" অফলাইনে ব্যবহারের জন্য সংরক্ষিত হয়েছে।`
          : `"${file.name}" অফলাইন ক্যাশ থেকে সরানো হয়েছে।`,
        'success'
      );
    } catch (err) {
      handleApiError(err, 'অফলাইন সংরক্ষণ হালনাগাদ করা যায়নি।');
    }
  };

  const handlePinAllFavouritesOffline = async () => {
    if (!session?.token) return;
    const targets = files.filter((f) => !f.trashed && f.starred && !f.offlinePinned);
    if (targets.length === 0) return;
    pushToast(`${formatNumberBn(targets.length)} টি প্রিয় ফাইল অফলাইনে রাখা হচ্ছে…`, 'info');
    let count = 0;
    for (const f of targets) {
      try {
        const blob = await fetchFileBlob(session.token, f.id, false);
        const ok = await cacheFileOffline(f.id, blob, f.mimeType);
        if (!ok) continue;
        const updated = await updateVaultFile(session.token, f.id, { offlinePinned: true });
        setFiles((prev) => prev.map((item) => (item.id === f.id ? updated : item)));
        count += 1;
      } catch {
        // continue with remaining favourites
      }
    }
    if (count > 0) {
      pushToast(`${formatNumberBn(count)} টি প্রিয় ফাইল অফলাইনে সংরক্ষিত হয়েছে।`, 'success');
    } else {
      pushToast('কোনো ফাইল অফলাইনে সংরক্ষণ করা যায়নি।', 'warning');
    }
  };

  const handleCopyLink = async (file: FileItem) => {
    try {
      const url = `${window.location.origin}/?file=${encodeURIComponent(file.id)}`;
      await navigator.clipboard.writeText(url);
      pushToast('ফাইলের ব্যক্তিগত লিংক কপি করা হয়েছে (পিন লগইন ছাড়া খুলবে না)।', 'success');
    } catch {
      pushToast('লিংক কপি করা যায়নি।', 'warning');
    }
  };

  const handleEmptyTrash = async () => {
    if (!session?.token) return;
    try {
      await emptyVaultTrash(session.token);
      await refreshVault(session.token);
      pushToast('ফেলে রাখা সব ফাইল ও খোপ স্থায়ীভাবে মুছে ফেলা হয়েছে।', 'success');
    } catch (err) {
      handleApiError(err, 'ফেলে রাখা অংশ খালি করা যায়নি।');
    }
  };

  const resolvePreviewUrl = useCallback(
    async (file: FileItem) => {
      if (!session?.token) throw new UnauthorizedError();
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return fetchFileBlobUrl(session.token, file.id);
      }
      try {
        const { url } = await fetchSignedDownloadUrl(session.token, file.id, false);
        return url;
      } catch (err) {
        if (err instanceof UnauthorizedError) throw err;
        return fetchFileBlobUrl(session.token, file.id);
      }
    },
    [session?.token]
  );

  // Quiet background thumbnail / EXIF backfill for existing image, video, and PDF files
  useEffect(() => {
    const token = session?.token;
    if (!token || dataLoading || typeof navigator === 'undefined' || !navigator.onLine) return;
    if (thumbBackfillBusyRef.current) return;
    if (typeof document !== 'undefined' && document.hidden) return;

    const candidate = files.find((f) => {
      if (f.trashed || f.thumbDataUrl) return false;
      if (thumbBackfillAttemptedRef.current.has(f.id)) return false;
      const ext = f.extension.toLowerCase();
      if (ext === 'svg') return false;
      return f.size <= 8 * 1024 * 1024 && (f.category === 'image' || ext === 'pdf');
    });
    if (!candidate) return;

    let cancelled = false;
    thumbBackfillBusyRef.current = true;
    thumbBackfillAttemptedRef.current.add(candidate.id);

    const timer = window.setTimeout(async () => {
      let blobUrl: string | null = null;
      try {
        blobUrl = await fetchFileBlobUrl(token, candidate.id);
        if (cancelled) return;
        const res = await fetch(blobUrl);
        if (!res.ok) return;
        const blob = await res.blob();
        if (cancelled) return;
        const meta = await generateMediaMetadata(blob, {
          category: candidate.category,
          extension: candidate.extension,
          mimeType: candidate.mimeType,
        });
        if (
          cancelled ||
          (!meta.thumbDataUrl && !meta.dominantColor && !meta.capturedAt && !meta.width && !meta.height)
        ) {
          return;
        }
        const updated = await updateVaultFile(token, candidate.id, meta);
        if (!cancelled) {
          setFiles((prev) => prev.map((f) => (f.id === candidate.id ? updated : f)));
        }
      } catch {
        // non-fatal background backfill
      } finally {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        thumbBackfillBusyRef.current = false;
      }
    }, 850);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      thumbBackfillBusyRef.current = false;
    };
  }, [dataLoading, files, session?.token]);

  // Quick Note actions
  const handleCreateNote = async (payload: { title: string; content: string; color: NoteColor; pinned?: boolean }) => {
    if (!session?.token) return;
    try {
      const created = await createQuickNote(session.token, payload);
      setNotes((prev) => [created, ...prev]);
      pushToast('নতুন নোট সংরক্ষিত হয়েছে।', 'success');
      void refreshVault(session.token);
    } catch (err) {
      handleApiError(err, 'নোট সংরক্ষণ করা যায়নি।');
    }
  };

  const handleUpdateNote = async (
    id: string,
    patch: Partial<Pick<QuickNote, 'title' | 'content' | 'color' | 'pinned'>>
  ) => {
    if (!session?.token) return;
    try {
      const updated = await updateQuickNote(session.token, id, patch);
      setNotes((prev) => prev.map((n) => (n.id === id ? updated : n)));
      pushToast('নোট হালনাগাদ হয়েছে।', 'success');
    } catch (err) {
      handleApiError(err, 'নোট হালনাগাদ করা যায়নি।');
    }
  };

  const handleDeleteNote = async (id: string) => {
    if (!session?.token) return;
    try {
      await deleteQuickNote(session.token, id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
      pushToast('নোট মুছে ফেলা হয়েছে।', 'info');
    } catch (err) {
      handleApiError(err, 'নোট মুছে ফেলা যায়নি।');
    }
  };

  // Unauthenticated gate -> Number + PIN vault login screen
  if (!session) {
    return (
      <>
        <LoginScreen
          theme={theme}
          wordmarkStyle={wordmarkStyle}
          ambientEnabled={ambientEnabled}
          onToggleAmbient={toggleAmbient}
          onToggleTheme={() => void toggleTheme()}
          onSignIn={signInWithPin}
          signingIn={signingIn}
          authError={authError}
          onClearError={clearError}
        />
        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
      </>
    );
  }

  const trashedCount =
    files.filter((f) => f.trashed).length + folders.filter((f) => f.trashed).length;

  const ownerName = preferences?.ownerDisplayName || session.displayName || 'মালিক';
  const ownerInitial = ownerName.trim().charAt(0) || 'ম';
  const ringRadius = 15;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (Math.min(100, Math.max(0, stats.usagePercent)) / 100) * ringCircumference;

  const activeBreadcrumb =
    section === 'files' && currentFolderId
      ? folders.find((f) => f.id === currentFolderId)?.name || ''
      : '';

  const showRain =
    ambientEnabled && !calmMode && !quickMode && (section === 'dashboard' || section === 'map');
  const activePrimaryNav = getActivePrimaryNav(section);
  const showJhanpiSubTabs = JHANPI_SECTIONS.has(section);
  const showHisabSubTabs = HISAB_SECTIONS.has(section);

  return (
    <div
      className="relative min-h-screen flex bg-[var(--mj-bg)] text-[var(--mj-text)] overflow-x-clip"
      onDragEnter={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setGlobalDragOver(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setGlobalDragOver(false);
      }}
      onDrop={(e) => {
        dragDepthRef.current = 0;
        if (globalDragOver) {
          setGlobalDragOver(false);
        }
        if (e.target === e.currentTarget || (e.target as HTMLElement)?.closest('[data-global-drop]')) {
          e.preventDefault();
          void handleDropDataTransfer(e.dataTransfer);
        }
      }}
    >
      {/* Subtle grain texture & soft aurora wash */}
      <div className="mj-grain" aria-hidden="true" />
      <MonsoonSkyAmbient
        enabled={ambientEnabled && !calmMode && !quickMode}
        intensity="subtle"
        showClouds={showRain}
      />
      <SkyCameraFlight flight={cameraFlight} onComplete={() => setCameraFlight(null)} />

      {/* Full-screen global drag-and-drop overlay */}
      <AnimatePresence>
        {globalDragOver && (
          <motion.div
            data-global-drop
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              dragDepthRef.current = 0;
              setGlobalDragOver(false);
              void handleDropDataTransfer(e.dataTransfer);
            }}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--mj-bg)]/82 backdrop-blur-lg p-6"
          >
            <div className="w-full max-w-md rounded-[28px] border-2 border-dashed border-[var(--mj-secondary)] bg-[var(--mj-sidebar)]/88 p-8 flex flex-col items-center text-center gap-4 shadow-2xl">
              <JhanpiBox3D size="md" lidOpen draggable={false} lightSpill />
              <div className="space-y-1">
                <h2 className="mj-font-display text-2xl font-bold text-[var(--mj-text)]">
                  ছেড়ে দিন, ঝাঁপিতে রাখছি
                </h2>
                <p className="text-xs text-[var(--mj-text-muted)]">
                  ফাইলগুলো নিরাপদে আপনার বর্তমান খোপে আপলোড হবে
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hidden global file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleUploadFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Hidden folder upload input */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleFolderUpload(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[2px] md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Desktop Detached Floating Sidebar (4 primary items: আকাশ, ঝাঁপি, ঋতু, হিসাব) */}
      <aside
        className={`fixed md:sticky top-0 md:top-3 left-0 md:left-3 md:my-3 md:ml-3 z-40 h-screen md:h-[calc(100vh-1.5rem)] w-[240px] md:w-[228px] shrink-0 flex flex-col rounded-none md:rounded-[18px] border-r md:border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/94 md:bg-[var(--mj-sidebar)]/88 backdrop-blur-xl transition-transform duration-200 ease-out ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
        style={{ boxShadow: 'var(--mj-elev-2)' }}
      >
        <div className="h-[64px] px-4 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="group flex items-center gap-2.5 text-left cursor-pointer min-w-0"
          >
            <MeghjhanpiLogo size={30} animated={ambientEnabled} />
            <MeghjhanpiWordmark variant={wordmarkStyle} size="sm" animated={ambientEnabled} />
          </button>
          <button
            type="button"
            aria-label="মেনু বন্ধ করুন"
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-[10px] hover:bg-[var(--mj-elevated)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav aria-label="মূল নেভিগেশন" className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const active = activePrimaryNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`relative w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 min-h-[44px] rounded-[10px] text-[15px] cursor-pointer whitespace-nowrap transition-colors duration-150 ${
                  active
                    ? 'text-[var(--mj-text)] font-semibold'
                    : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)]/50'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mj-nav-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-[10px] bg-[var(--mj-primary)]/14 border border-[var(--mj-primary)]/28"
                  />
                )}
                <span className="relative z-10 flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                      active ? 'text-[var(--mj-primary)]' : ''
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'files' && stats.totalFiles > 0 && (
                  <span className="relative z-10 text-xs tabular-nums text-[var(--mj-text-muted)]">
                    {formatNumberBn(stats.totalFiles)}
                  </span>
                )}
                {item.id === 'trash' && trashedCount > 0 && (
                  <span className="relative z-10 text-xs tabular-nums text-[var(--mj-shiuli)]">
                    {formatNumberBn(trashedCount)}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Compact Permanent Quick Mode & শান্ত মোড Switches */}
        <div className="px-3 pb-2 grid grid-cols-2 gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setQuickMode((v) => !v)}
            aria-pressed={quickMode}
            title="দ্রুত, সরল ও সমতল ইন্টারফেস"
            className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2 text-[11px] rounded-[8px] border cursor-pointer transition-colors whitespace-nowrap ${
              quickMode
                ? 'border-[var(--mj-accent)] bg-[var(--mj-accent)]/16 text-[var(--mj-accent)] font-medium'
                : 'border-[var(--mj-border)] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
            }`}
          >
            <Zap className="w-3 h-3 shrink-0" />
            <span>দ্রুত</span>
          </button>
          <button
            type="button"
            onClick={() => setCalmMode((v) => !v)}
            aria-pressed={calmMode}
            title="অ্যানিমেশন ও বৃষ্টি বন্ধ করুন"
            className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2 text-[11px] rounded-[8px] border cursor-pointer transition-colors whitespace-nowrap ${
              calmMode
                ? 'border-[var(--mj-shiuli)] bg-[var(--mj-shiuli)]/16 text-[var(--mj-shiuli)] font-medium'
                : 'border-[var(--mj-border)] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
            }`}
          >
            <Feather className="w-3 h-3 shrink-0" />
            <span>শান্ত</span>
          </button>
        </div>

        {/* Bottom: Compact Storage Card + Quick Profile trigger */}
        <div className="p-3 border-t border-[var(--mj-border)] space-y-2.5 shrink-0">
          <button
            type="button"
            onClick={() => handleNavigate('storage')}
            className="w-full flex items-center gap-3 rounded-[10px] bg-[var(--mj-surface)] border border-[var(--mj-border)] p-2.5 hover:border-[var(--mj-secondary)]/45 transition-colors cursor-pointer text-left"
          >
            <svg viewBox="0 0 38 38" className="w-8 h-8 shrink-0 -rotate-90" aria-hidden="true">
              <circle
                cx="19"
                cy="19"
                r={ringRadius}
                fill="none"
                stroke="var(--mj-border)"
                strokeWidth="3.5"
              />
              <circle
                cx="19"
                cy="19"
                r={ringRadius}
                fill="none"
                stroke="var(--mj-secondary)"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-all duration-500"
              />
            </svg>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--mj-text)]">জায়গা</span>
                <span className="text-[11px] tabular-nums text-[var(--mj-secondary)]">
                  {formatPercentBn(stats.usagePercent)}
                </span>
              </div>
              <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums truncate mt-0.5">
                {formatBytesBn(stats.usedBytes)} / {formatBytesBn(stats.quotaBytes)}
              </div>
            </div>
          </button>

          <PWAInstallButton variant="sidebar" />

          <div className="flex items-center justify-between gap-2 px-1 pt-0.5">
            <button
              type="button"
              onClick={() => handleNavigate('settings')}
              className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left"
            >
              <span className="w-8 h-8 rounded-full bg-[var(--mj-primary)]/18 border border-[var(--mj-primary)]/35 text-[var(--mj-primary)] text-xs font-bold flex items-center justify-center shrink-0">
                {ownerInitial}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold truncate text-[var(--mj-text)]">
                  {ownerName}
                </span>
                <span className="block text-[11px] text-[var(--mj-text-muted)] truncate">
                  সেটিংস ও ডিভাইস
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                void lockOrLogout();
                pushToast('ভল্ট লক করা হয়েছে।', 'info');
              }}
              aria-label="ভল্ট লক করুন"
              title="ভল্ট লক করুন (L)"
              className="p-2 rounded-[10px] text-[var(--mj-text-muted)] hover:text-[var(--mj-danger)] hover:bg-[var(--mj-danger)]/10 transition-colors cursor-pointer shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main content area */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        {/* Compact calm top bar */}
        <div className="sticky top-0 z-30 px-3 pt-2.5 md:px-7 2xl:px-12 md:pt-3 mj-pt-safe pointer-events-none">
          <header
            className="pointer-events-auto max-w-[1440px] 2xl:max-w-[1760px] mx-auto h-[52px] md:h-[56px] rounded-[18px] flex items-center justify-between gap-3 px-3 md:px-4 border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/84 backdrop-blur-xl"
            style={{ boxShadow: 'var(--mj-elev-1)' }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                aria-label="মেনু খুলুন"
                onClick={() => setMobileMenuOpen(true)}
                className="md:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-[10px] hover:bg-[var(--mj-elevated)] cursor-pointer -ml-1"
              >
                <Menu className="w-5 h-5" />
              </button>
              <span className="md:hidden shrink-0">
                <MeghjhanpiLogo size={26} animated={ambientEnabled} />
              </span>
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="mj-font-display text-base sm:text-lg font-semibold truncate">
                  {PAGE_TITLES[section]}
                </span>
                {activeBreadcrumb && (
                  <span className="hidden sm:inline text-xs text-[var(--mj-text-muted)] truncate max-w-[160px]">
                    / {activeBreadcrumb}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label="খুঁজুন"
                className="min-h-[38px] min-w-[38px] sm:min-w-0 inline-flex items-center justify-center gap-2 px-2.5 sm:px-3 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs text-[var(--mj-text-muted)] hover:border-[var(--mj-primary)]/50 hover:text-[var(--mj-text)] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Search className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">খুঁজুন</span>
                <span className="hidden lg:inline font-mono text-[10px] opacity-75">
                  Ctrl+K
                </span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-[10px] bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap hover:bg-[var(--mj-primary-hover)] transition-colors"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>ফাইল যোগ করুন</span>
              </button>

              {/* Owner Profile Popover (Settings, Devices, Activity, Theme, 3-Font Picker, Lock) */}
              <div ref={profileMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  aria-label="প্রোফাইল ও মেনু"
                  aria-expanded={profileMenuOpen}
                  className="min-h-[38px] pl-1 pr-2 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] flex items-center gap-1.5 cursor-pointer hover:border-[var(--mj-primary)]/45 transition-colors"
                >
                  <span className="w-7 h-7 rounded-full bg-[var(--mj-primary)]/18 border border-[var(--mj-primary)]/35 text-[var(--mj-primary)] text-xs font-bold flex items-center justify-center shrink-0">
                    {ownerInitial}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--mj-text-muted)] hidden sm:block" />
                </button>

                <AnimatePresence>
                  {profileMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute right-0 mt-2 w-64 rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-2 z-50"
                      style={{ boxShadow: 'var(--mj-elev-3)' }}
                    >
                      <div className="px-3 py-2 border-b border-[var(--mj-border)]">
                        <div className="text-sm font-semibold text-[var(--mj-text)] truncate">
                          {ownerName}
                        </div>
                        <div className="text-xs text-[var(--mj-text-muted)]">
                          ব্যক্তিগত ঝাঁপি
                        </div>
                      </div>

                      <div className="py-1 space-y-0.5 border-b border-[var(--mj-border)]">
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            handleNavigate('settings');
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-sm text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition-colors cursor-pointer"
                        >
                          <Settings className="w-4 h-4 text-[var(--mj-primary)]" />
                          <span>সেটিংস</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            handleNavigate('devices');
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-sm text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition-colors cursor-pointer"
                        >
                          <Smartphone className="w-4 h-4 text-[var(--mj-secondary)]" />
                          <span>আমার ডিভাইস</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            handleNavigate('activity');
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-sm text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition-colors cursor-pointer"
                        >
                          <Activity className="w-4 h-4 text-[var(--mj-accent)]" />
                          <span>কাজের ইতিহাস</span>
                        </button>
                      </div>

                      <div className="py-2 px-3 space-y-2 border-b border-[var(--mj-border)]">
                        <div className="flex items-center justify-between gap-2 text-xs text-[var(--mj-text-muted)]">
                          <span className="inline-flex items-center gap-1.5">
                            <Type className="w-3.5 h-3.5" />
                            <span>ফন্ট</span>
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {FONT_QUICK_OPTIONS.map((opt) => {
                            const selected = bnFont === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setBnFont(opt.id)}
                                className={`py-1.5 px-2 rounded-[8px] text-xs font-medium transition-colors cursor-pointer border ${
                                  selected
                                    ? 'bg-[var(--mj-primary)]/14 border-[var(--mj-primary)]/40 text-[var(--mj-primary)]'
                                    : 'border-transparent text-[var(--mj-text-muted)] hover:bg-[var(--mj-elevated)] hover:text-[var(--mj-text)]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="py-1 space-y-0.5 border-b border-[var(--mj-border)]">
                        <button
                          type="button"
                          onClick={() => void toggleTheme()}
                          className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-[10px] text-sm text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            {theme === 'dark' ? (
                              <Sun className="w-4 h-4 text-[var(--mj-accent)]" />
                            ) : (
                              <Moon className="w-4 h-4 text-[var(--mj-primary)]" />
                            )}
                            <span>{theme === 'dark' ? 'কাগজবেলা থিম' : 'রাতের আকাশ থিম'}</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={toggleAmbient}
                          className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-[10px] text-sm text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            <CloudRain className="w-4 h-4 text-[var(--mj-secondary)]" />
                            <span>{ambientEnabled ? 'বৃষ্টি বন্ধ করুন' : 'বৃষ্টি চালু করুন'}</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            setCaptureOpen(true);
                          }}
                          className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-[10px] text-sm text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            <Camera className="w-4 h-4 text-[var(--mj-accent)]" />
                            <span>স্ক্যান ও ভয়েস মেমো</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            setRoomsOpen(true);
                          }}
                          className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-[10px] text-sm text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            <Feather className="w-4 h-4 text-[var(--mj-accent)]" />
                            <span>ঘর ও সিন্দুক</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            setStudioOpen(true);
                          }}
                          className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-[10px] text-sm text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            <Headphones className="w-4 h-4 text-[var(--mj-secondary)]" />
                            <span>বর্ষা স্টুডিও</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuickMode((v) => !v)}
                          className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-[10px] text-sm text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            <Zap className="w-4 h-4 text-[var(--mj-accent)]" />
                            <span>দ্রুত মোড</span>
                          </span>
                          <span className="text-xs text-[var(--mj-text-muted)]">
                            {quickMode ? 'চালু' : 'বন্ধ'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCalmMode((v) => !v)}
                          className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-[10px] text-sm text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            <Feather className="w-4 h-4 text-[var(--mj-shiuli)]" />
                            <span>শান্ত মোড</span>
                          </span>
                          <span className="text-xs text-[var(--mj-text-muted)]">
                            {calmMode ? 'চালু' : 'বন্ধ'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            setShortcutsOpen(true);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-sm text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition-colors cursor-pointer"
                        >
                          <Keyboard className="w-4 h-4 text-[var(--mj-text-muted)]" />
                          <span>কিবোর্ড শর্টকাট</span>
                        </button>
                      </div>

                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            void lockOrLogout();
                            pushToast('ভল্ট লক করা হয়েছে।', 'info');
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-sm text-[var(--mj-danger)] hover:bg-[var(--mj-danger)]/10 transition-colors cursor-pointer"
                        >
                          <Lock className="w-4 h-4" />
                          <span>ভল্ট লক করুন</span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </header>
        </div>

        <main className="mj-tv-main flex-1 w-full max-w-[1440px] 2xl:max-w-[1760px] mx-auto px-4 md:px-7 2xl:px-12 py-5 md:py-6 pb-28 md:pb-12">
          {dataLoading && files.length === 0 && folders.length === 0 ? (
            <div className="space-y-4" role="status" aria-label="তথ্য লোড হচ্ছে">
              <div className="h-9 w-56 rounded-[10px] bg-[var(--mj-surface)] animate-pulse" />
              <div className="h-52 w-full rounded-[18px] bg-[var(--mj-surface)] animate-pulse" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="h-24 rounded-[18px] bg-[var(--mj-surface)] animate-pulse" />
                <div className="h-24 rounded-[18px] bg-[var(--mj-surface)] animate-pulse" />
                <div className="h-24 rounded-[18px] bg-[var(--mj-surface)] animate-pulse" />
                <div className="h-24 rounded-[18px] bg-[var(--mj-surface)] animate-pulse" />
              </div>
            </div>
          ) : migrationNeeded ? (
            <div className="max-w-2xl mx-auto my-8 sm:my-12 rounded-[18px] border border-[var(--mj-accent)]/45 bg-[var(--mj-surface)] p-6 sm:p-8 space-y-5">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--mj-accent)]">
                  মাইগ্রেশন প্রয়োজন · Migration Needed
                </p>
                <h2 className="mj-font-display text-2xl sm:text-3xl font-semibold text-[var(--mj-text)]">
                  আপনার পুরোনো ভল্টের তথ্য B2-এ পাওয়া গেছে
                </h2>
                <p className="text-[15px] text-[var(--mj-text-muted)] leading-relaxed">
                  Backblaze B2 বাকেটের <code className="text-[var(--mj-text)]">{migrationNeeded.sourceKey}</code> ফাইলে পুরোনো রেকর্ড রয়েছে যা এখনো Cloudflare D1 ডেটাবেসে ইম্পোর্ট হয়নি। ডেটা নিরাপদ রাখতে খালি ভল্টের বদলে এই বার্তাটি দেখানো হচ্ছে।
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-bg)]/60 p-3">
                  <div className="text-xl font-semibold tabular-nums text-[var(--mj-text)]">
                    {formatNumberBn(migrationNeeded.counts.files)}
                  </div>
                  <div className="text-xs text-[var(--mj-text-muted)] mt-0.5">ফাইল</div>
                </div>
                <div className="rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-bg)]/60 p-3">
                  <div className="text-xl font-semibold tabular-nums text-[var(--mj-text)]">
                    {formatNumberBn(migrationNeeded.counts.folders)}
                  </div>
                  <div className="text-xs text-[var(--mj-text-muted)] mt-0.5">খোপ</div>
                </div>
                <div className="rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-bg)]/60 p-3">
                  <div className="text-xl font-semibold tabular-nums text-[var(--mj-text)]">
                    {formatNumberBn(migrationNeeded.counts.notes)}
                  </div>
                  <div className="text-xs text-[var(--mj-text-muted)] mt-0.5">নোট</div>
                </div>
                <div className="rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-bg)]/60 p-3">
                  <div className="text-xl font-semibold tabular-nums text-[var(--mj-text)]">
                    {formatNumberBn(migrationNeeded.counts.storagePools)}
                  </div>
                  <div className="text-xs text-[var(--mj-text-muted)] mt-0.5">স্টোরেজ পুল</div>
                </div>
              </div>

              <p className="text-xs text-[var(--mj-secondary)] leading-relaxed">
                নিচের বোতামে চাপ দিলে <code className="text-[var(--mj-text)]">{migrationNeeded.sourceKey}</code> থেকে শুধু অনুপস্থিত রেকর্ডগুলো Cloudflare D1-এ স্বয়ংক্রিয়ভাবে যোগ হবে। মূল JSON ফাইলটি কখনোই মোছা হবে না।
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={migratingB2}
                  onClick={async () => {
                    setMigratingB2(true);
                    try {
                      const res = await importB2MigrationToD1(session.token);
                      const added =
                        res.imported.files +
                        res.imported.folders +
                        res.imported.notes +
                        res.imported.storagePools;
                      pushToast(
                        added > 0
                          ? `মাইগ্রেশন সম্পন্ন — ${formatNumberBn(res.imported.files)} ফাইল ও ${formatNumberBn(res.imported.folders)} খোপ D1-এ যুক্ত হয়েছে।`
                          : 'সব রেকর্ড আগেই D1-এ সংরক্ষিত আছে।',
                        'success'
                      );
                      await refreshVault(session.token, true);
                    } catch (err) {
                      handleApiError(err, 'স্বয়ংক্রিয় মাইগ্রেশন সম্পন্ন করা যায়নি।');
                    } finally {
                      setMigratingB2(false);
                    }
                  }}
                  className="min-h-[42px] inline-flex items-center justify-center px-5 py-2.5 rounded-[10px] bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] font-semibold text-sm hover:opacity-90 disabled:opacity-60 transition cursor-pointer"
                >
                  {migratingB2 ? 'ইম্পোর্ট হচ্ছে…' : 'স্বয়ংক্রিয়ভাবে D1-এ ইম্পোর্ট করুন'}
                </button>
                <button
                  type="button"
                  disabled={migratingB2}
                  onClick={() => void refreshVault(session.token, true)}
                  className="min-h-[42px] inline-flex items-center justify-center px-4 py-2.5 rounded-[10px] border border-[var(--mj-border)] text-sm text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] disabled:opacity-60 transition cursor-pointer"
                >
                  আবার যাচাই করুন
                </button>
              </div>
            </div>
          ) : dataError && files.length === 0 && folders.length === 0 ? (
            <div className="max-w-md mx-auto my-14 rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-8 text-center space-y-4">
              <h2 className="mj-font-display text-2xl font-semibold text-[var(--mj-text)]">
                ঝাঁপির তথ্য পাওয়া যায়নি
              </h2>
              <p className="text-[15px] text-[var(--mj-text-muted)] leading-relaxed">
                {dataError}
              </p>
              <button
                type="button"
                onClick={() => void refreshVault(session.token, true)}
                className="min-h-[42px] inline-flex items-center justify-center px-5 py-2.5 rounded-[10px] bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] font-semibold text-sm hover:opacity-90 transition cursor-pointer"
              >
                আবার চেষ্টা করুন
              </button>
            </div>
          ) : (
            <React.Suspense
              fallback={
                <div className="space-y-4" role="status" aria-label="পৃষ্ঠা লোড হচ্ছে">
                  <div className="h-8 w-48 rounded-[10px] bg-[var(--mj-surface)] animate-pulse" />
                  <div className="h-64 w-full rounded-[18px] bg-[var(--mj-surface)] animate-pulse" />
                </div>
              }
            >
            <AnimatePresence mode="wait">
              <motion.div
                key={section}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
              {(showJhanpiSubTabs || showHisabSubTabs) && (
                <div className="mb-6 flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[var(--mj-border)]">
                  {(showJhanpiSubTabs ? JHANPI_SUB_TABS : HISAB_SUB_TABS).map((tab) => {
                    const TabIcon = tab.icon;
                    const isTabActive = section === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => handleNavigate(tab.id)}
                        className={`relative shrink-0 whitespace-nowrap inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                          isTabActive
                            ? 'text-[var(--mj-primary)]'
                            : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                        }`}
                      >
                        <TabIcon className="w-4 h-4 shrink-0" />
                        <span>{tab.label}</span>
                        {tab.id === 'trash' && trashedCount > 0 && (
                          <span className="text-xs tabular-nums text-[var(--mj-text-muted)]">
                            {formatNumberBn(trashedCount)}
                          </span>
                        )}
                        {isTabActive && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[var(--mj-primary)]"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {section === 'dashboard' && (
                <DashboardPage
                  files={files}
                  folders={folders}
                  notes={notes}
                  activities={activities}
                  stats={stats}
                  theme={theme}
                  ownerDisplayName={preferences?.ownerDisplayName || session.displayName || ''}
                  onUploadFiles={handleUploadFiles}
                  onTriggerFilePicker={() => fileInputRef.current?.click()}
                  onOpenSearch={() => setCommandOpen(true)}
                  onNewFolder={() => {
                    setEditingFolder(null);
                    setFolderModalOpen(true);
                  }}
                  onNewTextFile={() => setTextFileModalOpen(true)}
                  onCreateStarterFolders={handleCreateStarterFolders}
                  onNavigate={handleNavigate}
                  onPreviewFile={(file) => setPreviewState({ file, list: files.filter((f) => !f.trashed) })}
                  onRandomWalk={handleRandomWalk}
                  skySeason={skySeason}
                  onToggleStar={async (file) => {
                    try {
                      const updated = await updateVaultFile(session.token, file.id, { starred: !file.starred });
                      setFiles((prev) => prev.map((f) => (f.id === file.id ? updated : f)));
                    } catch (err) {
                      handleApiError(err, 'হালনাগাদ করা যায়নি।');
                    }
                  }}
                />
              )}

              {section === 'seasons' && (
                <SeasonsPage
                  files={files}
                  dayMode={theme === 'light'}
                  calmMode={calmMode || quickMode}
                  onPreviewFile={(file) => setPreviewState({ file, list: files.filter((f) => !f.trashed) })}
                  onTriggerUpload={() => fileInputRef.current?.click()}
                />
              )}

              {section === 'kantha' && (
                <KanthaPage
                  files={files}
                  folders={folders}
                  dayMode={theme === 'light'}
                  calmMode={calmMode || quickMode}
                  onPreviewFile={(file) => setPreviewState({ file, list: files.filter((f) => !f.trashed) })}
                  onTriggerUpload={() => fileInputRef.current?.click()}
                />
              )}

              {(section === 'files' || section === 'folders' || section === 'recent' || section === 'favourites') && (
                <FileManagerPage
                  mode={section}
                  currentFolderId={currentFolderId}
                  initialCategory={initialCategory}
                  viewMode={preferences?.defaultView || 'grid'}
                  files={files}
                  folders={folders}
                  storageAccounts={storageAccounts}
                  dayMode={theme === 'light'}
                  onChangeViewMode={(mode) => void handleUpdateViewMode(mode)}
                  onSelectFolder={(fid) => {
                    setSection('files');
                    setCurrentFolderId(fid);
                  }}
                  onUploadFiles={handleUploadFiles}
                  onTriggerFilePicker={() => fileInputRef.current?.click()}
                  onTriggerFolderPicker={() => folderInputRef.current?.click()}
                  onNewFolder={() => {
                    setEditingFolder(null);
                    setFolderModalOpen(true);
                  }}
                  onNewTextFile={() => setTextFileModalOpen(true)}
                  onCreateStarterFolders={handleCreateStarterFolders}
                  onEditFolder={(folder) => {
                    setEditingFolder(folder);
                    setFolderModalOpen(true);
                  }}
                  onToggleFolderStar={async (folder) => {
                    try {
                      const updated = await updateVaultFolder(session.token, folder.id, { starred: !folder.starred });
                      setFolders((prev) => prev.map((f) => (f.id === folder.id ? updated : f)));
                    } catch (err) {
                      handleApiError(err, 'খোপ হালনাগাদ করা যায়নি।');
                    }
                  }}
                  onTrashFolder={async (folder) => {
                    try {
                      await updateVaultFolder(session.token, folder.id, { trashed: true });
                      await refreshVault(session.token);
                      const token = session.token;
                      pushToast(`"${folder.name}" ফেলে রাখা হয়েছে।`, 'info', {
                        label: 'পূর্বাবস্থায় ফিরুন',
                        onClick: () => {
                          void updateVaultFolder(token, folder.id, { trashed: false })
                            .then(() => refreshVault(token))
                            .then(() => pushToast(`"${folder.name}" ফিরিয়ে আনা হয়েছে।`, 'success'))
                            .catch((e) => handleApiError(e, 'পুনরুদ্ধার করা যায়নি।'));
                        },
                      });
                    } catch (err) {
                      handleApiError(err, 'খোপ ফেলে রাখা যায়নি।');
                    }
                  }}
                  onPreviewFile={(file, list) => setPreviewState({ file, list })}
                  onDownloadFile={handleDownloadFile}
                  onDownloadZip={handleDownloadZip}
                  onDownloadFolderZip={handleDownloadFolderZip}
                  onRenameFile={async (file, newName) => {
                    try {
                      const updated = await updateVaultFile(session.token, file.id, { name: newName });
                      setFiles((prev) => prev.map((f) => (f.id === file.id ? updated : f)));
                      pushToast('ফাইলের নাম পরিবর্তন হয়েছে।', 'success');
                      void refreshVault(session.token);
                    } catch (err) {
                      handleApiError(err, 'নাম পরিবর্তন করা যায়নি।');
                    }
                  }}
                  onToggleFileStar={async (file) => {
                    try {
                      const updated = await updateVaultFile(session.token, file.id, { starred: !file.starred });
                      setFiles((prev) => prev.map((f) => (f.id === file.id ? updated : f)));
                    } catch (err) {
                      handleApiError(err, 'হালনাগাদ করা যায়নি।');
                    }
                  }}
                  onToggleOfflinePin={handleToggleOfflinePin}
                  onPinAllFavouritesOffline={handlePinAllFavouritesOffline}
                  onMoveFiles={async (ids, destId) => {
                    try {
                      const prevGroups = new Map<string, string[]>();
                      for (const id of ids) {
                        const existing = files.find((f) => f.id === id);
                        if (!existing) continue;
                        const prevFolder = existing.folderId || '';
                        if (prevFolder === destId) continue;
                        const list = prevGroups.get(prevFolder) || [];
                        list.push(id);
                        prevGroups.set(prevFolder, list);
                      }
                      await bulkMoveVaultFiles(session.token, ids, destId);
                      await refreshVault(session.token);
                      const token = session.token;
                      if (prevGroups.size > 0) {
                        pushToast('ফাইল স্থানান্তর সম্পন্ন হয়েছে।', 'success', {
                          label: 'পূর্বাবস্থায় ফিরুন',
                          onClick: () => {
                            void Promise.all(
                              Array.from(prevGroups.entries()).map(([origFolderId, groupIds]) =>
                                bulkMoveVaultFiles(token, groupIds, origFolderId)
                              )
                            )
                              .then(() => refreshVault(token))
                              .then(() => pushToast('ফাইলগুলো আগের খোপে ফেরত আনা হয়েছে।', 'success'))
                              .catch((e) => handleApiError(e, 'আগের অবস্থায় ফেরানো যায়নি।'));
                          },
                        });
                      } else {
                        pushToast('ফাইল স্থানান্তর সম্পন্ন হয়েছে।', 'success');
                      }
                    } catch (err) {
                      handleApiError(err, 'ফাইল স্থানান্তর করা যায়নি।');
                    }
                  }}
                  onTrashFiles={async (ids) => {
                    try {
                      await bulkTrashVaultFiles(session.token, ids);
                      await refreshVault(session.token);
                      const token = session.token;
                      pushToast('নির্বাচিত ফাইল ফেলে রাখা হয়েছে।', 'info', {
                        label: 'পূর্বাবস্থায় ফিরুন',
                        onClick: () => {
                          void Promise.all(
                            ids.map((id) => updateVaultFile(token, id, { trashed: false }))
                          )
                            .then(() => refreshVault(token))
                            .then(() => pushToast('ফাইলগুলো ফিরিয়ে আনা হয়েছে।', 'success'))
                            .catch((e) => handleApiError(e, 'পুনরুদ্ধার করা যায়নি।'));
                        },
                      });
                    } catch (err) {
                      handleApiError(err, 'ফাইল ফেলে রাখা যায়নি।');
                    }
                  }}
                  onCopyLink={handleCopyLink}
                />
              )}

              {section === 'notes' && (
                <NotesPage
                  notes={notes}
                  onCreateNote={handleCreateNote}
                  onUpdateNote={handleUpdateNote}
                  onDeleteNote={handleDeleteNote}
                  onNotify={pushToast}
                />
              )}

              {section === 'map' && (
                <ConstellationMapPage
                  token={session.token}
                  files={files}
                  folders={folders}
                  onOpenFolder={(fid) => handleNavigate('files', fid)}
                  onPreviewFile={(file) => setPreviewState({ file, list: files.filter((f) => !f.trashed) })}
                />
              )}

              {section === 'activity' && (
                <ActivityPage
                  activities={activities}
                  onClearHistory={async () => {
                    try {
                      await clearVaultActivities(session.token);
                      setActivities([]);
                      pushToast('কাজের ইতিহাস মুছে ফেলা হয়েছে।', 'info');
                    } catch (err) {
                      handleApiError(err, 'ইতিহাস মুছে ফেলা যায়নি।');
                    }
                  }}
                />
              )}

              {section === 'trash' && (
                <TrashPage
                  files={files}
                  folders={folders}
                  dayMode={theme === 'light'}
                  calmMode={calmMode || quickMode}
                  onRestoreFile={async (file) => {
                    try {
                      await updateVaultFile(session.token, file.id, { trashed: false });
                      await refreshVault(session.token);
                      pushToast(`"${file.name}" পুনরুদ্ধার করা হয়েছে।`, 'success');
                    } catch (err) {
                      handleApiError(err, 'পুনরুদ্ধার করা যায়নি।');
                    }
                  }}
                  onDeleteFilePermanently={async (file) => {
                    try {
                      await deleteVaultFile(session.token, file.id);
                      await refreshVault(session.token);
                      pushToast(`"${file.name}" স্থায়ীভাবে মুছে ফেলা হয়েছে।`, 'success');
                    } catch (err) {
                      handleApiError(err, 'মুছে ফেলা যায়নি।');
                    }
                  }}
                  onRestoreFolder={async (folder) => {
                    try {
                      await updateVaultFolder(session.token, folder.id, { trashed: false });
                      await refreshVault(session.token);
                      pushToast(`"${folder.name}" পুনরুদ্ধার করা হয়েছে।`, 'success');
                    } catch (err) {
                      handleApiError(err, 'পুনরুদ্ধার করা যায়নি।');
                    }
                  }}
                  onDeleteFolderPermanently={async (folder) => {
                    try {
                      await deleteVaultFolder(session.token, folder.id);
                      await refreshVault(session.token);
                      pushToast(`"${folder.name}" স্থায়ীভাবে মুছে ফেলা হয়েছে।`, 'success');
                    } catch (err) {
                      handleApiError(err, 'মুছে ফেলা যায়নি।');
                    }
                  }}
                  onEmptyTrash={handleEmptyTrash}
                />
              )}

              {section === 'storage' && (
                <StorageAnalyticsPage
                  files={files}
                  folders={folders}
                  notes={notes}
                  activities={activities}
                  stats={stats}
                  showStoragePools={ENABLE_STORAGE_POOLS_UI}
                  onPreviewFile={(file) => setPreviewState({ file, list: files.filter((f) => !f.trashed) })}
                  onOpenCategory={(cat) => handleNavigate('files', '', cat)}
                  onNavigate={handleNavigate}
                  onTrashFile={async (file) => {
                    try {
                      await updateVaultFile(session.token, file.id, { trashed: true });
                      await refreshVault(session.token);
                      const token = session.token;
                      pushToast(`"${file.name}" ফেলে রাখা হয়েছে।`, 'info', {
                        label: 'পূর্বাবস্থায় ফিরুন',
                        onClick: () => {
                          void updateVaultFile(token, file.id, { trashed: false })
                            .then(() => refreshVault(token))
                            .then(() => pushToast(`"${file.name}" ফিরিয়ে আনা হয়েছে।`, 'success'))
                            .catch((e) => handleApiError(e, 'পুনরুদ্ধার করা যায়নি।'));
                        },
                      });
                    } catch (err) {
                      handleApiError(err, 'ফাইল ফেলে রাখা যায়নি।');
                    }
                  }}
                  onTrashFolder={async (folder) => {
                    try {
                      await updateVaultFolder(session.token, folder.id, { trashed: true });
                      await refreshVault(session.token);
                      const token = session.token;
                      pushToast(`"${folder.name}" ফেলে রাখা হয়েছে।`, 'info', {
                        label: 'পূর্বাবস্থায় ফিরুন',
                        onClick: () => {
                          void updateVaultFolder(token, folder.id, { trashed: false })
                            .then(() => refreshVault(token))
                            .then(() => pushToast(`"${folder.name}" ফিরিয়ে আনা হয়েছে।`, 'success'))
                            .catch((e) => handleApiError(e, 'পুনরুদ্ধার করা যায়নি।'));
                        },
                      });
                    } catch (err) {
                      handleApiError(err, 'খোপ ফেলে রাখা যায়নি।');
                    }
                  }}
                />
              )}

              {ENABLE_STORAGE_POOLS_UI && section === 'storage-pools' && (
                <StorageHubPage
                  token={session.token}
                  stats={stats}
                  files={files}
                  folders={folders}
                  onVaultChanged={() => void refreshVault(session.token)}
                  onNotify={pushToast}
                  onError={handleApiError}
                />
              )}

              {section === 'devices' && (
                <DevicesPage
                  devices={devices}
                  currentDeviceId={currentDeviceId}
                  onRevokeDevice={async (deviceId) => {
                    try {
                      await revokeVaultDevice(session.token, deviceId);
                      await refreshVault(session.token);
                      pushToast('ডিভাইস সেশন বাতিল করা হয়েছে।', 'success');
                    } catch (err) {
                      handleApiError(err, 'সেশন বাতিল করা যায়নি।');
                    }
                  }}
                />
              )}

              {section === 'settings' && (
                <SettingsPage
                  preferences={
                    preferences || {
                      ownerId: 'owner',
                      theme,
                      defaultView: 'grid',
                      storageQuotaBytes: DEFAULT_STORAGE_QUOTA_BYTES,
                      aiSearchConsent: false,
                      autoLockMinutes: 15,
                      ownerDisplayName: session.displayName || 'মালিক',
                      updatedAt: new Date(),
                    }
                  }
                  stats={stats}
                  storageBackend={storageBackend}
                  bnFont={bnFont}
                  wordmarkStyle={wordmarkStyle}
                  onChangeWordmarkStyle={(style) => {
                    setWordmarkStyle(style);
                    const found = WORDMARK_STYLE_OPTIONS.find((o) => o.id === style);
                    pushToast(`"${found?.label || style}" লোগো টাইপোগ্রাফি চালু হয়েছে।`, 'success');
                  }}
                  onChangeBnFont={(font) => {
                    setBnFont(font);
                    const labels: Partial<Record<BnFontStyle, string>> = {
                      shishir: 'আলিনুর শিশির',
                      tatsama: 'আলিনুর তৎসম',
                      sorolota: 'হিন্দ শিলিগুড়ি / সরলতা',
                    };
                    pushToast(`${labels[font] || 'আলিনুর শিশির'} ফন্ট চালু হয়েছে।`, 'success');
                  }}
                  tvMode={tvMode}
                  onToggleTvMode={() => {
                    setTvMode((prev) => {
                      const next = !prev;
                      pushToast(
                        next ? 'টিভি মোড চালু হয়েছে — বড় লেখা ও স্পষ্ট রিমোট ফোকাস।' : 'টিভি মোড বন্ধ করা হয়েছে।',
                        'info'
                      );
                      return next;
                    });
                  }}
                  ambientEnabled={ambientEnabled}
                  onToggleAmbient={toggleAmbient}
                  onOpenShortcuts={() => setShortcutsOpen(true)}
                  onUpdateTheme={handleUpdateTheme}
                  onUpdateDisplayName={handleUpdateDisplayName}
                  onUpdateAiConsent={handleUpdateAiConsent}
                  onUpdateAutoLock={handleUpdateAutoLock}
                  onChangePin={changePin}
                  onLockVault={async () => {
                    await lockOrLogout();
                    pushToast('ভল্ট লক করা হয়েছে।', 'info');
                  }}
                  onFetchCorsConfig={() => fetchB2CorsConfig(session.token)}
                  files={files}
                  onFetchFileBlob={(fileId) => fetchFileBlob(session.token, fileId, false)}
                  token={session.token}
                  onNotify={pushToast}
                  onError={handleApiError}
                  onFileUploaded={(saved) => {
                    setFiles((prev) => [saved, ...prev]);
                    void refreshVault(session.token);
                  }}
                  onSaveIndexedText={async (fileId, text) => {
                    const updated = await saveFileIndexedText(session.token, fileId, text);
                    setFiles((prev) => prev.map((f) => (f.id === fileId ? updated : f)));
                  }}
                />
              )}
              </motion.div>
            </AnimatePresence>
            </React.Suspense>
          )}
        </main>
      </div>

      {/* Mobile Bottom Dock (আকাশ · ঝাঁপি · + · ঋতু · হিসাব) */}
      <nav
        aria-label="মোবাইল নেভিগেশন"
        className="md:hidden fixed bottom-[max(0.625rem,env(safe-area-inset-bottom))] inset-x-3 z-30 rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/92 backdrop-blur-xl grid grid-cols-5 items-center h-[60px] px-1"
        style={{ boxShadow: 'var(--mj-elev-3)' }}
      >
        {[MOBILE_TABS[0], MOBILE_TABS[1]].map((tab) => {
          const Icon = tab.icon;
          const active = activePrimaryNav === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleNavigate(tab.id)}
              className={`relative min-h-[46px] flex flex-col items-center justify-center gap-0.5 text-[11px] cursor-pointer transition-colors ${
                active ? 'text-[var(--mj-primary)] font-semibold' : 'text-[var(--mj-text-muted)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mj-dock-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute inset-x-1.5 inset-y-1.5 rounded-[10px] bg-[var(--mj-primary)]/14"
                />
              )}
              <Icon className="relative z-10 w-[19px] h-[19px]" />
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}

        {/* Raised center Upload action button */}
        <div className="flex items-center justify-center">
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={() => fileInputRef.current?.click()}
            aria-label="ফাইল যোগ করুন"
            className="-mt-6 w-12 h-12 rounded-full bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] border-4 border-[var(--mj-bg)] flex items-center justify-center cursor-pointer"
            style={{ boxShadow: 'var(--mj-elev-2)' }}
          >
            <Plus className="w-5 h-5" />
          </motion.button>
        </div>

        {[MOBILE_TABS[2], MOBILE_TABS[3]].map((tab) => {
          const Icon = tab.icon;
          const active = activePrimaryNav === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleNavigate(tab.id)}
              className={`relative min-h-[46px] flex flex-col items-center justify-center gap-0.5 text-[11px] cursor-pointer transition-colors ${
                active ? 'text-[var(--mj-primary)] font-semibold' : 'text-[var(--mj-text-muted)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mj-dock-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute inset-x-1.5 inset-y-1.5 rounded-[10px] bg-[var(--mj-primary)]/14"
                />
              )}
              <Icon className="relative z-10 w-[19px] h-[19px]" />
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Overlays & Modals */}
      <UploadQueueDrawer
        tasks={uploads}
        pendingResumes={visiblePendingResumes}
        minimized={uploadMinimized}
        onToggleMinimize={() => setUploadMinimized((p) => !p)}
        onPause={handlePauseUpload}
        onResume={handleResumeUpload}
        onCancel={handleCancelUpload}
        onRetry={handleRetryUpload}
        onResumePendingFile={handleResumePendingFile}
        onDismissPending={handleDismissPending}
        onClearFinished={() => setUploads((prev) => prev.filter((t) => t.status !== 'completed'))}
        onClose={() => setUploads([])}
      />

      <FolderModal
        open={folderModalOpen}
        editingFolder={editingFolder}
        parentId={section === 'files' ? currentFolderId : ''}
        folders={folders}
        onClose={() => {
          setFolderModalOpen(false);
          setEditingFolder(null);
        }}
        onSubmit={handleSubmitFolder}
      />

      <CreateTextFileModal
        open={textFileModalOpen}
        folders={folders}
        defaultFolderId={section === 'files' ? currentFolderId : ''}
        onClose={() => setTextFileModalOpen(false)}
        onSubmit={handleCreateTextFile}
      />

      {shortcutsOpen && (
        <React.Suspense fallback={null}>
          <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
        </React.Suspense>
      )}

      {captureOpen && (
        <React.Suspense fallback={null}>
          <CaptureStudioModal
            open={captureOpen}
            onClose={() => setCaptureOpen(false)}
            onUploadFile={(file) => {
              void handleUploadFiles([file], section === 'files' ? currentFolderId : '');
            }}
            onSaveTranscriptNote={async (title, content) => {
              const created = await createQuickNote(session.token, {
                title,
                content,
                color: 'teal',
                pinned: false,
              });
              setNotes((prev) => [created, ...prev]);
            }}
            onTriggerFolderUpload={() => {
              setCaptureOpen(false);
              folderInputRef.current?.click();
            }}
            onTriggerQuickNote={() => {
              setCaptureOpen(false);
              setTextFileModalOpen(true);
            }}
            onNotify={pushToast}
          />
        </React.Suspense>
      )}

      {roomsOpen && (
        <React.Suspense fallback={null}>
          <RoomsStudioModal
            open={roomsOpen}
            onClose={() => setRoomsOpen(false)}
            token={session.token}
            files={files}
            onApplyMetadata={async (file, patch) => {
              const updated = await updateVaultFile(session.token, file.id, patch);
              setFiles((prev) => prev.map((f) => (f.id === file.id ? updated : f)));
            }}
            onPreviewFile={(file) => {
              setRoomsOpen(false);
              setPreviewState({ file, list: files.filter((f) => !f.trashed) });
            }}
            onNotify={pushToast}
          />
        </React.Suspense>
      )}

      <FilePreviewModal
        file={previewState?.file || null}
        files={previewState?.list || []}
        onClose={() => setPreviewState(null)}
        onSelectFile={(nextFile) =>
          setPreviewState((prev) => (prev ? { ...prev, file: nextFile } : { file: nextFile, list: [] }))
        }
        onDownload={handleDownloadFile}
        onToggleStar={async (file) => {
          try {
            const updated = await updateVaultFile(session.token, file.id, { starred: !file.starred });
            setFiles((prev) => prev.map((f) => (f.id === file.id ? updated : f)));
            setPreviewState((prev) => (prev && prev.file.id === file.id ? { ...prev, file: updated } : prev));
          } catch (err) {
            handleApiError(err, 'হালনাগাদ করা যায়নি।');
          }
        }}
        onToggleOfflinePin={handleToggleOfflinePin}
        onUpdateFileMeta={async (file, patch) => {
          try {
            const updated = await updateVaultFile(session.token, file.id, patch);
            setFiles((prev) => prev.map((f) => (f.id === file.id ? updated : f)));
            setPreviewState((prev) => (prev && prev.file.id === file.id ? { ...prev, file: updated } : prev));
            pushToast('ফাইলের তথ্য সংরক্ষিত হয়েছে।', 'success');
          } catch (err) {
            handleApiError(err, 'তথ্য সংরক্ষণ করা যায়নি।');
          }
        }}
        resolveUrl={resolvePreviewUrl}
      />

      {commandOpen && (
        <React.Suspense fallback={null}>
          <CommandPalette
            open={commandOpen}
            files={files}
            folders={folders}
            notes={notes}
            aiSearchConsent={Boolean(preferences?.aiSearchConsent)}
            onUpdateAiConsent={handleUpdateAiConsent}
            onClose={() => setCommandOpen(false)}
            onNavigate={handleNavigate}
            onPreviewFile={(file) => setPreviewState({ file, list: files.filter((f) => !f.trashed) })}
            onTriggerUpload={() => fileInputRef.current?.click()}
            onNewFolder={() => {
              setEditingFolder(null);
              setFolderModalOpen(true);
            }}
            onNewTextFile={() => setTextFileModalOpen(true)}
          />
        </React.Suspense>
      )}

      <MonsoonStudioDrawer
        open={studioOpen}
        onClose={() => setStudioOpen(false)}
        skySeason={skySeason}
        onChangeSkySeason={setSkySeason}
        onRandomWalk={handleRandomWalk}
        fileCount={files.filter((f) => !f.trashed).length}
        soundPlaying={soundPlaying}
        onToggleSound={handleToggleSound}
        mix={soundMix}
        onChangeMix={handleChangeMix}
      />

      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
      <OfflineBanner />
    </div>
  );
};

export default function App() {
  const shareToken = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('share')?.trim() || '';
    return /^[a-f0-9]{24,128}$/i.test(raw) ? raw : null;
  }, []);

  if (shareToken) {
    return (
      <MotionConfig reducedMotion="user">
        <ErrorBoundary>
          <React.Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center bg-[#0B1026] text-[#F6F1E7] text-sm">
                পোস্টকার্ড খোলা হচ্ছে…
              </div>
            }
          >
            <PublicShareView shareToken={shareToken} />
          </React.Suspense>
        </ErrorBoundary>
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <AuthProvider>
          <MeghjhanpiWorkspace />
        </AuthProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}
