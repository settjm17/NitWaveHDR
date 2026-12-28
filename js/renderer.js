/**
 * Canvas renderer & display capability detector for NitWaveHDR.
 * Supports:
 * - Real Display P3 wide-gamut canvas context when available
 * - View modes: HDR Preview,
 *   SDR Original, Nits False-Color Heatmap, Out-of-sRGB Gamut Map, Gain Map
 * - Pixel inspector telemetry
 */

import {
  linearToSrgb,
  targetNitsToP3,
  targetNitsToLinearSRGB,
  computeGainMap,
} from './color-science.js';

export function detectDisplayCapabilities() {
  const hdrDisplay = window.matchMedia('(dynamic-range: high)').matches;
  const rec2020Gamut = window.matchMedia('(color-gamut: rec2020)').matches;
  const p3Gamut = window.matchMedia('(color-gamut: p3)').matches;

  let canvasP3 = false;
  try {
    const test = document.createElement('canvas');
    const ctx = test.getContext('2d', { colorSpace: 'display-p3' });
    canvasP3 = Boolean(ctx && ctx.getContextAttributes?.().colorSpace === 'display-p3');
  } catch {
    canvasP3 = false;
  }

  return {
    hdrDisplay,
    p3Gamut,
    rec2020Gamut,
    canvasP3,
    label: rec2020Gamut ? 'Rec.2020' : p3Gamut ? 'Display P3' : 'sRGB',
  };
}

/**
 * Strictly monotonic C1-smooth highlight roll-off for viewing HDR nits on SDR/P3 monitors.
 * Guarantees output in [0, 1] with zero negative/NaN inversion at arbitrarily high peak nits.
 */
function softDisplayRollOff(v) {
  if (v <= 0 || !Number.isFinite(v)) return 0;
  const knee = 0.72;
  if (v <= knee) return v;
  const x = v - knee;
  const head = 1.0 - knee; // 0.28
  // Derivative is exactly 1.0 at v = knee, asymptotically approaches 1.0 as v -> ∞
  return knee + x / (1.0 + x / head);
}

/** Broadcast false-color ramp mapped to absolute nits */
function nitsToHeatmapRGB(nits) {
  const stops = [
    [0, 12, 16, 48],
    [10, 26, 68, 175],
    [50, 24, 158, 190],
    [100, 40, 185, 110],
    [203, 195, 200, 205],
    [400, 250, 222, 65],
    [1000, 255, 128, 30],
    [2000, 255, 42, 64],
    [4000, 255, 210, 255],
  ];
  if (nits <= stops[0][0]) return [stops[0][1], stops[0][2], stops[0][3]];
  for (let i = 1; i < stops.length; i++) {
    const [n0, r0, g0, b0] = stops[i - 1];
    const [n1, r1, g1, b1] = stops[i];
    if (nits <= n1) {
      const t = (nits - n0) / (n1 - n0);
      return [
        Math.round(r0 + (r1 - r0) * t),
        Math.round(g0 + (g1 - g0) * t),
        Math.round(b0 + (b1 - b0) * t),
      ];
    }
  }
  const last = stops[stops.length - 1];
  return [last[1], last[2], last[3]];
}

/**
 * Render processed HDR result into a target HTMLCanvasElement for a given view mode.
 */
export function renderViewToCanvas(canvas, result, viewMode, options = {}) {
  const { width: w, height: h, hdrNits, sdrLinear, gamutZone, lumaNits, targetGamut, paperWhiteNits, peakNits } = result;
  const useP3 = Boolean(options.useP3);

  canvas.width = w;
  canvas.height = h;
  const ctx =
    useP3 && (viewMode === 'hdr')
      ? canvas.getContext('2d', { colorSpace: 'display-p3' }) || canvas.getContext('2d')
      : canvas.getContext('2d');

  const imgData = ctx.createImageData(w, h);
  const out = imgData.data;
  const count = w * h;

  const invPW = 1 / paperWhiteNits;

  if (viewMode === 'sdr') {
    for (let i = 0; i < count; i++) {
      const o3 = i * 3;
      const o4 = i * 4;
      out[o4] = Math.round(linearToSrgb(sdrLinear[o3]) * 255);
      out[o4 + 1] = Math.round(linearToSrgb(sdrLinear[o3 + 1]) * 255);
      out[o4 + 2] = Math.round(linearToSrgb(sdrLinear[o3 + 2]) * 255);
      out[o4 + 3] = 255;
    }
  } else if (viewMode === 'heatmap') {
    for (let i = 0; i < count; i++) {
      const o4 = i * 4;
      const [r, g, b] = nitsToHeatmapRGB(lumaNits[i]);
      out[o4] = r;
      out[o4 + 1] = g;
      out[o4 + 2] = b;
      out[o4 + 3] = 255;
    }
  } else if (viewMode === 'gamut') {
    for (let i = 0; i < count; i++) {
      const o3 = i * 3;
      const o4 = i * 4;
      const zone = gamutZone[i];
      if (zone === 2) {
        // Rec.2020 only: vivid magenta
        const lum = Math.min(1, Math.pow(lumaNits[i] / paperWhiteNits, 0.45));
        out[o4] = Math.round(215 + 40 * lum);
        out[o4 + 1] = Math.round(40 + 40 * lum);
        out[o4 + 2] = Math.round(200 + 55 * lum);
      } else if (zone === 1) {
        // Display P3: electric cyan
        const lum = Math.min(1, Math.pow(lumaNits[i] / paperWhiteNits, 0.45));
        out[o4] = Math.round(20 + 25 * lum);
        out[o4 + 1] = Math.round(185 + 65 * lum);
        out[o4 + 2] = Math.round(220 + 35 * lum);
      } else {
        // Inside sRGB: muted dark monochrome context
        const gray = Math.round(linearToSrgb(sdrLinear[o3] * 0.2126 + sdrLinear[o3 + 1] * 0.7152 + sdrLinear[o3 + 2] * 0.0722) * 145);
        out[o4] = gray;
        out[o4 + 1] = gray;
        out[o4 + 2] = gray;
      }
      out[o4 + 3] = 255;
    }
  } else if (viewMode === 'gainmap') {
    // Raise the 4-stop view cap only when headroom needs it (4000/203 nits is 4.3 stops)
    const stops = Math.log2(result.peakNits / result.paperWhiteNits);
    const gm = computeGainMap(result, Math.min(4.5, Math.max(4.0, stops)));
    out.set(gm.rgba);
  } else {
    // 'hdr' preview: render in Display P3 when supported, with smooth highlight proofing
    for (let i = 0; i < count; i++) {
      const o3 = i * 3;
      const o4 = i * 4;
      let r, g, b;
      if (useP3) {
        [r, g, b] = targetNitsToP3(hdrNits[o3], hdrNits[o3 + 1], hdrNits[o3 + 2], targetGamut);
        r *= invPW;
        g *= invPW;
        b *= invPW;
      } else {
        [r, g, b] = targetNitsToLinearSRGB(hdrNits[o3], hdrNits[o3 + 1], hdrNits[o3 + 2], targetGamut, invPW);
      }
      r = Math.max(0, r);
      g = Math.max(0, g);
      b = Math.max(0, b);

      // Strictly monotonic hue-preserving highlight roll-off with gentle white-hot core blend
      const maxC = Math.max(r, g, b);
      if (maxC > 0.72) {
        const mapped = softDisplayRollOff(maxC);
        const s = mapped / maxC;
        r *= s;
        g *= s;
        b *= s;
        // Blend super-bright emissive cores (> 1.6x paper white) subtly toward peak white
        // so white-hot neon/specular cores stay luminous instead of flatly tinted
        if (maxC > 1.6) {
          const core = Math.min(1.0, (maxC - 1.6) / 4.5) * 0.55;
          r += (mapped - r) * core;
          g += (mapped - g) * core;
          b += (mapped - b) * core;
        }
      }

      out[o4] = Math.round(linearToSrgb(r) * 255);
      out[o4 + 1] = Math.round(linearToSrgb(g) * 255);
      out[o4 + 2] = Math.round(linearToSrgb(b) * 255);
      out[o4 + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Sample detailed pixel telemetry at integer image coordinates (x, y).
 */
export function inspectPixel(result, x, y) {
  if (!result || x < 0 || y < 0 || x >= result.width || y >= result.height) return null;
  const i = y * result.width + x;
  const o3 = i * 3;
  const nits = result.lumaNits[i];
  const zone = result.gamutZone[i];
  const ev = Math.log2(Math.max(nits, 0.1) / result.paperWhiteNits);
  const sdrR = Math.round(linearToSrgb(result.sdrLinear[o3]) * 255);
  const sdrG = Math.round(linearToSrgb(result.sdrLinear[o3 + 1]) * 255);
  const sdrB = Math.round(linearToSrgb(result.sdrLinear[o3 + 2]) * 255);
  const zoneLabel = zone === 2 ? 'Rec.2020' : zone === 1 ? 'Display P3' : 'sRGB';

  return {
    x,
    y,
    nits,
    ev,
    zone,
    zoneLabel,
    sdrRGB: [sdrR, sdrG, sdrB],
    hdrRGBNits: [result.hdrNits[o3], result.hdrNits[o3 + 1], result.hdrNits[o3 + 2]],
  };
}
