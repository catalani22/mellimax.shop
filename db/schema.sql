CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku TEXT NOT NULL UNIQUE,
  aliexpress_item_id TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  origin_badge TEXT NOT NULL DEFAULT 'CN' CHECK (origin_badge IN ('BR', 'CN')),
  delivery_days TEXT NOT NULL DEFAULT '',
  supplier_name TEXT NOT NULL DEFAULT '',
  supplier_url TEXT NOT NULL DEFAULT '',
  cost_brl REAL NOT NULL CHECK (cost_brl > 0),
  price_brl REAL NOT NULL CHECK (price_brl >= 79.90),
  pix_price_brl REAL NOT NULL CHECK (pix_price_brl > 0 AND pix_price_brl <= price_brl),
  images_json TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  merchant_eligible INTEGER NOT NULL DEFAULT 1 CHECK (merchant_eligible IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  unit_cost_brl REAL NOT NULL DEFAULT 0,
  shipping_cost_brl REAL NOT NULL DEFAULT 0,
  import_tax_brl REAL NOT NULL DEFAULT 0,
  total_landed_cost_brl REAL NOT NULL DEFAULT 0,
  orders_count INTEGER NOT NULL DEFAULT 0,
  product_rating REAL NOT NULL DEFAULT 0,
  supplier_rating REAL NOT NULL DEFAULT 0,
  free_shipping_verified INTEGER NOT NULL DEFAULT 0,
  variant_sku TEXT NOT NULL DEFAULT '',
  brand TEXT NOT NULL DEFAULT '',
  mpn TEXT NOT NULL DEFAULT '',
  gtin TEXT NOT NULL DEFAULT '',
  identifier_exists INTEGER NOT NULL DEFAULT 0,
  ships_from_country TEXT NOT NULL DEFAULT 'BR',
  shipping_label TEXT NOT NULL DEFAULT 'Nacional',
  google_product_category TEXT NOT NULL DEFAULT '0',
  variants_json TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_products_active_category ON products(active, category);
CREATE INDEX IF NOT EXISTS idx_products_active_merchant ON products(active, merchant_eligible);
CREATE INDEX IF NOT EXISTS idx_products_active_origin ON products(active, origin_badge);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_supplier ON products(supplier_name);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL DEFAULT '',
  cpf TEXT UNIQUE,
  password_hash TEXT NOT NULL DEFAULT '',
  google_id TEXT UNIQUE,
  genius_level INTEGER NOT NULL DEFAULT 0 CHECK (genius_level BETWEEN 0 AND 3),
  genius_expires_at TEXT,
  genius_since TEXT,
  genius_granted_at TEXT,
  referral_code TEXT NOT NULL UNIQUE,
  referred_by_user_id INTEGER REFERENCES users(id),
  referral_clicks INTEGER NOT NULL DEFAULT 0,
  phone TEXT NOT NULL DEFAULT '',
  birth_date TEXT NOT NULL DEFAULT '',
  address_json TEXT NOT NULL DEFAULT '{}',
  token_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_users_cpf ON users(cpf);
CREATE INDEX IF NOT EXISTS idx_users_genius ON users(genius_level, genius_expires_at);
CREATE INDEX IF NOT EXISTS idx_users_referred_by ON users(referred_by_user_id);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id),
  cpf TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  payment_method TEXT NOT NULL DEFAULT '',
  payment_id TEXT,
  subtotal_brl REAL NOT NULL DEFAULT 0,
  discount_genius_brl REAL NOT NULL DEFAULT 0,
  coupon_code TEXT NOT NULL DEFAULT '',
  attribution_source TEXT NOT NULL DEFAULT '',
  paid_at TEXT,
  discount_pix_brl REAL NOT NULL DEFAULT 0,
  total_brl REAL NOT NULL DEFAULT 0,
  shipping_address_json TEXT NOT NULL DEFAULT '{}',
  tracking_code TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  carrier TEXT NOT NULL DEFAULT '',
  shipped_at TEXT,
  payment_status TEXT NOT NULL DEFAULT '',
  payment_provider_id TEXT,
  payment_txid TEXT,
  payment_url TEXT,
  payment_payload TEXT NOT NULL DEFAULT '',
  discount_brl REAL NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_cpf ON orders(cpf);
CREATE INDEX IF NOT EXISTS idx_orders_payment ON orders(payment_method, payment_id);
CREATE INDEX IF NOT EXISTS idx_orders_tracking ON orders(tracking_code);
CREATE INDEX IF NOT EXISTS idx_orders_awaiting_method ON orders(status, payment_method, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_attribution ON orders(attribution_source, status);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id),
  sku TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  qty INTEGER NOT NULL DEFAULT 1 CHECK (qty > 0),
  unit_price_brl REAL NOT NULL DEFAULT 0,
  supplier_url TEXT NOT NULL DEFAULT '',
  variant_label TEXT NOT NULL DEFAULT '',
  variant_sku TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product ON order_items(product_id);
CREATE INDEX IF NOT EXISTS idx_order_items_sku ON order_items(sku);

CREATE TABLE IF NOT EXISTS coupons_genius (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cpf TEXT NOT NULL DEFAULT '',
  discount_pct INTEGER NOT NULL DEFAULT 10 CHECK (discount_pct IN (10, 15, 20)),
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  max_uses INTEGER NOT NULL DEFAULT 1 CHECK (max_uses >= 1),
  expires_at TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  used_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_coupons_user ON coupons_genius(user_id, active);
CREATE INDEX IF NOT EXISTS idx_coupons_cpf ON coupons_genius(cpf);
CREATE INDEX IF NOT EXISTS idx_coupons_active_expires ON coupons_genius(active, expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_coupons_one_active ON coupons_genius(user_id) WHERE active = 1;

CREATE TABLE IF NOT EXISTS shares (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  networks TEXT NOT NULL DEFAULT '',
  validated INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  conversions INTEGER NOT NULL DEFAULT 0,
  last_shared_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_shares_product ON shares(product_id);
CREATE INDEX IF NOT EXISTS idx_shares_user ON shares(user_id, created_at);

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

CREATE TABLE IF NOT EXISTS banners (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL DEFAULT '',
  media_type TEXT NOT NULL DEFAULT 'image' CHECK (media_type IN ('image', 'video')),
  media_url TEXT NOT NULL DEFAULT '',
  mobile_url TEXT NOT NULL DEFAULT '',
  link_url TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_banners_active_sort ON banners(active, sort_order);

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER REFERENCES orders(id),
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  admin_reply TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_tickets_order ON tickets(order_id);
CREATE INDEX IF NOT EXISTS idx_tickets_user ON tickets(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status, created_at);

CREATE TABLE IF NOT EXISTS auth_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_auth_attempts_key ON auth_attempts(key, created_at);
CREATE INDEX IF NOT EXISTS idx_auth_attempts_created ON auth_attempts(created_at);

CREATE TABLE IF NOT EXISTS admin_sessions (
  jti TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires ON admin_sessions(expires_at);

CREATE TABLE IF NOT EXISTS password_resets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id, created_at);

-- Artigos publicados pelo botão de 1 clique do painel (functions/api/admin/blog.js).
CREATE TABLE IF NOT EXISTS blog_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  video TEXT NOT NULL DEFAULT '',
  products_json TEXT NOT NULL DEFAULT '[]',
  body_json TEXT NOT NULL DEFAULT '[]',
  highlights_json TEXT NOT NULL DEFAULT '[]',
  tags_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'archived')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_blog_posts_status_date ON blog_posts(status, date);

-- Avaliações de quem comprou (functions/api/_lib/reviews.js).
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  name TEXT NOT NULL DEFAULT '',
  comment TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(order_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id, status);
CREATE INDEX IF NOT EXISTS idx_reviews_order ON reviews(order_id);

CREATE TABLE IF NOT EXISTS review_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  nonce TEXT NOT NULL UNIQUE,
  sent_at TEXT,
  opened_at TEXT,
  used_at TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_review_requests_sent ON review_requests(sent_at, expires_at);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
