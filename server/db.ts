import type { D1Database } from '@cloudflare/workers-types';

export type Param = string | number | null;
export type Stmt = [sql: string, ...params: Param[]];

// The same small interface sits over Cloudflare D1 and Node's built-in SQLite.
export interface Db {
  all<T>(...stmt: Stmt): Promise<T[]>;
  first<T>(...stmt: Stmt): Promise<T | null>;
  /** Runs every statement, or none of them. */
  batch(stmts: Stmt[]): Promise<void>;
}

export function fromD1(d1: D1Database): Db {
  const prepare = ([sql, ...params]: Stmt) => d1.prepare(sql).bind(...params);
  return {
    all: async <T>(...stmt: Stmt) => (await prepare(stmt).all<T>()).results,
    first: <T>(...stmt: Stmt) => prepare(stmt).first<T>(),
    batch: async (stmts) => { await d1.batch(stmts.map(prepare)); },
  };
}
