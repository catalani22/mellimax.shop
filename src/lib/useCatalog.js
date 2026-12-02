import { useEffect, useReducer, useState } from "react";
import { loadCategories } from "./useCategories";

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
    pending = Promise.all([fetch("/data/catalog.json"), loadCategories()])
      .then(async ([a, data]) => {
        if (!a.ok) throw new Error("Falha ao carregar o catálogo.");
        const products = await a.json();
        resolved = { products: products.map((p) => ({ ...p, search: normalizeText(p.title) })), categories: data.categories };
        return resolved;
      })
      .catch((err) => {
        pending = null;
        throw err;
      });
  }
  return pending;
}

export function useCatalog({ enabled = true } = {}) {
  const [attempt, retry] = useReducer((n) => n + 1, 0);
  const [state, setState] = useState(() => (resolved ? { status: "ready", ...resolved } : { status: enabled ? "loading" : "idle" }));

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    if (!resolved) setState({ status: "loading" });
    loadCatalog().then(
      (data) => alive && setState({ status: "ready", ...data }),
      (err) => alive && setState({ status: "error", message: err.message }),
    );
    return () => {
      alive = false;
    };
  }, [attempt, enabled]);

  return { ...state, retry };
}
