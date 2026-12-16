import { useMemo } from "react";
import { encodeQr } from "../lib/qrcode";

export default function QrCode({ value, title = "QR Code", className = "" }) {
  const qr = useMemo(() => encodeQr(value), [value]);
  const path = useMemo(() => {
    let commands = "";
    qr.modules.forEach((row, y) => row.forEach((dark, x) => {
      if (dark) commands += `M${x} ${y}h1v1h-1z`;
    }));
    return commands;
  }, [qr]);
  return (
    <svg viewBox={`-3 -3 ${qr.size + 6} ${qr.size + 6}`} role="img" aria-label={title} shapeRendering="crispEdges" className={className} data-qr-version={qr.version} data-qr-size={qr.size}>
      <title>{title}</title>
      <rect x={-3} y={-3} width={qr.size + 6} height={qr.size + 6} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
