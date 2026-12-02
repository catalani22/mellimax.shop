import { useEffect, useReducer, useState } from "react";

let resolved = null;
let pending = null;

function loadPosts() {
  if (resolved) return Promise.resolve(resolved);
  if (!pending) {
    pending = fetch("/data/posts.json")
      .then(async (res) => {
        if (!res.ok) throw new Error("Falha ao carregar o blog.");
        const posts = await res.json();
        resolved = [...posts].sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
        return resolved;
      })
      .catch((err) => {
        pending = null;
        throw err;
      });
  }
  return pending;
}

export function usePosts() {
  const [attempt, retry] = useReducer((n) => n + 1, 0);
  const [state, setState] = useState(() => (resolved ? { status: "ready", posts: resolved } : { status: "loading" }));

  useEffect(() => {
    let alive = true;
    loadPosts().then(
      (posts) => alive && setState({ status: "ready", posts }),
      (err) => alive && setState({ status: "error", message: err.message }),
    );
    return () => {
      alive = false;
    };
  }, [attempt]);

  return { ...state, retry };
}
