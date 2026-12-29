/**
 * Minimal unified SQL interface shared between Cloudflare D1 (production Pages Functions)
 * and Node.js built-in node:sqlite (local Express dev server and automated tests).
 */

export type SqlValue = string | number | null;

export interface SqlRunResult {
  success?: boolean;
  meta?: {
    changes?: number;
  };
}

export interface SqlQueryResult<T = Record<string, unknown>> {
  results: T[];
  success?: boolean;
}

export interface SqlPreparedStatement {
  bind(...values: SqlValue[]): SqlPreparedStatement;
  all<T = Record<string, unknown>>(): Promise<SqlQueryResult<T>>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<SqlRunResult>;
}

export interface SqlDatabase {
  prepare(query: string): SqlPreparedStatement;
  batch<T = Record<string, unknown>>(statements: SqlPreparedStatement[]): Promise<SqlQueryResult<T>[]>;
  exec(query: string): Promise<unknown>;
}

/**
 * Minimal structural type matching node:sqlite DatabaseSync without importing
 * Node-only modules into shared code bundled for Cloudflare Workers.
 */
export interface NodeSqliteLike {
  prepare(sql: string): {
    all(...params: SqlValue[]): unknown[];
    get(...params: SqlValue[]): unknown;
    run(...params: SqlValue[]): { changes?: number | bigint };
  };
  exec(sql: string): void;
}

interface BoundStatement {
  sql: string;
  params: SqlValue[];
}

export function createNodeSqliteAdapter(db: NodeSqliteLike): SqlDatabase {
  const makeStatement = (sql: string, params: SqlValue[] = []): SqlPreparedStatement & { _raw: BoundStatement } => {
    const stmt: SqlPreparedStatement & { _raw: BoundStatement } = {
      _raw: { sql, params },
      bind(...values: SqlValue[]) {
        return makeStatement(sql, values);
      },
      async all<T = Record<string, unknown>>(): Promise<SqlQueryResult<T>> {
        const rows = db.prepare(sql).all(...params) as T[];
        return { results: rows, success: true };
      },
      async first<T = Record<string, unknown>>(): Promise<T | null> {
        const row = db.prepare(sql).get(...params) as T | undefined;
        return row ?? null;
      },
      async run(): Promise<SqlRunResult> {
        const info = db.prepare(sql).run(...params);
        return { success: true, meta: { changes: Number(info?.changes ?? 0) } };
      },
    };
    return stmt;
  };

  return {
    prepare(query: string): SqlPreparedStatement {
      return makeStatement(query);
    },
    async batch<T = Record<string, unknown>>(statements: SqlPreparedStatement[]): Promise<SqlQueryResult<T>[]> {
      const results: SqlQueryResult<T>[] = [];
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const s of statements) {
          const raw = (s as SqlPreparedStatement & { _raw?: BoundStatement })._raw;
          if (!raw) {
            const res = await s.all<T>();
            results.push(res);
          } else {
            const compiled = db.prepare(raw.sql);
            const trimmed = raw.sql.trim().toUpperCase();
            if (trimmed.startsWith('SELECT') || trimmed.startsWith('PRAGMA') || trimmed.includes('RETURNING')) {
              results.push({ results: compiled.all(...raw.params) as T[], success: true });
            } else {
              compiled.run(...raw.params);
              results.push({ results: [], success: true });
            }
          }
        }
        db.exec('COMMIT');
        return results;
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore rollback error
        }
        throw err;
      }
    },
    async exec(query: string): Promise<unknown> {
      db.exec(query);
      return { ok: true };
    },
  };
}
