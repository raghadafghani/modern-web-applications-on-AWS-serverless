-- Products catalog.
-- One DDL statement per file: Aurora DSQL runs each DDL statement in its own transaction,
-- and db/migrate.js applies one file at a time.
-- Random uuid keys (gen_random_uuid) spread writes across partitions. Avoid SERIAL keys.
CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL,
  price_cents integer NOT NULL,
  currency text NOT NULL DEFAULT 'USD',
  image_url text,
  stock integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
