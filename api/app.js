// ShopLite products and orders API: a plain Express app.
//
// A Web Function runs a standard HTTP server, so nothing here is Lambda-specific. The same
// app runs on your machine and on AWS. index.js decides where it listens.
//
// This API is the storefront's backend-for-frontend (BFF). It owns the data and the business
// rules: catalog reads, pricing, stock, and the order transaction.

import express from "express";
import { pool, withTransaction } from "./db/pool.js";

const app = express();
app.use(express.json());

// Cache headers for an optional CloudFront edge in front of this API.
// The catalog list can be cached. A single product carries live stock, and
// order routes must never be stored.
app.use((req, res, next) => {
  if (req.method === "GET" && req.path === "/products") {
    res.set("Cache-Control", "public, max-age=60");
  } else if (req.method === "GET" && req.path.startsWith("/products/")) {
    res.set("Cache-Control", "no-cache");
  } else if (req.path === "/orders" || req.path.startsWith("/orders/")) {
    res.set("Cache-Control", "no-store");
  }
  next();
});

// Product and order ids are uuids. Checking the format first answers a malformed id with a
// 404 or 400 before the query reaches the database.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// An error the client caused, with the HTTP status and JSON body to send back.
class HttpError extends Error {
  constructor(status, body) {
    super(body.error);
    this.status = status;
    this.body = body;
  }
}

const PRODUCT_COLUMNS = `id, slug, name, description, price_cents AS "priceCents",
  currency, image_url AS "imageUrl", stock`;

app.get("/health", (_req, res) => {
  res.json({ ok: true, region: process.env.AWS_REGION ?? "local" });
});

app.get("/products", async (_req, res) => {
  const { rows } = await pool.query(`SELECT ${PRODUCT_COLUMNS} FROM products ORDER BY name`);
  res.json({ products: rows });
});

app.get("/products/:id", async (req, res) => {
  const { id } = req.params;
  const { rows } = UUID.test(id)
    ? await pool.query(`SELECT ${PRODUCT_COLUMNS} FROM products WHERE id = $1`, [id])
    : { rows: [] };
  if (rows.length === 0) throw new HttpError(404, { error: "product_not_found", id });
  res.json({ product: rows[0] });
});

// Turn the request body into a clean list of { productId, quantity }, merging duplicates.
function parseItems(body) {
  const items = body?.items;
  if (!Array.isArray(items) || items.length === 0 || items.length > 20) {
    throw new HttpError(400, { error: "items_required", message: "Send 1 to 20 items." });
  }
  const quantities = new Map();
  for (const item of items) {
    const { productId, quantity } = item ?? {};
    if (typeof productId !== "string" || !UUID.test(productId)) {
      throw new HttpError(400, { error: "unknown_product", productId: productId ?? null });
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      throw new HttpError(400, { error: "invalid_quantity", productId, quantity: quantity ?? null });
    }
    quantities.set(productId, (quantities.get(productId) ?? 0) + quantity);
  }
  return [...quantities].map(([productId, quantity]) => ({ productId, quantity }));
}

// Place an order. The client sends product ids and quantities only. Prices and the total come
// from the database, and every write happens in one transaction: the order, its line items,
// and the stock decrement either all commit or all roll back.
app.post("/orders", async (req, res) => {
  const items = parseItems(req.body);

  const order = await withTransaction(async (db) => {
    // 1. Read the current price of every product in the order.
    const ids = items.map((i) => i.productId);
    const placeholders = ids.map((_, n) => `$${n + 1}`).join(", ");
    const { rows: found } = await db.query(
      `SELECT id, name, price_cents, currency FROM products WHERE id IN (${placeholders})`,
      ids,
    );
    const byId = new Map(found.map((p) => [p.id, p]));
    const missing = ids.find((id) => !byId.has(id));
    if (missing) throw new HttpError(400, { error: "unknown_product", productId: missing });

    // 2. Price the line items on the server.
    const lines = items.map(({ productId, quantity }) => {
      const p = byId.get(productId);
      return {
        productId,
        name: p.name,
        quantity,
        unitPriceCents: p.price_cents,
        lineTotalCents: p.price_cents * quantity,
      };
    });
    const totalCents = lines.reduce((sum, l) => sum + l.lineTotalCents, 0);

    // 3. Insert the parent row first, so the order_items foreign key has something to point to.
    const {
      rows: [created],
    } = await db.query(
      `INSERT INTO orders (currency, total_cents) VALUES ($1, $2)
       RETURNING id, currency, total_cents AS "totalCents", created_at AS "createdAt"`,
      ["USD", totalCents],
    );

    // 4. Reserve stock and write each line item.
    for (const line of lines) {
      const taken = await db.query(
        "UPDATE products SET stock = stock - $2 WHERE id = $1 AND stock >= $2",
        [line.productId, line.quantity],
      );
      if (taken.rowCount === 0) {
        // Throwing here rolls back the order row and any items already inserted.
        throw new HttpError(409, { error: "insufficient_stock", productId: line.productId });
      }
      await db.query(
        `INSERT INTO order_items (order_id, product_id, quantity, unit_price_cents, line_total_cents)
         VALUES ($1, $2, $3, $4, $5)`,
        [created.id, line.productId, line.quantity, line.unitPriceCents, line.lineTotalCents],
      );
    }
    return { ...created, items: lines };
  });

  res.status(201).json({ order });
});

app.get("/orders/:id", async (req, res) => {
  const { id } = req.params;
  if (!UUID.test(id)) throw new HttpError(404, { error: "order_not_found", id });
  const { rows: orders } = await pool.query(
    `SELECT id, currency, total_cents AS "totalCents", created_at AS "createdAt"
     FROM orders WHERE id = $1`,
    [id],
  );
  if (orders.length === 0) throw new HttpError(404, { error: "order_not_found", id });
  const { rows: items } = await pool.query(
    `SELECT oi.product_id AS "productId", p.name, oi.quantity,
            oi.unit_price_cents AS "unitPriceCents", oi.line_total_cents AS "lineTotalCents"
     FROM order_items oi JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = $1 ORDER BY p.name`,
    [id],
  );
  res.json({ order: { ...orders[0], items } });
});

app.use((_req, res) => {
  res.set("Cache-Control", "no-store");
  res.status(404).json({ error: "not_found" });
});

// Express 5 passes errors thrown in async handlers to this middleware.
app.use((err, _req, res, _next) => {
  res.set("Cache-Control", "no-store");
  if (err instanceof HttpError) return res.status(err.status).json(err.body);
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "invalid_json" });
  // Other client errors keep their status, such as 413 for a body over the size limit and 400
  // for a malformed URL. Only server faults become 500.
  if (err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: err.type ?? "bad_request" });
  }
  console.error(err);
  res.status(500).json({ error: "internal_error" });
});

export default app;