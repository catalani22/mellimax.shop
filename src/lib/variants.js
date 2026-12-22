export const MAX_VARIANT_LABEL = 80;

export const variantAttributes = (variants) =>
  Object.entries(variants?.attributes ?? {})
    .filter(([, values]) => Array.isArray(values) && values.length > 0)
    .map(([name, values]) => [String(name), [...new Set(values.map((value) => String(value).trim()).filter(Boolean))]]);

export const variantGroups = (variants) => variantAttributes(variants).filter(([, values]) => values.length > 1).length;

export const hasVariants = (variants) => variantGroups(variants) > 0;

export const PICKER_HEADER = 20;
export const PICKER_GROUP = 70;

export const initialSelection = (variants) => Object.fromEntries(variantAttributes(variants).filter(([, values]) => values.length === 1).map(([name, values]) => [name, values[0]]));

export const selectionComplete = (variants, selection) => variantAttributes(variants).every(([name]) => Boolean(selection?.[name]));

export function availableValues(variants, selection = {}) {
  const options = Array.isArray(variants?.options) ? variants.options : [];
  return Object.fromEntries(
    variantAttributes(variants).map(([name, values]) => {
      const compatible = options.filter((option) => Object.entries(selection).every(([key, value]) => key === name || !value || option.options?.[key] === value));
      return [name, values.map((value) => ({ value, available: !options.length || compatible.some((option) => option.options?.[name] === value) }))];
    }),
  );
}

export function resolveVariant(variants, selection = {}) {
  const attributes = variantAttributes(variants);
  if (!attributes.length || !selectionComplete(variants, selection)) return null;
  const match = (variants?.options ?? []).find((option) => attributes.every(([name]) => option.options?.[name] === selection[name]));
  return {
    label: attributes.map(([name]) => `${name}: ${selection[name]}`).join("; ").slice(0, MAX_VARIANT_LABEL),
    sku: String(match?.sku ?? "").slice(0, 40),
    image: String(match?.image ?? ""),
    stock: Number(match?.stock) || 0,
  };
}

export const noteVariant = (note) => {
  const text = String(note ?? "").replace(/\s+/g, " ").trim();
  return text ? { label: `Obs.: ${text}`.slice(0, MAX_VARIANT_LABEL), sku: "" } : null;
};
