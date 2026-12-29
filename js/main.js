/**
 * NitWaveHDR — Main application controller
 */

import { DEFAULT_PARAMS, processImageToHDR } from './color-science.js';
import { PRESETS, DEFAULT_PRESET_ID, MAX_PEAK_NITS } from './presets.js';
import { SAMPLE_SCENES, generateSampleImage } from './samples.js';
import { drawHistogram, drawCIEScope } from './scopes.js';
import { detectDisplayCapabilities, renderViewToCanvas, inspectPixel } from './renderer.js';
import { encodeOpenEXR } from './encoders/exr.js';
import { encodeRadianceHDR } from './encoders/radiance.js';
import { encodeHDRPNG } from './encoders/hdr-png.js';
import { encodeUltraHDRJpeg } from './encoders/ultra-hdr.js';
import { initAdSlots, initConsentBanner } from './ads.js';
import { loadAnyImageFile } from './image-loader.js';
import {
  SOCIAL_PLATFORMS,
  getPresetById,
  getPresetsForPlatform,
  composeSocialCanvas,
} from './social-presets.js';

// ---------------------------------------------------------------------------
// Slider Definitions
// ---------------------------------------------------------------------------

const ITMO_SLIDERS = [
  { key: 'peakNits', label: 'Peak Luminance', min: 400, max: MAX_PEAK_NITS, step: 50, fmt: (v) => `${Math.round(v)} nits` },
  { key: 'paperWhiteNits', label: 'Paper White (SDR Ref)', min: 100, max: 300, step: 5, fmt: (v) => `${Math.round(v)} nits` },
  { key: 'threshold', label: 'Highlight Threshold', min: 0.15, max: 0.85, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'lift', label: 'HDR Lift Strength', min: 0.1, max: 1.4, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'knee', label: 'Curve Softness (Knee)', min: 0.0, max: 1.0, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'localPop', label: 'Local Specular Pop', min: 0.0, max: 1.0, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'shadowProtect', label: 'Shadow Anchor', min: 0.0, max: 1.0, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
];

const GAMUT_SLIDERS = [
  { key: 'gamutExpansion', label: 'Wide-Gamut Expansion', min: 0.0, max: 1.0, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'vibrance', label: 'Chromatic Vibrance', min: 0.0, max: 1.0, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'highlightDesat', label: 'Highlight Roll-off', min: 0.0, max: 0.7, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'skinProtect', label: 'Skin-Tone Protection', min: 0.0, max: 1.0, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
];

// ---------------------------------------------------------------------------
// App State
// ---------------------------------------------------------------------------

const DEFAULT_PRESET = PRESETS.find((p) => p.id === DEFAULT_PRESET_ID);
const defaultParams = () => ({ ...DEFAULT_PARAMS, ...DEFAULT_PRESET.params, presetId: DEFAULT_PRESET.id });

const state = {
  params: defaultParams(),
  caps: detectDisplayCapabilities(),
  sourceName: 'Neon Alley',
  sourceCanvas: null,       // Full-resolution source image
  previewImageData: null,   // Downsampled working ImageData (max edge 1200px)
  previewResult: null,      // Latest HDR processing output for preview
  viewMode: 'hdr',          // 'hdr' | 'sdr' | 'heatmap' | 'gamut' | 'gainmap'
  compareMode: 'split',     // 'single' | 'split' | 'side'
  splitPos: 0.5,
  zoom: 1.0,
  panX: 0,
  panY: 0,
  isFit: true,
  peekSDR: false,
  exportFormat: 'ultrahdr',
  exportScale: 1.0,
  jpegQuality: 0.92,
  pngTransfer: 'pq',
  socialPlatform: 'original',
  socialPresetId: 'original',
  socialFit: 'cover',       // 'cover' | 'blur' | 'solid'
  socialZoom: 1.0,
  socialPanX: 0,
  socialPanY: 0,
  socialBg: '#090a0d',
  showGuides: false,        // safe-zone overlays hide pixels, so they are opt-in
};

const MAX_PREVIEW_DIM = 1200;

// ---------------------------------------------------------------------------
// DOM References
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);

const els = {
  displayCapBadge: $('displayCapBadge'),
  fileInput: $('fileInput'),
  btnOpen: $('btnOpen'),
  btnSamples: $('btnSamples'),
  samplesMenu: $('samplesMenu'),
  btnReset: $('btnReset'),
  btnExport: $('btnExport'),
  fileMeta: $('fileMeta'),
  stage: $('stage'),
  canvasWrap: $('canvasWrap'),
  canvasPrimary: $('canvasPrimary'),
  canvasSDR: $('canvasSDR'),
  compareOverlay: $('compareOverlay'),
  splitLine: $('splitLine'),
  splitRightLabel: $('splitRightLabel'),
  sideBySide: $('sideBySide'),
  canvasSideSDR: $('canvasSideSDR'),
  canvasSideHDR: $('canvasSideHDR'),
  sideRightLabel: $('sideRightLabel'),
  heatmapLegend: $('heatmapLegend'),
  gamutLegend: $('gamutLegend'),
  processingPill: $('processingPill'),
  dropOverlay: $('dropOverlay'),
  btnZoomOut: $('btnZoomOut'),
  btnZoomIn: $('btnZoomIn'),
  btnZoomFit: $('btnZoomFit'),
  zoomVal: $('zoomVal'),
  inspector: $('inspector'),
  statMaxCLL: $('statMaxCLL'),
  statMaxFALL: $('statMaxFALL'),
  statHeadroom: $('statHeadroom'),
  statWideGamut: $('statWideGamut'),
  scopeHistogram: $('scopeHistogram'),
  scopeCIE: $('scopeCIE'),
  presetsGrid: $('presetsGrid'),
  presetHint: $('presetHint'),
  modeSegmented: $('modeSegmented'),
  gamutSegmented: $('gamutSegmented'),
  itmoSliders: $('itmoSliders'),
  gamutSliders: $('gamutSliders'),
  exportModal: $('exportModal'),
  btnCloseExport: $('btnCloseExport'),
  btnCancelExport: $('btnCancelExport'),
  btnDoExport: $('btnDoExport'),
  exportBtnLabel: $('exportBtnLabel'),
  formatGrid: $('formatGrid'),
  optJpegQuality: $('optJpegQuality'),
  optPngTransfer: $('optPngTransfer'),
  jpegQuality: $('jpegQuality'),
  jpegQualityVal: $('jpegQualityVal'),
  optExportScale: $('optExportScale'),
  exportScaleSeg: $('exportScaleSeg'),
  exportSummary: $('exportSummary'),
  platformTabs: $('platformTabs'),
  sizeChips: $('sizeChips'),
  socialPreviewStage: $('socialPreviewStage'),
  socialPreviewCanvas: $('socialPreviewCanvas'),
  safeZoneAvatar: $('safeZoneAvatar'),
  safeZoneStory: $('safeZoneStory'),
  previewDragHint: $('previewDragHint'),
  btnGuides: $('btnGuides'),
  framingBar: $('framingBar'),
  fitModeSeg: $('fitModeSeg'),
  bgSwatches: $('bgSwatches'),
  socialZoom: $('socialZoom'),
  socialZoomVal: $('socialZoomVal'),
  btnResetCrop: $('btnResetCrop'),
  socialPresetTip: $('socialPresetTip'),
  toast: $('toast'),
};

const sliderInputs = new Map();
const sliderValues = new Map();

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------

function init() {
  renderCapabilityBadge();
  buildSamplesMenu();
  buildPresetsGrid();
  buildSliderGroup(els.itmoSliders, ITMO_SLIDERS);
  buildSliderGroup(els.gamutSliders, GAMUT_SLIDERS);
  syncControlsFromParams();
  bindEvents();
  initConsentBanner();
  initAdSlots();
  loadSampleScene('neon');
}

function renderCapabilityBadge() {
  const c = state.caps;
  if (c.hdrDisplay) {
    els.displayCapBadge.textContent = `HDR · ${c.label}`;
    els.displayCapBadge.classList.add('is-hdr');
  } else if (c.p3Gamut || c.rec2020Gamut) {
    els.displayCapBadge.textContent = `SDR · ${c.label}`;
    els.displayCapBadge.classList.add('is-p3');
  } else {
    els.displayCapBadge.textContent = 'SDR · sRGB (Proofing)';
  }
  els.displayCapBadge.title = c.hdrDisplay
    ? `High dynamic range display detected (${c.label}).`
    : `Standard dynamic range display detected (${c.label}). Use Nits Map and Gamut Map to inspect HDR headroom before export.`;
}

function buildSamplesMenu() {
  els.samplesMenu.innerHTML = '';
  for (const scene of SAMPLE_SCENES) {
    const btn = document.createElement('button');
    btn.className = 'dropdown-item';
    btn.textContent = scene.name;
    btn.addEventListener('click', () => {
      els.samplesMenu.hidden = true;
      loadSampleScene(scene.id);
    });
    els.samplesMenu.appendChild(btn);
  }
}

function buildPresetsGrid() {
  els.presetsGrid.innerHTML = '';
  for (const preset of PRESETS) {
    const btn = document.createElement('button');
    btn.className = 'preset-btn';
    btn.dataset.preset = preset.id;
    btn.innerHTML = `<span class="preset-name">${preset.name}</span><span class="preset-desc">${preset.desc}</span>`;
    btn.addEventListener('click', () => {
      state.params = { ...state.params, ...preset.params, presetId: preset.id };
      syncControlsFromParams();
      scheduleProcess();
    });
    els.presetsGrid.appendChild(btn);
  }
}

function buildSliderGroup(container, defs) {
  container.innerHTML = '';
  for (const d of defs) {
    const item = document.createElement('div');
    item.className = 'slider-item';

    const head = document.createElement('div');
    head.className = 'slider-head';
    const label = document.createElement('label');
    label.htmlFor = `ctrl_${d.key}`;
    label.textContent = d.label;
    const valSpan = document.createElement('span');
    valSpan.textContent = d.fmt(state.params[d.key]);
    head.append(label, valSpan);

    const input = document.createElement('input');
    input.type = 'range';
    input.id = `ctrl_${d.key}`;
    input.min = d.min;
    input.max = d.max;
    input.step = d.step;
    input.value = state.params[d.key];

    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      state.params[d.key] = v;
      state.params.presetId = 'custom';
      valSpan.textContent = d.fmt(v);
      updatePresetHighlight();
      scheduleProcess();
    });

    item.append(head, input);
    container.appendChild(item);
    sliderInputs.set(d.key, { input, def: d });
    sliderValues.set(d.key, valSpan);
  }
}

function syncControlsFromParams() {
  for (const [key, { input, def }] of sliderInputs.entries()) {
    const v = state.params[key];
    input.value = v;
    sliderValues.get(key).textContent = def.fmt(v);
  }
  els.modeSegmented.querySelectorAll('.seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === state.params.mode);
  });
  els.gamutSegmented.querySelectorAll('.seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.gamut === state.params.targetGamut);
  });
  updatePresetHighlight();
}

function updatePresetHighlight() {
  const active = PRESETS.find((p) => p.id === state.params.presetId);
  els.presetHint.textContent = active ? active.name : 'Custom';
  els.presetsGrid.querySelectorAll('.preset-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.preset === state.params.presetId);
  });
}

// ---------------------------------------------------------------------------
// Image Loading
// ---------------------------------------------------------------------------

function loadSampleScene(sceneId) {
  const meta = SAMPLE_SCENES.find((s) => s.id === sceneId) || SAMPLE_SCENES[0];
  const canvas = generateSampleImage(sceneId, 1200, 760);
  setSourceCanvas(canvas, meta.name);
}

async function loadImageFile(file) {
  if (!file) return;
  try {
    const { canvas, name, format } = await loadAnyImageFile(file);
    setSourceCanvas(canvas, name, format);
  } catch (err) {
    showToast(err.message || 'Could not decode image file.');
  }
}

function setSourceCanvas(canvas, name, formatLabel = '') {
  state.sourceCanvas = canvas;
  sourceVersion++;
  state.sourceName = name;

  const w = canvas.width;
  const h = canvas.height;
  els.fileMeta.textContent = formatLabel ? `${name} · ${formatLabel} · ${w}×${h}` : `${name} · ${w}×${h}`;

  // Build preview working ImageData capped at MAX_PREVIEW_DIM for silky-smooth real-time grading
  const maxEdge = Math.max(w, h);
  const scale = maxEdge > MAX_PREVIEW_DIM ? MAX_PREVIEW_DIM / maxEdge : 1;
  const pw = Math.max(1, Math.round(w * scale));
  const ph = Math.max(1, Math.round(h * scale));

  const pCanvas = document.createElement('canvas');
  pCanvas.width = pw;
  pCanvas.height = ph;
  const pCtx = pCanvas.getContext('2d');
  pCtx.drawImage(canvas, 0, 0, pw, ph);
  state.previewImageData = pCtx.getImageData(0, 0, pw, ph);

  resetZoom();
  processAndRender();
  if (!els.exportModal.hidden) syncExportUI();
}

// ---------------------------------------------------------------------------
// Processing & Rendering
// ---------------------------------------------------------------------------

let processTimer = null;
function scheduleProcess() {
  if (processTimer) clearTimeout(processTimer);
  processTimer = setTimeout(() => {
    requestAnimationFrame(processAndRender);
  }, 18);
}

function processAndRender() {
  if (!state.previewImageData) return;
  els.processingPill.hidden = false;

  const result = processImageToHDR(state.previewImageData, state.params);
  state.previewResult = result;

  updateTelemetry(result);
  drawHistogram(els.scopeHistogram, result);
  drawCIEScope(els.scopeCIE, result);
  renderViewport();

  els.processingPill.hidden = true;
}

function encodeImage(result, format) {
  if (format === 'exr') return encodeOpenEXR(result);
  if (format === 'radiance') return encodeRadianceHDR(result);
  if (format !== 'png16') return encodeUltraHDRJpeg(result, { quality: state.jpegQuality });
  const gamut = result.targetGamut === 'rec2020' || state.pngTransfer === 'hlg' ? 'rec2020' : 'p3';
  return encodeHDRPNG(result, { transfer: state.pngTransfer, gamut });
}

// HDR view shows the real encoded file, so the browser tone-maps it exactly like the export.
// The canvas gives instant feedback while adjusting; the file swaps in after a short pause.
const liveImg = Object.assign(new Image(), { className: 'hdr-live', alt: 'HDR preview', draggable: false });
let liveToken = 0;
let liveTimer = null;
function queueLivePreview() {
  const token = ++liveToken;
  clearTimeout(liveTimer);
  liveImg.remove();
  delete els.stage.dataset.live;
  els.canvasPrimary.style.display = els.canvasSideHDR.style.display = '';
  if (!state.previewResult || state.viewMode !== 'hdr' || state.peekSDR) return;
  liveTimer = setTimeout(async () => {
    const png = state.exportFormat === 'png16';
    try {
      const blob = await encodeImage(state.previewResult, png ? 'png16' : 'ultrahdr');
      if (token !== liveToken) return;
      URL.revokeObjectURL(liveImg.src);
      liveImg.src = URL.createObjectURL(blob);
      await liveImg.decode();
      if (token !== liveToken) return;
      const canvas = state.compareMode === 'side' ? els.canvasSideHDR : els.canvasPrimary;
      canvas.after(liveImg);
      canvas.style.display = 'none';
      els.stage.dataset.live = png ? 'Live file: HDR PNG' : 'Live file: Ultra HDR JPEG';
    } catch (err) {
      console.warn('HDR file preview unavailable, using canvas', err);
    }
  }, 280);
}

function renderViewport() {
  const result = state.previewResult;
  if (!result) return;

  const activeView = state.peekSDR ? 'sdr' : state.viewMode;
  const viewNames = {
    hdr: state.params.targetGamut === 'rec2020' ? 'HDR · 2020' : 'HDR · P3',
    sdr: 'SDR',
    heatmap: 'NITS',
    gamut: 'GAMUT',
    gainmap: 'GAIN MAP',
  };
  els.splitRightLabel.textContent = viewNames[activeView] || 'HDR';
  els.sideRightLabel.textContent = viewNames[activeView] || 'Enhanced HDR';

  // Legends
  els.heatmapLegend.hidden = activeView !== 'heatmap';
  els.gamutLegend.hidden = activeView !== 'gamut';

  const isSide = state.compareMode === 'side' && !state.peekSDR;
  els.canvasWrap.hidden = isSide;
  els.sideBySide.hidden = !isSide;
  els.canvasWrap.classList.toggle('mode-single', state.compareMode === 'single' || state.peekSDR);

  const renderOpts = { useP3: state.caps.canvasP3 };

  if (isSide) {
    renderViewToCanvas(els.canvasSideSDR, result, 'sdr', renderOpts);
    renderViewToCanvas(els.canvasSideHDR, result, activeView, renderOpts);
  } else {
    renderViewToCanvas(els.canvasPrimary, result, activeView, renderOpts);
    if (state.compareMode === 'split' && !state.peekSDR) {
      renderViewToCanvas(els.canvasSDR, result, 'sdr', renderOpts);
      applySplitPosition();
    }
    fitCanvasWrapSize();
  }
  queueLivePreview();
}

function fitCanvasWrapSize() {
  if (!state.previewResult) return;
  const stageRect = els.stage.getBoundingClientRect();
  const availW = Math.max(100, stageRect.width - 32);
  const availH = Math.max(100, stageRect.height - 16);
  const { width: iw, height: ih } = state.previewResult;
  const fitScale = Math.min(availW / iw, availH / ih);
  const dispW = Math.round(iw * fitScale);
  const dispH = Math.round(ih * fitScale);
  els.canvasWrap.style.width = `${dispW}px`;
  els.canvasWrap.style.height = `${dispH}px`;
  applyTransform();
}

function applyTransform() {
  els.canvasWrap.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
  els.zoomVal.textContent = state.isFit ? 'Fit' : `${Math.round(state.zoom * 100)}%`;
}

function resetZoom() {
  state.zoom = 1.0;
  state.panX = 0;
  state.panY = 0;
  state.isFit = true;
  applyTransform();
}

function applySplitPosition() {
  const pct = Math.max(0, Math.min(1, state.splitPos)) * 100;
  els.compareOverlay.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
  els.splitLine.style.left = `${pct}%`;
}

function updateTelemetry(result) {
  const s = result.stats;
  els.statMaxCLL.textContent = `${Math.round(s.maxCLL)} nit`;
  els.statMaxFALL.textContent = `${Math.round(s.maxFALL)} nit`;
  els.statHeadroom.textContent = `+${s.headroomEV.toFixed(1)} EV`;
  els.statWideGamut.textContent = `${s.pctWideGamut.toFixed(1)}%`;
}

// ---------------------------------------------------------------------------
// Events & Interactions
// ---------------------------------------------------------------------------

function bindEvents() {
  // Open file
  els.btnOpen.addEventListener('click', () => els.fileInput.click());
  els.fileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) loadImageFile(file);
    e.target.value = '';
  });

  // Samples dropdown
  els.btnSamples.addEventListener('click', (e) => {
    e.stopPropagation();
    els.samplesMenu.hidden = !els.samplesMenu.hidden;
  });
  document.addEventListener('click', () => {
    els.samplesMenu.hidden = true;
  });

  // Reset
  els.btnReset.addEventListener('click', () => {
    state.params = defaultParams();
    syncControlsFromParams();
    scheduleProcess();
    showToast(`Settings reset to ${DEFAULT_PRESET.name} preset.`);
  });

  // View mode tabs
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => setViewMode(btn.dataset.view));
  });

  // Compare mode tabs
  document.querySelectorAll('[data-compare]').forEach((btn) => {
    btn.addEventListener('click', () => setCompareMode(btn.dataset.compare));
  });

  // ITMO mode & Target Gamut selectors
  els.modeSegmented.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.params.mode = btn.dataset.mode;
      state.params.presetId = 'custom';
      syncControlsFromParams();
      scheduleProcess();
    });
  });

  els.gamutSegmented.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.params.targetGamut = btn.dataset.gamut;
      state.params.presetId = 'custom';
      syncControlsFromParams();
      scheduleProcess();
    });
  });

  // Zoom controls
  els.btnZoomIn.addEventListener('click', () => adjustZoom(1.25));
  els.btnZoomOut.addEventListener('click', () => adjustZoom(0.8));
  els.btnZoomFit.addEventListener('click', resetZoom);

  els.stage.addEventListener(
    'wheel',
    (e) => {
      if (state.compareMode === 'side') return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      adjustZoom(factor);
    },
    { passive: false }
  );

  // Split handle drag
  let draggingSplit = false;
  const updateSplitFromClientX = (clientX) => {
    const rect = els.canvasWrap.getBoundingClientRect();
    state.splitPos = Math.max(0.01, Math.min(0.99, (clientX - rect.left) / rect.width));
    applySplitPosition();
  };

  els.splitLine.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    draggingSplit = true;
    els.splitLine.setPointerCapture(e.pointerId);
  });
  els.splitLine.addEventListener('pointermove', (e) => {
    if (!draggingSplit) return;
    updateSplitFromClientX(e.clientX);
  });
  els.splitLine.addEventListener('pointerup', () => {
    draggingSplit = false;
  });

  // Pan when zoomed in
  let panning = false;
  let panStartX = 0;
  let panStartY = 0;
  els.canvasWrap.addEventListener('pointerdown', (e) => {
    if (draggingSplit || state.zoom <= 1.02) return;
    panning = true;
    panStartX = e.clientX - state.panX;
    panStartY = e.clientY - state.panY;
    els.canvasWrap.classList.add('is-panning');
    els.canvasWrap.setPointerCapture(e.pointerId);
  });
  els.canvasWrap.addEventListener('pointermove', (e) => {
    if (panning) {
      state.panX = e.clientX - panStartX;
      state.panY = e.clientY - panStartY;
      applyTransform();
      return;
    }
    updatePixelInspector(e.clientX, e.clientY);
  });
  els.canvasWrap.addEventListener('pointerup', () => {
    panning = false;
    els.canvasWrap.classList.remove('is-panning');
  });
  els.canvasWrap.addEventListener('pointerleave', () => {
    els.inspector.innerHTML = `<span class="insp-muted">Hover image to inspect pixels</span>`;
  });

  // Drag and drop files anywhere
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth++;
    els.dropOverlay.hidden = false;
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) els.dropOverlay.hidden = true;
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    els.dropOverlay.hidden = true;
    const file = e.dataTransfer?.files?.[0];
    if (file) loadImageFile(file);
  });

  // Clipboard paste
  window.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        loadImageFile(item.getAsFile());
        break;
      }
    }
  });

  // Resize observer for crisp canvases & scopes
  window.addEventListener('resize', () => {
    if (state.previewResult) {
      fitCanvasWrapSize();
      drawHistogram(els.scopeHistogram, state.previewResult);
      drawCIEScope(els.scopeCIE, state.previewResult);
    }
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      els.fileInput.click();
      return;
    }
    if (e.key === 'Escape' && !els.exportModal.hidden) {
      closeExportModal();
      return;
    }
    if (e.code === 'Space' && !state.peekSDR) {
      e.preventDefault();
      state.peekSDR = true;
      renderViewport();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === '1') setViewMode('hdr');
    else if (e.key === '2') setViewMode('sdr');
    else if (e.key === '3') setViewMode('heatmap');
    else if (e.key === '4') setViewMode('gamut');
    else if (e.key === '5') setViewMode('gainmap');
    else if (e.key.toLowerCase() === 's') {
      setCompareMode(state.compareMode === 'split' ? 'single' : 'split');
    } else if (e.key.toLowerCase() === 'r') {
      resetZoom();
    } else if (e.key.toLowerCase() === 'e') {
      openExportModal();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && state.peekSDR) {
      state.peekSDR = false;
      renderViewport();
    }
  });

  // Export modal wiring
  els.btnExport.addEventListener('click', openExportModal);
  els.btnCloseExport.addEventListener('click', closeExportModal);
  els.btnCancelExport.addEventListener('click', closeExportModal);
  els.exportModal.addEventListener('click', (e) => {
    if (e.target === els.exportModal) closeExportModal();
  });

  els.formatGrid.querySelectorAll('.format-card').forEach((card) => {
    card.addEventListener('click', () => {
      state.exportFormat = card.dataset.format;
      syncExportUI();
    });
  });

  els.jpegQuality.addEventListener('input', () => {
    state.jpegQuality = parseFloat(els.jpegQuality.value);
    els.jpegQualityVal.textContent = `${Math.round(state.jpegQuality * 100)}%`;
    renderSocialPreview();
  });

  els.optPngTransfer.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.pngTransfer = btn.dataset.transfer;
      els.optPngTransfer.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      syncExportUI();
    });
  });

  els.exportScaleSeg.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.exportScale = parseFloat(btn.dataset.scale);
      els.exportScaleSeg.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      syncExportUI();
    });
  });

  // Social framing controls
  buildPlatformTabs();

  els.fitModeSeg.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.socialFit = btn.dataset.fit;
      els.fitModeSeg.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      els.bgSwatches.hidden = state.socialFit !== 'solid';
      renderSocialPreview();
    });
  });

  els.bgSwatches.querySelectorAll('.bg-swatch').forEach((sw) => {
    sw.addEventListener('click', () => {
      state.socialBg = sw.dataset.bg;
      els.bgSwatches.querySelectorAll('.bg-swatch').forEach((b) => {
        b.classList.toggle('active', b === sw);
      });
      renderSocialPreview();
    });
  });

  els.socialZoom.addEventListener('input', () => {
    state.socialZoom = parseFloat(els.socialZoom.value);
    els.socialZoomVal.textContent = `${state.socialZoom.toFixed(1)}×`;
    renderSocialPreview();
  });

  els.btnGuides.addEventListener('click', () => {
    state.showGuides = !state.showGuides;
    renderSocialPreview();
  });

  els.btnResetCrop.addEventListener('click', () => {
    state.socialZoom = 1.0;
    state.socialPanX = 0;
    state.socialPanY = 0;
    els.socialZoom.value = '1.0';
    els.socialZoomVal.textContent = '1.0×';
    renderSocialPreview();
  });

  // Interactive drag-to-reposition inside export preview canvas
  let dragCrop = false;
  let cropStartX = 0;
  let cropStartY = 0;
  let startPanX = 0;
  let startPanY = 0;

  els.socialPreviewCanvas.addEventListener('pointerdown', (e) => {
    if (state.socialPresetId === 'original') return;
    dragCrop = true;
    cropStartX = e.clientX;
    cropStartY = e.clientY;
    startPanX = state.socialPanX;
    startPanY = state.socialPanY;
    els.socialPreviewStage.classList.add('is-dragging');
    els.socialPreviewCanvas.setPointerCapture(e.pointerId);
  });

  els.socialPreviewCanvas.addEventListener('pointermove', (e) => {
    if (!dragCrop) return;
    const rect = els.socialPreviewCanvas.getBoundingClientRect();
    const dx = (e.clientX - cropStartX) / Math.max(rect.width * 0.45, 40);
    const dy = (e.clientY - cropStartY) / Math.max(rect.height * 0.45, 40);
    state.socialPanX = Math.max(-1, Math.min(1, startPanX + dx));
    state.socialPanY = Math.max(-1, Math.min(1, startPanY + dy));
    renderSocialPreview();
  });

  const endCropDrag = () => {
    if (!dragCrop) return;
    dragCrop = false;
    els.socialPreviewStage.classList.remove('is-dragging');
    renderSocialPreview();
  };
  els.socialPreviewCanvas.addEventListener('pointerup', endCropDrag);
  els.socialPreviewCanvas.addEventListener('pointercancel', endCropDrag);
  window.addEventListener('resize', () => {
    if (!els.exportModal.hidden) renderSocialPreview();
  });

  els.btnDoExport.addEventListener('click', runExport);
}

function adjustZoom(factor) {
  state.zoom = Math.max(0.5, Math.min(6.0, state.zoom * factor));
  state.isFit = Math.abs(state.zoom - 1.0) < 0.02 && state.panX === 0 && state.panY === 0;
  if (state.isFit) {
    state.panX = 0;
    state.panY = 0;
  }
  applyTransform();
}

function setViewMode(mode) {
  state.viewMode = mode;
  document.querySelectorAll('[data-view]').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === mode);
  });
  renderViewport();
}

function setCompareMode(mode) {
  state.compareMode = mode;
  document.querySelectorAll('[data-compare]').forEach((b) => {
    b.classList.toggle('active', b.dataset.compare === mode);
  });
  renderViewport();
}

function updatePixelInspector(clientX, clientY) {
  if (!state.previewResult) return;
  const rect = els.canvasWrap.getBoundingClientRect();
  const nx = (clientX - rect.left) / rect.width;
  const ny = (clientY - rect.top) / rect.height;
  if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return;
  const px = Math.floor(nx * state.previewResult.width);
  const py = Math.floor(ny * state.previewResult.height);
  const info = inspectPixel(state.previewResult, px, py);
  if (!info) return;

  const evStr = (info.ev >= 0 ? '+' : '') + info.ev.toFixed(1);
  els.inspector.innerHTML =
    `<span>${info.x},${info.y}</span>` +
    `<span style="color:#ffd06a">${info.nits.toFixed(0)} nit (${evStr} EV)</span>` +
    `<span>SDR ${info.sdrRGB.join(',')}</span>` +
    `<span class="zone-pill z${info.zone}">${info.zoneLabel}</span>`;
}

// ---------------------------------------------------------------------------
// Export Flow (Social Media Framing + Full-Resolution HDR Encoding)
// ---------------------------------------------------------------------------

function buildPlatformTabs() {
  els.platformTabs.innerHTML = '';
  for (const plat of SOCIAL_PLATFORMS) {
    const btn = document.createElement('button');
    btn.className = 'plat-btn';
    btn.dataset.platform = plat.id;
    btn.textContent = plat.name;
    btn.addEventListener('click', () => {
      state.socialPlatform = plat.id;
      const presets = getPresetsForPlatform(plat.id);
      if (presets.length) {
        state.socialPresetId = presets[0].id;
        state.socialPanX = 0;
        state.socialPanY = 0;
        state.socialZoom = 1.0;
        els.socialZoom.value = '1.0';
        els.socialZoomVal.textContent = '1.0×';
      }
      syncExportUI();
    });
    els.platformTabs.appendChild(btn);
  }
}

function buildSizeChips() {
  els.sizeChips.innerHTML = '';
  const presets = getPresetsForPlatform(state.socialPlatform);
  for (const p of presets) {
    const chip = document.createElement('button');
    chip.className = 'size-chip' + (p.id === state.socialPresetId ? ' active' : '');
    const dimText = p.width ? `${p.width}×${p.height} · ${p.ratio}` : `${state.sourceCanvas?.width || 0}×${state.sourceCanvas?.height || 0}`;
    chip.innerHTML = `<strong>${p.shortLabel}</strong><span>${dimText}</span>`;
    chip.addEventListener('click', () => {
      state.socialPresetId = p.id;
      state.socialPanX = 0;
      state.socialPanY = 0;
      state.socialZoom = 1.0;
      els.socialZoom.value = '1.0';
      els.socialZoomVal.textContent = '1.0×';
      syncExportUI();
    });
    els.sizeChips.appendChild(chip);
  }
}

function getExportDimensions() {
  const preset = getPresetById(state.socialPresetId);
  if (preset.width && preset.height) {
    return { w: preset.width, h: preset.height, preset };
  }
  const sw = state.sourceCanvas?.width || 1200;
  const sh = state.sourceCanvas?.height || 760;
  return {
    w: Math.max(1, Math.round(sw * state.exportScale)),
    h: Math.max(1, Math.round(sh * state.exportScale)),
    preset,
  };
}

// The export dialog shows a quick canvas proof while you adjust, then the real output.
// Download reuses that same file, so the preview and the export cannot drift apart.
const exactImg = Object.assign(new Image(), { className: 'export-exact', alt: 'Export preview', draggable: false });
let exactEl = null;
let exactToken = 0;
let exactTimer = null;
let exportCache = null;
let sourceVersion = 0;

function frameForExport(w, h, preset) {
  return composeSocialCanvas(state.sourceCanvas, w, h, preset.id === 'original' ? {} :
    { fit: state.socialFit, zoom: state.socialZoom, panX: state.socialPanX, panY: state.socialPanY, bgColor: state.socialBg });
}

// The only place an export file is made (used by both the preview and Download)
async function buildExportFile() {
  const { w, h, preset } = getExportDimensions();
  const format = state.exportFormat;
  const image = frameForExport(w, h, preset).getContext('2d').getImageData(0, 0, w, h);
  const result = processImageToHDR(image, state.params, { cieSampleLimit: 100 });
  let proof = null; // browsers can't display .exr / .hdr, so draw those from the same data
  if (format === 'exr' || format === 'radiance') {
    proof = Object.assign(document.createElement('canvas'), { className: 'export-exact' });
    renderViewToCanvas(proof, result, 'hdr', { useP3: format === 'exr' && state.caps.canvasP3 });
  }
  const blob = await encodeImage(result, format);
  return { blob, proof, stats: result.stats };
}

function getExportFile() {
  const { w, h, preset } = getExportDimensions();
  const key = JSON.stringify([sourceVersion, w, h, preset.id, state.params, state.socialFit, state.socialZoom,
    state.socialPanX, state.socialPanY, state.socialBg, state.exportFormat, state.jpegQuality, state.pngTransfer]);
  if (exportCache?.key !== key) {
    const file = buildExportFile();
    exportCache = { key, file };
    file.catch(() => { exportCache = null; });
  }
  return exportCache.file;
}

function clearExactPreview() {
  exactToken++;
  clearTimeout(exactTimer);
  exactEl?.remove();
  exactEl = null;
  els.socialPreviewCanvas.style.opacity = '';
}

function queueExactPreview() {
  const token = exactToken;
  exactTimer = setTimeout(async () => {
    try {
      const { blob, proof, stats } = await getExportFile();
      if (token !== exactToken) return;
      if (!proof) {
        URL.revokeObjectURL(exactImg.src);
        exactImg.src = URL.createObjectURL(blob);
        await exactImg.decode();
        if (token !== exactToken) return;
      }
      exactEl = proof || exactImg;
      // Styled here so a cached stylesheet can never leave the two images side by side
      const { offsetWidth: cw, offsetHeight: ch } = els.socialPreviewCanvas;
      exactEl.style.cssText = `position:absolute;pointer-events:none;dynamic-range-limit:no-limit;width:${cw}px;height:${ch}px`;
      els.socialPreviewCanvas.after(exactEl);
      els.socialPreviewCanvas.style.opacity = '0'; // only the real output shows; canvas still takes drags
      const size = `${(blob.size / (1024 * 1024)).toFixed(2)} MB`;
      renderExportSummary(stats, proof ? `SDR proof (browsers can't show this format) · ${size}` : `actual file · ${size}`);
    } catch (err) {
      console.warn('Exact export preview unavailable', err);
      if (token === exactToken) renderExportSummary(null, 'approximate only');
    }
  }, 350);
}

function renderExportSummary(stats, status = 'rendering…') {
  const { w, h, preset } = getExportDimensions();
  const rec2020 = state.params.targetGamut === 'rec2020' || (state.exportFormat === 'png16' && state.pngTransfer === 'hlg');
  const gamut = state.exportFormat === 'radiance' ? 'Rec.709' : rec2020 ? 'Rec.2020' : 'Display P3';
  els.exportSummary.innerHTML =
    `<span>Preview: <b>${status}</b></span>` +
    `<span>Output: <b>${w}×${h}</b> (${preset.ratio})</span>` +
    `<span>Gamut: <b>${gamut}</b></span>` +
    `<span>MaxCLL: <b>${stats ? Math.round(stats.maxCLL) : '…'} nit</b></span>` +
    `<span>MaxFALL: <b>${stats ? Math.round(stats.maxFALL) : '…'} nit</b></span>` +
    `<span>Headroom: <b>${stats ? '+' + stats.headroomEV.toFixed(1) : '…'} EV</b></span>`;
}

function renderSocialPreview() {
  if (!state.previewResult) return;
  clearExactPreview();
  const { w, h, preset } = getExportDimensions();
  const isOriginal = preset.id === 'original';

  // Fit preview canvas nicely inside 440×236 stage box preserving exact export aspect ratio
  const maxPW = Math.max(160, (els.socialPreviewStage.clientWidth || 440) - 20);
  const maxPH = Math.max(120, (els.socialPreviewStage.clientHeight || 240) - 18);
  const scale = Math.min(maxPW / w, maxPH / h);
  const pw = Math.max(1, Math.round(w * scale));
  const ph = Math.max(1, Math.round(h * scale));

  // Quick proof, same order as export: frame the source first, then run the HDR pipeline
  const framed = frameForExport(pw, ph, preset);
  const result = processImageToHDR(framed.getContext('2d').getImageData(0, 0, pw, ph), state.params, { cieSampleLimit: 100 });
  renderViewToCanvas(els.socialPreviewCanvas, result, 'hdr', { useP3: state.caps.canvasP3 });

  // Position safe-zone guides accurately over the rendered canvas
  const hasGuides = preset.kind === 'avatar' || preset.kind === 'story';
  els.safeZoneAvatar.hidden = !state.showGuides || preset.kind !== 'avatar';
  els.safeZoneStory.hidden = !state.showGuides || preset.kind !== 'story';
  els.btnGuides.hidden = !hasGuides;
  els.btnGuides.textContent = state.showGuides ? 'Hide guides' : 'Show guides';
  els.btnGuides.setAttribute('aria-pressed', String(state.showGuides));
  els.previewDragHint.hidden = isOriginal;
  els.socialPreviewStage.classList.toggle('is-draggable', !isOriginal);

  if (preset.kind === 'avatar') {
    const d = Math.min(pw, ph) * 0.94;
    els.safeZoneAvatar.style.width = `${d}px`;
    els.safeZoneAvatar.style.height = `${d}px`;
  }
  if (preset.kind === 'story') {
    els.safeZoneStory.style.width = `${pw}px`;
    els.safeZoneStory.style.height = `${ph}px`;
  }

  renderExportSummary();
  // Skip the full-size render mid-drag; releasing the pointer triggers it
  if (!els.socialPreviewStage.classList.contains('is-dragging')) queueExactPreview();
}

function openExportModal() {
  if (!state.sourceCanvas) return;
  els.exportModal.hidden = false;
  syncExportUI();
  // Defer once so layout metrics (`clientWidth`/`clientHeight`) are live before sizing preview canvas
  requestAnimationFrame(renderSocialPreview);
}

function closeExportModal() {
  els.exportModal.hidden = true;
  clearExactPreview();
  queueLivePreview();
}

function syncExportUI() {
  els.platformTabs.querySelectorAll('.plat-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.platform === state.socialPlatform);
  });
  buildSizeChips();

  const { preset } = getExportDimensions();
  const isOriginal = preset.id === 'original';

  els.framingBar.hidden = isOriginal;
  els.optExportScale.hidden = !isOriginal;
  els.bgSwatches.hidden = state.socialFit !== 'solid';
  els.socialPresetTip.textContent = preset.tip;

  els.formatGrid.querySelectorAll('.format-card').forEach((card) => {
    card.classList.toggle('active', card.dataset.format === state.exportFormat);
  });

  els.optJpegQuality.hidden = state.exportFormat !== 'ultrahdr';
  els.optPngTransfer.hidden = state.exportFormat !== 'png16';

  const labels = {
    ultrahdr: 'Download Ultra HDR JPEG (.jpg)',
    png16: `Download 16-bit ${state.pngTransfer.toUpperCase()} PNG (.png)`,
    exr: 'Download OpenEXR FP16 (.exr)',
    radiance: 'Download Radiance HDR (.hdr)',
  };
  els.exportBtnLabel.textContent = labels[state.exportFormat];

  if (!els.exportModal.hidden) renderSocialPreview();
}

async function runExport() {
  if (!state.sourceCanvas) return;
  els.btnDoExport.disabled = true;
  const prevLabel = els.exportBtnLabel.textContent;
  els.exportBtnLabel.textContent = 'Encoding HDR image…';

  // Yield so the button state paints before heavy full-res processing
  await new Promise((r) => setTimeout(r, 30));

  try {
    const { w: ow, h: oh, preset } = getExportDimensions();
    const isOriginal = preset.id === 'original';

    const slug = state.sourceName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'image';
    const socialTag = isOriginal ? '' : `-${preset.id}-${ow}x${oh}`;

    const ext = { ultrahdr: 'ultrahdr.jpg', png16: `hdr-${state.pngTransfer}.png`, exr: 'exr', radiance: 'hdr' }[state.exportFormat];

    const filename = `${slug}${socialTag}-${state.params.targetGamut}.${ext}`;
    const { blob } = await getExportFile();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);

    const mb = (blob.size / (1024 * 1024)).toFixed(2);
    closeExportModal();
    showToast(`Exported ${filename} (${mb} MB · ${ow}×${oh})`);
  } catch (err) {
    console.error(err);
    showToast(`Export failed: ${err.message}`);
  } finally {
    els.btnDoExport.disabled = false;
    els.exportBtnLabel.textContent = prevLabel;
  }
}

let toastTimer = null;
function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 4000);
}

init();
