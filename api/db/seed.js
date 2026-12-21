// Upsert the ShopLite catalog (db/products.js). Safe to run again: it resets name, price,
// and stock for the six seed products and leaves orders alone.
//
// Usage: npm run seed

import { pool } from "./pool.js";
import { products } from "./products.js";

export async function seed({ log = console.log } = {}) {
  for (const p of products) {
    await pool.query(
      `INSERT INTO products (id, slug, name, description, price_cents, currency, image_url, stock)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET
         slug = EXCLUDED.slug, name = EXCLUDED.name, description = EXCLUDED.description,
         price_cents = EXCLUDED.price_cents, currency = EXCLUDED.currency,
         image_url = EXCLUDED.image_url, stock = EXCLUDED.stock`,
      [p.id, p.slug, p.name, p.description, p.priceCents, p.currency, p.imageUrl, p.stock],
    );
  }
  log(`seeded ${products.length} products`);
}

if (import.meta.main) {
  try {
    await seed();
  } finally {
    await pool.end();
  }
}
