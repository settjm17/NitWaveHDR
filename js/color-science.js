/**
 * NitWaveHDR — Color Science & Inverse Tone Mapping Engine
 *
 * Implements exact CIE 1931 XYZ / D65 matrix derivation, IEC 61966-2-1 sRGB EOTF/OETF,
 * ITU-R BT.2100 PQ (ST 2084) & HLG transfer functions, multi-scale local luminance
 * estimation, halo-free inverse tone mapping (ITMO), and skin-safe wide-gamut expansion
 * targeting Display P3 or Rec.2020.
 */

// ---------------------------------------------------------------------------
// 1. CIE 1931 Primaries & Exact 3×3 Matrix Derivation (D65 whitepoint)
// ---------------------------------------------------------------------------

export const D65_XY = { x: 0.3127, y: 0.3290 };

export const GAMUT_PRIMARIES = {
  srgb: {
    name: 'sRGB / Rec.709',
    r: { x: 0.6400, y: 0.3300 },
    g: { x: 0.3000, y: 0.6000 },
    b: { x: 0.1500, y: 0.0600 },
    w: D65_XY,
    cicp: 1,
  },
  p3: {
    name: 'Display P3',
    r: { x: 0.6800, y: 0.3200 },
    g: { x: 0.2650, y: 0.6900 },
    b: { x: 0.1500, y: 0.0600 },
    w: D65_XY,
    cicp: 12,
  },
  rec2020: {
    name: 'Rec.2020',
    r: { x: 0.7080, y: 0.2920 },
    g: { x: 0.1700, y: 0.7970 },
    b: { x: 0.1310, y: 0.0460 },
    w: D65_XY,
    cicp: 9,
  },
};

function xyToXYZ(p) {
  return [p.x / p.y, 1.0, (1.0 - p.x - p.y) / p.y];
}

function invertMat3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const D = -(b * i - c * h);
  const E = a * i - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const H = -(a * f - c * d);
  const I = a * e - b * d;
  const det = a * A + b * B + c * C;
  return [
    A / det, D / det, G / det,
    B / det, E / det, H / det,
    C / det, F / det, I / det,
  ];
}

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

function mulMat3Vec(m, x, y, z) {
  return [
    m[0] * x + m[1] * y + m[2] * z,
    m[3] * x + m[4] * y + m[5] * z,
    m[6] * x + m[7] * y + m[8] * z,
  ];
}

function buildRGBtoXYZ(primaries) {
  const [rx, ry, rz] = xyToXYZ(primaries.r);
  const [gx, gy, gz] = xyToXYZ(primaries.g);
  const [bx, by, bz] = xyToXYZ(primaries.b);
  const [wx, wy, wz] = xyToXYZ(primaries.w);
  const M = [
    rx, gx, bx,
    ry, gy, by,
    rz, gz, bz,
  ];
  const Minv = invertMat3(M);
  const [sr, sg, sb] = mulMat3Vec(Minv, wx, wy, wz);
  return [
    sr * rx, sg * gx, sb * bx,
    sr * ry, sg * gy, sb * by,
    sr * rz, sg * gz, sb * bz,
  ];
}

export const MAT_SRGB_TO_XYZ = buildRGBtoXYZ(GAMUT_PRIMARIES.srgb);
export const MAT_XYZ_TO_SRGB = invertMat3(MAT_SRGB_TO_XYZ);

export const MAT_P3_TO_XYZ = buildRGBtoXYZ(GAMUT_PRIMARIES.p3);
export const MAT_XYZ_TO_P3 = invertMat3(MAT_P3_TO_XYZ);

export const MAT_REC2020_TO_XYZ = buildRGBtoXYZ(GAMUT_PRIMARIES.rec2020);
export const MAT_XYZ_TO_REC2020 = invertMat3(MAT_REC2020_TO_XYZ);

export const MAT_SRGB_TO_P3 = mulMat3(MAT_XYZ_TO_P3, MAT_SRGB_TO_XYZ);
export const MAT_P3_TO_SRGB = mulMat3(MAT_XYZ_TO_SRGB, MAT_P3_TO_XYZ);

export const MAT_SRGB_TO_REC2020 = mulMat3(MAT_XYZ_TO_REC2020, MAT_SRGB_TO_XYZ);
export const MAT_REC2020_TO_SRGB = mulMat3(MAT_XYZ_TO_SRGB, MAT_REC2020_TO_XYZ);

export const MAT_P3_TO_REC2020 = mulMat3(MAT_XYZ_TO_REC2020, MAT_P3_TO_XYZ);
export const MAT_REC2020_TO_P3 = mulMat3(MAT_XYZ_TO_P3, MAT_REC2020_TO_XYZ);

// Relative luminance coefficients (Y row of RGB->XYZ)
export const LUMA_WEIGHTS = {
  srgb: [MAT_SRGB_TO_XYZ[3], MAT_SRGB_TO_XYZ[4], MAT_SRGB_TO_XYZ[5]],
  p3: [MAT_P3_TO_XYZ[3], MAT_P3_TO_XYZ[4], MAT_P3_TO_XYZ[5]],
  rec2020: [MAT_REC2020_TO_XYZ[3], MAT_REC2020_TO_XYZ[4], MAT_REC2020_TO_XYZ[5]],
};

// ---------------------------------------------------------------------------
// 2. Transfer Functions (sRGB, PQ ST 2084, HLG Rec.2100)
// ---------------------------------------------------------------------------

// Precomputed 256-entry LUT for ultra-fast sRGB byte decoding
export const SRGB_BYTE_TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const v = i / 255;
  SRGB_BYTE_TO_LINEAR[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function srgbToLinear(v) {
  if (v <= 0) return 0;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(v) {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

// ST 2084 (PQ) constants
const PQ_M1 = 2610 / 16384;
const PQ_M2 = (2523 / 4096) * 128;
const PQ_C1 = 3424 / 4096;
const PQ_C2 = (2413 / 4096) * 32;
const PQ_C3 = (2392 / 4096) * 32;

/** Encode absolute linear luminance (cd/m², nits) to PQ [0, 1] */
export function nitsToPQ(nits) {
  if (nits <= 0) return 0;
  const y = Math.min(nits / 10000, 1);
  const ym1 = Math.pow(y, PQ_M1);
  return Math.pow((PQ_C1 + PQ_C2 * ym1) / (1 + PQ_C3 * ym1), PQ_M2);
}

/** Decode PQ [0, 1] to absolute linear luminance (cd/m², nits) */
export function pqToNits(n) {
  if (n <= 0) return 0;
  const nm = Math.pow(Math.min(n, 1), 1 / PQ_M2);
  const num = Math.max(nm - PQ_C1, 0);
  const den = PQ_C2 - PQ_C3 * nm;
  return Math.pow(num / den, 1 / PQ_M1) * 10000;
}

// ITU-R BT.2100 HLG constants
const HLG_A = 0.17883277;
const HLG_B = 1 - 4 * HLG_A; // 0.28466892
const HLG_C = 0.5 - HLG_A * Math.log(4 * HLG_A); // 0.55991073

export function sceneLinearToHLG(e) {
  if (e <= 0) return 0;
  const v = Math.min(e, 1);
  return v <= 1 / 12 ? Math.sqrt(3 * v) : HLG_A * Math.log(12 * v - HLG_B) + HLG_C;
}

/**
 * Convert absolute display linear RGB (nits) to HLG signal [0, 1]
 * using the BT.2100 inverse OOTF for a reference display peak `lw`.
 */
export function nitsRGBToHLG(rNits, gNits, bNits, targetPeakNits = 1000, lumaWeights = LUMA_WEIGHTS.rec2020) {
  const lw = Math.max(targetPeakNits, 1000);
  const gamma = 1.2 + 0.42 * Math.log10(lw / 1000);
  const rd = Math.max(0, Math.min(rNits / lw, 1));
  const gd = Math.max(0, Math.min(gNits / lw, 1));
  const bd = Math.max(0, Math.min(bNits / lw, 1));
  const yd = lumaWeights[0] * rd + lumaWeights[1] * gd + lumaWeights[2] * bd;
  if (yd <= 1e-9) return [0, 0, 0];
  const invScale = Math.pow(yd, 1 / gamma - 1);
  return [
    sceneLinearToHLG(rd * invScale),
    sceneLinearToHLG(gd * invScale),
    sceneLinearToHLG(bd * invScale),
  ];
}

// ---------------------------------------------------------------------------
// 3. Fast Multi-Scale Separable Box Blur (O(W*H) independent of radius)
// ---------------------------------------------------------------------------

function boxBlurHorizontal(src, dst, w, h, r) {
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = src[row] * (r + 1);
    for (let i = 1; i <= r; i++) {
      sum += src[row + Math.min(i, w - 1)];
    }
    for (let x = 0; x < w; x++) {
      dst[row + x] = sum * inv;
      const addIdx = Math.min(x + r + 1, w - 1);
      const subIdx = Math.max(x - r, 0);
      sum += src[row + addIdx] - src[row + subIdx];
    }
  }
}

function boxBlurVertical(src, dst, w, h, r) {
  const inv = 1 / (2 * r + 1);
  for (let x = 0; x < w; x++) {
    let sum = src[x] * (r + 1);
    for (let i = 1; i <= r; i++) {
      sum += src[Math.min(i, h - 1) * w + x];
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum * inv;
      const addY = Math.min(y + r + 1, h - 1);
      const subY = Math.max(y - r, 0);
      sum += src[addY * w + x] - src[subY * w + x];
    }
  }
}

function gaussianApproxBlur(src, w, h, radius) {
  const r = Math.max(1, Math.min(Math.round(radius), Math.floor(Math.min(w, h) * 0.25)));
  const a = new Float32Array(src.length);
  const b = new Float32Array(src.length);
  // Two-pass box blur approximates Gaussian smoothly with minimal artifacts
  boxBlurHorizontal(src, a, w, h, r);
  boxBlurVertical(a, b, w, h, r);
  boxBlurHorizontal(b, a, w, h, r);
  boxBlurVertical(a, b, w, h, r);
  return b;
}

// ---------------------------------------------------------------------------
// 4. Helpers
// ---------------------------------------------------------------------------

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(edge1 - edge0, 1e-6)));
  return t * t * (3 - 2 * t);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Smooth skin-tone protection factor [0 = skin, 1 = non-skin] in linear sRGB */
function computeSkinProtectionFactor(r, g, b, strength) {
  if (strength <= 0) return 1.0;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const delta = maxC - minC;
  if (delta < 0.015 || maxC < 0.04) return 1.0;

  // Compute hue in degrees [0, 360)
  let h = 0;
  if (maxC === r) h = 60 * (((g - b) / delta) % 6);
  else if (maxC === g) h = 60 * ((b - r) / delta + 2);
  else h = 60 * ((r - g) / delta + 4);
  if (h < 0) h += 360;

  const sat = delta / maxC;
  // Skin tones cluster around hue 14°–48° with moderate saturation (0.15–0.72)
  const hueMask =
    smoothstep(4, 18, h) * (1 - smoothstep(42, 62, h));
  const satMask =
    smoothstep(0.10, 0.24, sat) * (1 - smoothstep(0.68, 0.90, sat));
  const valMask = smoothstep(0.05, 0.20, maxC) * (1 - smoothstep(0.92, 1.0, maxC));

  const isSkin = hueMask * satMask * valMask;
  return 1.0 - isSkin * strength;
}

/** Soft gamut compression keeping luminance anchored when pulling negative channels toward 0 */
function softGamutCompress(r, g, b, lumaW) {
  const minC = Math.min(r, g, b);
  if (minC >= 0) return [r, g, b];
  const y = lumaW[0] * r + lumaW[1] * g + lumaW[2] * b;
  if (y <= 1e-7) return [Math.max(r, 0), Math.max(g, 0), Math.max(b, 0)];
  // Blend toward neutral gray `y` just enough to eliminate negative primaries
  const maxNeg = -minC;
  const k = y / (y + maxNeg);
  const rc = y + (r - y) * k;
  const gc = y + (g - y) * k;
  const bc = y + (b - y) * k;
  return [Math.max(0, rc), Math.max(0, gc), Math.max(0, bc)];
}

/**
 * Evaluate the selected Inverse Tone Mapping (ITMO) curve.
 * @returns gain multiplier applied to linear luminance (1.0 = SDR paper white)
 */
function evaluateITMO(luma, localRatio, params, peakRatio) {
  const { mode, threshold, lift, knee } = params;
  // Perceptual proxy gives natural midtone spacing
  const p = Math.pow(Math.max(luma, 0), 0.5);
  const t = clamp(threshold, 0.05, 0.95);
  const u = smoothstep(t, 1.0, p);
  const maxBoost = Math.max(peakRatio - 1.0, 0.0);

  if (maxBoost <= 0.001 || luma <= 1e-6) return 1.0;

  let boost = 0;

  if (mode === 'reinhard') {
    // Smooth asymptotic inverse-Reinhard style lift
    const exp = 1.0 + (1.0 - knee) * 1.4; // softer knee -> gentler rise
    const shaped = Math.pow(u, exp);
    const invKnee = 1.0 / Math.max(1.0 - shaped * (0.58 + 0.32 * lift), 0.14);
    const norm = (invKnee - 1.0) / (1.0 / Math.max(1.0 - (0.58 + 0.32 * lift), 0.14) - 1.0);
    boost = norm * maxBoost * lift;
  } else if (mode === 'specular') {
    // Keeps midtones faithful; strongly expands specular/emissive peaks
    const power = 2.0 + (1.0 - knee) * 2.2;
    const spec = Math.pow(u, power);
    // Extra surge for very bright pixels (> 0.85 linear)
    const glint = Math.pow(smoothstep(0.76, 1.0, luma), 1.6);
    boost = (0.65 * spec + 0.55 * glint) * maxBoost * lift;
  } else if (mode === 'filmic') {
    // Cinematic S-curve with upper-midtone lift and rolled-off peak
    const sCurve = u * u * (3 - 2 * u);
    const upperMid = smoothstep(Math.max(0.05, t - 0.18), 0.92, p) * 0.22;
    const raw = Math.min(1.0, sCurve * 0.95 + upperMid);
    const rolled = raw / (1.0 + (1.0 - knee) * 0.45 * (1.0 - raw));
    boost = rolled * maxBoost * lift;
  } else {
    // 'adaptive': local-luminance-aware boost (emissives pop, flat whites stay calm)
    const localPop = smoothstep(0.95, 1.9, localRatio);
    const baseCurve = Math.pow(u, 1.35 + (1.0 - knee) * 1.2);
    // Diffuse flat white surface gets ~42% of peak boost; isolated bright peak gets 100%+
    const weight = 0.42 + 0.68 * localPop;
    const combined = baseCurve * weight + localPop * smoothstep(t * 0.72, 0.98, p) * 0.32;
    boost = Math.min(1.0, combined) * maxBoost * lift;
  }

  return 1.0 + Math.min(boost, maxBoost);
}

// ---------------------------------------------------------------------------
// 5. Main Image Processing Pipeline
// ---------------------------------------------------------------------------

export const DEFAULT_PARAMS = {
  presetId: 'natural',
  mode: 'adaptive',           // 'adaptive' | 'reinhard' | 'specular' | 'filmic'
  targetGamut: 'p3',          // 'p3' | 'rec2020'
  paperWhiteNits: 203,        // ITU-R BT.2408 reference white
  peakNits: 1000,             // Target HDR peak luminance (cd/m²)
  threshold: 0.46,            // Highlight expansion start (perceptual)
  lift: 0.85,                 // Strength of HDR expansion [0..1.4]
  knee: 0.55,                 // Softness / curve shoulder [0..1]
  localPop: 0.35,             // Highlight micro-contrast / clarity [0..1]
  shadowProtect: 0.20,        // Subtle shadow deepening/protection [0..1]
  gamutExpansion: 0.55,       // Expansion from sRGB into wide gamut [0..1]
  vibrance: 0.25,             // Selective saturation boost [0..1]
  highlightDesat: 0.15,       // Natural roll-off toward white at extreme peaks [0..0.7]
  skinProtect: 0.80,          // Protects skin tones from oversaturation [0..1]
};

/**
 * Convert an sRGB ImageData buffer into a wide-gamut HDR Float32 buffer (in nits!)
 * plus full telemetry, histogram bins, and CIE chromaticity samples.
 *
 * Output buffers:
 * - `hdrNits`: Float32Array(w*h*3) in TARGET GAMUT linear nits (cd/m²)
 * - `sdrLinear`: Float32Array(w*h*3) in sRGB linear [0..1]
 * - `gamutZone`: Uint8Array(w*h) -> 0=sRGB, 1=Display P3, 2=Rec.2020
 * - `lumaNits`: Float32Array(w*h) -> relative luminance Y in nits
 * - `stats`: MaxCLL, MaxFALL, headroom EV, gamut coverage percentages
 * - `histSDR`: Uint32Array(128) log-luminance histogram of input SDR (in paperWhite scale)
 * - `histHDR`: Uint32Array(128) log-luminance histogram of output HDR (in nits)
 * - `cieSamples`: Float32Array of sampled (x, y, zone, normNits) tuples for CIE 1931 scope
 */
export function processImageToHDR(imageData, params, options = {}) {
  const { width: w, height: h, data } = imageData;
  const count = w * h;
  const targetGamut = params.targetGamut === 'rec2020' ? 'rec2020' : 'p3';
  const matToTarget = targetGamut === 'rec2020' ? MAT_SRGB_TO_REC2020 : MAT_SRGB_TO_P3;
  const matTargetToSRGB = targetGamut === 'rec2020' ? MAT_REC2020_TO_SRGB : MAT_P3_TO_SRGB;
  const matTargetToP3 = targetGamut === 'rec2020' ? MAT_REC2020_TO_P3 : null;
  const matTargetToXYZ = targetGamut === 'rec2020' ? MAT_REC2020_TO_XYZ : MAT_P3_TO_XYZ;
  const lumaWTarget = LUMA_WEIGHTS[targetGamut];
  const lumaWSRGB = LUMA_WEIGHTS.srgb;

  const paperWhite = Math.max(80, params.paperWhiteNits);
  const peakNits = Math.max(paperWhite, params.peakNits);
  const peakRatio = peakNits / paperWhite;

  const sdrLinear = new Float32Array(count * 3);
  const sdrLuma = new Float32Array(count);

  // Step 1: Linearize sRGB input
  for (let i = 0; i < count; i++) {
    const o4 = i * 4;
    const o3 = i * 3;
    const r = SRGB_BYTE_TO_LINEAR[data[o4]];
    const g = SRGB_BYTE_TO_LINEAR[data[o4 + 1]];
    const b = SRGB_BYTE_TO_LINEAR[data[o4 + 2]];
    sdrLinear[o3] = r;
    sdrLinear[o3 + 1] = g;
    sdrLinear[o3 + 2] = b;
    sdrLuma[i] = lumaWSRGB[0] * r + lumaWSRGB[1] * g + lumaWSRGB[2] * b;
  }

  // Step 2: Multi-scale local luminance (fast separable box blur)
  const needsBlur = params.mode === 'adaptive' || params.localPop > 0.01;
  let localWide = null;
  let localFine = null;
  if (needsBlur) {
    const baseRadius = Math.max(2, Math.min(w, h) * 0.035);
    localWide = gaussianApproxBlur(sdrLuma, w, h, baseRadius);
    if (params.localPop > 0.01) {
      localFine = gaussianApproxBlur(sdrLuma, w, h, Math.max(1, baseRadius * 0.28));
    }
  }

  // Step 3: Allocate outputs & scope buffers
  const hdrNits = new Float32Array(count * 3);
  const lumaNits = new Float32Array(count);
  const gamutZone = new Uint8Array(count);

  const histBins = 128;
  const histSDR = new Uint32Array(histBins);
  const histHDR = new Uint32Array(histBins);
  // Log scale range: 0.1 nits to 4000 nits
  const LOG_MIN = Math.log10(0.5);
  const LOG_MAX = Math.log10(4500);
  const LOG_SPAN = LOG_MAX - LOG_MIN;

  const sampleStep = Math.max(1, Math.floor(count / (options.cieSampleLimit || 2800)));
  const cieArr = [];

  let maxCLL = 0;
  let sumMaxRGB = 0;
  let countAboveWhite = 0;
  let countP3 = 0;
  let countRec2020 = 0;

  const expansion = clamp(params.gamutExpansion, 0, 1);
  const vibrance = clamp(params.vibrance, 0, 1);
  const desatStrength = clamp(params.highlightDesat, 0, 0.8);
  const shadowProtect = clamp(params.shadowProtect, 0, 1);
  const localPop = clamp(params.localPop, 0, 1);
  const skinStrength = clamp(params.skinProtect, 0, 1);

  for (let i = 0; i < count; i++) {
    const o3 = i * 3;
    let sr = sdrLinear[o3];
    let sg = sdrLinear[o3 + 1];
    let sb = sdrLinear[o3 + 2];
    const y0 = sdrLuma[i];

    // Optional shadow protection / mild black anchoring
    if (shadowProtect > 0.001 && y0 < 0.25) {
      const shMask = 1.0 - smoothstep(0.0, 0.25, y0);
      const darkFactor = 1.0 - shMask * shadowProtect * 0.22;
      sr *= darkFactor;
      sg *= darkFactor;
      sb *= darkFactor;
    }

    const y = lumaWSRGB[0] * sr + lumaWSRGB[1] * sg + lumaWSRGB[2] * sb;

    // Local ratio for adaptive ITMO & micro-contrast pop
    const lw = localWide ? localWide[i] : y;
    const localRatio = (y + 0.015) / (lw + 0.035);

    // Evaluate ITMO gain
    let gain = evaluateITMO(y, localRatio, params, peakRatio);

    // Add subtle highlight-weighted micro-contrast ("Specular Pop")
    if (localFine && localPop > 0.001 && y > 0.04) {
      const detail = (y - localFine[i]) / (localFine[i] + 0.06);
      const hlWeight = smoothstep(0.18, 0.82, Math.pow(y, 0.5));
      const popMul = clamp(1.0 + detail * localPop * 0.55 * hlWeight, 0.72, 1.55);
      gain *= popMul;
    }

    // Transform linear sRGB → target wide gamut
    let tr = matToTarget[0] * sr + matToTarget[1] * sg + matToTarget[2] * sb;
    let tg = matToTarget[3] * sr + matToTarget[4] * sg + matToTarget[5] * sb;
    let tb = matToTarget[6] * sr + matToTarget[7] * sg + matToTarget[8] * sb;

    // Compute luminance in target space
    const ty = lumaWTarget[0] * tr + lumaWTarget[1] * tg + lumaWTarget[2] * tb;

    // Wide-gamut chromatic expansion + vibrance (skin-tone aware)
    if ((expansion > 0.001 || vibrance > 0.001) && ty > 1e-4) {
      const maxC = Math.max(tr, tg, tb);
      const minC = Math.min(tr, tg, tb);
      const chroma = maxC > 1e-5 ? (maxC - minC) / maxC : 0;

      const skinFactor = computeSkinProtectionFactor(sr, sg, sb, skinStrength);

      // Gamut expansion gently pushes clean mid-saturated hues into P3 / Rec.2020
      // without clipping pure grays or distorting skin
      const gamutScale = targetGamut === 'rec2020' ? 0.52 : 0.42;
      const expandBoost = expansion * gamutScale * smoothstep(0.06, 0.35, chroma) * (1.0 - 0.18 * chroma);

      // Vibrance boosts low-to-mid saturation pixels more than already vivid ones
      const vibBoost = vibrance * 0.65 * Math.pow(1.0 - chroma, 1.15);

      const satMul = 1.0 + (expandBoost + vibBoost) * skinFactor;
      tr = ty + (tr - ty) * satMul;
      tg = ty + (tg - ty) * satMul;
      tb = ty + (tb - ty) * satMul;

      // Softly pull any negative values back onto the target gamut boundary
      if (tr < 0 || tg < 0 || tb < 0) {
        [tr, tg, tb] = softGamutCompress(tr, tg, tb, lumaWTarget);
      }
    }

    // Apply HDR luminance gain & convert to absolute nits
    let hr = Math.min(tr * gain * paperWhite, peakNits);
    let hg = Math.min(tg * gain * paperWhite, peakNits);
    let hb = Math.min(tb * gain * paperWhite, peakNits);

    let hy = lumaWTarget[0] * hr + lumaWTarget[1] * hg + lumaWTarget[2] * hb;

    // Optional natural optical highlight desaturation (rolls very bright peaks slightly toward white)
    if (desatStrength > 0.001 && hy > paperWhite * 0.85) {
      const highT = smoothstep(paperWhite * 0.85, peakNits, hy);
      const pull = highT * highT * desatStrength;
      hr = hr + (hy - hr) * pull;
      hg = hg + (hy - hg) * pull;
      hb = hb + (hy - hb) * pull;
      hy = lumaWTarget[0] * hr + lumaWTarget[1] * hg + lumaWTarget[2] * hb;
    }

    // Guarantee non-negative & bounded
    hr = Math.max(0, hr);
    hg = Math.max(0, hg);
    hb = Math.max(0, hb);

    hdrNits[o3] = hr;
    hdrNits[o3 + 1] = hg;
    hdrNits[o3 + 2] = hb;
    lumaNits[i] = hy;

    // Frame light-level metrics
    const maxCh = Math.max(hr, hg, hb);
    if (maxCh > maxCLL) maxCLL = maxCh;
    sumMaxRGB += maxCh;
    if (hy > paperWhite * 1.02) countAboveWhite++;

    // Determine exact gamut zone by normalizing luminance to avoid flagging pure brightness as out-of-gamut
    let zone = 0; // 0 = sRGB
    if (maxCh > 1.0) {
      const norm = 1.0 / maxCh;
      const nr = hr * norm;
      const ng = hg * norm;
      const nb = hb * norm;

      const rr = matTargetToSRGB[0] * nr + matTargetToSRGB[1] * ng + matTargetToSRGB[2] * nb;
      const rg = matTargetToSRGB[3] * nr + matTargetToSRGB[4] * ng + matTargetToSRGB[5] * nb;
      const rb = matTargetToSRGB[6] * nr + matTargetToSRGB[7] * ng + matTargetToSRGB[8] * nb;

      const outOfSRGB = Math.min(rr, rg, rb) < -0.008;
      if (outOfSRGB) {
        if (matTargetToP3) {
          const pr = matTargetToP3[0] * nr + matTargetToP3[1] * ng + matTargetToP3[2] * nb;
          const pg = matTargetToP3[3] * nr + matTargetToP3[4] * ng + matTargetToP3[5] * nb;
          const pb = matTargetToP3[6] * nr + matTargetToP3[7] * ng + matTargetToP3[8] * nb;
          if (Math.min(pr, pg, pb) < -0.008) {
            zone = 2; // Rec.2020 only
            countRec2020++;
          } else {
            zone = 1; // Display P3
            countP3++;
          }
        } else {
          zone = 1;
          countP3++;
        }
      }
    }
    gamutZone[i] = zone;

    // Populate log-nits histograms
    const sdrNits = Math.max(0.5, y0 * paperWhite);
    const hdrNitsClamped = Math.max(0.5, hy);
    const bSdr = clamp(Math.floor(((Math.log10(sdrNits) - LOG_MIN) / LOG_SPAN) * histBins), 0, histBins - 1);
    const bHdr = clamp(Math.floor(((Math.log10(hdrNitsClamped) - LOG_MIN) / LOG_SPAN) * histBins), 0, histBins - 1);
    histSDR[bSdr]++;
    histHDR[bHdr]++;

    // Sample CIE 1931 (x, y) chromaticity coordinates for scope plot
    if (i % sampleStep === 0 && hy > 4.0) {
      const X = matTargetToXYZ[0] * hr + matTargetToXYZ[1] * hg + matTargetToXYZ[2] * hb;
      const Y = matTargetToXYZ[3] * hr + matTargetToXYZ[4] * hg + matTargetToXYZ[5] * hb;
      const Z = matTargetToXYZ[6] * hr + matTargetToXYZ[7] * hg + matTargetToXYZ[8] * hb;
      const S = X + Y + Z;
      if (S > 1e-4) {
        cieArr.push(X / S, Y / S, zone, Math.min(1, hy / peakNits));
      }
    }
  }

  const maxFALL = sumMaxRGB / count;
  const headroomEV = Math.log2(Math.max(maxCLL, paperWhite) / paperWhite);

  return {
    width: w,
    height: h,
    targetGamut,
    paperWhiteNits: paperWhite,
    peakNits,
    hdrNits,
    sdrLinear,
    lumaNits,
    gamutZone,
    histSDR,
    histHDR,
    histMeta: { logMin: LOG_MIN, logMax: LOG_MAX, bins: histBins },
    cieSamples: new Float32Array(cieArr),
    stats: {
      maxCLL,
      maxFALL,
      headroomEV,
      pctHDR: (countAboveWhite / count) * 100,
      pctP3: (countP3 / count) * 100,
      pctRec2020: (countRec2020 / count) * 100,
      pctWideGamut: ((countP3 + countRec2020) / count) * 100,
    },
  };
}

/**
 * Convert a pixel from targetGamut linear nits to sRGB linear [0..1]
 * (used for proofing/inspection and base Gain Map computation).
 */
export function targetNitsToLinearSRGB(r, g, b, targetGamut, scale = 1) {
  const m = targetGamut === 'rec2020' ? MAT_REC2020_TO_SRGB : MAT_P3_TO_SRGB;
  return [
    (m[0] * r + m[1] * g + m[2] * b) * scale,
    (m[3] * r + m[4] * g + m[5] * b) * scale,
    (m[6] * r + m[7] * g + m[8] * b) * scale,
  ];
}

/**
 * Convert a pixel from targetGamut linear nits to Rec.2020 linear nits
 * (used for Rec.2100 PQ/HLG 16-bit PNG export).
 */
export function targetNitsToRec2020(r, g, b, targetGamut) {
  if (targetGamut === 'rec2020') return [r, g, b];
  const m = MAT_P3_TO_REC2020;
  return [
    Math.max(0, m[0] * r + m[1] * g + m[2] * b),
    Math.max(0, m[3] * r + m[4] * g + m[5] * b),
    Math.max(0, m[6] * r + m[7] * g + m[8] * b),
  ];
}

/**
 * Convert a pixel from targetGamut linear nits to Display P3 linear nits.
 */
export function targetNitsToP3(r, g, b, targetGamut) {
  if (targetGamut === 'p3') return [r, g, b];
  const m = MAT_REC2020_TO_P3;
  return [
    Math.max(0, m[0] * r + m[1] * g + m[2] * b),
    Math.max(0, m[3] * r + m[4] * g + m[5] * b),
    Math.max(0, m[6] * r + m[7] * g + m[8] * b),
  ];
}

/**
 * Compute Gain Map log2 range and RGB bytes for Ultra HDR JPEG (ISO 21496-1 / Adobe-Google HDRGM).
 */
export function computeGainMap(result, maxGainCap = 4.0) {
  const { width: w, height: h, hdrNits, sdrLinear, targetGamut, paperWhiteNits } = result;
  const count = w * h;
  const offset = 1 / 64; // Standard hdrgm OffsetSDR / OffsetHDR = 0.015625
  const invPW = 1 / paperWhiteNits;

  const logGains = new Float32Array(count * 3);
  let minLog = Infinity;
  let maxLog = -Infinity;

  for (let i = 0; i < count; i++) {
    const o3 = i * 3;
    const [hr, hg, hb] = targetNitsToLinearSRGB(
      hdrNits[o3],
      hdrNits[o3 + 1],
      hdrNits[o3 + 2],
      targetGamut,
      invPW
    );
    const sr = sdrLinear[o3];
    const sg = sdrLinear[o3 + 1];
    const sb = sdrLinear[o3 + 2];

    const lr = Math.log2((Math.max(0, hr) + offset) / (sr + offset));
    const lg = Math.log2((Math.max(0, hg) + offset) / (sg + offset));
    const lb = Math.log2((Math.max(0, hb) + offset) / (sb + offset));

    logGains[o3] = lr;
    logGains[o3 + 1] = lg;
    logGains[o3 + 2] = lb;

    const lo = Math.min(lr, lg, lb);
    const hi = Math.max(lr, lg, lb);
    if (lo < minLog) minLog = lo;
    if (hi > maxLog) maxLog = hi;
  }

  minLog = clamp(minLog, -2.0, 0.0);
  maxLog = clamp(Math.max(maxLog, 0.5), 0.5, maxGainCap);
  const span = Math.max(maxLog - minLog, 0.001);

  const rgba = new Uint8ClampedArray(count * 4);
  for (let i = 0; i < count; i++) {
    const o3 = i * 3;
    const o4 = i * 4;
    rgba[o4] = Math.round(clamp((logGains[o3] - minLog) / span, 0, 1) * 255);
    rgba[o4 + 1] = Math.round(clamp((logGains[o3 + 1] - minLog) / span, 0, 1) * 255);
    rgba[o4 + 2] = Math.round(clamp((logGains[o3 + 2] - minLog) / span, 0, 1) * 255);
    rgba[o4 + 3] = 255;
  }

  return {
    rgba,
    width: w,
    height: h,
    gainMapMin: minLog,
    gainMapMax: maxLog,
    offset,
    hdrCapacityMin: 0.0,
    hdrCapacityMax: Math.max(0.5, Math.log2(Math.max(result.stats.maxCLL, paperWhiteNits) / paperWhiteNits)),
  };
}
