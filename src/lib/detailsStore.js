import { shardPath } from "./shards.js";

const detailsBySlug = new Map();
const shards = new Map();

export function loadDetails(slug, fetcher = fetch) {
  const cached = detailsBySlug.get(slug);
  if (cached) return Promise.resolve(cached);
  const file = shardPath(slug);
  let request = shards.get(file);
  if (!request) {
    request = fetcher(file)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((entries) => {
        for (const [key, value] of Object.entries(entries)) if (value && typeof value === "object") detailsBySlug.set(key, value);
        return entries;
      })
      .catch((error) => {
        shards.delete(file);
        throw error;
      });
    shards.set(file, request);
  }
  return request.then(() => detailsBySlug.get(slug) ?? null);
}

export const hasDetails = (slug) => detailsBySlug.has(slug);

export const snapshotDetails = (slug) => (detailsBySlug.has(slug) ? { slug, status: "ready", details: detailsBySlug.get(slug) } : { slug, status: "loading" });
