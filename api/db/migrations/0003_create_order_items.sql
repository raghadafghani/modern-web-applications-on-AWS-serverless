-- Order line items: one row per product within an order.
-- One DDL statement per file: Aurora DSQL runs each DDL statement in its own transaction,
-- and db/migrate.js applies one file at a time.
-- Random uuid keys (gen_random_uuid) spread writes across partitions. Avoid SERIAL keys.
CREATE TABLE IF NOT EXISTS order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id),
  product_id uuid NOT NULL REFERENCES products(id),
  quantity integer NOT NULL,
  unit_price_cents integer NOT NULL,
  line_total_cents integer NOT NULL
);
