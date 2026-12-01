import { useState } from "react";
import { productImage } from "../lib/images";

export default function ProductImage({ image, alt, size = 640, loading = "lazy", className = "", ...rest }) {
  const [src, setSrc] = useState(() => productImage(image, size));
  const [failed, setFailed] = useState(false);

  if (failed) return <div className={className} aria-hidden="true" />;

  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => (src !== image ? setSrc(image) : setFailed(true))}
      className={className}
      {...rest}
    />
  );
}
