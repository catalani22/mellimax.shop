import { useEffect } from "react";

const DEFAULT_TITLE = "MeLLi Max Shop";

export function useDocumentMeta(title, description) {
  useEffect(() => {
    const meta = document.querySelector('meta[name="description"]');
    const previous = meta?.getAttribute("content") ?? null;
    document.title = title ? `${title} | ${DEFAULT_TITLE}` : DEFAULT_TITLE;
    if (description) {
      if (meta) meta.setAttribute("content", description);
      else {
        const created = document.createElement("meta");
        created.name = "description";
        created.content = description;
        document.head.appendChild(created);
      }
    }
    return () => {
      document.title = DEFAULT_TITLE;
      if (meta && previous != null) meta.setAttribute("content", previous);
    };
  }, [title, description]);
}
