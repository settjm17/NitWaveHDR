/**
 * Social Media Export Presets & Framing Engine for NitWaveHDR.
 * Covers Instagram, Facebook, LinkedIn, X/Twitter, YouTube, TikTok/Shorts, and Pinterest
 * across Post, Story/Reel, Display Picture (Profile), and Cover/Banner sizes.
 */

export const SOCIAL_PLATFORMS = [
  { id: 'original', name: 'Original' },
  { id: 'instagram', name: 'Instagram' },
  { id: 'facebook', name: 'Facebook' },
  { id: 'linkedin', name: 'LinkedIn' },
  { id: 'x', name: 'X / Twitter' },
  { id: 'youtube', name: 'YouTube' },
  { id: 'tiktok', name: 'TikTok' },
  { id: 'pinterest', name: 'Pinterest' },
];

export const SOCIAL_PRESETS = [
  {
    id: 'original',
    platform: 'original',
    label: 'Original Dimensions',
    shortLabel: 'Original',
    ratio: 'Source',
    width: null,
    height: null,
    kind: 'original',
    tip: 'Exports your full image without cropping or resizing.',
    recommendedFormat: 'ultrahdr',
  },

  // Instagram
  {
    id: 'ig-portrait',
    platform: 'instagram',
    label: 'Feed Post (Portrait)',
    shortLabel: '4:5 Post',
    ratio: '4:5',
    width: 1080,
    height: 1350,
    kind: 'post',
    tip: 'Best feed visibility on Instagram. Ultra HDR JPEG preserves bright highlights on iOS & Android.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'ig-square',
    platform: 'instagram',
    label: 'Feed Post (Square)',
    shortLabel: '1:1 Post',
    ratio: '1:1',
    width: 1080,
    height: 1080,
    kind: 'post',
    tip: 'Classic square post. Ultra HDR JPEG is recommended for Instagram HDR playback.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'ig-landscape',
    platform: 'instagram',
    label: 'Feed Post (Landscape)',
    shortLabel: '1.91:1',
    ratio: '1.91:1',
    width: 1080,
    height: 566,
    kind: 'post',
    tip: 'Wide landscape feed post. Try Fit + Blur BG for panoramic photos.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'ig-story',
    platform: 'instagram',
    label: 'Story / Reel Cover',
    shortLabel: '9:16 Story',
    ratio: '9:16',
    width: 1080,
    height: 1920,
    kind: 'story',
    tip: 'Keep text and faces inside the dashed safe zone clear of top/bottom UI overlays.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'ig-avatar',
    platform: 'instagram',
    label: 'Display Picture (Profile)',
    shortLabel: 'Avatar',
    ratio: '1:1',
    width: 1080,
    height: 1080,
    kind: 'avatar',
    tip: 'Cropped to a circle in-app. Keep your subject centered inside the dashed ring.',
    recommendedFormat: 'ultrahdr',
  },

  // Facebook
  {
    id: 'fb-portrait',
    platform: 'facebook',
    label: 'Feed Post (Portrait)',
    shortLabel: '4:5 Post',
    ratio: '4:5',
    width: 1080,
    height: 1350,
    kind: 'post',
    tip: 'Optimal vertical feed photo size for mobile & desktop Facebook.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'fb-landscape',
    platform: 'facebook',
    label: 'Feed / Link Share',
    shortLabel: '1.91:1',
    ratio: '1.91:1',
    width: 1200,
    height: 630,
    kind: 'post',
    tip: 'Standard landscape Facebook feed & Open Graph link preview size.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'fb-story',
    platform: 'facebook',
    label: 'Story',
    shortLabel: '9:16 Story',
    ratio: '9:16',
    width: 1080,
    height: 1920,
    kind: 'story',
    tip: 'Full-screen vertical Facebook Story. Keep key details inside the safe zone.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'fb-avatar',
    platform: 'facebook',
    label: 'Profile Picture',
    shortLabel: 'Avatar',
    ratio: '1:1',
    width: 1080,
    height: 1080,
    kind: 'avatar',
    tip: 'Displayed as a circle on timelines and comments.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'fb-cover',
    platform: 'facebook',
    label: 'Cover Photo',
    shortLabel: 'Cover',
    ratio: '2.63:1',
    width: 1640,
    height: 624,
    kind: 'banner',
    tip: 'Wide cover banner for pages and profiles; center important elements vertically.',
    recommendedFormat: 'ultrahdr',
  },

  // LinkedIn
  {
    id: 'li-square',
    platform: 'linkedin',
    label: 'Feed Post (Square)',
    shortLabel: '1:1 Post',
    ratio: '1:1',
    width: 1080,
    height: 1080,
    kind: 'post',
    tip: 'Clean square feed image ideal for LinkedIn carousels and announcements.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'li-portrait',
    platform: 'linkedin',
    label: 'Feed Post (Portrait)',
    shortLabel: '4:5 Post',
    ratio: '4:5',
    width: 1080,
    height: 1350,
    kind: 'post',
    tip: 'Tall mobile-friendly LinkedIn feed image.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'li-landscape',
    platform: 'linkedin',
    label: 'Feed / Article Image',
    shortLabel: '1.91:1',
    ratio: '1.91:1',
    width: 1200,
    height: 627,
    kind: 'post',
    tip: 'Standard LinkedIn landscape share and article hero dimension.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'li-avatar',
    platform: 'linkedin',
    label: 'Profile Picture',
    shortLabel: 'Avatar',
    ratio: '1:1',
    width: 800,
    height: 800,
    kind: 'avatar',
    tip: 'High-DPI LinkedIn headshot framing. Shown inside a circular mask.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'li-banner',
    platform: 'linkedin',
    label: 'Profile Banner',
    shortLabel: 'Banner',
    ratio: '4:1',
    width: 1584,
    height: 396,
    kind: 'banner',
    tip: 'Keep logos and text away from the bottom-left where your avatar overlaps.',
    recommendedFormat: 'ultrahdr',
  },

  // X / Twitter
  {
    id: 'x-post',
    platform: 'x',
    label: 'Post Image',
    shortLabel: '16:9 Post',
    ratio: '16:9',
    width: 1600,
    height: 900,
    kind: 'post',
    tip: 'Crisp uncropped timeline preview on X desktop & mobile.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'x-avatar',
    platform: 'x',
    label: 'Display Picture',
    shortLabel: 'Avatar',
    ratio: '1:1',
    width: 800,
    height: 800,
    kind: 'avatar',
    tip: 'Circular profile avatar on X.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'x-header',
    platform: 'x',
    label: 'Header Banner',
    shortLabel: '3:1 Banner',
    ratio: '3:1',
    width: 1500,
    height: 500,
    kind: 'banner',
    tip: 'Profile header banner; lower-left overlaps your avatar slightly.',
    recommendedFormat: 'ultrahdr',
  },

  // YouTube
  {
    id: 'yt-thumb',
    platform: 'youtube',
    label: 'Video Thumbnail',
    shortLabel: '16:9 Thumb',
    ratio: '16:9',
    width: 1280,
    height: 720,
    kind: 'post',
    tip: 'Keep key subjects clear of the bottom-right video duration badge.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'yt-banner',
    platform: 'youtube',
    label: 'Channel Banner',
    shortLabel: 'Banner',
    ratio: '16:9',
    width: 2560,
    height: 1440,
    kind: 'banner',
    tip: 'Full TV-ready banner size; center important elements across the middle band.',
    recommendedFormat: 'png16',
  },

  // TikTok
  {
    id: 'tt-story',
    platform: 'tiktok',
    label: 'Photo Post / Cover',
    shortLabel: '9:16',
    ratio: '9:16',
    width: 1080,
    height: 1920,
    kind: 'story',
    tip: 'Full-screen vertical frame for TikTok photo posts and video covers.',
    recommendedFormat: 'ultrahdr',
  },
  {
    id: 'tt-avatar',
    platform: 'tiktok',
    label: 'Profile Picture',
    shortLabel: 'Avatar',
    ratio: '1:1',
    width: 800,
    height: 800,
    kind: 'avatar',
    tip: 'Displayed inside a circular mask on TikTok.',
    recommendedFormat: 'ultrahdr',
  },

  // Pinterest
  {
    id: 'pin-standard',
    platform: 'pinterest',
    label: 'Standard Pin',
    shortLabel: '2:3 Pin',
    ratio: '2:3',
    width: 1000,
    height: 1500,
    kind: 'post',
    tip: 'Ideal 2:3 vertical Pin ratio for crisp feed presentation.',
    recommendedFormat: 'ultrahdr',
  },
];

export function getPresetById(id) {
  return SOCIAL_PRESETS.find((p) => p.id === id) || SOCIAL_PRESETS[0];
}

export function getPresetsForPlatform(platformId) {
  return SOCIAL_PRESETS.filter((p) => p.platform === platformId);
}

/**
 * Compose `srcCanvas` into an output canvas sized for `targetW × targetH`
 * using the selected fit mode (`cover`, `blur`, or `solid`), zoom, and focal pan.
 *
 * @param {HTMLCanvasElement} srcCanvas source image canvas
 * @param {number} targetW output width
 * @param {number} targetH output height
 * @param {object} opts { fit: 'cover'|'blur'|'solid', zoom: 1..3, panX: -1..1, panY: -1..1, bgColor: '#000000' }
 */
export function composeSocialCanvas(srcCanvas, targetW, targetH, opts = {}) {
  const fit = opts.fit || 'cover';
  const zoom = Math.max(1, Math.min(3, opts.zoom ?? 1));
  const panX = Math.max(-1, Math.min(1, opts.panX ?? 0));
  const panY = Math.max(-1, Math.min(1, opts.panY ?? 0));
  const bgColor = opts.bgColor || '#090a0d';

  const out = document.createElement('canvas');
  out.width = targetW;
  out.height = targetH;
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const sw = srcCanvas.width;
  const sh = srcCanvas.height;

  if (fit === 'blur') {
    // Blurred atmospheric background filling the entire frame
    const coverScale = Math.max(targetW / sw, targetH / sh) * 1.12;
    const bw = sw * coverScale;
    const bh = sh * coverScale;
    const blurPx = Math.max(18, Math.round(Math.min(targetW, targetH) * 0.045));
    ctx.save();
    ctx.fillStyle = '#090a0d';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.filter = `blur(${blurPx}px) brightness(0.62) saturate(1.15)`;
    ctx.drawImage(srcCanvas, (targetW - bw) / 2, (targetH - bh) / 2, bw, bh);
    ctx.restore();
  } else if (fit === 'solid') {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, targetW, targetH);
  } else {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, targetW, targetH);
  }

  // Draw foreground subject
  const baseScale =
    fit === 'cover'
      ? Math.max(targetW / sw, targetH / sh)
      : Math.min(targetW / sw, targetH / sh);
  const drawScale = baseScale * zoom;
  const dw = sw * drawScale;
  const dh = sh * drawScale;

  // Compute maximum slack so panning stays cleanly bounded (no empty gaps in cover mode)
  const slackX = (dw - targetW) / 2;
  const slackY = (dh - targetH) / 2;
  const dx =
    fit === 'cover'
      ? (targetW - dw) / 2 + panX * Math.max(0, slackX)
      : (targetW - dw) / 2 + panX * (targetW * 0.35);
  const dy =
    fit === 'cover'
      ? (targetH - dh) / 2 + panY * Math.max(0, slackY)
      : (targetH - dh) / 2 + panY * (targetH * 0.35);

  ctx.drawImage(srcCanvas, dx, dy, dw, dh);
  return out;
}
