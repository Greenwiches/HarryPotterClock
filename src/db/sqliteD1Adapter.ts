import { DatabaseSync } from 'node:sqlite';

/**
 * 测试专用：用 Node 24 内置 node:sqlite 实现 Cloudflare D1Database 兼容接口，
 * 使全部 D1 SQL 迁移与 API 集成测试可在真实 SQLite 引擎上运行。
 */
class SqlitePreparedStatement {
  private readonly params: unknown[];

  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
    params: unknown[] = []
  ) {
    this.params = params;
  }

  bind(...values: unknown[]): SqlitePreparedStatement {
    return new SqlitePreparedStatement(this.db, this.sql, values);
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const stmt = this.db.prepare(this.sql);
    const row = stmt.get(...(this.params as (string | number | null | bigint | Uint8Array)[])) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    if (colName) return (row[colName] ?? null) as T;
    return row as T;
  }

  async all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean; meta: { changes: number } }> {
    const stmt = this.db.prepare(this.sql);
    const results = stmt.all(...(this.params as (string | number | null | bigint | Uint8Array)[])) as T[];
    return { results, success: true, meta: { changes: 0 } };
  }

  async run(): Promise<{ results: unknown[]; success: boolean; meta: { changes: number } }> {
    const stmt = this.db.prepare(this.sql);
    const info = stmt.run(...(this.params as (string | number | null | bigint | Uint8Array)[]));
    return { results: [], success: true, meta: { changes: Number(info.changes ?? 0) } };
  }

  async raw<T = unknown[]>(): Promise<T[]> {
    const res = await this.all<Record<string, unknown>>();
    return res.results.map((r) => Object.values(r) as T);
  }
}

export function createTestD1Database(schemaSql?: string): D1Database {
  const rawDb = new DatabaseSync(':memory:');
  if (schemaSql) {
    rawDb.exec(schemaSql);
  }

  const adapter = {
    prepare(query: string) {
      return new SqlitePreparedStatement(rawDb, query);
    },
    async exec(query: string) {
      rawDb.exec(query);
      return { count: 1, duration: 0 };
    },
    async batch(statements: SqlitePreparedStatement[]) {
      const results = [];
      rawDb.exec('BEGIN');
      try {
        for (const s of statements) {
          results.push(await s.run());
        }
        rawDb.exec('COMMIT');
        return results;
      } catch (err) {
        rawDb.exec('ROLLBACK');
        throw err;
      }
    },
    async dump() {
      return new ArrayBuffer(0);
    },
  };

  return adapter as unknown as D1Database;
}
