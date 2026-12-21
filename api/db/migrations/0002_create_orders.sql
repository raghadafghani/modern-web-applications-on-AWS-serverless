-- Orders header: one row per placed order.
-- One DDL statement per file: Aurora DSQL runs each DDL statement in its own transaction,
-- and db/migrate.js applies one file at a time.
-- Random uuid keys (gen_random_uuid) spread writes across partitions. Avoid SERIAL keys.
CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  currency text NOT NULL DEFAULT 'USD',
  total_cents integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
