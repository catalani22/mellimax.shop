ALTER TABLE orders ADD COLUMN attribution_source TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_orders_attribution ON orders(attribution_source, status);
