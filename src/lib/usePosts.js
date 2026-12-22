import { useEffect, useReducer, useState } from "react";

let resolved = null;
let pending = null;

function loadPosts() {
  if (resolved) return Promise.resolve(resolved);
  if (!pending) {
    pending = (async () => {
      const paths = ["/api/blog/posts", "/data/posts.json"];
      let posts = null;
      for (const path of paths) {
        try {
          const res = await fetch(path);
          if (!res.ok) continue;
          const data = await res.json();
          if (Array.isArray(data) && data.length) {
            posts = data;
            break;
          }
        } catch {}
      }
      if (!posts) throw new Error("Falha ao carregar o blog.");
      resolved = [...posts].sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
      return resolved;
    })()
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
