import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import jsQR from "jsqr";
import { byteCapacity, encodeQr, pickVersion } from "../../src/lib/qrcode.js";
import { loadJsx } from "../helpers/jsx.mjs";

const QrCode = (await loadJsx("src/components/QrCode.jsx")).default;

const PIX = "00020126580014br.gov.bcb.pix0113+5521986271011520400005303986540117.905802BR5913MELLI MAX SHOP6006CAMPOS62070505MMLX000000016304ABCD";

const raster = (modules, size, scale = 6, quiet = 4) => {
  const width = (size + quiet * 2) * scale;
  const data = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!modules[y][x]) continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const at = (((y + quiet) * scale + dy) * width + (x + quiet) * scale + dx) * 4;
          data[at] = data[at + 1] = data[at + 2] = 0;
        }
      }
    }
  }
  return { data, width, height: width };
};

const decode = (text) => {
  const qr = encodeQr(text);
  const image = raster(qr.modules, qr.size);
  return { qr, result: jsQR(image.data, image.width, image.height)?.data ?? null };
};

test("qrcode: capacidade em bytes no nível M confere com a tabela oficial", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 25].map(byteCapacity), [14, 26, 42, 62, 84, 106, 122, 152, 180, 213, 251, 997]);
  assert.equal(pickVersion(0), 1);
  assert.equal(pickVersion(14), 1);
  assert.equal(pickVersion(15), 2);
  assert.equal(pickVersion(122), 7);
  assert.equal(pickVersion(123), 8);
  assert.equal(pickVersion(180), 9);
  assert.equal(pickVersion(181), 10);
  assert.throws(() => pickVersion(998), /longo demais/);
});

test("qrcode: o QR Code do Pix Direto é decodificado byte a byte por um leitor independente", () => {
  const { qr, result } = decode(PIX);
  assert.equal(result, PIX);
  assert.equal(qr.version, 8);
  assert.equal(qr.size, 49);
  assert.equal(qr.modules.length, 49);
  assert.ok(qr.modules.every((row) => row.length === 49 && row.every((value) => value === 0 || value === 1)));
  assert.deepEqual([...qr.modules[0].slice(0, 7)], [1, 1, 1, 1, 1, 1, 1]);
  assert.equal(qr.modules[0][7], 0);
  assert.equal(qr.modules[3][3], 1);
  assert.equal(qr.modules[1][1], 0);
  assert.ok(qr.modules[6].slice(8, 41).every((value, index) => value === (index % 2 === 0 ? 1 : 0)));
  assert.equal(qr.modules[qr.size - 8][8], 1);
});

test("qrcode: textos de vários tamanhos e com acentos são decodificados sem erro", () => {
  const texts = ["a", "hello world", "x".repeat(26), "x".repeat(27), "x".repeat(152), "x".repeat(153), "x".repeat(213), "x".repeat(997), "Pedido 12 - MeLLi Max Shop • é à ç", "é".repeat(80), "https://mellimax.shop/pedido/confirmacao?order=123&provider=nowpayments"];
  for (let length = 1; length <= 700; length += 37) texts.push(("p" + length + " ").padEnd(length, "q").slice(0, length));
  const versions = new Set();
  for (const text of texts) {
    const { qr, result } = decode(text);
    assert.equal(result, text, `tamanho ${text.length}`);
    versions.add(qr.version);
    assert.equal(qr.size, qr.version * 4 + 17);
  }
  assert.ok(versions.size >= 10, [...versions].join(","));
});

test("qrcode: o SVG renderizado no navegador carrega os módulos certos e é lido por um leitor independente", () => {
  const markup = renderToStaticMarkup(createElement(QrCode, { value: PIX, title: "QR Code Pix do pedido", className: "h-56 w-56" }));
  const size = Number(/data-qr-size="(\d+)"/.exec(markup)[1]);
  const path = /<path d="([^"]*)"/.exec(markup)[1];
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  let dark = 0;
  for (const [, x, y] of path.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    modules[Number(y)][Number(x)] = 1;
    dark++;
  }
  const image = raster(modules, size, 6, 3);
  assert.equal(jsQR(image.data, image.width, image.height)?.data, PIX);
  assert.equal(dark, encodeQr(PIX).modules.flatMap((row) => [...row]).reduce((sum, value) => sum + value, 0));
  assert.match(markup, /viewBox="-3 -3 55 55"/);
  assert.match(markup, /role="img" aria-label="QR Code Pix do pedido"/);
  assert.match(markup, /shape-rendering="crispEdges"/);
  assert.match(markup, /class="h-56 w-56"/);
  assert.match(markup, /<rect x="-3" y="-3" width="55" height="55" fill="#ffffff"/);
  assert.equal(/<script|<image|href=/i.test(markup), false);
});
