/**
 * Standards-compliant Radiance HDR (.hdr / .pic) RGBE encoder
 * with standard adaptive per-channel RLE scanline compression.
 * Widely supported by Blender, Photoshop, GIMP, Unity, Unreal, and HDR viewers.
 */

import { targetNitsToLinearSRGB } from '../color-science.js';

function floatToRGBE(r, g, b) {
  const maxC = Math.max(r, g, b);
  if (maxC < 1e-32) return [0, 0, 0, 0];
  // Extract binary exponent: maxC = mant * 2^exp, mant in [0.5, 1)
  const exp = Math.floor(Math.log2(maxC)) + 1;
  const scale = (Math.pow(2, -exp) * 256.0);
  return [
    Math.min(255, Math.max(0, Math.floor(r * scale))),
    Math.min(255, Math.max(0, Math.floor(g * scale))),
    Math.min(255, Math.max(0, Math.floor(b * scale))),
    Math.min(255, Math.max(0, exp + 128)),
  ];
}

function encodeRLEChannel(channel, width, out) {
  let i = 0;
  while (i < width) {
    // Check for run of identical bytes (min length 4)
    let runEnd = i + 1;
    while (runEnd < width && runEnd - i < 127 && channel[runEnd] === channel[i]) {
      runEnd++;
    }
    const runLen = runEnd - i;
    if (runLen >= 4) {
      out.push(128 + runLen, channel[i]);
      i = runEnd;
      continue;
    }

    // Literal span
    let litEnd = i + 1;
    while (litEnd < width && litEnd - i < 128) {
      // Stop before a run of 4 identical bytes
      if (
        litEnd + 3 < width &&
        channel[litEnd] === channel[litEnd + 1] &&
        channel[litEnd] === channel[litEnd + 2] &&
        channel[litEnd] === channel[litEnd + 3]
      ) {
        break;
      }
      litEnd++;
    }
    const litLen = litEnd - i;
    out.push(litLen);
    for (let k = i; k < litEnd; k++) out.push(channel[k]);
    i = litEnd;
  }
}

/**
 * Encode processed HDR result to Radiance .hdr Blob.
 * Note: Radiance HDR standard primaries are Rec.709/sRGB, so wide-gamut values
 * are safely clamped into linear Rec.709 with HDR luminance preserved.
 */
export function encodeRadianceHDR(result) {
  const { width, height, hdrNits, targetGamut, paperWhiteNits } = result;
  const invPW = 1.0 / paperWhiteNits;

  // Header
  const headerStr =
    '#?RADIANCE\n' +
    'FORMAT=32-bit_rle_rgbe\n' +
    `EXPOSURE=1.0\n` +
    '\n' +
    `-Y ${height} +X ${width}\n`;

  const headerBytes = new Uint8Array(headerStr.length);
  for (let i = 0; i < headerStr.length; i++) headerBytes[i] = headerStr.charCodeAt(i);

  const useRLE = width >= 8 && width <= 0x7fff;
  const chunks = [headerBytes];

  const rBuf = new Uint8Array(width);
  const gBuf = new Uint8Array(width);
  const bBuf = new Uint8Array(width);
  const eBuf = new Uint8Array(width);

  for (let y = 0; y < height; y++) {
    const rowOff = y * width * 3;
    for (let x = 0; x < width; x++) {
      const idx = rowOff + x * 3;
      const [lr, lg, lb] = targetNitsToLinearSRGB(
        hdrNits[idx],
        hdrNits[idx + 1],
        hdrNits[idx + 2],
        targetGamut,
        invPW
      );
      const [rg, gg, bg, eg] = floatToRGBE(Math.max(0, lr), Math.max(0, lg), Math.max(0, lb));
      rBuf[x] = rg;
      gBuf[x] = gg;
      bBuf[x] = bg;
      eBuf[x] = eg;
    }

    if (useRLE) {
      const lineBytes = [2, 2, (width >> 8) & 0xff, width & 0xff];
      encodeRLEChannel(rBuf, width, lineBytes);
      encodeRLEChannel(gBuf, width, lineBytes);
      encodeRLEChannel(bBuf, width, lineBytes);
      encodeRLEChannel(eBuf, width, lineBytes);
      chunks.push(new Uint8Array(lineBytes));
    } else {
      const raw = new Uint8Array(width * 4);
      for (let x = 0; x < width; x++) {
        raw[x * 4] = rBuf[x];
        raw[x * 4 + 1] = gBuf[x];
        raw[x * 4 + 2] = bBuf[x];
        raw[x * 4 + 3] = eBuf[x];
      }
      chunks.push(raw);
    }
  }

  return new Blob(chunks, { type: 'image/vnd.radiance' });
}
