export type FileCategory = 'image' | 'video' | 'document' | 'audio' | 'archive' | 'other';

export type FolderColor = 'indigo' | 'teal' | 'amber' | 'rose' | 'slate' | 'emerald' | 'violet';

export type NoteColor = 'indigo' | 'teal' | 'amber' | 'rose' | 'emerald' | 'slate';

export type FolderIconName =
  | 'folder'
  | 'book'
  | 'image'
  | 'film'
  | 'music'
  | 'archive'
  | 'briefcase'
  | 'heart'
  | 'star'
  | 'code';

export type ActivityAction =
  | 'upload'
  | 'rename'
  | 'move'
  | 'download'
  | 'star'
  | 'unstar'
  | 'delete'
  | 'restore'
  | 'permanent_delete'
  | 'folder_create'
  | 'folder_rename'
  | 'folder_delete'
  | 'note_create'
  | 'note_update'
  | 'note_delete'
  | 'pin_change'
  | 'storage_pool_create'
  | 'storage_pool_delete'
  | 'login';

export type ThemeMode = 'dark' | 'light';
export type ViewMode = 'grid' | 'list' | 'mosaic';
export type BnFontStyle =
  | 'shishir'
  | 'kuyasha'
  | 'showpnopuri'
  | 'mayaboti'
  | 'sangbadpatra'
  | 'ekushey'
  | 'purnopran'
  | 'tatsama'
  | 'sirajee'
  | 'nolua'
  | 'snigdha'
  | 'sorolota';
export type AutoLockMinutes = 0 | 5 | 15 | 30;

export type NavSection =
  | 'dashboard'
  | 'files'
  | 'folders'
  | 'recent'
  | 'favourites'
  | 'seasons'
  | 'kantha'
  | 'notes'
  | 'map'
  | 'activity'
  | 'trash'
  | 'storage'
  | 'storage-pools'
  | 'devices'
  | 'settings';

export type StoragePoolProvider =
  | 'backblaze_b2'
  | 'google_drive'
  | 'cloudflare_r2'
  | 'mega'
  | 'proton_drive'
  | 'mediafire'
  | 'github_releases'
  | 'custom_s3'
  | 'webdav';

export type PoolRoutingRule = 'all' | 'image' | 'video' | 'document' | 'audio' | 'archive' | 'backup';

export interface StoragePool {
  id: string;
  ownerId: string;
  name: string;
  provider: StoragePoolProvider;
  quotaBytes: number;
  envPrefix?: string;
  bucketName?: string;
  endpointHost?: string;
  externalUrl?: string;
  routingRule: PoolRoutingRule;
  notes?: string;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface EnvPoolStatus {
  prefix: string;
  provider: 'backblaze_b2' | 'cloudflare_r2' | 'custom_s3';
  configured: boolean;
  bucketName?: string;
}

export interface AuthSession {
  token: string;
  displayName: string;
  expiresAt: number;
}

export interface Folder {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  color: FolderColor;
  icon: FolderIconName;
  parentId: string; // '' means root
  starred: boolean;
  trashed: boolean;
  trashedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface FileItem {
  id: string;
  ownerId: string;
  name: string;
  originalName: string;
  storagePath: string;
  downloadUrl?: string;
  mimeType: string;
  extension: string;
  category: FileCategory;
  size: number;
  folderId: string; // '' means root
  starred: boolean;
  trashed: boolean;
  tags: string[];
  description?: string;
  checksum?: string;
  width?: number;
  height?: number;
  thumbDataUrl?: string;
  dominantColor?: string;
  capturedAt?: Date | null;
  offlinePinned?: boolean;
  indexedText?: string;
  storageId?: string;
  createdAt: Date;
  updatedAt: Date;
  trashedAt?: Date | null;
}

export interface QuickNote {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  color: NoteColor;
  pinned: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ActivityLog {
  id: string;
  ownerId: string;
  action: ActivityAction;
  targetName: string;
  targetId?: string;
  targetType: 'file' | 'folder' | 'note' | 'security';
  details?: string;
  createdAt: Date;
}

export interface UserPreferences {
  ownerId: string;
  theme: ThemeMode;
  defaultView: ViewMode;
  storageQuotaBytes: number;
  aiSearchConsent: boolean;
  autoLockMinutes?: AutoLockMinutes;
  ownerDisplayName?: string;
  updatedAt: Date;
}

export interface DeviceSession {
  id: string;
  ownerId: string;
  deviceLabel: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  browser: string;
  os: string;
  revoked: boolean;
  lastSeenAt: Date;
  createdAt: Date;
}

export type UploadStatus = 'queued' | 'uploading' | 'paused' | 'completed' | 'error' | 'cancelled';

export interface UploadTask {
  id: string;
  file: File;
  targetFolderId: string;
  resolvedName: string;
  progress: number;
  bytesTransferred: number;
  totalBytes: number;
  status: UploadStatus;
  errorMessage?: string;
  errorCode?: string;
  cancelFn?: () => void;
  createdAt: number;
}

export type SortField = 'name' | 'size' | 'createdAt' | 'extension';
export type SortDirection = 'asc' | 'desc';

export interface SmartFilterCriteria {
  text: string;
  categories: FileCategory[];
  extensions: string[];
  minSizeBytes?: number;
  maxSizeBytes?: number;
  starredOnly?: boolean;
  uploadedAfter?: Date;
  folderId?: string;
  colorHex?: string;
  season?: 'grishma' | 'barsha' | 'sharat' | 'hemanta' | 'sheet' | 'basanta';
  summaryBn?: string;
}

export interface StorageStats {
  totalFiles: number;
  totalFolders: number;
  trashedFiles: number;
  usedBytes: number;
  quotaBytes: number;
  availableBytes: number;
  usagePercent: number;
  byCategory: Record<FileCategory, { count: number; bytes: number }>;
}

export interface ToastNotice {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  action?: {
    label: string;
    onClick: () => void;
  };
}
