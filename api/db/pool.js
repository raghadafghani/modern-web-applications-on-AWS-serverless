// One connection pool for the whole process, shared by every request.
//
// Two targets, picked from the environment:
//   DATABASE_URL  set -> plain PostgreSQL (local development and the test suite).
//   DSQL_ENDPOINT set -> Aurora DSQL with IAM authentication. There is no password. The
//                        connector signs a short-lived token with the credentials it finds
//                        (your IDE role locally, the execution role on the Web Function).

import { existsSync } from "node:fs";
import pg from "pg";
import { AuroraDSQLPool } from "@aws/aurora-dsql-node-postgres-connector";

// Load api/.env if it exists. The workshop IDE writes DSQL_ENDPOINT there for local runs.
// `aws lambda-web deploy` leaves .env files out of the package, so the deploy sets
// DSQL_ENDPOINT on the Web Function with --env instead.
// Variables that are already set in the environment take precedence.
const envFile = new URL("../.env", import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

export const isLocal = Boolean(process.env.DATABASE_URL);

function createPool() {
  if (isLocal) {
    return new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
  }
  // TODO(module-02): return an AuroraDSQLPool for process.env.DSQL_ENDPOINT
  // (user "admin", IAM token auth, no password).
    if (!process.env.DSQL_ENDPOINT) {
    throw new Error("Set DSQL_ENDPOINT (Aurora DSQL) or DATABASE_URL (local PostgreSQL).");
  }
  return new AuroraDSQLPool({
    host: process.env.DSQL_ENDPOINT, // <CLUSTER_ID>.dsql.us-east-1.on.aws (region is parsed from it)
    user: process.env.DSQL_USER ?? "admin", // "admin" needs dsql:DbConnectAdmin on the cluster
    max: 10,
    // Aurora DSQL closes connections after 60 minutes. Recycle them a little earlier.
    maxLifetimeSeconds: 55 * 60,
  });
}

export const pool = createPool();

// Run fn(client) inside BEGIN/COMMIT, or ROLLBACK if it throws.
// On Aurora DSQL the connector's pool.transaction() does this and also retries the whole
// callback when DSQL rejects the commit with an optimistic concurrency conflict (OC000/OC001).
// So fn must only touch the database: no emails, no calls to other services.
export async function withTransaction(fn) {
  if (typeof pool.transaction === "function") return pool.transaction(fn);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
