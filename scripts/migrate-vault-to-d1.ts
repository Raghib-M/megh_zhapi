/**
 * Reversible, backup-first migration tool from vault-db.json to SQLite / Cloudflare D1 SQL.
 *
 * Usage:
 *   # First, if upgrading from an existing B2-backed vault, download the legacy JSON backup:
 *   b2 file download b2://<YOUR_BUCKET_NAME>/_meghjhanpi/vault-db.json data/vault-db.json
 *
 *   # Convert to SQLite + Cloudflare D1 SQL (creates a timestamped backup and verifies parity):
 *   npx tsx scripts/migrate-vault-to-d1.ts --source data/vault-db.json --sqlite data/vault.sqlite --emit-sql data/backups/d1-import.sql
 *   npx wrangler d1 execute meghjhanpi-db --remote --file=data/backups/d1-import.sql
 *
 *   # Reversible rollback export back to JSON:
 *   npx tsx scripts/migrate-vault-to-d1.ts --sqlite data/vault.sqlite --rollback-to data/backups/restored-vault-db.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createNodeSqliteAdapter } from '../shared/sqlAdapter';
import { DEFAULT_QUOTA_BYTES, normalizeVaultDb, type VaultDb } from '../shared/vaultCore';
import {
  buildD1MigrationSql,
  ensureSchema,
  exportSqlToVaultJson,
  importVaultJsonToSql,
  verifyMigrationParity,
} from '../shared/vaultRepository';

function getArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= process.argv.length) return undefined;
  return process.argv[idx + 1];
}

async function main(): Promise<void> {
  const sourcePath = path.resolve(process.cwd(), getArg('--source') || 'data/vault-db.json');
  const sqlitePath = path.resolve(process.cwd(), getArg('--sqlite') || 'data/vault.sqlite');
  const emitSqlPath = getArg('--emit-sql') ? path.resolve(process.cwd(), getArg('--emit-sql')!) : undefined;
  const rollbackToPath = getArg('--rollback-to') ? path.resolve(process.cwd(), getArg('--rollback-to')!) : undefined;

  fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
  const rawDb = new DatabaseSync(sqlitePath);
  rawDb.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  const sql = createNodeSqliteAdapter(rawDb);
  await ensureSchema(sql);

  if (rollbackToPath) {
    const exported = await exportSqlToVaultJson(sql, DEFAULT_QUOTA_BYTES);
    fs.mkdirSync(path.dirname(rollbackToPath), { recursive: true });
    fs.writeFileSync(rollbackToPath, JSON.stringify(exported, null, 2), 'utf8');
    console.log(`Rollback export written to ${rollbackToPath}`);
    console.log(
      JSON.stringify({
        folders: exported.folders.length,
        files: exported.files.length,
        notes: exported.notes.length,
        activities: exported.activities.length,
        devices: exported.devices.length,
        storagePools: (exported.storagePools || []).length,
      })
    );
    rawDb.close();
    return;
  }

  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Source JSON not found: ${sourcePath}`);
  }

  // Always create a timestamped backup of vault-db.json and NEVER delete the original.
  const backupDir = path.resolve(process.cwd(), 'data/backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `vault-db.${stamp}.backup.json`);
  fs.copyFileSync(sourcePath, backupPath);

  const parsed = JSON.parse(fs.readFileSync(sourcePath, 'utf8')) as Partial<VaultDb>;
  const sourceNormalized = normalizeVaultDb(parsed, DEFAULT_QUOTA_BYTES);
  const summary = await importVaultJsonToSql(sql, sourceNormalized, DEFAULT_QUOTA_BYTES);
  const exported = await exportSqlToVaultJson(sql, DEFAULT_QUOTA_BYTES);
  const parity = verifyMigrationParity(sourceNormalized, exported);

  if (!parity.ok) {
    throw new Error(`Migration parity check FAILED: ${parity.mismatches.join('; ')}`);
  }

  if (emitSqlPath) {
    fs.mkdirSync(path.dirname(emitSqlPath), { recursive: true });
    fs.writeFileSync(emitSqlPath, buildD1MigrationSql(sourceNormalized, DEFAULT_QUOTA_BYTES), 'utf8');
  }

  console.log('Migration succeeded and parity verified.');
  console.log(
    JSON.stringify(
      {
        backupPath,
        sqlitePath,
        ...(emitSqlPath ? { emitSqlPath } : {}),
        summary,
        parityOk: parity.ok,
      },
      null,
      2
    )
  );
  rawDb.close();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
