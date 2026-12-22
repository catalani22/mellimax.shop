import { useEffect } from "react";
import { STORE } from "./store";

export function useDocumentMeta(title, description, extra) {
  const image = extra?.image;
  const type = extra?.type;
  const url = extra?.url;
  const robots = extra?.robots;

  useEffect(() => {
    document.head.querySelectorAll("[data-ssr]").forEach((el) => el.remove());
    document.head.querySelectorAll("meta[data-ssr-default]").forEach((el) => {
      el.setAttribute("content", el.getAttribute("data-ssr-default"));
      el.removeAttribute("data-ssr-default");
    });
    const meta = document.querySelector('meta[name="description"]');
    const previous = meta?.getAttribute("content") ?? null;
    document.title = title ? `${title} | ${STORE.name}` : STORE.name;
    if (description) {
      if (meta) meta.setAttribute("content", description);
      else {
        const created = document.createElement("meta");
        created.name = "description";
        created.content = description;
        document.head.appendChild(created);
      }
    }

    const tags = [];
    const setTag = (attr, key, content) => {
      let el = document.head.querySelector(`meta[${attr}="${key}"]`);
      const before = el ? el.getAttribute("content") : null;
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute("content", content);
      tags.push({ el, before });
    };
    setTag("property", "og:title", document.title);
    setTag("property", "og:site_name", STORE.name);
    if (description) setTag("property", "og:description", description);
    if (type) setTag("property", "og:type", type);
    if (url) setTag("property", "og:url", url);
    if (robots) setTag("name", "robots", robots);
    if (image) {
      setTag("property", "og:image", image);
      setTag("name", "twitter:card", "summary_large_image");
      setTag("name", "twitter:image", image);
    }
    let canonical = null;
    if (url) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      canonical.href = url;
      document.head.appendChild(canonical);
    }

    return () => {
      document.title = STORE.name;
      if (meta && previous != null) meta.setAttribute("content", previous);
      for (const { el, before } of tags) {
        if (before == null) el.remove();
        else el.setAttribute("content", before);
      }
      canonical?.remove();
    };
  }, [title, description, image, type, url, robots]);
}
