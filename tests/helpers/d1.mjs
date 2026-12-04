import { DatabaseSync } from "node:sqlite";

export function createD1(schema) {
  const sqlite = new DatabaseSync(":memory:");
  if (schema) sqlite.exec(schema);
  let queries = 0;

  const statement = (sql, args = []) => ({
    sql,
    bind: (...next) => statement(sql, next),
    async first(column) {
      queries++;
      const row = sqlite.prepare(sql).get(...args);
      if (!row) return null;
      return column ? row[column] : { ...row };
    },
    async all() {
      queries++;
      return { success: true, results: sqlite.prepare(sql).all(...args).map((row) => ({ ...row })), meta: {} };
    },
    run: async () => {
      queries++;
      const { changes, lastInsertRowid } = sqlite.prepare(sql).run(...args);
      return { success: true, results: [], meta: { changes: Number(changes), last_row_id: Number(lastInsertRowid) } };
    },
  });

  return {
    prepare: (sql) => statement(sql),
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const out = [];
        for (const item of statements) out.push(await item.run());
        sqlite.exec("COMMIT");
        return out;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    get queries() {
      return queries;
    },
  };
}
