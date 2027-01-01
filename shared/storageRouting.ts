/**
 * Phase 6: Upload destination routing & optional folder backup rules.
 * Pure Web Standards logic shared between Cloudflare Pages Functions and Express preview.
 */

import type { PublicStorageAccount } from './vaultCore';
import { generateId, sanitizeId } from './vaultCore';

export const ROUTING_SETTING_KEY = 'upload_routing_config';

export type UploadDestinationMode = 'auto' | 'manual';
export type AutoStrategy = 'most_free' | 'priority_order';
export type RoutingCategory = 'any' | 'image' | 'video' | 'document' | 'audio' | 'archive' | 'other';

export interface RoutingRule {
  id: string;
  label: string;
  enabled: boolean;
  category: RoutingCategory;
  folderId: string; // '' means any folder
  minSizeBytes: number; // 0 means no lower bound
  maxSizeBytes: number; // 0 means no upper bound
  targetStorageId: string;
}

export interface FolderBackupRule {
  id: string;
  folderId: string; // '' means root / all files
  targetStorageId: string;
  enabled: boolean;
}

export interface UploadRoutingConfig {
  mode: UploadDestinationMode;
  manualStorageId: string;
  autoStrategy: AutoStrategy;
  priorityOrder: string[];
  rules: RoutingRule[];
  folderBackups: FolderBackupRule[];
}

export const DEFAULT_ROUTING_CONFIG: UploadRoutingConfig = {
  mode: 'auto',
  manualStorageId: '',
  autoStrategy: 'most_free',
  priorityOrder: [],
  rules: [],
  folderBackups: [],
};

const VALID_CATEGORIES = new Set<RoutingCategory>([
  'any',
  'image',
  'video',
  'document',
  'audio',
  'archive',
  'other',
]);

export function sanitizeRoutingConfig(raw: unknown): UploadRoutingConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const mode: UploadDestinationMode = obj.mode === 'manual' ? 'manual' : 'auto';
  const autoStrategy: AutoStrategy =
    obj.autoStrategy === 'priority_order' ? 'priority_order' : 'most_free';
  const manualStorageId =
    typeof obj.manualStorageId === 'string' ? sanitizeId(obj.manualStorageId) || '' : '';

  const priorityOrder: string[] = [];
  if (Array.isArray(obj.priorityOrder)) {
    const seen = new Set<string>();
    for (const item of obj.priorityOrder) {
      const id = typeof item === 'string' ? sanitizeId(item) : null;
      if (id && !seen.has(id)) {
        seen.add(id);
        priorityOrder.push(id);
      }
      if (priorityOrder.length >= 40) break;
    }
  }

  const rules: RoutingRule[] = [];
  if (Array.isArray(obj.rules)) {
    for (const entry of obj.rules) {
      if (!entry || typeof entry !== 'object') continue;
      const r = entry as Record<string, unknown>;
      const targetStorageId =
        typeof r.targetStorageId === 'string' ? sanitizeId(r.targetStorageId) : null;
      if (!targetStorageId) continue;
      const cat = typeof r.category === 'string' && VALID_CATEGORIES.has(r.category as RoutingCategory)
        ? (r.category as RoutingCategory)
        : 'any';
      const folderId = typeof r.folderId === 'string' ? sanitizeId(r.folderId) || '' : '';
      const minSizeBytes = Math.max(0, Math.floor(Number(r.minSizeBytes || 0) || 0));
      const maxSizeBytes = Math.max(0, Math.floor(Number(r.maxSizeBytes || 0) || 0));
      rules.push({
        id: (typeof r.id === 'string' && sanitizeId(r.id)) || generateId('rule'),
        label: typeof r.label === 'string' ? r.label.trim().slice(0, 80) : '',
        enabled: r.enabled !== false,
        category: cat,
        folderId,
        minSizeBytes,
        maxSizeBytes: maxSizeBytes > 0 && maxSizeBytes < minSizeBytes ? 0 : maxSizeBytes,
        targetStorageId,
      });
      if (rules.length >= 50) break;
    }
  }

  const folderBackups: FolderBackupRule[] = [];
  if (Array.isArray(obj.folderBackups)) {
    for (const entry of obj.folderBackups) {
      if (!entry || typeof entry !== 'object') continue;
      const b = entry as Record<string, unknown>;
      const targetStorageId =
        typeof b.targetStorageId === 'string' ? sanitizeId(b.targetStorageId) : null;
      if (!targetStorageId) continue;
      const folderId = typeof b.folderId === 'string' ? sanitizeId(b.folderId) || '' : '';
      folderBackups.push({
        id: (typeof b.id === 'string' && sanitizeId(b.id)) || generateId('bkp'),
        folderId,
        targetStorageId,
        enabled: b.enabled !== false,
      });
      if (folderBackups.length >= 30) break;
    }
  }

  return {
    mode,
    manualStorageId,
    autoStrategy,
    priorityOrder,
    rules,
    folderBackups,
  };
}

export function computeAccountUsedBytes(account: PublicStorageAccount): number {
  if (account.provider === 'google_drive') {
    return Math.max(0, Math.max(account.usedBytesCache || 0, account.usedBytesByFiles || 0));
  }
  return Math.max(
    0,
    account.usedBytesByFiles > 0 ? account.usedBytesByFiles : account.usedBytesCache || 0
  );
}

export function computeAccountFreeBytes(account: PublicStorageAccount): number {
  return Math.max(0, Math.max(0, account.quotaBytes) - computeAccountUsedBytes(account));
}

export function isAccountHealthyAndEligible(
  account: PublicStorageAccount,
  fileSizeBytes: number
): boolean {
  if (!account.enabled) return false;
  if (account.status !== 'connected') return false;
  const free = computeAccountFreeBytes(account);
  const need = Math.max(0, Math.floor(fileSizeBytes || 0));
  return free >= need;
}

export interface DestinationResolution {
  selectedAccount: PublicStorageAccount | null;
  matchedBy: 'rule' | 'manual' | 'most_free' | 'priority_order' | 'fallback' | 'none';
  matchedRuleId?: string;
  reasonBn: string;
  backupTargetIds: string[];
  skippedAccounts: Array<{ id: string; name: string; reason: 'paused' | 'unhealthy' | 'full' }>;
}

export function selectUploadDestination(params: {
  config: UploadRoutingConfig;
  accounts: PublicStorageAccount[];
  file: {
    category?: string;
    size?: number;
    folderId?: string;
  };
}): DestinationResolution {
  const { config, accounts, file } = params;
  const fileSize = Math.max(0, Math.floor(Number(file.size || 0) || 0));
  const category = (file.category || 'other').toLowerCase();
  const folderId = file.folderId || '';

  const skippedAccounts: DestinationResolution['skippedAccounts'] = [];
  const eligible: PublicStorageAccount[] = [];

  for (const acct of accounts) {
    if (!acct.enabled || acct.status === 'paused') {
      skippedAccounts.push({ id: acct.id, name: acct.name, reason: 'paused' });
      continue;
    }
    if (acct.status !== 'connected') {
      skippedAccounts.push({ id: acct.id, name: acct.name, reason: 'unhealthy' });
      continue;
    }
    if (computeAccountFreeBytes(acct) < fileSize) {
      skippedAccounts.push({ id: acct.id, name: acct.name, reason: 'full' });
      continue;
    }
    eligible.push(acct);
  }

  const eligibleMap = new Map(eligible.map((a) => [a.id, a]));

  const computeBackups = (primaryId: string | null): string[] => {
    const targets: string[] = [];
    const seen = new Set<string>();
    for (const rule of config.folderBackups) {
      if (!rule.enabled) continue;
      if (rule.folderId && rule.folderId !== folderId) continue;
      if (primaryId && rule.targetStorageId === primaryId) continue;
      if (eligibleMap.has(rule.targetStorageId) && !seen.has(rule.targetStorageId)) {
        seen.add(rule.targetStorageId);
        targets.push(rule.targetStorageId);
      }
    }
    return targets;
  };

  if (eligible.length === 0) {
    return {
      selectedAccount: null,
      matchedBy: 'none',
      reasonBn: 'কোনো সুস্থ ও পর্যাপ্ত ফাঁকা জায়গাসহ স্টোরেজ অ্যাকাউন্ট পাওয়া যায়নি।',
      backupTargetIds: [],
      skippedAccounts,
    };
  }

  // 1) Explicit manual destination (if healthy and has space)
  if (config.mode === 'manual' && config.manualStorageId) {
    const manual = eligibleMap.get(config.manualStorageId);
    if (manual) {
      return {
        selectedAccount: manual,
        matchedBy: 'manual',
        reasonBn: `নির্বাচিত অ্যাকাউন্ট: ${manual.name}`,
        backupTargetIds: computeBackups(manual.id),
        skippedAccounts,
      };
    }
  }

  // 2) Auto routing rules (first matching enabled rule targeting an eligible account)
  for (const rule of config.rules) {
    if (!rule.enabled) continue;
    if (rule.folderId && rule.folderId !== folderId) continue;
    if (rule.category !== 'any' && rule.category !== category) continue;
    if (rule.minSizeBytes > 0 && fileSize < rule.minSizeBytes) continue;
    if (rule.maxSizeBytes > 0 && fileSize > rule.maxSizeBytes) continue;
    const target = eligibleMap.get(rule.targetStorageId);
    if (target) {
      return {
        selectedAccount: target,
        matchedBy: 'rule',
        matchedRuleId: rule.id,
        reasonBn: rule.label
          ? `নিয়ম "${rule.label}" অনুযায়ী → ${target.name}`
          : `স্বয়ংক্রিয় নিয়ম অনুযায়ী → ${target.name}`,
        backupTargetIds: computeBackups(target.id),
        skippedAccounts,
      };
    }
  }

  // 3) Auto strategy: priority order
  if (config.autoStrategy === 'priority_order' && config.priorityOrder.length > 0) {
    for (const id of config.priorityOrder) {
      const candidate = eligibleMap.get(id);
      if (candidate) {
        return {
          selectedAccount: candidate,
          matchedBy: 'priority_order',
          reasonBn: `নির্ধারিত ক্রম অনুযায়ী → ${candidate.name}`,
          backupTargetIds: computeBackups(candidate.id),
          skippedAccounts,
        };
      }
    }
  }

  // 4) Auto strategy: most free space
  if (config.autoStrategy === 'most_free') {
    const sorted = [...eligible].sort(
      (a, b) => computeAccountFreeBytes(b) - computeAccountFreeBytes(a)
    );
    const best = sorted[0];
    return {
      selectedAccount: best,
      matchedBy: 'most_free',
      reasonBn: `সর্বাধিক ফাঁকা জায়গা → ${best.name}`,
      backupTargetIds: computeBackups(best.id),
      skippedAccounts,
    };
  }

  // 5) Fallback to first eligible account
  const fallback = eligible[0];
  return {
    selectedAccount: fallback,
    matchedBy: 'fallback',
    reasonBn: `প্রস্তুত অ্যাকাউন্ট → ${fallback.name}`,
    backupTargetIds: computeBackups(fallback.id),
    skippedAccounts,
  };
}
