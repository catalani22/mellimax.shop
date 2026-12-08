import { useEffect, useState } from "react";
import { hasDetails, loadDetails, snapshotDetails } from "./detailsStore";

export function useProductDetails(slug) {
  const [state, setState] = useState(() => snapshotDetails(slug));

  useEffect(() => {
    if (!slug || hasDetails(slug)) return;
    let alive = true;
    loadDetails(slug).then(
      (details) => alive && setState(details ? { slug, status: "ready", details } : { slug, status: "error" }),
      () => alive && setState({ slug, status: "error" }),
    );
    return () => {
      alive = false;
    };
  }, [slug]);

  return slug && state.slug === slug ? state : snapshotDetails(slug);
}
