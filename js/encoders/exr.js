/**
 * Standards-compliant OpenEXR (.exr) scanline encoder.
 * Outputs linear scene-referred half-float (FP16) RGB with embedded
 * CIE chromaticities (Display P3 or Rec.2020) and whiteLuminance metadata.
 * Uncompressed scanlines guarantee universal compatibility (macOS Preview,
 * Blender, DaVinci Resolve, Photoshop, Nuke, ImageIO).
 */

import { GAMUT_PRIMARIES } from '../color-science.js';

const floatView = new Float32Array(1);
const int32View = new Int32Array(floatView.buffer);

/** Convert IEEE-754 float32 -> half-float (FP16) uint16 */
export function float32ToFloat16(val) {
  floatView[0] = val;
  const x = int32View[0];
  const sign = (x >> 16) & 0x8000;
  let exp = ((x >> 23) & 0xff) - 127 + 15;
  let mant = x & 0x007fffff;

  if (exp <= 0) {
    if (exp < -10) return sign;
    mant = (mant | 0x00800000) >> (1 - exp);
    return sign | ((mant + 0x00001000) >> 13);
  }
  if (exp === 0xff - (127 - 15)) {
    return mant === 0 ? sign | 0x7c00 : sign | 0x7e00;
  }
  if (exp >= 31) return sign | 0x7c00;
  return sign | (exp << 10) | ((mant + 0x00001000) >> 13);
}

class BinaryWriter {
  constructor(initialSize = 1024) {
    this.chunks = [];
    this.length = 0;
  }
  pushBytes(bytes) {
    this.chunks.push(bytes);
    this.length += bytes.length;
  }
  pushString(str, nullTerminate = false) {
    const len = str.length + (nullTerminate ? 1 : 0);
    const out = new Uint8Array(len);
    for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i);
    this.pushBytes(out);
  }
  pushUint8(v) {
    this.pushBytes(new Uint8Array([v & 0xff]));
  }
  pushInt32(v) {
    const b = new ArrayBuffer(4);
    new DataView(b).setInt32(0, v, true);
    this.pushBytes(new Uint8Array(b));
  }
  pushUint32(v) {
    const b = new ArrayBuffer(4);
    new DataView(b).setUint32(0, v, true);
    this.pushBytes(new Uint8Array(b));
  }
  pushFloat32(v) {
    const b = new ArrayBuffer(4);
    new DataView(b).setFloat32(0, v, true);
    this.pushBytes(new Uint8Array(b));
  }
  toUint8Array() {
    const out = new Uint8Array(this.length);
    let offset = 0;
    for (const c of this.chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }
}

function writeAttr(w, name, type, payloadWriter) {
  w.pushString(name, true);
  w.pushString(type, true);
  const pw = new BinaryWriter();
  payloadWriter(pw);
  const payload = pw.toUint8Array();
  w.pushUint32(payload.length);
  w.pushBytes(payload);
}

/**
 * Encode processed HDR result as an OpenEXR (.exr) Blob.
 * Pixel values are normalized so paperWhiteNits = 1.0 (scene-referred linear HDR),
 * preserving exact physical luminance via the `whiteLuminance` attribute.
 */
export function encodeOpenEXR(result) {
  const { width, height, hdrNits, targetGamut, paperWhiteNits } = result;
  const prim = GAMUT_PRIMARIES[targetGamut] || GAMUT_PRIMARIES.p3;
  const invPW = 1.0 / paperWhiteNits;

  const header = new BinaryWriter();
  // EXR magic number (0x01312f76) & version (2, scanline)
  header.pushUint32(20000630);
  header.pushUint32(2);

  // channels (must be alphabetically sorted: B, G, R)
  writeAttr(header, 'channels', 'chlist', (p) => {
    for (const ch of ['B', 'G', 'R']) {
      p.pushString(ch, true);
      p.pushInt32(1);   // pixel type: 1 = HALF (FP16)
      p.pushUint8(0);   // pLinear
      p.pushBytes(new Uint8Array([0, 0, 0])); // reserved
      p.pushInt32(1);   // xSampling
      p.pushInt32(1);   // ySampling
    }
    p.pushUint8(0); // end of chlist
  });

  // chromaticities (Display P3 or Rec.2020)
  writeAttr(header, 'chromaticities', 'chromaticities', (p) => {
    p.pushFloat32(prim.r.x); p.pushFloat32(prim.r.y);
    p.pushFloat32(prim.g.x); p.pushFloat32(prim.g.y);
    p.pushFloat32(prim.b.x); p.pushFloat32(prim.b.y);
    p.pushFloat32(prim.w.x); p.pushFloat32(prim.w.y);
  });

  writeAttr(header, 'compression', 'compression', (p) => p.pushUint8(0)); // NO_COMPRESSION

  writeAttr(header, 'dataWindow', 'box2i', (p) => {
    p.pushInt32(0); p.pushInt32(0);
    p.pushInt32(width - 1); p.pushInt32(height - 1);
  });

  writeAttr(header, 'displayWindow', 'box2i', (p) => {
    p.pushInt32(0); p.pushInt32(0);
    p.pushInt32(width - 1); p.pushInt32(height - 1);
  });

  writeAttr(header, 'lineOrder', 'lineOrder', (p) => p.pushUint8(0)); // INCREASING_Y
  writeAttr(header, 'pixelAspectRatio', 'float', (p) => p.pushFloat32(1.0));
  writeAttr(header, 'screenWindowCenter', 'v2f', (p) => { p.pushFloat32(0); p.pushFloat32(0); });
  writeAttr(header, 'screenWindowWidth', 'float', (p) => p.pushFloat32(1.0));
  writeAttr(header, 'whiteLuminance', 'float', (p) => p.pushFloat32(paperWhiteNits));

  // Terminate header
  header.pushUint8(0);
  const headerBytes = header.toUint8Array();

  const offsetTableSize = height * 8;
  const scanlinePixelBytes = width * 3 * 2; // B, G, R half-floats
  const scanlineChunkBytes = 8 + scanlinePixelBytes; // y (i32) + dataSize (i32) + pixels
  const totalBytes = headerBytes.length + offsetTableSize + height * scanlineChunkBytes;

  const out = new Uint8Array(totalBytes);
  const view = new DataView(out.buffer);
  out.set(headerBytes, 0);

  let tablePos = headerBytes.length;
  let dataPos = headerBytes.length + offsetTableSize;

  for (let y = 0; y < height; y++) {
    // Write 64-bit LE scanline offset
    view.setUint32(tablePos, dataPos & 0xffffffff, true);
    view.setUint32(tablePos + 4, Math.floor(dataPos / 4294967296), true);
    tablePos += 8;

    // Scanline chunk header
    view.setInt32(dataPos, y, true);
    view.setInt32(dataPos + 4, scanlinePixelBytes, true);
    dataPos += 8;

    const rowOffset = y * width * 3;
    const bStart = dataPos;
    const gStart = dataPos + width * 2;
    const rStart = dataPos + width * 4;

    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x * 3;
      const rH = float32ToFloat16(hdrNits[idx] * invPW);
      const gH = float32ToFloat16(hdrNits[idx + 1] * invPW);
      const bH = float32ToFloat16(hdrNits[idx + 2] * invPW);
      view.setUint16(bStart + x * 2, bH, true);
      view.setUint16(gStart + x * 2, gH, true);
      view.setUint16(rStart + x * 2, rH, true);
    }

    dataPos += scanlinePixelBytes;
  }

  return new Blob([out], { type: 'image/x-exr' });
}
