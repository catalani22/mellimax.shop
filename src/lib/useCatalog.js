import { useEffect, useReducer, useState } from "react";

let resolved = null;
let pending = null;

export const normalizeText = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

function loadCatalog() {
  if (resolved) return Promise.resolve(resolved);
  if (!pending) {
    pending = Promise.all([fetch("/data/catalog.json"), fetch("/data/categories.json")])
      .then(async ([a, b]) => {
        if (!a.ok || !b.ok) throw new Error("Falha ao carregar o catálogo.");
        const [products, categories] = await Promise.all([a.json(), b.json()]);
        resolved = { products: products.map((p) => ({ ...p, search: normalizeText(p.title) })), categories };
        return resolved;
      })
      .catch((err) => {
        pending = null;
        throw err;
      });
  }
  return pending;
}

export function useCatalog() {
  const [attempt, retry] = useReducer((n) => n + 1, 0);
  const [state, setState] = useState(() => (resolved ? { status: "ready", ...resolved } : { status: "loading" }));

  useEffect(() => {
    let alive = true;
    loadCatalog().then(
      (data) => alive && setState({ status: "ready", ...data }),
      (err) => alive && setState({ status: "error", message: err.message }),
    );
    return () => {
      alive = false;
    };
  }, [attempt]);

  return { ...state, retry };
}
