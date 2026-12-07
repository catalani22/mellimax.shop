UPDATE products
SET pix_price_brl = ROUND((ROUND(price_brl * 100) - ROUND(ROUND(price_brl * 100) * 5 / 100.0)) / 100.0, 2)
WHERE pix_price_brl <> ROUND((ROUND(price_brl * 100) - ROUND(ROUND(price_brl * 100) * 5 / 100.0)) / 100.0, 2);
