ALTER TABLE products ADD COLUMN unit_cost_brl REAL NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN shipping_cost_brl REAL NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN import_tax_brl REAL NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN total_landed_cost_brl REAL NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN orders_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN product_rating REAL NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN supplier_rating REAL NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN free_shipping_verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN variant_sku TEXT NOT NULL DEFAULT '';

UPDATE products
SET unit_cost_brl = cost_brl,
    total_landed_cost_brl = cost_brl
WHERE total_landed_cost_brl = 0;
