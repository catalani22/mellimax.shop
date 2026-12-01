import { useEffect, useState } from "react";

const cache = new Map();

export function useProductDetails(id) {
  const [state, setState] = useState(() => (cache.has(id) ? { status: "ready", details: cache.get(id) } : { status: "loading" }));

  useEffect(() => {
    if (id == null || cache.has(id)) return;
    let alive = true;
    fetch(`/data/produtos/${id}.json`)
      .then((res) => {
        if (!res.ok) throw new Error("Falha ao carregar a descrição.");
        return res.json();
      })
      .then(
        (details) => {
          cache.set(id, details);
          if (alive) setState({ status: "ready", details });
        },
        () => alive && setState({ status: "error" }),
      );
    return () => {
      alive = false;
    };
  }, [id]);

  return state;
}
