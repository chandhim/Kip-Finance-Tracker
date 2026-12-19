import { drizzle, type ExpoSQLiteDatabase } from "drizzle-orm/expo-sqlite";
import * as SQLite from "expo-sqlite";
import { createExpoSqlDriver, type SqlDriver } from "./driver";
import { SlipLedgerRepository } from "./repository";
import * as schema from "./schema";

const DB_NAME = "slip_ledger.db";

let sqliteInstance: SQLite.SQLiteDatabase | null = null;
let drizzleInstance: ExpoSQLiteDatabase<typeof schema> | null = null;
let driverInstance: SqlDriver | null = null;
let repoInstance: SlipLedgerRepository | null = null;

export function getExpoSqlite(): SQLite.SQLiteDatabase {
  if (!sqliteInstance) {
    sqliteInstance = SQLite.openDatabaseSync(DB_NAME);
  }
  return sqliteInstance;
}

export function getDrizzleDb(): ExpoSQLiteDatabase<typeof schema> {
  if (!drizzleInstance) {
    drizzleInstance = drizzle(getExpoSqlite(), { schema });
  }
  return drizzleInstance;
}

export function getSqlDriver(): SqlDriver {
  if (!driverInstance) {
    driverInstance = createExpoSqlDriver(getExpoSqlite());
  }
  return driverInstance;
}

export function getRepository(): SlipLedgerRepository {
  if (!repoInstance) {
    repoInstance = new SlipLedgerRepository(getSqlDriver());
    repoInstance.initialize();
  }
  return repoInstance;
}
