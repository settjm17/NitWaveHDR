/**
 * Live color-grading scopes:
 * 1. Dual Log-Nits Luminance Histogram (SDR baseline vs HDR output)
 * 2. CIE 1931 xy Chromaticity Diagram with sRGB, Display P3, and Rec.2020 triangles
 */

import { GAMUT_PRIMARIES, D65_XY } from './color-science.js';

// Spectral locus polygon (simplified 380nm–700nm CIE 1931 2° standard observer)
const SPECTRAL_LOCUS = [
  [0.1741, 0.0050], [0.1740, 0.0050], [0.1738, 0.0049], [0.1733, 0.0048],
  [0.1726, 0.0048], [0.1714, 0.0051], [0.1689, 0.0069], [0.1644, 0.0109],
  [0.1566, 0.0177], [0.1440, 0.0297], [0.1241, 0.0578], [0.0913, 0.1327],
  [0.0454, 0.2950], [0.0082, 0.5384], [0.0139, 0.7502], [0.0743, 0.8338],
  [0.1547, 0.8059], [0.2296, 0.7543], [0.3016, 0.6923], [0.3731, 0.6245],
  [0.4441, 0.5547], [0.5125, 0.4866], [0.5752, 0.4242], [0.6270, 0.3725],
  [0.6658, 0.3340], [0.6915, 0.3083], [0.7079, 0.2920], [0.7190, 0.2809],
  [0.7260, 0.2740], [0.7300, 0.2700], [0.7347, 0.2653],
];

/**
 * Draw dual log-scale luminance histogram comparing SDR input vs HDR output in nits.
 */
export function drawHistogram(canvas, result) {
  if (!canvas || !result) return;
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(120, Math.round(rect.width * dpr));
  const h = Math.max(70, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const { histSDR, histHDR, histMeta, paperWhiteNits, peakNits } = result;
  const { logMin, logMax, bins } = histMeta;
  const logSpan = logMax - logMin;

  const padTop = 8 * dpr;
  const padBottom = 18 * dpr;
  const plotH = h - padTop - padBottom;

  const nitsToX = (n) => ((Math.log10(n) - logMin) / logSpan) * w;

  // Background tint for HDR headroom region (> paper white)
  const pwX = nitsToX(paperWhiteNits);
  const hdrBg = ctx.createLinearGradient(pwX, 0, w, 0);
  hdrBg.addColorStop(0, 'rgba(245, 166, 35, 0.04)');
  hdrBg.addColorStop(1, 'rgba(245, 166, 35, 0.14)');
  ctx.fillStyle = hdrBg;
  ctx.fillRect(pwX, padTop, w - pwX, plotH);

  // Subtle vertical grid lines
  const ticks = [
    { n: 10, label: '10' },
    { n: 100, label: '100' },
    { n: 203, label: '203', special: 'pw' },
    { n: 1000, label: '1k' },
    { n: 4000, label: '4k' },
  ];

  ctx.font = `${9.5 * dpr}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = 'center';

  for (const t of ticks) {
    const x = nitsToX(t.n);
    ctx.save();
    ctx.beginPath();
    if (t.special === 'pw') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.setLineDash([3 * dpr, 3 * dpr]);
    } else {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    }
    ctx.lineWidth = dpr;
    ctx.moveTo(x, padTop);
    ctx.lineTo(x, padTop + plotH);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = t.special === 'pw' ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.38)';
    ctx.fillText(t.label, Math.min(w - 10 * dpr, Math.max(10 * dpr, x)), h - 4 * dpr);
  }

  // Normalize peak (using sqrt compression so small specular tails remain clearly visible)
  let maxVal = 1;
  for (let i = 0; i < bins; i++) {
    if (histSDR[i] > maxVal) maxVal = histSDR[i];
    if (histHDR[i] > maxVal) maxVal = histHDR[i];
  }
  const scaleY = (v) => padTop + plotH - Math.pow(v / maxVal, 0.55) * (plotH - 2 * dpr);

  // Draw SDR histogram (cool slate blue)
  ctx.beginPath();
  ctx.moveTo(0, padTop + plotH);
  for (let i = 0; i < bins; i++) {
    const x = (i / (bins - 1)) * w;
    ctx.lineTo(x, scaleY(histSDR[i]));
  }
  ctx.lineTo(w, padTop + plotH);
  ctx.closePath();
  ctx.fillStyle = 'rgba(130, 165, 210, 0.24)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(155, 190, 235, 0.45)';
  ctx.lineWidth = 1.1 * dpr;
  ctx.stroke();

  // Draw HDR histogram (amber-gold highlight glow past paper white)
  const hdrGrad = ctx.createLinearGradient(0, 0, w, 0);
  hdrGrad.addColorStop(0.0, 'rgba(230, 235, 245, 0.48)');
  hdrGrad.addColorStop(Math.max(0.01, Math.min(0.99, pwX / w)), 'rgba(245, 195, 110, 0.60)');
  hdrGrad.addColorStop(1.0, 'rgba(255, 145, 55, 0.88)');

  ctx.beginPath();
  ctx.moveTo(0, padTop + plotH);
  for (let i = 0; i < bins; i++) {
    const x = (i / (bins - 1)) * w;
    ctx.lineTo(x, scaleY(histHDR[i]));
  }
  ctx.lineTo(w, padTop + plotH);
  ctx.closePath();
  ctx.fillStyle = hdrGrad;
  ctx.fill();

  ctx.beginPath();
  for (let i = 0; i < bins; i++) {
    const x = (i / (bins - 1)) * w;
    if (i === 0) ctx.moveTo(x, scaleY(histHDR[i]));
    else ctx.lineTo(x, scaleY(histHDR[i]));
  }
  ctx.strokeStyle = 'rgba(255, 224, 165, 0.9)';
  ctx.lineWidth = 1.25 * dpr;
  ctx.stroke();

  // Peak luminance target marker
  const pkX = Math.min(w - dpr, nitsToX(peakNits));
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 168, 56, 0.85)';
  ctx.lineWidth = 1.5 * dpr;
  ctx.beginPath();
  ctx.moveTo(pkX, padTop);
  ctx.lineTo(pkX, padTop + plotH);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw CIE 1931 xy Chromaticity Diagram showing sRGB, Display P3, and Rec.2020
 * triangles with the live processed image's pixel chromaticity cloud.
 */
let cachedBgCanvas = null;
let cachedBgSize = 0;

export function drawCIEScope(canvas, result) {
  if (!canvas || !result) return;
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(120, Math.round(rect.width * dpr));
  const h = Math.max(120, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const pad = 14 * dpr;
  const xMin = -0.02;
  const xMax = 0.78;
  const yMin = -0.02;
  const yMax = 0.88;
  const scale = Math.min((w - pad * 2) / (xMax - xMin), (h - pad * 2) / (yMax - yMin));
  const offsetX = (w - (xMax - xMin) * scale) / 2;
  const offsetY = (h - (yMax - yMin) * scale) / 2;

  const toX = (cx) => offsetX + (cx - xMin) * scale;
  const toY = (cy) => h - (offsetY + (cy - yMin) * scale);

  // Build cached faint spectral locus background
  const bgKey = `${w}x${h}`;
  if (!cachedBgCanvas || cachedBgSize !== bgKey) {
    cachedBgSize = bgKey;
    cachedBgCanvas = document.createElement('canvas');
    cachedBgCanvas.width = w;
    cachedBgCanvas.height = h;
    const bCtx = cachedBgCanvas.getContext('2d');

    bCtx.save();
    bCtx.beginPath();
    SPECTRAL_LOCUS.forEach(([sx, sy], idx) => {
      if (idx === 0) bCtx.moveTo(toX(sx), toY(sy));
      else bCtx.lineTo(toX(sx), toY(sy));
    });
    bCtx.closePath();

    // Subtle dark chromaticity gradient inside horseshoe
    const grad = bCtx.createLinearGradient(toX(0.05), toY(0.1), toX(0.68), toY(0.5));
    grad.addColorStop(0.0, 'rgba(38, 66, 150, 0.24)');
    grad.addColorStop(0.45, 'rgba(35, 130, 82, 0.20)');
    grad.addColorStop(0.75, 'rgba(170, 145, 38, 0.20)');
    grad.addColorStop(1.0, 'rgba(160, 42, 42, 0.24)');
    bCtx.fillStyle = grad;
    bCtx.fill();

    bCtx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    bCtx.lineWidth = dpr;
    bCtx.stroke();
    bCtx.restore();

    // Helper to draw gamut triangle
    const drawTriangle = (prim, color, dash = [], lineWidth = 1.2) => {
      bCtx.save();
      bCtx.beginPath();
      bCtx.moveTo(toX(prim.r.x), toY(prim.r.y));
      bCtx.lineTo(toX(prim.g.x), toY(prim.g.y));
      bCtx.lineTo(toX(prim.b.x), toY(prim.b.y));
      bCtx.closePath();
      bCtx.strokeStyle = color;
      bCtx.lineWidth = lineWidth * dpr;
      bCtx.setLineDash(dash.map((d) => d * dpr));
      bCtx.stroke();
      bCtx.restore();
    };

    drawTriangle(GAMUT_PRIMARIES.rec2020, 'rgba(235, 85, 210, 0.58)', [3, 3], 1.1);
    drawTriangle(GAMUT_PRIMARIES.p3, 'rgba(38, 215, 240, 0.72)', [], 1.2);
    drawTriangle(GAMUT_PRIMARIES.srgb, 'rgba(255, 255, 255, 0.45)', [2, 2], 1.0);

    // D65 whitepoint cross
    const wx = toX(D65_XY.x);
    const wy = toY(D65_XY.y);
    bCtx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    bCtx.lineWidth = dpr;
    bCtx.beginPath();
    bCtx.moveTo(wx - 4 * dpr, wy); bCtx.lineTo(wx + 4 * dpr, wy);
    bCtx.moveTo(wx, wy - 4 * dpr); bCtx.lineTo(wx, wy + 4 * dpr);
    bCtx.stroke();
  }

  ctx.drawImage(cachedBgCanvas, 0, 0);

  // Plot live pixel chromaticity cloud
  const { cieSamples } = result;
  const rDot = Math.max(1.2, 1.35 * dpr);
  for (let i = 0; i < cieSamples.length; i += 4) {
    const cx = cieSamples[i];
    const cy = cieSamples[i + 1];
    const zone = cieSamples[i + 2];
    const lum = cieSamples[i + 3];
    const px = toX(cx);
    const py = toY(cy);
    if (zone === 2) {
      ctx.fillStyle = `rgba(255, 92, 225, ${(0.55 + 0.4 * lum).toFixed(2)})`;
    } else if (zone === 1) {
      ctx.fillStyle = `rgba(56, 228, 255, ${(0.50 + 0.4 * lum).toFixed(2)})`;
    } else {
      ctx.fillStyle = `rgba(235, 238, 245, ${(0.18 + 0.35 * lum).toFixed(2)})`;
    }
    ctx.fillRect(px - rDot / 2, py - rDot / 2, rDot, rDot);
  }

  // Tiny crisp legend in top-right corner
  ctx.font = `${9 * dpr}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillText('sRGB', w - 6 * dpr, 13 * dpr);
  ctx.fillStyle = 'rgba(56, 228, 255, 0.85)';
  ctx.fillText('P3', w - 6 * dpr, 24 * dpr);
  ctx.fillStyle = 'rgba(255, 92, 225, 0.85)';
  ctx.fillText('2020', w - 6 * dpr, 35 * dpr);
}
