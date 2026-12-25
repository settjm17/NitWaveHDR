/**
 * Procedural high-detail sRGB showcase scenes rendered offscreen via Canvas2D.
 * Gives users instant rich specular lights, emissives, sunsets, and saturated
 * wide-gamut targets without needing to hunt for a test photo first.
 */

export const SAMPLE_SCENES = [
  { id: 'sunset', name: 'Alpine Sunset', icon: 'sun' },
  { id: 'neon', name: 'Neon Alley', icon: 'zap' },
  { id: 'chrome', name: 'Studio Specular', icon: 'circle' },
  { id: 'chart', name: 'Color & Step Chart', icon: 'grid' },
];

export function generateSampleImage(sceneId = 'sunset', width = 1200, height = 760) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (sceneId === 'neon') {
    drawNeonAlley(ctx, width, height);
  } else if (sceneId === 'chrome') {
    drawStudioSpecular(ctx, width, height);
  } else if (sceneId === 'chart') {
    drawColorChart(ctx, width, height);
  } else {
    drawAlpineSunset(ctx, width, height);
  }

  return canvas;
}

function drawAlpineSunset(ctx, w, h) {
  // Deep twilight-to-amber sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.66);
  sky.addColorStop(0.00, '#0a1430');
  sky.addColorStop(0.28, '#1e2c5c');
  sky.addColorStop(0.54, '#6d3158');
  sky.addColorStop(0.76, '#d95343');
  sky.addColorStop(0.92, '#ff9c38');
  sky.addColorStop(1.00, '#ffe18f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.68);

  // Atmospheric glow around setting sun
  const sx = w * 0.52;
  const sy = h * 0.50;
  const halo = ctx.createRadialGradient(sx, sy, 8, sx, sy, w * 0.42);
  halo.addColorStop(0.00, 'rgba(255, 252, 232, 1.0)');
  halo.addColorStop(0.07, 'rgba(255, 236, 170, 0.95)');
  halo.addColorStop(0.18, 'rgba(255, 166, 72, 0.62)');
  halo.addColorStop(0.45, 'rgba(232, 74, 58, 0.22)');
  halo.addColorStop(1.00, 'rgba(20, 10, 40, 0.0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h * 0.72);

  // Bright sun disc
  ctx.save();
  ctx.beginPath();
  ctx.arc(sx, sy, h * 0.068, 0, Math.PI * 2);
  const disc = ctx.createRadialGradient(sx, sy - 6, 4, sx, sy, h * 0.072);
  disc.addColorStop(0, '#ffffff');
  disc.addColorStop(0.82, '#fff8d4');
  disc.addColorStop(1, '#ffcf6a');
  ctx.fillStyle = disc;
  ctx.fill();
  ctx.restore();

  // Lit thin clouds
  ctx.save();
  const cloudBands = [
    [0.18, 0.26, 0.24, 0.022, 'rgba(255, 154, 118, 0.45)'],
    [0.72, 0.24, 0.22, 0.018, 'rgba(255, 130, 102, 0.40)'],
    [0.35, 0.36, 0.16, 0.014, 'rgba(255, 214, 150, 0.65)'],
    [0.64, 0.38, 0.19, 0.016, 'rgba(255, 200, 130, 0.58)'],
    [0.24, 0.44, 0.13, 0.011, 'rgba(255, 232, 185, 0.75)'],
    [0.78, 0.42, 0.15, 0.013, 'rgba(255, 180, 118, 0.62)'],
  ];
  for (const [cx, cy, rw, rh, col] of cloudBands) {
    const cg = ctx.createRadialGradient(cx * w, cy * h, 4, cx * w, cy * h, rw * w);
    cg.addColorStop(0, col);
    cg.addColorStop(1, 'rgba(255, 120, 80, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx * w, cy * h, rw * w, rh * h, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Distant stars at zenith
  let seed = 42;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 90; i++) {
    const x = rand() * w;
    const y = rand() * h * 0.26;
    const r = 0.6 + rand() * 1.4;
    const a = (1 - y / (h * 0.28)) * (0.4 + rand() * 0.6);
    ctx.fillStyle = `rgba(255, 248, 238, ${a.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mountain layers
  const drawRange = (baseY, amp, color, rimColor, phase, freq) => {
    ctx.beginPath();
    ctx.moveTo(0, h * 0.68);
    const pts = [];
    for (let x = 0; x <= w; x += 6) {
      const t = x / w;
      const dip = 1 - Math.exp(-Math.pow((t - 0.52) / 0.19, 2)) * 0.68;
      const ridge =
        Math.sin(t * freq + phase) * 0.55 +
        Math.sin(t * freq * 2.3 + phase * 1.7) * 0.28 +
        Math.sin(t * freq * 5.7 + phase * 0.9) * 0.12 +
        Math.abs(Math.cos(t * freq * 1.6 - phase)) * 0.22;
      const y = baseY * h - ridge * amp * h * dip;
      pts.push([x, y]);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h * 0.68);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();

    if (rimColor) {
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();
    }
  };

  drawRange(0.58, 0.15, '#3b2442', 'rgba(255, 168, 92, 0.45)', 0.4, 8.5);
  drawRange(0.61, 0.13, '#1d162c', 'rgba(255, 140, 74, 0.28)', 2.1, 7.2);
  drawRange(0.64, 0.10, '#0d0c18', null, 4.3, 6.4);

  // Alpine lake reflection
  const lake = ctx.createLinearGradient(0, h * 0.63, 0, h);
  lake.addColorStop(0.00, '#c86048');
  lake.addColorStop(0.24, '#5a2b46');
  lake.addColorStop(0.58, '#1a1c36');
  lake.addColorStop(1.00, '#090b16');
  ctx.fillStyle = lake;
  ctx.fillRect(0, h * 0.63, w, h * 0.37);

  // Shimmering specular sun path across water
  for (let y = Math.floor(h * 0.64); y < h; y += 2) {
    const t = (y - h * 0.63) / (h * 0.37);
    const spread = 24 + t * w * 0.22;
    const bands = 2 + Math.floor(t * 6);
    for (let j = 0; j < bands; j++) {
      const jitter = (Math.sin(y * 0.7 + j * 4.3) * 0.5 + (rand() - 0.5) * 0.5) * spread;
      const bw = 10 + rand() * (34 + t * 52);
      const bright = Math.pow(1 - t * 0.55, 1.3);
      const r = 255;
      const g = Math.floor(175 + 78 * bright);
      const b = Math.floor(85 + 150 * bright * bright);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(0.28 + 0.68 * bright * rand()).toFixed(2)})`;
      ctx.fillRect(sx + jitter - bw / 2, y, bw, 2.0);
    }
  }

  // Horizon bright seam
  const seam = ctx.createRadialGradient(sx, h * 0.63, 10, sx, h * 0.63, w * 0.26);
  seam.addColorStop(0, 'rgba(255, 248, 212, 0.9)');
  seam.addColorStop(0.4, 'rgba(255, 152, 74, 0.45)');
  seam.addColorStop(1, 'rgba(255, 90, 50, 0)');
  ctx.fillStyle = seam;
  ctx.fillRect(0, h * 0.59, w, h * 0.1);
}

function drawNeonAlley(ctx, w, h) {
  // Deep rainy midnight atmosphere
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#040610');
  bg.addColorStop(0.55, '#0b1022');
  bg.addColorStop(0.65, '#13162a');
  bg.addColorStop(1.0, '#05060b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle volumetric city fog glows
  const fogGlows = [
    [w * 0.22, h * 0.34, w * 0.32, 'rgba(255, 32, 130, 0.30)'],
    [w * 0.78, h * 0.32, w * 0.32, 'rgba(0, 232, 255, 0.28)'],
    [w * 0.50, h * 0.46, w * 0.28, 'rgba(255, 180, 32, 0.18)'],
    [w * 0.50, h * 0.26, w * 0.18, 'rgba(145, 70, 255, 0.22)'],
  ];
  for (const [gx, gy, r, col] of fogGlows) {
    const g = ctx.createRadialGradient(gx, gy, 5, gx, gy, r);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  // Buildings left & right
  ctx.fillStyle = '#070a14';
  ctx.fillRect(0, 0, w * 0.27, h * 0.68);
  ctx.fillRect(w * 0.73, 0, w * 0.27, h * 0.68);
  ctx.fillStyle = '#0d1224';
  ctx.fillRect(w * 0.27, h * 0.16, w * 0.12, h * 0.52);
  ctx.fillRect(w * 0.61, h * 0.12, w * 0.12, h * 0.56);

  // Draw glowing neon signs with white-hot inner cores (ideal for HDR testing!)
  const drawNeonRect = (x, y, rw, rh, color, coreColor = '#ffffff') => {
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 42;
    ctx.strokeStyle = color;
    ctx.lineWidth = 10;
    ctx.strokeRect(x, y, rw, rh);
    ctx.shadowBlur = 14;
    ctx.lineWidth = 5;
    ctx.strokeRect(x, y, rw, rh);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = coreColor;
    ctx.lineWidth = 2.2;
    ctx.strokeRect(x, y, rw, rh);
    ctx.restore();
  };

  drawNeonRect(w * 0.05, h * 0.14, w * 0.18, h * 0.24, '#ff1f7e', '#ffe4f2');
  drawNeonRect(w * 0.77, h * 0.10, w * 0.18, h * 0.28, '#00e5ff', '#e4fdff');
  drawNeonRect(w * 0.12, h * 0.44, w * 0.12, h * 0.13, '#ffb020', '#fff7d6');
  drawNeonRect(w * 0.76, h * 0.45, w * 0.14, h * 0.11, '#39ff14', '#e8ffe0');

  // Neon bars inside signs
  ctx.save();
  ctx.shadowColor = '#ff1f7e';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#fff0f7';
  ctx.fillRect(w * 0.08, h * 0.22, w * 0.12, 8);
  ctx.fillRect(w * 0.08, h * 0.28, w * 0.09, 8);
  ctx.shadowColor = '#00e5ff';
  ctx.fillStyle = '#e8fcff';
  ctx.fillRect(w * 0.80, h * 0.19, w * 0.12, 8);
  ctx.fillRect(w * 0.82, h * 0.25, w * 0.08, 8);
  ctx.fillRect(w * 0.80, h * 0.31, w * 0.11, 8);
  ctx.restore();

  // Distant perspective center orb & streetlamps
  const lamps = [
    [w * 0.43, h * 0.56, 10, '#ffb940'],
    [w * 0.57, h * 0.56, 10, '#ff4d8d'],
    [w * 0.47, h * 0.59, 6, '#50f2ff'],
    [w * 0.53, h * 0.59, 6, '#fff0b8'],
    [w * 0.50, h * 0.54, 14, '#ffffff'],
  ];
  for (const [lx, ly, r, col] of lamps) {
    const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, r * 6);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.18, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, r * 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wet asphalt road reflections
  const roadTop = h * 0.65;
  const roadGrad = ctx.createLinearGradient(0, roadTop, 0, h);
  roadGrad.addColorStop(0, '#161726');
  roadGrad.addColorStop(1, '#06070d');
  ctx.fillStyle = roadGrad;
  ctx.fillRect(0, roadTop, w, h - roadTop);

  let seed = 91;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  const reflCols = [
    [w * 0.14, '255,31,126'],
    [w * 0.24, '255,176,32'],
    [w * 0.50, '210,160,255'],
    [w * 0.78, '0,229,255'],
    [w * 0.85, '57,255,20'],
  ];
  for (const [rx, rgb] of reflCols) {
    for (let y = roadTop; y < h; y += 3) {
      const t = (y - roadTop) / (h - roadTop);
      const ww = 28 + t * 90;
      const dx = Math.sin(y * 0.22 + rx * 0.01) * (10 + t * 24);
      const alpha = (0.45 - t * 0.26) * (0.5 + rand() * 0.8);
      ctx.fillStyle = `rgba(${rgb}, ${Math.max(0.05, alpha).toFixed(2)})`;
      ctx.fillRect(rx + dx - ww / 2, y, ww, 2.5);
    }
  }
}

function drawStudioSpecular(ctx, w, h) {
  // Neutral studio sweep
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.36, 40, w * 0.5, h * 0.5, w * 0.65);
  bg.addColorStop(0, '#383d46');
  bg.addColorStop(0.55, '#191c22');
  bg.addColorStop(1, '#090a0d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle floor horizon
  const floor = ctx.createLinearGradient(0, h * 0.68, 0, h);
  floor.addColorStop(0, '#1f232b');
  floor.addColorStop(1, '#08090c');
  ctx.fillStyle = floor;
  ctx.fillRect(0, h * 0.68, w, h * 0.32);

  // Three reflective spheres (chrome, gold, emerald glass)
  const spheres = [
    { x: w * 0.25, y: h * 0.53, r: h * 0.16, c0: '#ffffff', c1: '#ffd068', c2: '#7a480a', c3: '#211202' },
    { x: w * 0.50, y: h * 0.49, r: h * 0.22, c0: '#ffffff', c1: '#c8d6e8', c2: '#2d3544', c3: '#0c1018' },
    { x: w * 0.75, y: h * 0.53, r: h * 0.16, c0: '#ffffff', c1: '#35f0a8', c2: '#075840', c3: '#031d16' },
  ];

  for (const s of spheres) {
    // Ground contact shadow
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.beginPath();
    ctx.ellipse(s.x, h * 0.715, s.r * 0.95, s.r * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Base sphere body
    const g = ctx.createRadialGradient(s.x - s.r * 0.32, s.y - s.r * 0.34, s.r * 0.04, s.x, s.y, s.r * 1.05);
    g.addColorStop(0.00, s.c0);
    g.addColorStop(0.22, s.c1);
    g.addColorStop(0.68, s.c2);
    g.addColorStop(1.00, s.c3);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();

    // Crisp studio softbox specular glint
    ctx.save();
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.clip();

    const softbox = ctx.createRadialGradient(
      s.x - s.r * 0.34,
      s.y - s.r * 0.36,
      2,
      s.x - s.r * 0.34,
      s.y - s.r * 0.36,
      s.r * 0.34
    );
    softbox.addColorStop(0, 'rgba(255,255,255,1.0)');
    softbox.addColorStop(0.45, 'rgba(255,255,255,0.85)');
    softbox.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = softbox;
    ctx.fillRect(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);

    // Opposite rim bounce light
    ctx.strokeStyle = 'rgba(130, 195, 255, 0.55)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r * 0.96, 0.1 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    ctx.restore();
  }

  // Diffuse matte white card on left to verify Adaptive mode doesn't blow out paper white
  ctx.fillStyle = '#e8e8ea';
  ctx.fillRect(w * 0.04, h * 0.16, w * 0.09, h * 0.42);
  ctx.fillStyle = '#22242a';
  ctx.font = '600 13px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('DIFFUSE', w * 0.052, h * 0.22);
  ctx.fillText('WHITE', w * 0.058, h * 0.245);
}

function drawColorChart(ctx, w, h) {
  ctx.fillStyle = '#121316';
  ctx.fillRect(0, 0, w, h);

  // Top luminance ramp (16 steps)
  const pad = 48;
  const stepW = (w - pad * 2) / 16;
  for (let i = 0; i < 16; i++) {
    const v = Math.round((i / 15) * 255);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(pad + i * stepW, pad, stepW - 2, 76);
  }

  // Saturated chromatic swatches (ideal for verifying Display P3 / Rec.2020 expansion & skin protection)
  const rows = [
    ['#d92b2b', '#ff5938', '#ff9b1a', '#ffd91a', '#6ee028', '#14c97a'],
    ['#00b8e6', '#2166f5', '#6b38f5', '#cf2be8', '#ff2d85', '#ff6464'],
    ['#f2c4a2', '#d99e77', '#b3744f', '#7d4b32', '#ffffff', '#666c75'],
  ];

  const startY = pad + 106;
  const cols = 6;
  const cw = (w - pad * 2 - (cols - 1) * 14) / cols;
  const ch = 128;

  rows.forEach((row, rIdx) => {
    row.forEach((col, cIdx) => {
      const x = pad + cIdx * (cw + 14);
      const y = startY + rIdx * (ch + 14);
      ctx.fillStyle = col;
      ctx.fillRect(x, y, cw, ch);
      // Add subtle white specular dot on middle row for highlight lift check
      if (rIdx === 1) {
        const g = ctx.createRadialGradient(x + cw * 0.5, y + ch * 0.5, 2, x + cw * 0.5, y + ch * 0.5, ch * 0.3);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.3, 'rgba(255,255,255,0.4)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, cw, ch);
      }
    });
  });

  // Bottom continuous gradient
  const gradY = startY + 3 * (ch + 14) + 12;
  const gradH = h - gradY - pad;
  const lg = ctx.createLinearGradient(pad, 0, w - pad, 0);
  lg.addColorStop(0.00, '#000000');
  lg.addColorStop(0.18, '#ff2020');
  lg.addColorStop(0.36, '#ffe010');
  lg.addColorStop(0.54, '#10ff60');
  lg.addColorStop(0.72, '#10d8ff');
  lg.addColorStop(0.88, '#9030ff');
  lg.addColorStop(1.00, '#ffffff');
  ctx.fillStyle = lg;
  ctx.fillRect(pad, gradY, w - pad * 2, gradH);
}
