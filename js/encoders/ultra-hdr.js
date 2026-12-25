/**
 * Standards-compliant Wide-Gamut Google Ultra HDR / Adobe Gain Map JPEG encoder (.jpg).
 *
 * Fixes true wide-gamut fidelity end-to-end:
 *  - Primary JPEG pixels are encoded in the target wide gamut (Display P3 or Rec.2020)
 *    with a genuine embedded ICC v2.4 color profile (APP2 ICC_PROFILE, Bradford D65->D50).
 *    Even viewers that ignore HDR gain maps (Instagram, Facebook, LinkedIn, SDR Preview)
 *    immediately display true wide-gamut Display P3 / Rec.2020 colors!
 *  - Gain Map JPEG is computed directly in the SAME wide-gamut linear space relative to
 *    the embedded base rendition (never clipped back to sRGB), so HDR viewers reconstruct
 *    full peak luminance AND full wide-gamut color volume up to peakNits.
 *  - JFIF APP0 remains first after SOI (FF D8), followed by APP2 ICC_PROFILE, APP1 XMP,
 *    and APP2 MPF with exact TIFF-relative offsets to the appended Gain Map JPEG.
 */

import { linearToSrgb, srgbToLinear } from '../color-science.js';
import { buildWideGamutICCProfile, buildJpegIccSegment } from './icc.js';

function canvasToJpegBytes(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) return reject(new Error('Failed to encode JPEG'));
        resolve(new Uint8Array(await blob.arrayBuffer()));
      },
      'image/jpeg',
      quality
    );
  });
}

function utf8Bytes(str) {
  return new TextEncoder().encode(str);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Strictly monotonic C1-smooth highlight roll-off matching renderer.js.
 * Maps linear [0, ∞) relative to paperWhite into [0, 1] with zero negative/NaN inversions.
 */
function softRollOff(v) {
  if (v <= 0 || !Number.isFinite(v)) return 0;
  const knee = 0.72;
  if (v <= knee) return v;
  const x = v - knee;
  return knee + x / (1.0 + x / (1.0 - knee));
}

/** Wrap payload in a JPEG APPn marker segment (0xFFE1 = APP1, 0xFFE2 = APP2) */
function makeAppSegment(markerByte, prefixBytes, bodyBytes) {
  const payloadLen = prefixBytes.length + bodyBytes.length;
  const segLen = payloadLen + 2;
  const out = new Uint8Array(2 + segLen);
  out[0] = 0xff;
  out[1] = markerByte;
  out[2] = (segLen >> 8) & 0xff;
  out[3] = segLen & 0xff;
  out.set(prefixBytes, 4);
  out.set(bodyBytes, 4 + prefixBytes.length);
  return out;
}

function buildXmpSegment(xmpXml) {
  const prefix = utf8Bytes('http://ns.adobe.com/xap/1.0/\0');
  const body = utf8Bytes(xmpXml);
  return makeAppSegment(0xe1, prefix, body);
}

function buildPrimaryXmp(gainMapByteLength) {
  return (
    `<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="NitWaveHDR">` +
    `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
    `<rdf:Description rdf:about="" ` +
    `xmlns:hdrgm="http://ns.adobe.com/hdr-gain-map/1.0/" ` +
    `xmlns:Container="http://ns.google.com/photos/1.0/container/" ` +
    `xmlns:Item="http://ns.google.com/photos/1.0/container/item/" ` +
    `hdrgm:Version="1.0">` +
    `<Container:Directory>` +
    `<rdf:Seq>` +
    `<rdf:li rdf:parseType="Resource">` +
    `<Container:Item Item:Semantic="Primary" Item:Mime="image/jpeg"/>` +
    `</rdf:li>` +
    `<rdf:li rdf:parseType="Resource">` +
    `<Container:Item Item:Semantic="GainMap" Item:Mime="image/jpeg" Item:Length="${gainMapByteLength}"/>` +
    `</rdf:li>` +
    `</rdf:Seq>` +
    `</Container:Directory>` +
    `</rdf:Description>` +
    `</rdf:RDF>` +
    `</x:xmpmeta>`
  );
}

function buildGainMapXmp(gm) {
  const f = (n) => Number(n).toFixed(6);
  return (
    `<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="NitWaveHDR">` +
    `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
    `<rdf:Description rdf:about="" ` +
    `xmlns:hdrgm="http://ns.adobe.com/hdr-gain-map/1.0/" ` +
    `hdrgm:Version="1.0" ` +
    `hdrgm:GainMapMin="${f(gm.gainMapMin)}" ` +
    `hdrgm:GainMapMax="${f(gm.gainMapMax)}" ` +
    `hdrgm:Gamma="1.000000" ` +
    `hdrgm:OffsetSDR="${f(gm.offset)}" ` +
    `hdrgm:OffsetHDR="${f(gm.offset)}" ` +
    `hdrgm:HDRCapacityMin="${f(gm.hdrCapacityMin)}" ` +
    `hdrgm:HDRCapacityMax="${f(gm.hdrCapacityMax)}" ` +
    `hdrgm:BaseRenditionIsHDR="False"/>` +
    `</rdf:RDF>` +
    `</x:xmpmeta>`
  );
}

/**
 * Build MPF APP2 segment (90 bytes total, length field = 88).
 * TIFF header begins at byte offset 8 of the returned segment.
 */
function buildMpfSegment(primaryTotalSize, gainMapSize, gainMapOffsetFromTiffStart) {
  const buf = new ArrayBuffer(90);
  const bytes = new Uint8Array(buf);
  const v = new DataView(buf);

  bytes[0] = 0xff;
  bytes[1] = 0xe2;          // APP2
  v.setUint16(2, 88, false); // length = 2 + 4 ("MPF\0") + 82 (TIFF+IFD+entries) = 88
  bytes[4] = 0x4d;
  bytes[5] = 0x50;
  bytes[6] = 0x46;
  bytes[7] = 0x00;

  // TIFF Header starts here (base offset = 8)
  const T = 8;
  bytes[T + 0] = 0x4d; // 'M' big-endian
  bytes[T + 1] = 0x4d; // 'M'
  v.setUint16(T + 2, 0x002a, false);
  v.setUint32(T + 4, 8, false);

  const IFD = T + 8;
  v.setUint16(IFD, 3, false);

  // Tag 0xB000: MPFVersion = "0100"
  v.setUint16(IFD + 2, 0xb000, false);
  v.setUint16(IFD + 4, 7, false);
  v.setUint32(IFD + 6, 4, false);
  bytes[IFD + 10] = 0x30; bytes[IFD + 11] = 0x31; bytes[IFD + 12] = 0x30; bytes[IFD + 13] = 0x30;

  // Tag 0xB001: NumberOfImages = 2
  v.setUint16(IFD + 14, 0xb001, false);
  v.setUint16(IFD + 16, 4, false);
  v.setUint32(IFD + 18, 1, false);
  v.setUint32(IFD + 22, 2, false);

  // Tag 0xB002: MPEntry (32 bytes = 2 * 16)
  v.setUint16(IFD + 26, 0xb002, false);
  v.setUint16(IFD + 28, 7, false);
  v.setUint32(IFD + 30, 32, false);
  v.setUint32(IFD + 34, 50, false); // offset from TIFF header: 8 + 2 + 36 + 4 = 50

  // Next IFD = 0
  v.setUint32(IFD + 38, 0, false);

  const MP = T + 50;
  // Entry 0: Primary Image
  v.setUint32(MP + 0, 0x00030000, false);
  v.setUint32(MP + 4, primaryTotalSize, false);
  v.setUint32(MP + 8, 0, false);
  v.setUint16(MP + 12, 0, false);
  v.setUint16(MP + 14, 0, false);

  // Entry 1: Gain Map Image
  v.setUint32(MP + 16, 0x00000000, false);
  v.setUint32(MP + 20, gainMapSize, false);
  v.setUint32(MP + 24, gainMapOffsetFromTiffStart, false);
  v.setUint16(MP + 28, 0, false);
  v.setUint16(MP + 30, 0, false);

  return bytes;
}

/**
 * Find insertion point immediately after SOI (FF D8) and any JFIF APP0 (FF E0) marker,
 * keeping JFIF strictly first for full compatibility with strict JPEG/MPF/ImageIO decoders.
 */
function findSegmentInsertOffset(jpegBytes) {
  let pos = 2; // skip FF D8
  while (pos + 4 < jpegBytes.length && jpegBytes[pos] === 0xff && jpegBytes[pos + 1] === 0xe0) {
    const segLen = (jpegBytes[pos + 2] << 8) | jpegBytes[pos + 3];
    pos += 2 + segLen;
  }
  return pos;
}

function insertSegmentsAt(jpegBytes, insertOffset, segments) {
  let totalSegLen = 0;
  for (const s of segments) totalSegLen += s.length;
  const out = new Uint8Array(jpegBytes.length + totalSegLen);
  out.set(jpegBytes.subarray(0, insertOffset), 0);
  let pos = insertOffset;
  for (const s of segments) {
    out.set(s, pos);
    pos += s.length;
  }
  out.set(jpegBytes.subarray(insertOffset), pos);
  return out;
}

/**
 * Encode processed HDR result as a true Wide-Gamut Ultra HDR JPEG (.jpg)
 * with embedded Display P3 or Rec.2020 ICC profile + ISO 21496-1 RGB Gain Map.
 */
export async function encodeUltraHDRJpeg(result, opts = {}) {
  const quality = opts.quality ?? 0.92;
  const gainMapQuality = opts.gainMapQuality ?? 0.88;
  const { width, height, hdrNits, targetGamut, paperWhiteNits, stats } = result;
  const count = width * height;
  const invPW = 1.0 / paperWhiteNits;
  const offset = 1 / 64; // Standard hdrgm OffsetSDR / OffsetHDR = 0.015625

  // 1. Build enhanced wide-gamut base rendition (exact P3 or Rec.2020 code values with sRGB TRC)
  //    AND compute exact 3-channel HDR log2 gain map in the SAME wide-gamut space (zero sRGB clipping!).
  const baseRgba = new Uint8ClampedArray(count * 4);
  const logGains = new Float32Array(count * 3);
  let minLog = Infinity;
  let maxLog = -Infinity;

  for (let i = 0; i < count; i++) {
    const o3 = i * 3;
    const o4 = i * 4;

    const hr = Math.max(0, hdrNits[o3] * invPW);
    const hg = Math.max(0, hdrNits[o3 + 1] * invPW);
    const hb = Math.max(0, hdrNits[o3 + 2] * invPW);

    // Hue-preserving monotonic shoulder for the wide-gamut SDR base rendition
    let br = hr;
    let bg = hg;
    let bb = hb;
    const maxC = Math.max(br, bg, bb);
    if (maxC > 0.72) {
      const mapped = softRollOff(maxC);
      const s = mapped / maxC;
      br *= s;
      bg *= s;
      bb *= s;
      if (maxC > 1.6) {
        const core = Math.min(1.0, (maxC - 1.6) / 4.5) * 0.55;
        br += (mapped - br) * core;
        bg += (mapped - bg) * core;
        bb += (mapped - bb) * core;
      }
    }

    // Encode base pixel directly in target wide gamut (Display P3 or Rec.2020) with sRGB TRC
    const r8 = Math.round(linearToSrgb(br) * 255);
    const g8 = Math.round(linearToSrgb(bg) * 255);
    const b8 = Math.round(linearToSrgb(bb) * 255);
    baseRgba[o4] = r8;
    baseRgba[o4 + 1] = g8;
    baseRgba[o4 + 2] = b8;
    baseRgba[o4 + 3] = 255;

    // Linearize quantized base code values so gain map accurately reconstructs HDR from the exact saved base
    const baseLinR = srgbToLinear(r8 / 255);
    const baseLinG = srgbToLinear(g8 / 255);
    const baseLinB = srgbToLinear(b8 / 255);

    const lr = Math.log2((hr + offset) / (baseLinR + offset));
    const lg = Math.log2((hg + offset) / (baseLinG + offset));
    const lb = Math.log2((hb + offset) / (baseLinB + offset));

    logGains[o3] = lr;
    logGains[o3 + 1] = lg;
    logGains[o3 + 2] = lb;

    const lo = Math.min(lr, lg, lb);
    const hi = Math.max(lr, lg, lb);
    if (lo < minLog) minLog = lo;
    if (hi > maxLog) maxLog = hi;
  }

  minLog = clamp(minLog, -2.0, 0.0);
  maxLog = clamp(Math.max(maxLog, 0.5), 0.5, 4.5);
  const span = Math.max(maxLog - minLog, 0.001);

  // Render wide-gamut base JPEG (raw RGB bytes untouched by canvas)
  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = width;
  baseCanvas.height = height;
  baseCanvas.getContext('2d').putImageData(new ImageData(baseRgba, width, height), 0, 0);
  const rawBaseJpeg = await canvasToJpegBytes(baseCanvas, quality);

  // 2. Render 3-channel RGB Gain Map JPEG
  const gmRgba = new Uint8ClampedArray(count * 4);
  for (let i = 0; i < count; i++) {
    const o3 = i * 3;
    const o4 = i * 4;
    gmRgba[o4] = Math.round(clamp((logGains[o3] - minLog) / span, 0, 1) * 255);
    gmRgba[o4 + 1] = Math.round(clamp((logGains[o3 + 1] - minLog) / span, 0, 1) * 255);
    gmRgba[o4 + 2] = Math.round(clamp((logGains[o3 + 2] - minLog) / span, 0, 1) * 255);
    gmRgba[o4 + 3] = 255;
  }
  const gmCanvas = document.createElement('canvas');
  gmCanvas.width = width;
  gmCanvas.height = height;
  gmCanvas.getContext('2d').putImageData(new ImageData(gmRgba, width, height), 0, 0);
  const rawGainJpeg = await canvasToJpegBytes(gmCanvas, gainMapQuality);

  // 3. Inject hdrgm XMP into Gain Map JPEG (after APP0)
  const gainMapMeta = {
    gainMapMin: minLog,
    gainMapMax: maxLog,
    offset,
    hdrCapacityMin: 0.0,
    hdrCapacityMax: Math.max(0.5, Math.log2(Math.max(stats.maxCLL, paperWhiteNits) / paperWhiteNits)),
  };
  const gainMapXmpSeg = buildXmpSegment(buildGainMapXmp(gainMapMeta));
  const gmInsertOffset = findSegmentInsertOffset(rawGainJpeg);
  const gainMapJpeg = insertSegmentsAt(rawGainJpeg, gmInsertOffset, [gainMapXmpSeg]);

  // 4. Build genuine ICC v2.4 Wide-Gamut Profile segment (Display P3 or Rec.2020)
  const iccBytes = buildWideGamutICCProfile(targetGamut);
  const primaryIccSeg = buildJpegIccSegment(iccBytes);

  // 5. Build Primary XMP + MPF APP2 with exact offsets (keeping JFIF APP0 first!)
  const primaryXmpSeg = buildXmpSegment(buildPrimaryXmp(gainMapJpeg.length));
  const baseInsertOffset = findSegmentInsertOffset(rawBaseJpeg);
  const mpfPlaceholderLen = 90;
  const primaryTotalLen =
    rawBaseJpeg.length + primaryIccSeg.length + primaryXmpSeg.length + mpfPlaceholderLen;

  // TIFF header starts at: baseInsertOffset + primaryIccSeg + primaryXmpSeg + 8 (FF E2 + len + "MPF\0")
  const mpfTiffAbsOffset = baseInsertOffset + primaryIccSeg.length + primaryXmpSeg.length + 8;
  const gainMapOffsetFromTiff = primaryTotalLen - mpfTiffAbsOffset;

  const mpfSeg = buildMpfSegment(primaryTotalLen, gainMapJpeg.length, gainMapOffsetFromTiff);
  const primaryJpeg = insertSegmentsAt(rawBaseJpeg, baseInsertOffset, [
    primaryIccSeg,
    primaryXmpSeg,
    mpfSeg,
  ]);

  // 6. Concatenate Primary Wide-Gamut JPEG + Gain Map JPEG into single Ultra HDR file
  const combined = new Uint8Array(primaryJpeg.length + gainMapJpeg.length);
  combined.set(primaryJpeg, 0);
  combined.set(gainMapJpeg, primaryJpeg.length);

  return new Blob([combined], { type: 'image/jpeg' });
}
