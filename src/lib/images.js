const ALIEXPRESS_CDN = /aliexpress-media\.com\//;
const RESIZED = /_\d+x\d+\./;

export const productImage = (url, size = 640) =>
  typeof url === "string" && ALIEXPRESS_CDN.test(url) && !RESIZED.test(url) ? `${url}_${size}x${size}.jpg_.webp` : url;
