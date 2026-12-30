// Компактный офлайн-генератор QR-кодов на чистом JS (Byte mode, EC Level L, Versions 1..6)
// Работает в браузере без внешних библиотек и интернета!
(() => {
  // GF(256) with primitive polynomial 0x11D
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(deg) {
    let poly = [1];
    for (let i = 0; i < deg; i++) {
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const res = new Uint8Array(ecCount);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ res[0];
      for (let j = 0; j < ecCount - 1; j++) res[j] = res[j + 1];
      res[ecCount - 1] = 0;
      for (let j = 0; j < ecCount; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
    return res;
  }

  // Version specs for EC Level L (single block for v1..5, 2 blocks for v6)
  const VERSIONS = [
    null,
    { size: 21, dataBytes: 19, ecPerBlock: 7, blocks: 1, align: [] },
    { size: 25, dataBytes: 34, ecPerBlock: 10, blocks: 1, align: [6, 18] },
    { size: 29, dataBytes: 55, ecPerBlock: 15, blocks: 1, align: [6, 22] },
    { size: 33, dataBytes: 80, ecPerBlock: 20, blocks: 1, align: [6, 26] },
    { size: 37, dataBytes: 108, ecPerBlock: 26, blocks: 1, align: [6, 30] },
    { size: 41, dataBytes: 136, ecPerBlock: 18, blocks: 2, align: [6, 34] }
  ];

  function encodeQR(text) {
    const bytes = new TextEncoder().encode(text);
    let ver = 1;
    while (ver <= 6 && bytes.length + 2 > VERSIONS[ver].dataBytes) ver++;
    if (ver > 6) throw new Error('Text too long for compact QR');

    const spec = VERSIONS[ver];
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };

    // Byte mode indicator (0100) + 8-bit length
    pushBits(0b0100, 4);
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);

    // Terminator + pad to byte boundary
    const maxBits = spec.dataBytes * 8;
    for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let val = 0;
      for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
      codewords.push(val);
    }
    const padBytes = [0xec, 0x11];
    let p = 0;
    while (codewords.length < spec.dataBytes) {
      codewords.push(padBytes[p++ & 1]);
    }

    // Split into blocks & compute Reed-Solomon EC
    const blockSize = spec.dataBytes / spec.blocks;
    const dataBlocks = [];
    const ecBlocks = [];
    for (let b = 0; b < spec.blocks; b++) {
      const slice = codewords.slice(b * blockSize, (b + 1) * blockSize);
      dataBlocks.push(slice);
      ecBlocks.push(rsRemainder(slice, spec.ecPerBlock));
    }

    const finalBytes = [];
    for (let i = 0; i < blockSize; i++) {
      for (let b = 0; b < spec.blocks; b++) finalBytes.push(dataBlocks[b][i]);
    }
    for (let i = 0; i < spec.ecPerBlock; i++) {
      for (let b = 0; b < spec.blocks; b++) finalBytes.push(ecBlocks[b][i]);
    }

    // Build matrix
    const N = spec.size;
    const mat = Array.from({ length: N }, () => new Int8Array(N).fill(-1));
    const isFunc = Array.from({ length: N }, () => new Uint8Array(N));

    const setFunc = (r, c, v) => {
      if (r >= 0 && r < N && c >= 0 && c < N) {
        mat[r][c] = v ? 1 : 0;
        isFunc[r][c] = 1;
      }
    };

    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr, c = c0 + dc;
          if (r < 0 || r >= N || c < 0 || c >= N) continue;
          const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
          const val = dist !== 2 && dist !== 4;
          setFunc(r, c, val);
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, N - 7);
    drawFinder(N - 7, 0);

    // Timing patterns
    for (let i = 8; i < N - 8; i++) {
      setFunc(6, i, (i & 1) === 0);
      setFunc(i, 6, (i & 1) === 0);
    }

    // Alignment pattern
    if (spec.align.length >= 2) {
      const pos = spec.align[1];
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(pos + dr, pos + dc, dist !== 1);
        }
      }
    }

    // Reserve format info areas + dark module
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        isFunc[8][i] = 1;
        isFunc[i][8] = 1;
      }
    }
    for (let i = 0; i < 8; i++) {
      isFunc[8][N - 1 - i] = 1;
      isFunc[N - 1 - i][8] = 1;
    }
    setFunc(N - 8, 8, 1);

    // Place data bits in zig-zag
    let bitIdx = 0;
    const totalDataBits = finalBytes.length * 8;
    let upward = true;
    for (let col = N - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < N; step++) {
        const r = upward ? N - 1 - step : step;
        for (let dx = 0; dx < 2; dx++) {
          const c = col - dx;
          if (!isFunc[r][c]) {
            let bit = 0;
            if (bitIdx < totalDataBits) {
              bit = (finalBytes[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            // Apply mask 0: (r + c) % 2 === 0
            mat[r][c] = bit ^ (((r + c) & 1) === 0 ? 1 : 0);
          }
        }
      }
      upward = !upward;
    }

    // Write Format Info for EC Level L (01) + Mask 0 (000) -> 15-bit BCH + XOR 0x5412 = 0x77C4
    const fmt = 0x77c4;
    const fmtBit = i => (fmt >>> i) & 1;
    const coords1 = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
    ];
    for (let i = 0; i < 15; i++) {
      const [r, c] = coords1[i];
      mat[r][c] = fmtBit(14 - i);
    }
    for (let i = 0; i < 8; i++) mat[8][N - 1 - i] = fmtBit(i);
    for (let i = 0; i < 7; i++) mat[N - 7 + i][8] = fmtBit(14 - i);

    return mat;
  }

  window.renderQRDataUrl = function (text, size = 260, dark = '#0b1633', light = '#ffffff') {
    const mat = encodeQR(text);
    const N = mat.length;
    const quiet = 3;
    const total = N + quiet * 2;
    const scale = Math.max(2, Math.floor(size / total));
    const canvas = document.createElement('canvas');
    canvas.width = total * scale;
    canvas.height = total * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = dark;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (mat[r][c] === 1) {
          ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
        }
      }
    }
    return canvas.toDataURL('image/png');
  };
})();
