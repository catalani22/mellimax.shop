import { deliveryRange, originOf } from "./origin.js";

export const CART_KEY = "mm_cart";
export const MAX_QTY = 10;
export const MAX_ITEMS = 20;

const validItem = (item) =>
  item &&
  Number.isInteger(item.id) &&
  item.id > 0 &&
  typeof item.slug === "string" &&
  typeof item.title === "string" &&
  Number.isFinite(item.price) &&
  item.price > 0 &&
  Number.isInteger(item.qty) &&
  item.qty > 0;

export function readCart(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage.getItem(CART_KEY));
    return Array.isArray(list) ? list.filter(validItem).map((item) => ({ ...item, qty: Math.min(item.qty, MAX_QTY) })).slice(0, MAX_ITEMS) : [];
  } catch {
    return [];
  }
}

export function writeCart(items, storage = globalThis.localStorage) {
  try {
    if (items.length) storage.setItem(CART_KEY, JSON.stringify(items));
    else storage.removeItem(CART_KEY);
  } catch {}
}

export const cartLineKey = (item) => (item.variant ? `${item.id}:${item.variant.sku || item.variant.label}` : String(item.id));

const variantPriceOf = (variant) => (Number.isFinite(Number(variant?.price)) && Number(variant.price) > 0 ? Math.round(Number(variant.price) * 100) / 100 : 0);

const cleanVariant = (variant) =>
  variant && typeof variant.label === "string" && variant.label.trim()
    ? { label: variant.label.replace(/\s+/g, " ").trim().slice(0, 80), sku: String(variant.sku ?? "").trim().slice(0, 40), ...(variantPriceOf(variant) && { price: variantPriceOf(variant) }) }
    : null;

export const toCartItem = (product, qty = 1, variant = null) => ({
  id: product.id,
  slug: product.slug,
  title: product.title,
  price: variantPriceOf(variant) || product.price_brl,
  image: product.images?.[0] ?? "",
  origin: product.origin_badge,
  ...(product.delivery_days && { deliveryDays: product.delivery_days }),
  qty: Math.min(Math.max(qty, 1), MAX_QTY),
  ...((cleanVariant(variant)) && { variant: cleanVariant(variant) }),
});

export function withCatalog(item, product) {
  if (!product) return item;
  return {
    ...item,
    slug: product.slug ?? item.slug,
    title: product.title ?? item.title,
    price: variantPriceOf(item.variant) || (Number.isFinite(product.price_brl) ? product.price_brl : item.price),
    image: product.images?.[0] ?? item.image,
    origin: product.origin_badge ?? item.origin,
    ...((product.delivery_days ?? item.deliveryDays) && { deliveryDays: product.delivery_days ?? item.deliveryDays }),
  };
}

export function addToCart(items, product, qty = 1, variant = null) {
  const key = variant && variant.label ? `${product.id}:${String(variant.sku ?? "") || variant.label}` : String(product.id);
  const current = items.find((item) => cartLineKey(item) === key);
  if (current) {
    const merged = { ...withCatalog(current, product), qty: Math.min(current.qty + qty, MAX_QTY) };
    return items.map((item) => (cartLineKey(item) === key ? merged : item));
  }
  if (items.length >= MAX_ITEMS) return items;
  return [...items, withCatalog(toCartItem(product, qty, variant), product)];
}

export function setCartQty(items, id, qty) {
  const next = Math.min(Math.max(Math.trunc(Number(qty)) || 0, 0), MAX_QTY);
  return next === 0 ? items.filter((item) => cartLineKey(item) !== String(id)) : items.map((item) => (cartLineKey(item) === String(id) ? { ...item, qty: next } : item));
}

export const removeFromCart = (items, id) => items.filter((item) => cartLineKey(item) !== String(id));

export const cartCount = (items) => items.reduce((total, item) => total + item.qty, 0);
export const cartSubtotal = (items) => items.reduce((total, item) => total + Math.round(item.price * 100) * item.qty, 0) / 100;

export function updateCartPrices(items, lines = []) {
  const key = (line) => (line?.variantLabel || line?.variantSku ? `${line.productId}:${String(line.variantSku ?? "") || line.variantLabel}` : String(line?.productId));
  const prices = new Map(
    (Array.isArray(lines) ? lines : []).map((line) => [key(line), Number(line?.unitPrice)]).filter(([, price]) => Number.isFinite(price) && price > 0),
  );
  return items.map((item) => {
    const price = prices.get(cartLineKey(item)) ?? (item.variant?.label ? undefined : prices.get(String(item.id)));
    return price ? { ...item, price, ...(item.variant?.price ? { variant: { ...item.variant, price } } : {}) } : item;
  });
}

export function deliveryWindow(items) {
  const ranges = items.map((item) => deliveryRange(item.deliveryDays) ?? originOf(item.origin).daysRange);
  if (!ranges.length) return null;
  return [Math.min(...ranges.map(([min]) => min)), Math.max(...ranges.map(([, max]) => max))];
}
