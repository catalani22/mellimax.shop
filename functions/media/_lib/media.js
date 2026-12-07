const TYPES = {
  mp4: "video/mp4",
  webm: "video/webm",
  webp: "image/webp",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  avif: "image/avif",
  gif: "image/gif",
};

const DIR = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const FILE = /^([a-z0-9][a-z0-9_-]{0,80})\.(mp4|webm|webp|jpe?g|png|avif|gif)$/;

export function mediaKey(segments) {
  const parts = Array.isArray(segments) ? segments : typeof segments === "string" ? segments.split("/") : [];
  if (!FILE.test(parts.at(-1) ?? "") || parts.length > 8 || parts.slice(0, -1).some((part) => !DIR.test(part))) return "";
  return parts.join("/");
}

export const contentTypeFor = (key) => TYPES[key.slice(key.lastIndexOf(".") + 1)] ?? "application/octet-stream";

export function parseRange(header, size) {
  if (header == null) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return null;
  const last = size - 1;
  let start;
  let end;
  if (!match[1]) {
    if (Number(match[2]) === 0) return { unsatisfiable: true };
    start = Math.max(0, size - Number(match[2]));
    end = last;
  } else {
    start = Number(match[1]);
    end = match[2] ? Math.min(Number(match[2]), last) : last;
    if (start > Number(match[2] || start)) return null;
  }
  if (start > last) return { unsatisfiable: true };
  return { start, end };
}
