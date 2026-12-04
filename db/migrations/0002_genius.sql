ALTER TABLE users ADD COLUMN referred_by_user_id INTEGER REFERENCES users(id);
ALTER TABLE users ADD COLUMN referral_clicks INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_users_referred_by ON users(referred_by_user_id);

ALTER TABLE orders ADD COLUMN coupon_code TEXT NOT NULL DEFAULT '';

ALTER TABLE coupons_genius ADD COLUMN used_at TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_coupons_one_active ON coupons_genius(user_id) WHERE active = 1;

ALTER TABLE shares ADD COLUMN networks TEXT NOT NULL DEFAULT '';
ALTER TABLE shares ADD COLUMN validated INTEGER NOT NULL DEFAULT 0;
ALTER TABLE shares ADD COLUMN last_shared_at TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS referral_clicks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  click_key TEXT NOT NULL,
  ip_key TEXT NOT NULL DEFAULT '',
  owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_referral_clicks_key ON referral_clicks(click_key, created_at);
CREATE INDEX IF NOT EXISTS idx_referral_clicks_ip ON referral_clicks(ip_key, created_at);
CREATE INDEX IF NOT EXISTS idx_referral_clicks_created ON referral_clicks(created_at);
