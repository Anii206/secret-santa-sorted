'use strict';

/**
 * Lightweight pure-JS QR Code Model 2 (EC Level L, Byte Mode, Versions 1-12) SVG generator.
 */
(function (global) {
  // [version, size, dataCodewords, ecPerBlock, group1Blocks, group1Data, group2Blocks, group2Data, alignCoords]
  const VERSION_SPECS = [
    null,
    [1, 21, 19, 7, 1, 19, 0, 0, []],
    [2, 25, 34, 10, 1, 34, 0, 0, [6, 18]],
    [3, 29, 55, 15, 1, 55, 0, 0, [6, 22]],
    [4, 33, 80, 20, 1, 80, 0, 0, [6, 26]],
    [5, 37, 108, 26, 1, 108, 0, 0, [6, 30]],
    [6, 41, 136, 18, 2, 68, 0, 0, [6, 34]],
    [7, 45, 156, 20, 2, 78, 0, 0, [6, 22, 38]],
    [8, 49, 194, 24, 2, 97, 0, 0, [6, 24, 42]],
    [9, 53, 232, 30, 2, 116, 0, 0, [6, 26, 46]],
    [10, 57, 274, 18, 2, 68, 2, 69, [6, 28, 50]],
    [11, 61, 324, 20, 4, 81, 0, 0, [6, 30, 54]],
    [12, 65, 370, 24, 2, 92, 2, 93, [6, 32, 58]]
  ];

  // GF(256) exp/log tables with primitive polynomial 0x11D
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGalois() {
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
    const work = new Uint8Array(data.length + ecCount);
    work.set(data);
    for (let i = 0; i < data.length; i += 1) {
      const coef = work[i];
      if (coef !== 0) {
        for (let j = 0; j < gen.length; j += 1) {
          work[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return work.slice(data.length);
  }

  function utf8Bytes(text) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(text));
    }
    const encoded = unescape(encodeURIComponent(text));
    const bytes = [];
    for (let i = 0; i < encoded.length; i += 1) {
      bytes.push(encoded.charCodeAt(i));
    }
    return bytes;
  }

  function selectVersion(byteLen) {
    for (let v = 1; v < VERSION_SPECS.length; v += 1) {
      const spec = VERSION_SPECS[v];
      const countBits = v <= 9 ? 8 : 16;
      const totalBitsNeeded = 4 + countBits + byteLen * 8;
      if (totalBitsNeeded <= spec[2] * 8) {
        return spec;
      }
    }
    throw new Error('URL is too long for QR code encoding.');
  }

  function buildCodewords(bytes, spec) {
    const [version, , dataCap, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data] = spec;
    const countBits = version <= 9 ? 8 : 16;
    const bits = [];

    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i -= 1) {
        bits.push((val >>> i) & 1);
      }
    };

    // Byte mode indicator 0100
    pushBits(0b0100, 4);
    pushBits(bytes.length, countBits);
    for (const b of bytes) {
      pushBits(b, 8);
    }

    const maxDataBits = dataCap * 8;
    const terminatorLen = Math.min(4, maxDataBits - bits.length);
    pushBits(0, terminatorLen);

    while (bits.length % 8 !== 0) {
      bits.push(0);
    }

    const dataBytes = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let b = 0; b < 8; b += 1) {
        byte = (byte << 1) | bits[i + b];
      }
      dataBytes.push(byte);
    }

    const pads = [0xec, 0x11];
    let padIdx = 0;
    while (dataBytes.length < dataCap) {
      dataBytes.push(pads[padIdx % 2]);
      padIdx += 1;
    }

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;

    for (let i = 0; i < g1Blocks; i += 1) {
      const slice = dataBytes.slice(offset, offset + g1Data);
      offset += g1Data;
      dataBlocks.push(slice);
      ecBlocks.push(rsEncode(slice, ecPerBlock));
    }
    for (let i = 0; i < g2Blocks; i += 1) {
      const slice = dataBytes.slice(offset, offset + g2Data);
      offset += g2Data;
      dataBlocks.push(slice);
      ecBlocks.push(rsEncode(slice, ecPerBlock));
    }

    const interleaved = [];
    const maxDataBlockLen = Math.max(g1Data, g2Data);
    for (let i = 0; i < maxDataBlockLen; i += 1) {
      for (const block of dataBlocks) {
        if (i < block.length) interleaved.push(block[i]);
      }
    }
    for (let i = 0; i < ecPerBlock; i += 1) {
      for (const ec of ecBlocks) {
        if (i < ec.length) interleaved.push(ec[i]);
      }
    }
    return interleaved;
  }

  function createMatrix(size) {
    const modules = Array.from({ length: size }, () => new Int8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));
    return { size, modules, isFunc };
  }

  function setModule(mat, r, c, dark, func = true) {
    if (r < 0 || c < 0 || r >= mat.size || c >= mat.size) return;
    mat.modules[r][c] = dark ? 1 : 0;
    if (func) mat.isFunc[r][c] = 1;
  }

  function drawFinder(mat, top, left) {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= mat.size || c >= mat.size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setModule(mat, r, c, inOuter && (onBorder || inCore), true);
      }
    }
  }

  function drawAlignment(mat, centerR, centerC) {
    for (let dr = -2; dr <= 2; dr += 1) {
      for (let dc = -2; dc <= 2; dc += 1) {
        const dist = Math.max(Math.abs(dr), Math.abs(dc));
        setModule(mat, centerR + dr, centerC + dc, dist === 2 || dist === 0, true);
      }
    }
  }

  function drawFunctionPatterns(mat, spec) {
    const [version, size, , , , , , , alignCoords] = spec;

    drawFinder(mat, 0, 0);
    drawFinder(mat, 0, size - 7);
    drawFinder(mat, size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i += 1) {
      const dark = i % 2 === 0;
      setModule(mat, 6, i, dark, true);
      setModule(mat, i, 6, dark, true);
    }

    // Alignment patterns
    for (const r of alignCoords) {
      for (const c of alignCoords) {
        const nearTopLeft = r <= 8 && c <= 8;
        const nearTopRight = r <= 8 && c >= size - 9;
        const nearBottomLeft = r >= size - 9 && c <= 8;
        if (!nearTopLeft && !nearTopRight && !nearBottomLeft) {
          drawAlignment(mat, r, c);
        }
      }
    }

    // Dark module
    setModule(mat, size - 8, 8, true, true);

    // Reserve format info cells
    for (let i = 0; i < 9; i += 1) {
      if (i !== 6) {
        setModule(mat, 8, i, false, true);
        setModule(mat, i, 8, false, true);
      }
    }
    for (let i = 0; i < 8; i += 1) {
      setModule(mat, 8, size - 1 - i, false, true);
      if (i < 7) {
        setModule(mat, size - 1 - i, 8, false, true);
      }
    }

    // Version info for v >= 7
    if (version >= 7) {
      let rem = version;
      for (let i = 0; i < 12; i += 1) {
        rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      }
      const bits = (version << 12) | rem;
      for (let i = 0; i < 18; i += 1) {
        const dark = ((bits >>> i) & 1) === 1;
        const a = Math.floor(i / 3);
        const b = (i % 3) + size - 11;
        setModule(mat, a, b, dark, true);
        setModule(mat, b, a, dark, true);
      }
    }
  }

  function placeDataBits(mat, codewords) {
    const size = mat.size;
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    let upward = true;

    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let step = 0; step < size; step += 1) {
        const r = upward ? size - 1 - step : step;
        for (let offset = 0; offset < 2; offset += 1) {
          const c = right - offset;
          if (mat.isFunc[r][c]) continue;
          let dark = false;
          if (bitIdx < totalBits) {
            const byte = codewords[bitIdx >>> 3];
            dark = ((byte >>> (7 - (bitIdx & 7))) & 1) === 1;
            bitIdx += 1;
          }
          mat.modules[r][c] = dark ? 1 : 0;
        }
      }
      upward = !upward;
    }
  }

  function maskCondition(maskId, r, c) {
    switch (maskId) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
      case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
      case 7: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
      default: return false;
    }
  }

  function drawFormatInfo(mat, maskId) {
    // EC Level L = 01
    const data = (0b01 << 3) | maskId;
    let rem = data;
    for (let i = 0; i < 10; i += 1) {
      rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    }
    const bits = ((data << 10) | rem) ^ 0x5412;

    const size = mat.size;
    for (let i = 0; i < 15; i += 1) {
      const dark = ((bits >>> i) & 1) === 1;
      if (i < 6) {
        mat.modules[i][8] = dark ? 1 : 0;
      } else if (i < 8) {
        mat.modules[i + 1][8] = dark ? 1 : 0;
      } else {
        mat.modules[size - 15 + i][8] = dark ? 1 : 0;
      }

      if (i < 8) {
        mat.modules[8][size - 1 - i] = dark ? 1 : 0;
      } else if (i < 9) {
        mat.modules[8][15 - i] = dark ? 1 : 0;
      } else {
        mat.modules[8][14 - i] = dark ? 1 : 0;
      }
    }
  }

  function applyMask(mat, maskId) {
    for (let r = 0; r < mat.size; r += 1) {
      for (let c = 0; c < mat.size; c += 1) {
        if (!mat.isFunc[r][c] && maskCondition(maskId, r, c)) {
          mat.modules[r][c] ^= 1;
        }
      }
    }
    drawFormatInfo(mat, maskId);
  }

  function penaltyScore(mat) {
    const n = mat.size;
    const m = mat.modules;
    let score = 0;

    // Rule 1: consecutive modules in rows and columns
    for (let r = 0; r < n; r += 1) {
      let runColor = m[r][0];
      let runLen = 1;
      for (let c = 1; c < n; c += 1) {
        if (m[r][c] === runColor) {
          runLen += 1;
        } else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runColor = m[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
    }

    for (let c = 0; c < n; c += 1) {
      let runColor = m[0][c];
      let runLen = 1;
      for (let r = 1; r < n; r += 1) {
        if (m[r][c] === runColor) {
          runLen += 1;
        } else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runColor = m[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
    }

    // Rule 2: 2x2 blocks
    for (let r = 0; r < n - 1; r += 1) {
      for (let c = 0; c < n - 1; c += 1) {
        const v = m[r][c];
        if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) {
          score += 3;
        }
      }
    }

    // Rule 4: dark ratio
    let darkCount = 0;
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        if (m[r][c]) darkCount += 1;
      }
    }
    const percent = (darkCount * 100) / (n * n);
    score += Math.floor(Math.abs(percent - 50) / 5) * 10;
    return score;
  }

  function encodeMatrix(text) {
    const bytes = utf8Bytes(String(text || ''));
    const spec = selectVersion(bytes.length);
    const codewords = buildCodewords(bytes, spec);
    const base = createMatrix(spec[1]);
    drawFunctionPatterns(base, spec);
    placeDataBits(base, codewords);

    let bestMask = 0;
    let bestScore = Infinity;
    for (let mask = 0; mask < 8; mask += 1) {
      const candidate = {
        size: base.size,
        modules: base.modules.map((row) => new Int8Array(row)),
        isFunc: base.isFunc
      };
      applyMask(candidate, mask);
      const s = penaltyScore(candidate);
      if (s < bestScore) {
        bestScore = s;
        bestMask = mask;
      }
    }

    applyMask(base, bestMask);
    return base;
  }

  function toSvgElement(text, options = {}) {
    const quiet = Number.isInteger(options.quiet) ? options.quiet : 4;
    const fg = options.fg || '#2B2B2B';
    const bg = options.bg || '#FFFFFF';
    const mat = encodeMatrix(text);
    const total = mat.size + quiet * 2;

    const parts = [];
    for (let r = 0; r < mat.size; r += 1) {
      for (let c = 0; c < mat.size; c += 1) {
        if (mat.modules[r][c]) {
          parts.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
        }
      }
    }

    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${total} ${total}`);
    svg.setAttribute('class', 'qr-svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', options.label || 'QR code');
    svg.setAttribute('shape-rendering', 'crispEdges');

    const bgRect = document.createElementNS(ns, 'rect');
    bgRect.setAttribute('width', String(total));
    bgRect.setAttribute('height', String(total));
    bgRect.setAttribute('fill', bg);
    svg.appendChild(bgRect);

    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', parts.join(''));
    path.setAttribute('fill', fg);
    svg.appendChild(path);

    return svg;
  }

  global.SecretSantaQR = {
    encodeMatrix,
    toSvgElement
  };
})(typeof window !== 'undefined' ? window : globalThis);
