/**
 * Minimal, standards-compliant ICC v2.4 RGB matrix-TRC profile builder.
 * Generates genuine Display P3 and Rec.2020 ICC profiles with:
 * - Exact Bradford D65 -> D50 chromatic adaptation (PCS = XYZ D50)
 * - 1024-entry sRGB transfer curve LUT (shared by rTRC/gTRC/bTRC for compact size)
 * - Valid tags: desc, cprt, wtpt, chad, rXYZ, gXYZ, bXYZ, rTRC, gTRC, bTRC
 *
 * Fits inside a single JPEG APP2 ICC_PROFILE segment (~2.6 KB total).
 * Recognized natively by macOS Preview, ColorSync, iOS, Android, Chrome, Safari,
 * Firefox, Photoshop, Lightroom, Instagram, and Facebook.
 */

import {
  MAT_P3_TO_XYZ,
  MAT_REC2020_TO_XYZ,
  srgbToLinear,
} from '../color-science.js';

// ICC Profile Connection Space whitepoint: CIE D50
const D50_XYZ = [0.96420288, 1.0, 0.8249054];

// Bradford D65 -> D50 chromatic adaptation matrix (standard ICC / CSS Color 4)
const BRADFORD_D65_TO_D50 = [
   1.0478112,  0.0228866, -0.0501270,
   0.0295424,  0.9904844, -0.0170491,
  -0.0092345,  0.0150436,  0.7521316,
];

function mulMat3(a, b) {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
    a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
    a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
    a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
    a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
    a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
    a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];
}

function toS15Fixed16(val) {
  return Math.round(val * 65536);
}

function pad4(n) {
  return (n + 3) & ~3;
}

function writeAscii(bytes, offset, str) {
  for (let i = 0; i < str.length; i++) bytes[offset + i] = str.charCodeAt(i);
}

function makeXYZTag(x, y, z) {
  const buf = new ArrayBuffer(20);
  const b = new Uint8Array(buf);
  const v = new DataView(buf);
  writeAscii(b, 0, 'XYZ ');
  v.setInt32(8, toS15Fixed16(x), false);
  v.setInt32(12, toS15Fixed16(y), false);
  v.setInt32(16, toS15Fixed16(z), false);
  return b;
}

function makeSF32Tag(values) {
  const buf = new ArrayBuffer(8 + values.length * 4);
  const b = new Uint8Array(buf);
  const v = new DataView(buf);
  writeAscii(b, 0, 'sf32');
  for (let i = 0; i < values.length; i++) {
    v.setInt32(8 + i * 4, toS15Fixed16(values[i]), false);
  }
  return b;
}

function makeDescTag(text) {
  // ICC v2 'desc' (textDescriptionType)
  const asciiLen = text.length + 1; // null-terminated
  const size = 12 + asciiLen + 4 + 4 + 2 + 1 + 67;
  const buf = new ArrayBuffer(size);
  const b = new Uint8Array(buf);
  const v = new DataView(buf);
  writeAscii(b, 0, 'desc');
  v.setUint32(8, asciiLen, false);
  writeAscii(b, 12, text);
  // Remaining Unicode/ScriptCode counts stay 0
  return b;
}

function makeTextTag(text) {
  const size = 8 + text.length + 1;
  const buf = new ArrayBuffer(size);
  const b = new Uint8Array(buf);
  writeAscii(b, 0, 'text');
  writeAscii(b, 8, text);
  return b;
}

function makeSRGBCurveTag(entries = 1024) {
  const buf = new ArrayBuffer(12 + entries * 2);
  const b = new Uint8Array(buf);
  const v = new DataView(buf);
  writeAscii(b, 0, 'curv');
  v.setUint32(8, entries, false);
  for (let i = 0; i < entries; i++) {
    const lin = srgbToLinear(i / (entries - 1));
    v.setUint16(12 + i * 2, Math.round(Math.max(0, Math.min(1, lin)) * 65535), false);
  }
  return b;
}

const cache = new Map();

/**
 * Build (and cache) an ICC v2.4 profile Uint8Array for `'p3'` (Display P3) or `'rec2020'` (Rec.2020).
 */
export function buildWideGamutICCProfile(gamut = 'p3') {
  const key = gamut === 'rec2020' ? 'rec2020' : 'p3';
  if (cache.has(key)) return cache.get(key);

  const label = key === 'rec2020' ? 'Rec.2020' : 'Display P3';
  const rgbToXYZ_D65 = key === 'rec2020' ? MAT_REC2020_TO_XYZ : MAT_P3_TO_XYZ;
  const rgbToXYZ_D50 = mulMat3(BRADFORD_D65_TO_D50, rgbToXYZ_D65);

  const descData = makeDescTag(label);
  const cprtData = makeTextTag('NitWaveHDR Wide-Gamut Profile');
  const wtptData = makeXYZTag(D50_XYZ[0], D50_XYZ[1], D50_XYZ[2]);
  const chadData = makeSF32Tag(BRADFORD_D65_TO_D50);
  const rXYZData = makeXYZTag(rgbToXYZ_D50[0], rgbToXYZ_D50[3], rgbToXYZ_D50[6]);
  const gXYZData = makeXYZTag(rgbToXYZ_D50[1], rgbToXYZ_D50[4], rgbToXYZ_D50[7]);
  const bXYZData = makeXYZTag(rgbToXYZ_D50[2], rgbToXYZ_D50[5], rgbToXYZ_D50[8]);
  const trcData = makeSRGBCurveTag(1024);

  // Share single TRC buffer across rTRC, gTRC, bTRC
  const uniqueTags = [
    { sig: 'desc', data: descData },
    { sig: 'cprt', data: cprtData },
    { sig: 'wtpt', data: wtptData },
    { sig: 'chad', data: chadData },
    { sig: 'rXYZ', data: rXYZData },
    { sig: 'gXYZ', data: gXYZData },
    { sig: 'bXYZ', data: bXYZData },
    { sig: 'rTRC', data: trcData },
  ];

  // 10 tag entries in table (rTRC, gTRC, bTRC point to same data offset)
  const tagCount = 10;
  const headerSize = 128;
  const tableSize = 4 + tagCount * 12;
  let offset = headerSize + tableSize;

  const offsets = {};
  for (const t of uniqueTags) {
    offsets[t.sig] = { offset, length: t.data.length };
    offset += pad4(t.data.length);
  }
  const totalSize = offset;

  const out = new Uint8Array(totalSize);
  const v = new DataView(out.buffer);

  // ICC Header (128 bytes)
  v.setUint32(0, totalSize, false);        // profile size
  writeAscii(out, 4, 'appl');              // preferred CMM (standard widely accepted)
  out[8] = 0x02; out[9] = 0x40;            // version 2.4.0.0
  writeAscii(out, 12, 'mntr');             // device class: display monitor
  writeAscii(out, 16, 'RGB ');             // data color space
  writeAscii(out, 20, 'XYZ ');             // PCS
  // date/time: 2026-01-01 00:00:00
  v.setUint16(24, 2026, false);
  v.setUint16(26, 1, false);
  v.setUint16(28, 1, false);
  writeAscii(out, 36, 'acsp');             // profile file signature
  writeAscii(out, 40, 'APPL');             // primary platform
  // PCS illuminant D50 (s15Fixed16)
  v.setInt32(68, toS15Fixed16(D50_XYZ[0]), false);
  v.setInt32(72, toS15Fixed16(D50_XYZ[1]), false);
  v.setInt32(76, toS15Fixed16(D50_XYZ[2]), false);
  writeAscii(out, 80, 'NWHR');             // creator

  // Tag table
  v.setUint32(128, tagCount, false);
  const tableEntries = [
    ['desc', offsets.desc],
    ['cprt', offsets.cprt],
    ['wtpt', offsets.wtpt],
    ['chad', offsets.chad],
    ['rXYZ', offsets.rXYZ],
    ['gXYZ', offsets.gXYZ],
    ['bXYZ', offsets.bXYZ],
    ['rTRC', offsets.rTRC],
    ['gTRC', offsets.rTRC],
    ['bTRC', offsets.rTRC],
  ];

  let tp = 132;
  for (const [sig, info] of tableEntries) {
    writeAscii(out, tp, sig);
    v.setUint32(tp + 4, info.offset, false);
    v.setUint32(tp + 8, info.length, false);
    tp += 12;
  }

  // Write tag payloads
  for (const t of uniqueTags) {
    out.set(t.data, offsets[t.sig].offset);
  }

  cache.set(key, out);
  return out;
}

/**
 * Wrap an ICC profile inside a JPEG APP2 marker segment (`ICC_PROFILE\0\x01\x01`).
 */
export function buildJpegIccSegment(iccBytes) {
  const prefix = new Uint8Array([
    0x49, 0x43, 0x43, 0x5f, 0x50, 0x52, 0x4f, 0x46, 0x49, 0x4c, 0x45, 0x00, // "ICC_PROFILE\0"
    0x01, // chunk 1
    0x01, // of 1
  ]);
  const segLen = 2 + prefix.length + iccBytes.length;
  const out = new Uint8Array(2 + segLen);
  out[0] = 0xff;
  out[1] = 0xe2; // APP2
  out[2] = (segLen >> 8) & 0xff;
  out[3] = segLen & 0xff;
  out.set(prefix, 4);
  out.set(iccBytes, 4 + prefix.length);
  return out;
}
