ALTER TABLE users ADD COLUMN genius_since TEXT;
ALTER TABLE users ADD COLUMN genius_granted_at TEXT;
ALTER TABLE orders ADD COLUMN paid_at TEXT;

UPDATE coupons_genius
SET max_uses = 999,
    expires_at = COALESCE((SELECT genius_expires_at FROM users WHERE users.id = coupons_genius.user_id), datetime('now', '+12 months'))
WHERE active = 1;

CREATE TABLE IF NOT EXISTS share_flows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  network TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  ip_key TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'validated', 'duplicate', 'expired')),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_share_flows_user ON share_flows(user_id, started_at);
CREATE INDEX IF NOT EXISTS idx_share_flows_user_status ON share_flows(user_id, status, completed_at);

CREATE TABLE IF NOT EXISTS coupon_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  coupon_code TEXT NOT NULL DEFAULT '',
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_coupon_events_user ON coupon_events(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_coupon_events_coupon ON coupon_events(coupon_code, created_at);
