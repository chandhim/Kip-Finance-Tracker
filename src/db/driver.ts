import type { SQLiteBindValue, SQLiteDatabase } from "expo-sqlite";

export type SqlParam = string | number | null;

export interface SqlRunResult {
  changes: number;
}

/**
 * Minimal synchronous SQLite driver interface so the repository works with
 * both `expo-sqlite` on device and Node 24's built-in `node:sqlite` in tests.
 */
export interface SqlDriver {
  exec(sql: string): void;
  run(sql: string, params?: readonly SqlParam[]): SqlRunResult;
  getFirst<T extends Record<string, unknown>>(
    sql: string,
    params?: readonly SqlParam[],
  ): T | null;
  getAll<T extends Record<string, unknown>>(
    sql: string,
    params?: readonly SqlParam[],
  ): T[];
  transaction<T>(fn: () => T): T;
}

export function createExpoSqlDriver(db: SQLiteDatabase): SqlDriver {
  return {
    exec(sql: string): void {
      db.execSync(sql);
    },
    run(sql: string, params: readonly SqlParam[] = []): SqlRunResult {
      const result = db.runSync(sql, [...params] as SQLiteBindValue[]);
      return { changes: result.changes };
    },
    getFirst<T extends Record<string, unknown>>(
      sql: string,
      params: readonly SqlParam[] = [],
    ): T | null {
      const row = db.getFirstSync<T>(sql, [...params] as SQLiteBindValue[]);
      return row ?? null;
    },
    getAll<T extends Record<string, unknown>>(
      sql: string,
      params: readonly SqlParam[] = [],
    ): T[] {
      return db.getAllSync<T>(sql, [...params] as SQLiteBindValue[]);
    },
    transaction<T>(fn: () => T): T {
      let result!: T;
      db.withTransactionSync(() => {
        result = fn();
      });
      return result;
    },
  };
}
