import { DatabaseSync } from 'node:sqlite';
import type { Db, Stmt } from './db.ts';

export function openSqlite(path: string): Db & { exec(sql: string): void } {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  const run = ([sql, ...params]: Stmt) => db.prepare(sql).all(...params);
  return {
    exec: (sql) => db.exec(sql),
    all: async <T>(...stmt: Stmt) => run(stmt) as T[],
    first: async <T>(...stmt: Stmt) => (run(stmt)[0] as T) ?? null,
    batch: async (stmts) => {
      db.exec('BEGIN IMMEDIATE');
      try { stmts.forEach(run); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
