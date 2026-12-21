import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

type Db = NodePgDatabase<typeof schema>;

let _db: Db | undefined;

export function getDb(): Db {
  if (_db) return _db;

  if (process.env.DATABASE_URL) {
    // Local development: plain pg pool via DATABASE_URL
    const { Pool } = require("pg");
    _db = drizzle({ client: new Pool({ connectionString: process.env.DATABASE_URL }), schema });
  } else {
    // Deployed: Aurora DSQL via IAM token auth
    // PGHOST and PGUSER come from the shoplite_db integration.
    // AuroraDSQLPool throws "Host is required" at construction if PGHOST is unset,
    // so this branch only runs at request time, never at import/build time.
    const { AuroraDSQLPool } = require("@aws/aurora-dsql-node-postgres-connector");
    _db = drizzle({
      client: new AuroraDSQLPool({
        host: process.env.PGHOST,
        user: process.env.PGUSER ?? "admin",
      }),
      schema,
    });
  }

  return _db!;
}
