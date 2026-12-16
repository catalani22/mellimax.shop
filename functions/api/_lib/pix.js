const MERCHANT_NAME = "MELLI MAX SHOP";
const MERCHANT_CITY = "CAMPOS";
const ASCII = /[^\x20-\x7e]/g;

export const PIX_TXID_PATTERN = /^[a-zA-Z0-9]{1,25}$/;
export const pixTxid = (orderId) => `MMLX${String(orderId).padStart(8, "0")}`;

export function emv(id, value) {
  const text = String(value);
  if (text.length > 99) throw new Error(`Campo EMV ${id} com ${text.length} caracteres.`);
  return `${id}${String(text.length).padStart(2, "0")}${text}`;
}

export function crc16(input) {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(input)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

const plain = (text, max) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(ASCII, "")
    .replace(/[^A-Z0-9 ]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, max)
    .trim();

export function parseEmv(payload) {
  const fields = {};
  let index = 0;
  for (; index + 4 <= payload.length; ) {
    const id = payload.slice(index, index + 2);
    const length = Number(payload.slice(index + 2, index + 4));
    if (!/^\d{2}$/.test(id) || !Number.isInteger(length) || index + 4 + length > payload.length) throw new Error("Payload EMV truncado ou malformado.");
    fields[id] = payload.slice(index + 4, index + 4 + length);
    index += 4 + length;
  }
  if (!payload.length || index !== payload.length) throw new Error("Payload EMV truncado ou malformado.");
  return fields;
}

export const emvCrcValid = (payload) => /^[0-9A-F]{4}$/.test(payload.slice(-4)) && crc16(payload.slice(0, -4)) === payload.slice(-4);

export function buildPixBrCode({ key, amount, txid, merchantName = MERCHANT_NAME, merchantCity = MERCHANT_CITY }) {
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) throw new Error("Valor do Pix inválido.");
  if (typeof key !== "string" || !key.trim()) throw new Error("Chave Pix ausente.");
  if (!PIX_TXID_PATTERN.test(txid)) throw new Error("txid inválido.");
  const payload = [
    emv("00", "01"),
    emv("26", emv("00", "br.gov.bcb.pix") + emv("01", key.trim())),
    emv("52", "0000"),
    emv("53", "986"),
    emv("54", value.toFixed(2)),
    emv("58", "BR"),
    emv("59", plain(merchantName, 25)),
    emv("60", plain(merchantCity, 15)),
    emv("62", emv("05", txid)),
    "6304",
  ].join("");
  return `${payload}${crc16(payload)}`;
}
