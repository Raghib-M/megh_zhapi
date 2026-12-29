import { toBengaliDigits } from './phoneHelpers';

export const TRASH_RETENTION_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function getTrashCutoffIso(now = new Date(), retentionDays = TRASH_RETENTION_DAYS): string {
  return new Date(now.getTime() - retentionDays * MS_PER_DAY).toISOString();
}

export function isTrashExpired(
  trashedAt: Date | string | null | undefined,
  now = new Date(),
  retentionDays = TRASH_RETENTION_DAYS
): boolean {
  if (!trashedAt) return false;
  const dt = trashedAt instanceof Date ? trashedAt : new Date(trashedAt);
  if (Number.isNaN(dt.getTime())) return false;
  return now.getTime() - dt.getTime() >= retentionDays * MS_PER_DAY;
}

export function getTrashRemainingDays(
  trashedAt: Date | string | null | undefined,
  now = new Date(),
  retentionDays = TRASH_RETENTION_DAYS
): number {
  if (!trashedAt) return retentionDays;
  const dt = trashedAt instanceof Date ? trashedAt : new Date(trashedAt);
  if (Number.isNaN(dt.getTime())) return retentionDays;
  const elapsedMs = Math.max(0, now.getTime() - dt.getTime());
  return Math.max(0, Math.ceil((retentionDays * MS_PER_DAY - elapsedMs) / MS_PER_DAY));
}

export function formatTrashRemainingBn(
  trashedAt: Date | string | null | undefined,
  now = new Date()
): string {
  const days = getTrashRemainingDays(trashedAt, now);
  if (days <= 0) return 'আজ মুছে যাবে';
  return `${toBengaliDigits(days)} দিন বাকি`;
}
