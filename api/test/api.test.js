// API tests against a local PostgreSQL database. They never call AWS.
//
//   export DATABASE_URL=postgres://postgres:pw@localhost:55432/postgres
//   npm test
//
// The suite runs the migrations and the seed first, then starts the app on a random port.

import { test, before, after } from "node:test";
import assert from "node:assert/strict";

if (!process.env.DATABASE_URL) {
  throw new Error("Set DATABASE_URL to a local PostgreSQL database before running the tests.");
}

const { default: app } = await import("../app.js");
const { pool } = await import("../db/pool.js");
const { migrate } = await import("../db/migrate.js");
const { seed } = await import("../db/seed.js");

const HEADPHONES = "c228dba3-c3d4-494c-9afa-1722e3446816"; // 19900 cents, stock 42
const WEBCAM = "931c5125-e16e-44c1-8b25-9e6713bd362f"; // 8900 cents, stock 15

let server;
let base;

async function call(path, init = {}) {
  const res = await fetch(base + path, {
    ...init,
    headers: { "content-type": "application/json", ...init.headers },
  });
  return { status: res.status, headers: res.headers, body: await res.json() };
}

before(async () => {
  await migrate({ log: () => {} });
  await seed({ log: () => {} });
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  await pool.end();
});

test("GET /health", async () => {
  const { status, body } = await call("/health");
  assert.equal(status, 200);
  assert.equal(body.ok, true);
});

test("Module 06 cache headers", async () => {
  const list = await call("/products");
  assert.equal(list.headers.get("cache-control"), "public, max-age=60");

  const product = await call(`/products/${HEADPHONES}`);
  assert.equal(product.headers.get("cache-control"), "no-cache");

  const missingOrder = await call("/orders/00000000-0000-4000-8000-000000000000");
  assert.equal(missingOrder.status, 404);
  assert.equal(missingOrder.headers.get("cache-control"), "no-store");

  const missingProduct = await call("/products/00000000-0000-4000-8000-000000000000");
  assert.equal(missingProduct.status, 404);
  assert.equal(missingProduct.headers.get("cache-control"), "no-store");
});

