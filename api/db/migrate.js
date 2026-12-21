// A small migration runner for Aurora DSQL (and local PostgreSQL).
//
// Why not an ORM migrator? Aurora DSQL runs one DDL statement per transaction and does not
// allow DDL and DML in the same transaction. So this runner:
//   1. applies each db/migrations/NNNN_*.sql file (one DDL statement) on its own, in autocommit,
//   2. then records the file name in schema_migrations in a separate statement.
// Every migration uses IF NOT EXISTS, so re-running after a partial failure is safe.
//
// Usage: npm run migrate

import { readdir, readFile } from "node:fs/promises";
import { pool, isLocal } from "./pool.js";

const dir = new URL("./migrations/", import.meta.url);

// Plain PostgreSQL has no CREATE INDEX ASYNC. Local runs only: rewrite it to CREATE INDEX.
function forTarget(sql) {
  return isLocal ? sql.replace(/CREATE(\s+UNIQUE)?\s+INDEX\s+ASYNC\b/gi, "CREATE$1 INDEX") : sql;
}

export async function migrate({ log = console.log } = {}) {
  await pool.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const { rows } = await pool.query("SELECT name FROM schema_migrations");
  const applied = new Set(rows.map((r) => r.name));

  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(new URL(file, dir), "utf8");
    const target = forTarget(sql);
    await pool.query(target); // DDL, its own transaction
    await pool.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]); // DML, separate
    log(`applied ${file}${target !== sql ? " (local PostgreSQL: CREATE INDEX ASYNC -> CREATE INDEX)" : ""}`);
  }
  log(`migrations up to date (${files.length} files)`);
}

if (import.meta.main) {
  try {
    await migrate();
  } finally {
    await pool.end();
  }
}
