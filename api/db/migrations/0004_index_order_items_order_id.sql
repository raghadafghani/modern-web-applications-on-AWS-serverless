-- Index order_items by order_id to make per-order lookups fast.
-- ASYNC is required on Aurora DSQL: indexes are built in the background and the statement
-- returns immediately rather than blocking until the index is ready.
CREATE INDEX ASYNC IF NOT EXISTS order_items_order_id_idx ON order_items(order_id);
