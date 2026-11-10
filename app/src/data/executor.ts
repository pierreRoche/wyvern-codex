export type Row = Record<string, unknown>;

export interface SqlExecutor {
  select<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  execute(sql: string, params?: unknown[]): Promise<void>;
  close(): Promise<void>;
}

export type OpenDb = (path: string) => Promise<SqlExecutor>;
