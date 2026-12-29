import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import {
  BarChart3,
  Clock,
  CloudRain,
  Database,
  Folder as FolderIcon,
  FolderOpen,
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
  Upload,
  X,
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
import { ShortcutsModal } from './components/ShortcutsModal';
import { FilePreviewModal } from './components/FilePreviewModal';
import { CommandPalette } from './components/CommandPalette';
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
import { DashboardPage } from './pages/DashboardPage';
import { FileManagerPage } from './pages/FileManagerPage';
import { NotesPage } from './pages/NotesPage';
import { ConstellationMapPage } from './pages/ConstellationMapPage';
import { TrashPage } from './pages/TrashPage';
import { ActivityPage } from './pages/ActivityPage';
import { StorageAnalyticsPage } from './pages/StorageAnalyticsPage';
import { StorageHubPage } from './pages/StorageHubPage';
import { DevicesPage } from './pages/DevicesPage';
import { SettingsPage } from './pages/SettingsPage';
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
  downloadVaultFile,
  emptyVaultTrash,
  fetchFileBlobUrl,
  fetchPublicConfig,
  fetchVaultState,
  getLocalDeviceId,
  revokeVaultDevice,
  saveVaultPreferences,
  UnauthorizedError,
  updateQuickNote,
  updateVaultFile,
  updateVaultFolder,
  uploadVaultFile,
} from './services/vaultApi';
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

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ id: NavSection; label: string; icon: React.FC<{ className?: string }> }>;
}> = [
  {
    title: 'মূল ভল্ট',
    items: [
      { id: 'dashboard', label: 'আমার আকাশ', icon: Home },
      { id: 'files', label: 'আমার ঝাঁপি', icon: FolderOpen },
      { id: 'folders', label: 'খোপ', icon: FolderIcon },
      { id: 'recent', label: 'সাম্প্রতিক', icon: Clock },
      { id: 'favourites', label: 'প্রিয়', icon: Star },
    ],
  },
  {
    title: 'সৃষ্টি ও বিশ্লেষণ',
    items: [
      { id: 'notes', label: 'দ্রুত নোট', icon: StickyNote },
      { id: 'map', label: 'ফাইলের মানচিত্র', icon: Network },
      { id: 'storage', label: 'জায়গার হিসাব', icon: BarChart3 },
    ],
  },
  {
    title: 'স্টোরেজ ও পুল',
    items: [{ id: 'storage-pools', label: 'স্টোরেজ পুল', icon: Database }],
  },
  {
    title: 'ব্যবস্থাপনা',
    items: [
      { id: 'activity', label: 'কাজের ইতিহাস', icon: Clock },
      { id: 'trash', label: 'ফেলে রাখা', icon: Trash2 },
    ],
  },
];

const MOBILE_TABS: Array<{ id: NavSection; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'dashboard', label: 'আকাশ', icon: Home },
  { id: 'files', label: 'ঝাঁপি', icon: FolderOpen },
  { id: 'storage', label: 'বিশ্লেষণ', icon: BarChart3 },
  { id: 'storage-pools', label: 'পুল', icon: Database },
  { id: 'settings', label: 'সেটিংস', icon: Settings },
];

const PAGE_TITLES: Record<NavSection, string> = {
  dashboard: 'আমার আকাশ',
  files: 'আমার ঝাঁপি',
  folders: 'খোপ',
  recent: 'সাম্প্রতিক',
  favourites: 'প্রিয়',
  notes: 'দ্রুত নোট',
  map: 'ফাইলের মানচিত্র',
  activity: 'কাজের ইতিহাস',
  trash: 'ফেলে রাখা',
  storage: 'জায়গার হিসাব',
  'storage-pools': 'স্টোরেজ পুল',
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
    meta.setAttribute('content', theme === 'dark' ? '#070B14' : '#F4F1E8');
  }
}

const MeghjhanpiWorkspace: React.FC = () => {
  const {
    session,
    authReady,
    pinLockEnabled,
    authError,
    signingIn,
    signInWithPin,
    retryAutoSession,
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
      const allowed: BnFontStyle[] = [
        'shishir',
        'kuyasha',
        'showpnopuri',
        'mayaboti',
        'sangbadpatra',
        'ekushey',
        'purnopran',
        'tatsama',
        'sirajee',
        'nolua',
        'snigdha',
        'sorolota',
      ];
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

  const [folders, setFolders] = useState<Folder[]>([]);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [notes, setNotes] = useState<QuickNote[]>([]);
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [devices, setDevices] = useState<DeviceSession[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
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

  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null);
  const [textFileModalOpen, setTextFileModalOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const [previewState, setPreviewState] = useState<{ file: FileItem; list: FileItem[] } | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [globalDragOver, setGlobalDragOver] = useState(false);
  const dragDepthRef = useRef(0);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeUploadHandles = useRef<Map<string, () => void>>(new Map());
  const lastActivityRef = useRef<number>(Date.now());

  const pushToast = useCallback((message: string, tone: ToastNotice['tone'] = 'info') => {
    const id = generateEntityId('tst');
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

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
      } catch (err) {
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

  // Auto-lock idle timer when PIN lock and autoLockMinutes > 0 are enabled
  useEffect(() => {
    if (!session || !pinLockEnabled) return;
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
  }, [session, pinLockEnabled, preferences?.autoLockMinutes, lockOrLogout, pushToast]);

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
      } else if (e.key.toLowerCase() === 'l' && pinLockEnabled) {
        e.preventDefault();
        void lockOrLogout();
        pushToast('ভল্ট লক করা হয়েছে।', 'info');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandOpen, folderModalOpen, lockOrLogout, pinLockEnabled, previewState, pushToast, session, textFileModalOpen]);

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

  // Real authenticated upload pipeline
  const enqueueUploadTask = useCallback(
    (file: File, targetFolderId: string, existingTaskId?: string) => {
      if (!session?.token) return;
      const taskId = existingTaskId || generateEntityId('upl');

      const existingNames = files
        .filter((f) => !f.trashed && f.folderId === targetFolderId)
        .map((f) => f.name);
      const resolvedName = resolveDuplicateName(file.name, existingNames);

      const newTask: UploadTask = {
        id: taskId,
        file,
        targetFolderId,
        resolvedName,
        progress: 0,
        bytesTransferred: 0,
        totalBytes: file.size,
        status: 'uploading',
        createdAt: Date.now(),
      };

      setUploadMinimized(false);
      setUploads((prev) =>
        existingTaskId ? prev.map((t) => (t.id === existingTaskId ? newTask : t)) : [newTask, ...prev]
      );

      const token = session.token;
      const handle = uploadVaultFile(token, file, resolvedName, targetFolderId, (info) => {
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
      });

      activeUploadHandles.current.set(taskId, handle.cancel);

      handle.promise
        .then((savedFile) => {
          activeUploadHandles.current.delete(taskId);
          setUploads((prev) =>
            prev.map((t) => (t.id === taskId ? { ...t, progress: 100, status: 'completed' } : t))
          );
          setFiles((prev) => [savedFile, ...prev]);
          pushToast(`"${resolvedName}" সফলভাবে ভল্টে সংরক্ষিত হয়েছে।`, 'success');
          void refreshVault(token);
        })
        .catch((err) => {
          activeUploadHandles.current.delete(taskId);
          if (err instanceof UnauthorizedError) {
            forceExpireSession();
            pushToast(err.message, 'warning');
            return;
          }
          const code = (err as { code?: string })?.code;
          const isCancelled = code === 'upload/canceled';
          const message = err instanceof Error ? err.message : 'আপলোড ব্যর্থ হয়েছে।';
          setUploads((prev) =>
            prev.map((t) =>
              t.id === taskId
                ? {
                    ...t,
                    status: isCancelled ? 'cancelled' : 'error',
                    errorMessage: isCancelled ? undefined : message,
                    errorCode: code,
                  }
                : t
            )
          );
          if (!isCancelled) pushToast(message, 'error');
        });
    },
    [files, forceExpireSession, pushToast, refreshVault, session?.token]
  );

  const handleUploadFiles = useCallback(
    (fileList: FileList | File[], targetFolderId?: string) => {
      const dest = targetFolderId !== undefined ? targetFolderId : section === 'files' ? currentFolderId : '';
      Array.from(fileList).forEach((file) => enqueueUploadTask(file, dest));
    },
    [currentFolderId, enqueueUploadTask, section]
  );

  const handleCancelUpload = (taskId: string) => {
    const cancel = activeUploadHandles.current.get(taskId);
    if (cancel) cancel();
  };

  const handleRetryUpload = (taskId: string) => {
    const task = uploads.find((t) => t.id === taskId);
    if (!task) return;
    enqueueUploadTask(task.file, task.targetFolderId, taskId);
  };

  const handleNavigate = (next: NavSection, folderId?: string, category?: FileCategory) => {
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
      return fetchFileBlobUrl(session.token, file.id);
    },
    [session?.token]
  );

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

  // Bootstrapping open auto-session or checking PIN lock mode
  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[var(--mj-bg)] text-[var(--mj-text)] px-6">
        <MeghjhanpiLogo size={48} animated={ambientEnabled} />
        <p className="text-sm text-[var(--mj-text-muted)]">আমার আকাশ খুলছে…</p>
      </div>
    );
  }

  // Unauthenticated gate -> PIN vault login screen (only when PIN lock is enabled)
  if (!session) {
    if (!pinLockEnabled) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[var(--mj-bg)] text-[var(--mj-text)] px-6 text-center">
          <MeghjhanpiLogo size={48} animated={ambientEnabled} />
          <p className="text-sm text-[var(--mj-text-muted)] max-w-sm">
            {authError || 'সার্ভারের সাথে সংযোগ স্থাপন করা যায়নি।'}
          </p>
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void retryAutoSession()}
            className="px-5 py-2.5 rounded-full bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold hover:bg-[var(--mj-primary-hover)] disabled:opacity-60 cursor-pointer"
          >
            {signingIn ? 'খোলা হচ্ছে…' : 'আবার চেষ্টা করুন'}
          </button>
          <ToastStack toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
        </div>
      );
    }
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

  const showRain = ambientEnabled && (section === 'dashboard' || section === 'map');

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
          if (e.dataTransfer?.files?.length) {
            handleUploadFiles(e.dataTransfer.files);
          }
        }
      }}
    >
      {/* Subtle grain texture & soft aurora wash */}
      <div className="mj-grain" aria-hidden="true" />
      <MonsoonSkyAmbient
        enabled={showRain || ambientEnabled}
        intensity={section === 'dashboard' ? 'subtle' : 'subtle'}
        showClouds={showRain}
      />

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
              if (e.dataTransfer?.files?.length) {
                handleUploadFiles(e.dataTransfer.files);
              }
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

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[2px] md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Desktop Detached Floating Sidebar (~248px, rounded-24px, glass blur) */}
      <aside
        className={`fixed md:sticky top-0 md:top-3 left-0 md:left-3 md:my-3 md:ml-3 z-40 h-screen md:h-[calc(100vh-1.5rem)] w-[256px] md:w-[248px] shrink-0 flex flex-col rounded-none md:rounded-[24px] border-r md:border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/92 md:bg-[var(--mj-sidebar)]/84 backdrop-blur-xl shadow-[0_24px_60px_-28px_rgba(7,11,20,0.45)] transition-transform duration-250 ease-out ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="h-[68px] px-4 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="group flex items-center gap-2.5 text-left cursor-pointer min-w-0"
          >
            <MeghjhanpiLogo size={32} animated={ambientEnabled} />
            <MeghjhanpiWordmark variant={wordmarkStyle} size="sm" animated={ambientEnabled} />
          </button>
          <button
            type="button"
            aria-label="মেনু বন্ধ করুন"
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-[var(--mj-elevated)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav aria-label="মূল নেভিগেশন" className="flex-1 overflow-y-auto px-3 py-2 space-y-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-0.5">
              <div className="px-3 pb-1 text-[11px] font-medium text-[var(--mj-text-muted)]/70">
                {group.title}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`relative w-full flex items-center justify-between gap-2 px-3 py-2 min-h-[38px] rounded-xl text-[13.5px] cursor-pointer whitespace-nowrap transition-colors ${
                      active
                        ? 'text-[var(--mj-text)] font-semibold'
                        : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)]/45'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="mj-nav-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-[var(--mj-primary)]/14 border border-[var(--mj-primary)]/28"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-[17px] h-[17px] shrink-0 transition-colors ${
                          active ? 'text-[var(--mj-primary)]' : ''
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className="relative z-10 flex items-center gap-1.5 shrink-0">
                      {item.id === 'trash' && trashedCount > 0 && (
                        <span className="text-[11px] tabular-nums text-[var(--mj-text-muted)]">
                          {formatNumberBn(trashedCount)}
                        </span>
                      )}
                      {item.id === 'notes' && notes.length > 0 && (
                        <span className="text-[11px] tabular-nums text-[var(--mj-text-muted)]">
                          {formatNumberBn(notes.length)}
                        </span>
                      )}
                      {active && (
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full bg-[var(--mj-secondary)]"
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom: Circular Storage Ring + Utility row + Owner Profile */}
        <div className="p-3 border-t border-[var(--mj-border)] space-y-2.5 shrink-0">
          <button
            type="button"
            onClick={() => handleNavigate('storage')}
            className="w-full flex items-center gap-3 rounded-2xl bg-[var(--mj-surface)]/80 border border-[var(--mj-border)] p-3 hover:border-[var(--mj-primary)]/45 transition cursor-pointer text-left"
          >
            <svg viewBox="0 0 38 38" className="w-9 h-9 shrink-0 -rotate-90" aria-hidden="true">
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
                <span className="font-medium text-[var(--mj-text)]">জায়গার হিসাব</span>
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

          <div className="grid grid-cols-6 md:grid-cols-5 gap-1">
            <button
              type="button"
              onClick={toggleAmbient}
              title={ambientEnabled ? 'বৃষ্টি ও মেঘ চালু' : 'বৃষ্টি ও মেঘ বন্ধ'}
              aria-label="বৃষ্টি ও মেঘের অ্যানিমেশন"
              className={`min-h-[36px] flex items-center justify-center rounded-xl transition cursor-pointer ${
                ambientEnabled
                  ? 'text-[var(--mj-secondary)] bg-[var(--mj-secondary)]/12'
                  : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)]'
              }`}
            >
              <CloudRain className={`w-4 h-4 ${ambientEnabled ? 'mj-icon-bob' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setStudioOpen(true);
              }}
              title="বর্ষা স্টুডিও"
              aria-label="বর্ষা স্টুডিও"
              className={`md:hidden min-h-[36px] flex items-center justify-center rounded-xl transition cursor-pointer ${
                soundPlaying
                  ? 'text-[var(--mj-secondary)] bg-[var(--mj-secondary)]/12'
                  : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)]'
              }`}
            >
              <Headphones className={`w-4 h-4 ${soundPlaying ? 'mj-icon-bob' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => void toggleTheme()}
              title={theme === 'dark' ? 'কাগজবেলা থিম' : 'মেঘরাত থিম'}
              aria-label="থিম পরিবর্তন করুন"
              className="min-h-[36px] flex items-center justify-center rounded-xl text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 mj-theme-icon" />
              ) : (
                <Moon className="w-4 h-4 mj-theme-icon" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              title="কিবোর্ড শর্টকাট"
              aria-label="কিবোর্ড শর্টকাট"
              className="min-h-[36px] flex items-center justify-center rounded-xl text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition cursor-pointer"
            >
              <Keyboard className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('devices')}
              title="আমার ডিভাইস"
              aria-label="আমার ডিভাইস"
              className={`min-h-[36px] flex items-center justify-center rounded-xl transition cursor-pointer ${
                section === 'devices'
                  ? 'bg-[var(--mj-elevated)] text-[var(--mj-primary)]'
                  : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)]'
              }`}
            >
              <Smartphone className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('settings')}
              title="সেটিংস"
              aria-label="সেটিংস"
              className={`min-h-[36px] flex items-center justify-center rounded-xl transition cursor-pointer ${
                section === 'settings'
                  ? 'bg-[var(--mj-elevated)] text-[var(--mj-primary)]'
                  : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)]'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 px-1.5 pt-1">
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
                <span className="block text-[10px] text-[var(--mj-text-muted)] truncate">
                  ব্যক্তিগত ভল্ট
                </span>
              </span>
            </button>
            {pinLockEnabled && (
              <button
                type="button"
                onClick={() => {
                  void lockOrLogout();
                  pushToast('ভল্ট লক করা হয়েছে।', 'info');
                }}
                aria-label="ভল্ট লক করুন"
                title="ভল্ট লক করুন (L)"
                className="p-2 rounded-xl text-[var(--mj-text-muted)] hover:text-[var(--mj-danger)] hover:bg-[var(--mj-danger)]/10 transition cursor-pointer shrink-0"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main content area */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        {/* Floating pill top bar */}
        <div className="sticky top-0 z-30 px-3 pt-3 md:px-6 md:pt-3 mj-pt-safe pointer-events-none">
          <header className="pointer-events-auto h-[58px] rounded-[20px] md:rounded-full flex items-center justify-between gap-3 px-3 md:px-5 border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/80 backdrop-blur-xl shadow-[0_14px_40px_-24px_rgba(7,11,20,0.45)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                aria-label="মেনু খুলুন"
                onClick={() => setMobileMenuOpen(true)}
                className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-[var(--mj-elevated)] cursor-pointer -ml-1"
              >
                <Menu className="w-5 h-5" />
              </button>
              <span className="md:hidden shrink-0">
                <MeghjhanpiLogo size={28} animated={ambientEnabled} />
              </span>
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="mj-font-display text-base sm:text-lg font-bold truncate">
                  {PAGE_TITLES[section]}
                </span>
                {activeBreadcrumb && (
                  <span className="hidden sm:inline text-xs text-[var(--mj-text-muted)] truncate max-w-[160px]">
                    / {activeBreadcrumb}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label="খুঁজুন"
                className="min-h-[40px] min-w-[40px] sm:min-w-0 inline-flex items-center justify-center gap-2.5 px-2.5 sm:px-3.5 py-2 rounded-full border border-[var(--mj-border)] bg-[var(--mj-surface)]/75 text-xs text-[var(--mj-text-muted)] hover:border-[var(--mj-primary)]/50 hover:text-[var(--mj-text)] transition cursor-pointer whitespace-nowrap"
              >
                <Search className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">খুঁজুন…</span>
                <span className="hidden lg:inline font-mono text-[10px] opacity-75">
                  Ctrl+K
                </span>
              </button>

              <motion.button
                type="button"
                whileHover={{ y: -1, scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 460, damping: 24 }}
                onClick={() => fileInputRef.current?.click()}
                className="hidden sm:inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-full bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap hover:bg-[var(--mj-primary-hover)] transition-colors"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>ফাইল যোগ করুন</span>
              </motion.button>

              <button
                type="button"
                onClick={() => setStudioOpen(true)}
                aria-label="বর্ষা স্টুডিও"
                title="বর্ষা স্টুডিও — শান্ত ধ্বনি ও মনোযোগ ঘড়ি"
                className={`hidden sm:flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border transition cursor-pointer ${
                  soundPlaying
                    ? 'border-[var(--mj-secondary)]/55 bg-[var(--mj-secondary)]/14 text-[var(--mj-secondary)]'
                    : 'border-[var(--mj-border)] bg-[var(--mj-surface)]/65 text-[var(--mj-text-muted)] hover:text-[var(--mj-secondary)]'
                }`}
              >
                <Headphones className={`w-4 h-4 ${soundPlaying ? 'mj-icon-bob' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => handleNavigate('settings')}
                aria-label="প্রোফাইল ও সেটিংস"
                className="w-9 h-9 rounded-full bg-[var(--mj-primary)]/18 border border-[var(--mj-primary)]/35 text-[var(--mj-primary)] text-xs font-bold flex items-center justify-center cursor-pointer shrink-0 hover:bg-[var(--mj-primary)]/28 transition"
              >
                {ownerInitial}
              </button>
            </div>
          </header>
        </div>

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-7 py-6 pb-32 md:pb-12">
          {dataLoading && files.length === 0 && folders.length === 0 ? (
            <div className="space-y-4">
              <div className="h-9 w-56 rounded-xl bg-[var(--mj-surface)] animate-pulse" />
              <div className="h-52 w-full rounded-[24px] bg-[var(--mj-surface)] animate-pulse" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="h-24 rounded-2xl bg-[var(--mj-surface)] animate-pulse" />
                <div className="h-24 rounded-2xl bg-[var(--mj-surface)] animate-pulse" />
                <div className="h-24 rounded-2xl bg-[var(--mj-surface)] animate-pulse" />
                <div className="h-24 rounded-2xl bg-[var(--mj-surface)] animate-pulse" />
              </div>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={section}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
              {section === 'dashboard' && (
                <DashboardPage
                  files={files}
                  folders={folders}
                  notes={notes}
                  activities={activities}
                  stats={stats}
                  ownerDisplayName={preferences?.ownerDisplayName || session.displayName || ''}
                  onUploadFiles={handleUploadFiles}
                  onTriggerFilePicker={() => fileInputRef.current?.click()}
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

              {(section === 'files' || section === 'folders' || section === 'recent' || section === 'favourites') && (
                <FileManagerPage
                  mode={section}
                  currentFolderId={currentFolderId}
                  initialCategory={initialCategory}
                  viewMode={preferences?.defaultView || 'grid'}
                  files={files}
                  folders={folders}
                  onChangeViewMode={(mode) => void handleUpdateViewMode(mode)}
                  onSelectFolder={(fid) => {
                    setSection('files');
                    setCurrentFolderId(fid);
                  }}
                  onUploadFiles={handleUploadFiles}
                  onTriggerFilePicker={() => fileInputRef.current?.click()}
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
                      pushToast(`"${folder.name}" ফেলে রাখা হয়েছে।`, 'info');
                    } catch (err) {
                      handleApiError(err, 'খোপ ফেলে রাখা যায়নি।');
                    }
                  }}
                  onPreviewFile={(file, list) => setPreviewState({ file, list })}
                  onDownloadFile={handleDownloadFile}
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
                  onMoveFiles={async (ids, destId) => {
                    try {
                      await bulkMoveVaultFiles(session.token, ids, destId);
                      await refreshVault(session.token);
                      pushToast('ফাইল স্থানান্তর সম্পন্ন হয়েছে।', 'success');
                    } catch (err) {
                      handleApiError(err, 'ফাইল স্থানান্তর করা যায়নি।');
                    }
                  }}
                  onTrashFiles={async (ids) => {
                    try {
                      await bulkTrashVaultFiles(session.token, ids);
                      await refreshVault(session.token);
                      pushToast('নির্বাচিত ফাইল ফেলে রাখা হয়েছে।', 'info');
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
                  onPreviewFile={(file) => setPreviewState({ file, list: files.filter((f) => !f.trashed) })}
                  onOpenCategory={(cat) => handleNavigate('files', '', cat)}
                  onNavigate={handleNavigate}
                  onTrashFile={async (file) => {
                    try {
                      await updateVaultFile(session.token, file.id, { trashed: true });
                      await refreshVault(session.token);
                      pushToast(`"${file.name}" ফেলে রাখা হয়েছে।`, 'info');
                    } catch (err) {
                      handleApiError(err, 'ফাইল ফেলে রাখা যায়নি।');
                    }
                  }}
                  onTrashFolder={async (folder) => {
                    try {
                      await updateVaultFolder(session.token, folder.id, { trashed: true });
                      await refreshVault(session.token);
                      pushToast(`"${folder.name}" ফেলে রাখা হয়েছে।`, 'info');
                    } catch (err) {
                      handleApiError(err, 'খোপ ফেলে রাখা যায়নি।');
                    }
                  }}
                />
              )}

              {section === 'storage-pools' && (
                <StorageHubPage
                  token={session.token}
                  stats={stats}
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
                    const labels: Record<BnFontStyle, string> = {
                      shishir: 'আলিনুর শিশির',
                      kuyasha: 'আলিনুর কুয়াশা',
                      showpnopuri: 'আলিনুর স্বপ্নপুরী',
                      mayaboti: 'আলিনুর মায়াবতী',
                      sangbadpatra: 'আলিনুর সংবাদপত্র ২',
                      ekushey: 'মেহেদী একুশে',
                      purnopran: 'পূর্ণ প্রাণ',
                      tatsama: 'আলিনুর তৎসম',
                      sirajee: 'সিরাজী সানজার',
                      nolua: 'সবুজ নলুয়া',
                      snigdha: 'আলিনুর স্নিগ্ধা',
                      sorolota: 'সাব্বির সরলতা',
                    };
                    pushToast(`${labels[font]} (লিপিঘর) ফন্ট চালু হয়েছে।`, 'success');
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
                  pinLockEnabled={pinLockEnabled}
                  onLockVault={async () => {
                    await lockOrLogout();
                    pushToast('ভল্ট লক করা হয়েছে।', 'info');
                  }}
                />
              )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      {/* Mobile Floating Bottom Dock with sliding indicator & raised center upload button */}
      <nav
        aria-label="মোবাইল নেভিগেশন"
        className="md:hidden fixed bottom-3 inset-x-3 z-30 rounded-[24px] border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/88 backdrop-blur-xl shadow-[0_18px_46px_-18px_rgba(7,11,20,0.62)] grid grid-cols-5 items-center h-[64px] px-1 mj-pb-safe"
      >
        {[MOBILE_TABS[0], MOBILE_TABS[1]].map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleNavigate(tab.id)}
              className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] cursor-pointer transition-colors ${
                active ? 'text-[var(--mj-primary)] font-semibold' : 'text-[var(--mj-text-muted)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mj-dock-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute inset-x-1.5 inset-y-1.5 rounded-2xl bg-[var(--mj-primary)]/14"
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
            whileTap={{ scale: 0.9 }}
            onClick={() => fileInputRef.current?.click()}
            aria-label="ফাইল যোগ করুন"
            className="-mt-7 w-14 h-14 rounded-full bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] shadow-[0_12px_28px_-8px_rgba(142,162,255,0.65)] border-4 border-[var(--mj-bg)] flex items-center justify-center cursor-pointer"
          >
            <Plus className="w-6 h-6" />
          </motion.button>
        </div>

        {[MOBILE_TABS[2], MOBILE_TABS[4]].map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleNavigate(tab.id)}
              className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] cursor-pointer transition-colors ${
                active ? 'text-[var(--mj-primary)] font-semibold' : 'text-[var(--mj-text-muted)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mj-dock-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute inset-x-1.5 inset-y-1.5 rounded-2xl bg-[var(--mj-primary)]/14"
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
        minimized={uploadMinimized}
        onToggleMinimize={() => setUploadMinimized((p) => !p)}
        onCancel={handleCancelUpload}
        onRetry={handleRetryUpload}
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

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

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
