const MAX_VERSION = 25;
const ECC_PER_BLOCK = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21];
const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x, y) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

const rawModules = (version) => {
  let result = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const align = Math.floor(version / 7) + 2;
    result -= (25 * align - 10) * align - 55;
    if (version >= 7) result -= 36;
  }
  return result;
};

const totalCodewords = (version) => Math.floor(rawModules(version) / 8);
const dataCodewords = (version) => totalCodewords(version) - ECC_PER_BLOCK[version - 1] * BLOCKS[version - 1];

export const byteCapacity = (version) => Math.floor((dataCodewords(version) * 8 - 4 - (version < 10 ? 8 : 16)) / 8);

export function pickVersion(length) {
  for (let version = 1; version <= MAX_VERSION; version++) if (byteCapacity(version) >= length) return version;
  throw new Error("Texto longo demais para o QR Code.");
}

const multiply = (x, y) => {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
};

const rsDivisor = (degree) => {
  const result = [...Array(degree - 1).fill(0), 1];
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = multiply(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = multiply(root, 0x02);
  }
  return result;
};

const rsRemainder = (data, divisor) => {
  const result = divisor.map(() => 0);
  for (const byte of data) {
    const factor = byte ^ result.shift();
    result.push(0);
    divisor.forEach((coefficient, index) => (result[index] ^= multiply(coefficient, factor)));
  }
  return result;
};

const appendBits = (bits, value, length) => {
  for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
};

export function codewordsFor(bytes, version) {
  const capacity = dataCodewords(version);
  const bits = [];
  appendBits(bits, 4, 4);
  appendBits(bits, bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) appendBits(bits, byte, 8);
  appendBits(bits, 0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    data.push(byte);
  }
  for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) data.push(pad);
  const count = BLOCKS[version - 1];
  const eccLength = ECC_PER_BLOCK[version - 1];
  const total = totalCodewords(version);
  const short = count - (total % count);
  const shortLength = Math.floor(total / count) - eccLength;
  const divisor = rsDivisor(eccLength);
  const blocks = [];
  for (let index = 0, offset = 0; index < count; index++) {
    const length = shortLength + (index < short ? 0 : 1);
    const slice = data.slice(offset, offset + length);
    offset += length;
    const ecc = rsRemainder(slice, divisor);
    blocks.push(index < short ? [...slice, 0, ...ecc] : [...slice, ...ecc]);
  }
  const out = [];
  for (let index = 0; index < blocks[0].length; index++) {
    for (let block = 0; block < blocks.length; block++) if (index !== shortLength || block >= short) out.push(blocks[block][index]);
  }
  return out;
}

const alignmentPositions = (version, size) => {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
  const positions = [6];
  for (let position = size - 7; positions.length < count; position -= step) positions.splice(1, 0, position);
  return positions;
};

const formatBits = (mask) => {
  let remainder = mask;
  for (let i = 0; i < 10; i++) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
  return ((mask << 10) | remainder) ^ 0x5412;
};

export function drawFormat(bits, size, set) {
  for (let i = 0; i <= 5; i++) set(8, i, (bits >>> i) & 1);
  set(8, 7, (bits >>> 6) & 1);
  set(8, 8, (bits >>> 7) & 1);
  set(7, 8, (bits >>> 8) & 1);
  for (let i = 9; i < 15; i++) set(14 - i, 8, (bits >>> i) & 1);
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, (bits >>> i) & 1);
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, (bits >>> i) & 1);
  set(8, size - 8, 1);
}

const versionBits = (version) => {
  let remainder = version;
  for (let i = 0; i < 12; i++) remainder = (remainder << 1) ^ ((remainder >>> 11) * 0x1f25);
  return (version << 12) | remainder;
};

export function template(version) {
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  const fixed = Array.from({ length: size }, () => new Uint8Array(size));
  const set = (x, y, dark) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    modules[y][x] = dark ? 1 : 0;
    fixed[y][x] = 1;
  };
  for (const [cx, cy] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, distance !== 2 && distance !== 4);
      }
    }
  }
  for (let i = 8; i < size - 8; i++) {
    set(i, 6, i % 2 === 0);
    set(6, i, i % 2 === 0);
  }
  const positions = alignmentPositions(version, size);
  const last = positions[positions.length - 1];
  for (const cy of positions) {
    for (const cx of positions) {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === last) || (cx === last && cy === 6)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  if (version >= 7) {
    const bits = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = (bits >>> i) & 1;
      set(size - 11 + (i % 3), Math.floor(i / 3), bit);
      set(Math.floor(i / 3), size - 11 + (i % 3), bit);
    }
  }
  drawFormat(formatBits(0), size, set);
  return { size, modules, fixed };
}

export function placeData(base, codewords) {
  const { size, modules, fixed } = base;
  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!fixed[y][x] && index < codewords.length * 8) {
          modules[y][x] = (codewords[index >>> 3] >>> (7 - (index & 7))) & 1;
          index++;
        }
      }
    }
  }
  return index;
}

export function penaltyScore(modules) {
  const size = modules.length;
  let result = 0;
  const push = (run, runs) => {
    if (runs[0] === 0) run += size;
    runs.pop();
    runs.unshift(run);
  };
  const patterns = (runs) => {
    const n = runs[1];
    const core = n > 0 && runs[2] === n && runs[3] === n * 3 && runs[4] === n && runs[5] === n;
    return (core && runs[0] >= n * 4 && runs[6] >= n ? 1 : 0) + (core && runs[6] >= n * 4 && runs[0] >= n ? 1 : 0);
  };
  const line = (get) => {
    let color = get(0);
    let run = 0;
    const runs = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < size; i++) {
      if (get(i) === color) {
        run++;
        if (run === 5) result += 3;
        else if (run > 5) result++;
      } else {
        push(run, runs);
        if (!color) result += patterns(runs) * 40;
        color = get(i);
        run = 1;
      }
    }
    if (color) {
      push(run, runs);
      run = 0;
    }
    push(run + size, runs);
    result += patterns(runs) * 40;
  };
  for (let y = 0; y < size; y++) line((x) => modules[y][x]);
  for (let x = 0; x < size; x++) line((y) => modules[y][x]);
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const color = modules[y][x];
      if (color === modules[y][x + 1] && color === modules[y + 1][x] && color === modules[y + 1][x + 1]) result += 3;
    }
  }
  let dark = 0;
  for (const row of modules) for (const value of row) dark += value;
  const total = size * size;
  result += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  return result;
}

export function encodeQr(text) {
  const bytes = new TextEncoder().encode(String(text));
  const version = pickVersion(bytes.length);
  const base = template(version);
  placeData(base, codewordsFor(bytes, version));
  let best = null;
  for (let mask = 0; mask < MASKS.length; mask++) {
    const { size, modules, fixed } = base;
    const rule = MASKS[mask];
    const out = Array.from({ length: size }, (_, y) => Uint8Array.from(modules[y], (value, x) => (fixed[y][x] ? value : value ^ (rule(x, y) ? 1 : 0))));
    drawFormat(formatBits(mask), size, (x, y, dark) => (out[y][x] = dark));
    const score = penaltyScore(out);
    if (!best || score < best.score) best = { score, mask, modules: out };
  }
  return { size: base.size, version, mask: best.mask, modules: best.modules };
}
