export const SHARD_COUNT = 64;
export const SHARD_DIR = "/data/details";

export function shardOf(slug) {
  let hash = 0x811c9dc5;
  for (const char of String(slug)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) % SHARD_COUNT;
}

export const shardFile = (index) => `shard-${String(index).padStart(2, "0")}.json`;
export const shardPath = (slug) => `${SHARD_DIR}/${shardFile(shardOf(slug))}`;
