/**
 * Standards-compliant 16-bit HDR PNG encoder with:
 * - cICP chunk (Coding-Independent Code Points: Rec.2100 PQ, Rec.2100 HLG, or Display P3 PQ)
 * - mDCV chunk (Mastering Display Color Volume, PNG 3rd Edition)
 * - cLLI chunk (Content Light Level Information)
 * - Sub-filter scanline encoding + native CompressionStream('deflate') zlib stream
 *
 * Opens natively in true wide-gamut HDR in macOS Preview, Safari, Chrome, and Edge!
 */

import {
  GAMUT_PRIMARIES,
  LUMA_WEIGHTS,
  nitsToPQ,
  nitsRGBToHLG,
  targetNitsToRec2020,
  targetNitsToP3,
} from '../color-science.js';

// Precomputed CRC32 table (IEEE polynomial)
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

async function zlibDeflate(rawBytes) {
  if (typeof CompressionStream !== 'undefined') {
    const cs = new CompressionStream('deflate');
    const writer = cs.writable.getWriter();
    writer.write(rawBytes);
    writer.close();
    const res = new Response(cs.readable);
    return new Uint8Array(await res.arrayBuffer());
  }
  // Minimal uncompressed zlib fallback (stored blocks) if CompressionStream is unavailable
  const maxBlock = 65535;
  const numBlocks = Math.max(1, Math.ceil(rawBytes.length / maxBlock));
  const out = new Uint8Array(2 + rawBytes.length + numBlocks * 5 + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let pos = 2;
  let s1 = 1;
  let s2 = 0;
  for (let i = 0; i < rawBytes.length; i++) {
    s1 = (s1 + rawBytes[i]) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  for (let b = 0; b < numBlocks; b++) {
    const start = b * maxBlock;
    const len = Math.min(maxBlock, rawBytes.length - start);
    const isLast = b === numBlocks - 1 ? 1 : 0;
    out[pos++] = isLast;
    out[pos++] = len & 0xff;
    out[pos++] = (len >> 8) & 0xff;
    const nlen = ~len & 0xffff;
    out[pos++] = nlen & 0xff;
    out[pos++] = (nlen >> 8) & 0xff;
    out.set(rawBytes.subarray(start, start + len), pos);
    pos += len;
  }
  const adler = ((s2 << 16) | s1) >>> 0;
  out[pos++] = (adler >>> 24) & 0xff;
  out[pos++] = (adler >>> 16) & 0xff;
  out[pos++] = (adler >>> 8) & 0xff;
  out[pos++] = adler & 0xff;
  return out;
}

/**
 * Encode processed HDR result as a 16-bit RGB PNG with cICP + mDCV + cLLI chunks.
 * @param {object} result output of processImageToHDR
 * @param {object} opts { transfer: 'pq' | 'hlg', gamut: 'rec2020' | 'p3' }
 */
export async function encodeHDRPNG(result, opts = {}) {
  const transfer = opts.transfer === 'hlg' ? 'hlg' : 'pq';
  // Rec.2100 is standard for HLG/PQ; allow Display P3 PQ if explicitly requested
  const outGamut = transfer === 'hlg' ? 'rec2020' : (opts.gamut || 'rec2020');
  const { width, height, hdrNits, targetGamut, peakNits, stats } = result;

  const prim = GAMUT_PRIMARIES[outGamut];
  const cicpPrimaries = prim.cicp; // 9 = Rec.2020, 12 = Display P3
  const cicpTransfer = transfer === 'hlg' ? 18 : 16; // 18 = HLG, 16 = PQ ST 2084

  // Build raw filtered scanlines (filter type 1 = Sub, byte distance = 6 bytes for 16-bit RGB)
  const stride = width * 6;
  const raw = new Uint8Array(height * (1 + stride));
  const rowU8 = new Uint8Array(stride);
  const rowView = new DataView(rowU8.buffer);
  const lumaW = LUMA_WEIGHTS[outGamut];

  for (let y = 0; y < height; y++) {
    const srcOff = y * width * 3;
    for (let x = 0; x < width; x++) {
      const idx = srcOff + x * 3;
      const [cr, cg, cb] =
        outGamut === 'rec2020'
          ? targetNitsToRec2020(hdrNits[idx], hdrNits[idx + 1], hdrNits[idx + 2], targetGamut)
          : targetNitsToP3(hdrNits[idx], hdrNits[idx + 1], hdrNits[idx + 2], targetGamut);

      let er, eg, eb;
      if (transfer === 'hlg') {
        [er, eg, eb] = nitsRGBToHLG(cr, cg, cb, Math.max(peakNits, 1000), lumaW);
      } else {
        er = nitsToPQ(cr);
        eg = nitsToPQ(cg);
        eb = nitsToPQ(cb);
      }

      const o = x * 6;
      rowView.setUint16(o, Math.round(Math.max(0, Math.min(1, er)) * 65535), false);
      rowView.setUint16(o + 2, Math.round(Math.max(0, Math.min(1, eg)) * 65535), false);
      rowView.setUint16(o + 4, Math.round(Math.max(0, Math.min(1, eb)) * 65535), false);
    }

    const dstOff = y * (1 + stride);
    raw[dstOff] = 1; // Sub filter
    for (let b = 0; b < stride; b++) {
      const prev = b >= 6 ? rowU8[b - 6] : 0;
      raw[dstOff + 1 + b] = (rowU8[b] - prev) & 0xff;
    }
  }

  const compressed = await zlibDeflate(raw);

  // PNG Signature
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  // IHDR (16-bit RGB)
  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 16; // bit depth
  ihdr[9] = 2;  // color type: RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  // cICP (4 bytes): primaries, transfer, matrix (0 = RGB), full range (1)
  const cicp = new Uint8Array([cicpPrimaries, cicpTransfer, 0, 1]);

  // mDCV (24 bytes): G, B, R, W primaries * 50000, max/min luminance * 10000
  const mdcv = new Uint8Array(24);
  const mdcvView = new DataView(mdcv.buffer);
  mdcvView.setUint16(0, Math.round(prim.g.x * 50000), false);
  mdcvView.setUint16(2, Math.round(prim.g.y * 50000), false);
  mdcvView.setUint16(4, Math.round(prim.b.x * 50000), false);
  mdcvView.setUint16(6, Math.round(prim.b.y * 50000), false);
  mdcvView.setUint16(8, Math.round(prim.r.x * 50000), false);
  mdcvView.setUint16(10, Math.round(prim.r.y * 50000), false);
  mdcvView.setUint16(12, Math.round(prim.w.x * 50000), false);
  mdcvView.setUint16(14, Math.round(prim.w.y * 50000), false);
  mdcvView.setUint32(16, Math.round(peakNits * 10000), false);
  mdcvView.setUint32(20, 0, false);

  // cLLI (8 bytes): MaxCLL, MaxFALL * 10000
  const clli = new Uint8Array(8);
  const clliView = new DataView(clli.buffer);
  clliView.setUint32(0, Math.round(stats.maxCLL * 10000), false);
  clliView.setUint32(4, Math.round(stats.maxFALL * 10000), false);

  const chunks = [
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('cICP', cicp),
    makeChunk('mDCV', mdcv),
    makeChunk('cLLI', clli),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', new Uint8Array(0)),
  ];

  return new Blob(chunks, { type: 'image/png' });
}
