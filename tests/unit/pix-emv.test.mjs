import test from "node:test";
import assert from "node:assert/strict";
import { buildPixBrCode, crc16, emv, emvCrcValid, parseEmv, PIX_TXID_PATTERN, pixTxid } from "../../functions/api/_lib/pix.js";

const KEY = "chave-pix-de-teste@example.com";
const code = (overrides = {}) => buildPixBrCode({ key: KEY, amount: 117.9, txid: "MMLX00000042", ...overrides });
const crcBitByBit = (text) => {
  let crc = 0xffff;
  for (const byte of Buffer.from(text, "utf8")) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
};

test("pix: CRC16-CCITT (0x1021, init 0xFFFF) confere com o valor de referência e recalcula qualquer payload", () => {
  assert.equal(crc16("123456789"), "29B1");
  for (const text of ["", "000201", "abc", "MELLI MAX SHOP", "x".repeat(300)]) assert.equal(parseInt(crc16(text), 16), crcBitByBit(text));
  assert.match(crc16("MELLI MAX SHOP"), /^[0-9A-F]{4}$/);
  assert.equal(crcBitByBit("123456789"), 0x29b1);
});

test("pix: BR Code EMV oficial com os campos do Banco Central e o txid derivado do pedido", () => {
  const payload = code();
  const fields = parseEmv(payload);
  assert.equal(fields["00"], "01");
  assert.equal(fields["52"], "0000");
  assert.equal(fields["53"], "986");
  assert.equal(fields["54"], "117.90");
  assert.equal(fields["58"], "BR");
  assert.equal(fields["59"], "MELLI MAX SHOP");
  assert.equal(fields["60"], "CAMPOS");
  assert.deepEqual(parseEmv(fields["26"]), { "00": "br.gov.bcb.pix", "01": KEY });
  assert.deepEqual(parseEmv(fields["62"]), { "05": "MMLX00000042" });
  assert.equal(emvCrcValid(payload), true);
  assert.equal(payload.slice(-4), crc16(payload.slice(0, -4)));
  assert.equal(payload.startsWith("00020101021226"), false);
  assert.equal(payload.startsWith("000201"), true);
  assert.equal(/[^0-9A-Za-z.+@*\- ]/.test(payload), false);
  assert.equal(emvCrcValid(`${payload.slice(0, -4)}0000`), false);
  assert.equal(emvCrcValid(payload.slice(0, -1)), false);
  assert.equal(emvCrcValid(`${payload.slice(0, -4)}${(parseInt(payload.slice(-4), 16) ^ 1).toString(16).toUpperCase().padStart(4, "0")}`), false);
});

test("pix: valor com duas casas e ponto, chave com espaços aparados e nome sem acento", () => {
  assert.equal(parseEmv(code({ amount: 75.9 }))["54"], "75.90");
  assert.equal(parseEmv(code({ amount: 1234.5 }))["54"], "1234.50");
  assert.equal(parseEmv(code({ amount: 1192.9 }))["54"], "1192.90");
  assert.equal(parseEmv(code({ key: `  ${KEY}  ` }))["26"].includes(KEY), true);
  assert.equal(parseEmv(code({ merchantName: "Mélli Mäx Shöp & Cia" }))["59"], "MELLI MAX SHOP CIA");
  assert.equal(parseEmv(code({ merchantCity: "Campos dos Goytacazes" }))["60"], "CAMPOS DOS GOYT");
  assert.equal(parseEmv(code({ merchantName: "x".repeat(40) }))["59"].length, 25);
  assert.equal(parseEmv(code({ key: "123e4567-e12b-12d1-a456-426614174000" }))["26"].length < 100, true);
});

test("pix: txid alfanumérico único por pedido, sem símbolos e com até 25 caracteres", () => {
  assert.equal(pixTxid(1), "MMLX00000001");
  assert.equal(pixTxid(999999999), "MMLX999999999");
  assert.equal(pixTxid(42).length, 12);
  assert.equal(PIX_TXID_PATTERN.test(pixTxid(42)), true);
  assert.equal(new Set([1, 2, 1000, 999999999].map((id) => pixTxid(id))).size, 4);
  assert.equal(parseEmv(code({ txid: pixTxid(7) }))["62"], `05${String(pixTxid(7).length).padStart(2, "0")}${pixTxid(7)}`);
});

test("pix: entradas inválidas são recusadas antes de virar código", () => {
  assert.throws(() => code({ amount: 0 }), /valor do Pix/i);
  assert.throws(() => code({ amount: -5 }), /valor do Pix/i);
  assert.throws(() => code({ amount: "abc" }), /valor do Pix/i);
  assert.throws(() => code({ amount: Number.NaN }), /valor do Pix/i);
  assert.throws(() => code({ key: "" }), /Chave Pix/);
  assert.throws(() => code({ key: "   " }), /Chave Pix/);
  assert.throws(() => code({ key: undefined }), /Chave Pix/);
  assert.throws(() => code({ txid: "com espaço" }), /txid/);
  assert.throws(() => code({ txid: "A".repeat(26) }), /txid/);
  assert.throws(() => code({ txid: "" }), /txid/);
  assert.throws(() => code({ key: "k".repeat(80) }), /campo EMV|Campo EMV/);
});

test("pix: TLV usa dois dígitos e recalcula o CRC a cada mudança de campo", () => {
  assert.equal(emv("00", "01"), "000201");
  assert.equal(emv("59", "MELLI MAX SHOP"), "5914MELLI MAX SHOP");
  assert.throws(() => emv("61", "x".repeat(100)), /61 com 100/);
  assert.throws(() => parseEmv("00020126"), /truncado/);
  assert.throws(() => parseEmv("00ab01"), /truncado/);
  assert.notEqual(code({ amount: 117.9 }).slice(-4), code({ amount: 118.9 }).slice(-4));
  const noKey = parseEmv(code())["26"];
  assert.throws(() => parseEmv("0002010102"), /truncado/);
  assert.throws(() => parseEmv("0002"), /truncado/);
  assert.throws(() => parseEmv(""), /truncado/);
});
