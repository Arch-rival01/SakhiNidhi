/**
 * Pure-JS ISO/IEC 18004 QR Code SVG Generator (Byte Mode, ECC Level L, Versions 1–10)
 * Zero external dependencies — works 100% offline in React Native & expo-print PDF HTML.
 */

const CAPACITY_L = [0, 17, 32, 53, 78, 106, 134, 154, 192, 230, 271];
const DATA_CODEWORDS_L = [0, 19, 34, 55, 80, 108, 136, 156, 194, 232, 274];
const EC_CODEWORDS_L = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18];
const BLOCKS_L = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4];
const ALIGNMENT_POSITIONS = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50]
};

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Array(data.length + ecCount).fill(0);
  for (let i = 0; i < data.length; i += 1) res[i] = data[i];
  for (let i = 0; i < data.length; i += 1) {
    const factor = res[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j += 1) {
        res[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return res.slice(data.length);
}

function utf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') {
    return Array.from(new TextEncoder().encode(str));
  }
  const encoded = unescape(encodeURIComponent(str));
  const bytes = [];
  for (let i = 0; i < encoded.length; i += 1) bytes.push(encoded.charCodeAt(i));
  return bytes;
}

function buildDataCodewords(bytes, version) {
  const totalData = DATA_CODEWORDS_L[version];
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, version >= 10 ? 16 : 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = totalData * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
    codewords.push(byte);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (codewords.length < totalData) {
    codewords.push(padBytes[padIdx % 2]);
    padIdx += 1;
  }
  return codewords;
}

function interleaveBlocks(codewords, version) {
  const numBlocks = BLOCKS_L[version];
  const ecPerBlock = EC_CODEWORDS_L[version];
  const totalData = DATA_CODEWORDS_L[version];
  const shortLen = Math.floor(totalData / numBlocks);
  const longBlocks = totalData % numBlocks;
  const shortBlocks = numBlocks - longBlocks;

  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let b = 0; b < numBlocks; b += 1) {
    const len = shortLen + (b >= shortBlocks ? 1 : 0);
    const block = codewords.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(block);
    ecBlocks.push(rsEncode(block, ecPerBlock));
  }

  const out = [];
  const maxDataLen = shortLen + (longBlocks > 0 ? 1 : 0);
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const block of dataBlocks) {
      if (i < block.length) out.push(block[i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i += 1) {
    for (const ec of ecBlocks) out.push(ec[i]);
  }
  return out;
}

function createMatrix(version) {
  const size = version * 4 + 17;
  const grid = Array.from({ length: size }, () => new Array(size).fill(null));
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false));

  const setModule = (r, c, val, isReserved = true) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    grid[r][c] = Boolean(val);
    if (isReserved) reserved[r][c] = true;
  };

  const placeFinder = (row, col) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = row + dr;
        const c = col + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setModule(r, c, inOuter && (onBorder || inInner));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  const align = ALIGNMENT_POSITIONS[version] || [];
  for (const r of align) {
    for (const c of align) {
      if (reserved[r][c]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
          setModule(r + dr, c + dc, dark);
        }
      }
    }
  }

  for (let i = 8; i < size - 8; i += 1) {
    setModule(6, i, i % 2 === 0);
    setModule(i, 6, i % 2 === 0);
  }
  setModule(size - 8, 8, true);

  for (let i = 0; i < 9; i += 1) {
    if (!reserved[8][i]) reserved[8][i] = true;
    if (!reserved[i][8]) reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i += 1) {
    if (!reserved[8][size - 1 - i]) reserved[8][size - 1 - i] = true;
    if (!reserved[size - 1 - i][8]) reserved[size - 1 - i][8] = true;
  }

  if (version >= 7) {
    let vBits = version;
    for (let i = 0; i < 12; i += 1) {
      vBits = (vBits << 1) ^ (((vBits >> 11) & 1) * 0x1f25);
    }
    const val = (version << 12) | vBits;
    for (let i = 0; i < 18; i += 1) {
      const bit = Boolean((val >> i) & 1);
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setModule(r, c, bit);
      setModule(c, r, bit);
    }
  }

  return { size, grid, reserved };
}

function placeBits(matrix, bytes) {
  const { size, grid, reserved } = matrix;
  let bitIdx = 0;
  const totalBits = bytes.length * 8;
  let upward = true;

  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc += 1) {
        const c = col - dc;
        if (reserved[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          const byte = bytes[bitIdx >> 3];
          dark = Boolean((byte >> (7 - (bitIdx & 7))) & 1);
          bitIdx += 1;
        }
        grid[r][c] = dark;
      }
    }
    upward = !upward;
  }
}

function writeFormatInfo(grid, size, maskPattern) {
  // ECC Level L = 01
  const data = (0b01 << 3) | maskPattern;
  let rem = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
  }
  const bits = ((data << 10) | rem) ^ 0x5412;

  for (let i = 0; i < 15; i += 1) {
    const bit = Boolean((bits >> i) & 1);
    if (i < 6) grid[i][8] = bit;
    else if (i < 8) grid[i + 1][8] = bit;
    else grid[size - 15 + i][8] = bit;

    if (i < 8) grid[8][size - 1 - i] = bit;
    else if (i < 9) grid[8][7] = bit;
    else grid[8][14 - i] = bit;
  }
}

function applyMaskAndFormat(matrix, maskPattern = 0) {
  const { size, grid, reserved } = matrix;
  const maskFn = (r, c) => (r + c) % 2 === 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (!reserved[r][c] && maskFn(r, c)) {
        grid[r][c] = !grid[r][c];
      }
    }
  }
  writeFormatInfo(grid, size, maskPattern);
}

export function encodeQrMatrix(text) {
  const bytes = utf8Bytes(String(text || ''));
  let version = 1;
  while (version < CAPACITY_L.length - 1 && bytes.length > CAPACITY_L[version]) {
    version += 1;
  }
  const clamped = bytes.slice(0, CAPACITY_L[version]);
  const codewords = buildDataCodewords(clamped, version);
  const interleaved = interleaveBlocks(codewords, version);
  const matrix = createMatrix(version);
  placeBits(matrix, interleaved);
  applyMaskAndFormat(matrix, 0);
  return matrix.grid;
}

export function generateQrSvg(text, { size = 180, fg = '#0F172A', bg = '#FFFFFF', margin = 2 } = {}) {
  const grid = encodeQrMatrix(text);
  const count = grid.length;
  const total = count + margin * 2;
  const rects = [];
  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (grid[r][c]) {
        rects.push(`<rect x="${c + margin}" y="${r + margin}" width="1" height="1" fill="${fg}"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${bg}"/>${rects.join('')}</svg>`;
}
