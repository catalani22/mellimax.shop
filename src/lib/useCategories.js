import { useEffect, useReducer, useState } from "react";
import { buildDepartments } from "./departments";

let resolved = null;
let pending = null;

export function loadCategories() {
  if (resolved) return Promise.resolve(resolved);
  if (!pending) {
    pending = fetch("/data/categories.json")
      .then(async (res) => {
        if (!res.ok) throw new Error("Falha ao carregar as categorias.");
        const categories = await res.json();
        const departments = buildDepartments(categories);
        resolved = { categories, departments, total: departments.reduce((n, d) => n + d.count, 0) };
        return resolved;
      })
      .catch((err) => {
        pending = null;
        throw err;
      });
  }
  return pending;
}

export function useCategories() {
  const [attempt, retry] = useReducer((n) => n + 1, 0);
  const [state, setState] = useState(() => (resolved ? { status: "ready", ...resolved } : { status: "loading" }));

  useEffect(() => {
    let alive = true;
    loadCategories().then(
      (data) => alive && setState({ status: "ready", ...data }),
      (err) => alive && setState({ status: "error", message: err.message }),
    );
    return () => {
      alive = false;
    };
  }, [attempt]);

  return { ...state, retry };
}
