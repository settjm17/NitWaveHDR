/**
 * Universal Client-Side Image Loader for NitWaveHDR.
 *
 * Supports:
 * - Native browser formats: JPEG/JPG/JFIF, PNG, WebP, AVIF, GIF, BMP, SVG, ICO,
 *   plus HEIC/HEIF & camera RAW (DNG/CR2/NEF/ARW) on OS/browsers that decode them natively (e.g. Safari/macOS).
 * - Built-in pure-JS decoders (zero dependencies) for:
 *   - Radiance HDR (.hdr / .pic) RGBE (tone-mapped smoothly to working canvas!)
 *   - Uncompressed / PackBits TIFF (.tif / .tiff) 8-bit & 16-bit RGB / RGBA / Grayscale
 */

import { linearToSrgb } from './color-science.js';

export const ACCEPTED_EXTENSIONS =
  'image/*,.jpg,.jpeg,.jfif,.pjpeg,.pjp,.png,.webp,.avif,.gif,.bmp,.dib,.svg,.ico,.heic,.heif,.tif,.tiff,.hdr,.pic,.dng,.cr2,.nef,.arw';

export const SUPPORTED_FORMATS_LABEL =
  'JPG, PNG, WebP, AVIF, HEIC*, TIFF, GIF, BMP, SVG, ICO, HDR';

function getExt(filename = '') {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx + 1).toLowerCase() : '';
}

function getCleanName(filename = '') {
  return filename.replace(/\.[^.]+$/, '') || 'image';
}

/** Try standard HTMLImageElement decoding (handles JPG, PNG, WebP, AVIF, GIF, BMP, SVG, ICO, and native HEIC/RAW on Safari) */
function decodeViaImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || 1200;
      const h = img.naturalHeight || 800;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(canvas);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image element decode failed'));
    };
    img.src = url;
  });
}

/** Try createImageBitmap (respects EXIF orientation & handles more formats in Chromium/Firefox) */
async function decodeViaImageBitmap(file) {
  if (typeof createImageBitmap !== 'function') throw new Error('createImageBitmap unavailable');
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0);
  if (typeof bitmap.close === 'function') bitmap.close();
  return canvas;
}

// ---------------------------------------------------------------------------
// Pure-JS Radiance HDR (.hdr / .pic) RGBE Decoder
// ---------------------------------------------------------------------------

function readAsciiLine(bytes, state) {
  let s = '';
  while (state.pos < bytes.length) {
    const ch = bytes[state.pos++];
    if (ch === 0x0a) break;
    if (ch !== 0x0d) s += String.fromCharCode(ch);
  }
  return s;
}

function decodeRadianceHDR(buffer) {
  const bytes = new Uint8Array(buffer);
  const state = { pos: 0 };
  const sig = readAsciiLine(bytes, state);
  if (!sig.startsWith('#?RADIANCE') && !sig.startsWith('#?RGBE')) {
    throw new Error('Invalid Radiance HDR header');
  }

  let exposure = 1.0;
  while (state.pos < bytes.length) {
    const line = readAsciiLine(bytes, state);
    if (line.trim() === '') break;
    if (line.startsWith('EXPOSURE=')) {
      const val = parseFloat(line.slice(9));
      if (Number.isFinite(val) && val > 0) exposure = val;
    }
  }

  const resLine = readAsciiLine(bytes, state);
  const match = resLine.match(/-Y\s+(\d+)\s+\+X\s+(\d+)/);
  if (!match) throw new Error('Unsupported Radiance HDR resolution line');

  const height = parseInt(match[1], 10);
  const width = parseInt(match[2], 10);
  const linRGB = new Float32Array(width * height * 3);
  const scanline = new Uint8Array(width * 4);

  const decodeRGBE = (r, g, b, e, outIdx) => {
    if (e === 0) return;
    const scale = Math.pow(2, e - 128 - 8) / exposure;
    linRGB[outIdx] = r * scale;
    linRGB[outIdx + 1] = g * scale;
    linRGB[outIdx + 2] = b * scale;
  };

  for (let y = 0; y < height; y++) {
    const b0 = bytes[state.pos];
    const b1 = bytes[state.pos + 1];
    const b2 = bytes[state.pos + 2];
    const b3 = bytes[state.pos + 3];

    const isNewRLE =
      width >= 8 && width <= 0x7fff && b0 === 2 && b1 === 2 && ((b2 << 8) | b3) === width;

    if (isNewRLE) {
      state.pos += 4;
      for (let ch = 0; ch < 4; ch++) {
        let x = 0;
        while (x < width && state.pos < bytes.length) {
          const count = bytes[state.pos++];
          if (count > 128) {
            const run = count - 128;
            const val = bytes[state.pos++];
            for (let k = 0; k < run && x < width; k++) scanline[ch * width + x++] = val;
          } else {
            for (let k = 0; k < count && x < width; k++) {
              scanline[ch * width + x++] = bytes[state.pos++];
            }
          }
        }
      }
      for (let x = 0; x < width; x++) {
        decodeRGBE(
          scanline[x],
          scanline[width + x],
          scanline[width * 2 + x],
          scanline[width * 3 + x],
          (y * width + x) * 3
        );
      }
    } else {
      for (let x = 0; x < width; x++) {
        const r = bytes[state.pos++];
        const g = bytes[state.pos++];
        const b = bytes[state.pos++];
        const e = bytes[state.pos++];
        decodeRGBE(r, g, b, e, (y * width + x) * 3);
      }
    }
  }

  // Tone-map gently into working sRGB canvas preserving highlight ratios
  let maxVal = 0.01;
  for (let i = 0; i < linRGB.length; i++) if (linRGB[i] > maxVal) maxVal = linRGB[i];
  const norm = maxVal > 1.5 ? 1.0 : 1.0;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    const o3 = i * 3;
    const o4 = i * 4;
    const r = Math.max(0, linRGB[o3] * norm);
    const g = Math.max(0, linRGB[o3 + 1] * norm);
    const b = Math.max(0, linRGB[o3 + 2] * norm);
    const tmR = r / (1 + r * 0.4);
    const tmG = g / (1 + g * 0.4);
    const tmB = b / (1 + b * 0.4);
    img.data[o4] = Math.round(linearToSrgb(tmR) * 255);
    img.data[o4 + 1] = Math.round(linearToSrgb(tmG) * 255);
    img.data[o4 + 2] = Math.round(linearToSrgb(tmB) * 255);
    img.data[o4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// ---------------------------------------------------------------------------
// Pure-JS TIFF (.tif / .tiff) Decoder (Uncompressed & PackBits, 8/16-bit RGB/RGBA/Gray)
// ---------------------------------------------------------------------------

function decodePackBits(src, expectedLen) {
  const out = new Uint8Array(expectedLen);
  let i = 0;
  let o = 0;
  while (i < src.length && o < expectedLen) {
    let n = src[i++];
    if (n > 127) n -= 256;
    if (n >= 0 && n <= 127) {
      const count = n + 1;
      for (let k = 0; k < count && i < src.length && o < expectedLen; k++) out[o++] = src[i++];
    } else if (n >= -127 && n <= -1) {
      const count = 1 - n;
      const val = src[i++];
      for (let k = 0; k < count && o < expectedLen; k++) out[o++] = val;
    }
  }
  return out;
}

function decodeTIFF(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const b0 = bytes[0];
  const b1 = bytes[1];
  const le = b0 === 0x49 && b1 === 0x49;
  const be = b0 === 0x4d && b1 === 0x4d;
  if (!le && !be) throw new Error('Invalid TIFF byte order marker');
  if (view.getUint16(2, le) !== 42) throw new Error('Unsupported TIFF variant');

  const ifdOffset = view.getUint32(4, le);
  const entryCount = view.getUint16(ifdOffset, le);

  const readValues = (type, count, valOff) => {
    const typeSize = type === 3 ? 2 : type === 4 ? 4 : 1;
    const total = typeSize * count;
    const start = total <= 4 ? valOff : view.getUint32(valOff, le);
    const out = [];
    for (let i = 0; i < count; i++) {
      const p = start + i * typeSize;
      if (type === 3) out.push(view.getUint16(p, le));
      else if (type === 4) out.push(view.getUint32(p, le));
      else out.push(view.getUint8(p));
    }
    return out;
  };

  let width = 0;
  let height = 0;
  let samplesPerPixel = 1;
  let bitsPerSample = [8];
  let compression = 1;
  let photometric = 2;
  let rowsPerStrip = 0;
  let stripOffsets = [];
  let stripByteCounts = [];
  let planarConfig = 1;

  for (let i = 0; i < entryCount; i++) {
    const e = ifdOffset + 2 + i * 12;
    const tag = view.getUint16(e, le);
    const type = view.getUint16(e + 2, le);
    const count = view.getUint32(e + 4, le);
    const valOff = e + 8;

    if (tag === 256) width = readValues(type, count, valOff)[0];
    else if (tag === 257) height = readValues(type, count, valOff)[0];
    else if (tag === 258) bitsPerSample = readValues(type, count, valOff);
    else if (tag === 259) compression = readValues(type, count, valOff)[0];
    else if (tag === 262) photometric = readValues(type, count, valOff)[0];
    else if (tag === 273) stripOffsets = readValues(type, count, valOff);
    else if (tag === 277) samplesPerPixel = readValues(type, count, valOff)[0];
    else if (tag === 278) rowsPerStrip = readValues(type, count, valOff)[0];
    else if (tag === 279) stripByteCounts = readValues(type, count, valOff);
    else if (tag === 284) planarConfig = readValues(type, count, valOff)[0];
  }

  if (!width || !height || stripOffsets.length === 0) {
    throw new Error('TIFF missing image dimensions or strip data');
  }
  if (compression !== 1 && compression !== 32773) {
    throw new Error('Compressed TIFF (LZW/Deflate/JPEG) is not supported in this browser; try PNG, JPG, or uncompressed TIFF.');
  }
  if (planarConfig !== 1) {
    throw new Error('Planar TIFF layout is not supported.');
  }

  const bps = bitsPerSample[0] || 8;
  if (bps !== 8 && bps !== 16) {
    throw new Error(`TIFF bit depth (${bps}-bit) is not supported (supports 8-bit & 16-bit).`);
  }

  const bytesPerSample = bps / 8;
  const rowsPer = rowsPerStrip || height;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(width, height);
  const dst = imgData.data;

  let curRow = 0;
  for (let s = 0; s < stripOffsets.length && curRow < height; s++) {
    const stripRows = Math.min(rowsPer, height - curRow);
    const expected = stripRows * width * samplesPerPixel * bytesPerSample;
    const rawLen = stripByteCounts[s] || expected;
    const rawSlice = bytes.subarray(stripOffsets[s], stripOffsets[s] + rawLen);
    const strip = compression === 32773 ? decodePackBits(rawSlice, expected) : rawSlice;
    const stripView = new DataView(strip.buffer, strip.byteOffset, strip.byteLength);

    const readSample = (idx) => {
      if (bps === 16) return stripView.getUint16(idx * 2, le) / 257;
      return strip[idx];
    };

    for (let r = 0; r < stripRows; r++) {
      const y = curRow + r;
      for (let x = 0; x < width; x++) {
        const si = (r * width + x) * samplesPerPixel;
        const di = (y * width + x) * 4;
        if (samplesPerPixel >= 3) {
          dst[di] = Math.round(readSample(si));
          dst[di + 1] = Math.round(readSample(si + 1));
          dst[di + 2] = Math.round(readSample(si + 2));
          dst[di + 3] = samplesPerPixel >= 4 ? Math.round(readSample(si + 3)) : 255;
        } else {
          let g = Math.round(readSample(si));
          if (photometric === 0) g = 255 - g; // WhiteIsZero
          dst[di] = g;
          dst[di + 1] = g;
          dst[di + 2] = g;
          dst[di + 3] = samplesPerPixel >= 2 ? Math.round(readSample(si + 1)) : 255;
        }
      }
    }
    curRow += stripRows;
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

// ---------------------------------------------------------------------------
// Public Entry Point
// ---------------------------------------------------------------------------

/**
 * Decode almost any modern image File into an HTMLCanvasElement.
 * Returns `{ canvas, name, format }`.
 */
export async function loadAnyImageFile(file) {
  if (!file) throw new Error('No file selected.');
  const ext = getExt(file.name);
  const name = getCleanName(file.name);
  const mime = (file.type || '').toLowerCase();

  // 1. Radiance HDR (.hdr / .pic)
  if (ext === 'hdr' || ext === 'pic') {
    const buf = await file.arrayBuffer();
    return { canvas: decodeRadianceHDR(buf), name, format: 'HDR (RGBE)' };
  }

  // 2. Try native browser decoding first (handles JPG, PNG, WebP, AVIF, GIF, BMP, SVG, ICO,
  //    plus HEIC/HEIF, TIFF, and camera RAW on browsers/OSes with native support like Safari/macOS).
  try {
    const canvas = await decodeViaImageBitmap(file);
    return { canvas, name, format: (ext || mime.replace('image/', '') || 'image').toUpperCase() };
  } catch {
    // Fallback to HTMLImageElement (handles SVG & older quirks cleanly)
    try {
      const canvas = await decodeViaImageElement(file);
      return { canvas, name, format: (ext || mime.replace('image/', '') || 'image').toUpperCase() };
    } catch {
      // Continue to pure-JS fallbacks below
    }
  }

  // 3. Pure-JS TIFF fallback for Chrome/Firefox
  if (ext === 'tif' || ext === 'tiff' || mime === 'image/tiff') {
    const buf = await file.arrayBuffer();
    return { canvas: decodeTIFF(buf), name, format: 'TIFF' };
  }

  // 4. Clear actionable guidance for formats not natively decoded by this browser
  if (ext === 'heic' || ext === 'heif' || mime.includes('heic') || mime.includes('heif')) {
    throw new Error(
      'This browser cannot natively decode HEIC/HEIF photos. Open NitWaveHDR in Safari (macOS/iOS) or convert the photo to JPG, PNG, or WebP first.'
    );
  }
  if (['dng', 'cr2', 'cr3', 'nef', 'arw', 'raf', 'rw2', 'orf'].includes(ext)) {
    throw new Error(
      `Camera RAW (.${ext.toUpperCase()}) is not natively decoded by this browser. Try Safari on macOS or export a JPG/PNG/TIFF first.`
    );
  }

  throw new Error(
    `Could not decode "${file.name}". Supported formats: ${SUPPORTED_FORMATS_LABEL}.`
  );
}
