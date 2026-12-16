ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN payment_provider_id TEXT;
ALTER TABLE orders ADD COLUMN payment_txid TEXT;
ALTER TABLE orders ADD COLUMN payment_url TEXT;
ALTER TABLE orders ADD COLUMN payment_payload TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN discount_brl REAL NOT NULL DEFAULT 0;
UPDATE orders SET status = 'awaiting_payment' WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_orders_awaiting_method ON orders(status, payment_method, created_at);
