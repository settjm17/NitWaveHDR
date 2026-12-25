/**
 * Google AdSense & Privacy Consent Manager for NitWaveHDR.
 *
 * Setup:
 * - Publisher ID is pre-configured below (`ca-pub-1346268479053559`).
 * - Once your site is approved in AdSense, Auto Ads work automatically using the
 *   script tag in index.html.
 * - To enable manual display ad units inside the dedicated slots, create ad units
 *   in AdSense (Ads -> By ad unit -> Display ads) and paste each numeric slot ID below.
 */

export const ADS_CONFIG = {
  publisherId: 'ca-pub-1346268479053559',
  slots: {
    leaderboard: '', // Paste numeric data-ad-slot ID for the below-the-fold responsive banner
    sidebar: '',     // Paste numeric data-ad-slot ID for the sidebar bottom 300x250 card
    exportModal: '', // Paste numeric data-ad-slot ID for the export modal banner
  },
  // Show subtle preview boxes on localhost/127.0.0.1 while slot IDs are empty
  showLocalPlaceholders: true,
};

const CONSENT_KEY = 'nitwavehdr_ad_consent_v1'; // 'granted' | 'denied'

const isLocalHost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === '');

export function getSavedConsent() {
  try {
    return localStorage.getItem(CONSENT_KEY);
  } catch {
    return null;
  }
}

export function applyConsent(choice) {
  try {
    localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    // Ignore storage errors in restricted contexts
  }

  const personalized = choice === 'granted';

  // Google Consent Mode v2 update
  if (typeof window.gtag === 'function') {
    const state = personalized ? 'granted' : 'denied';
    window.gtag('consent', 'update', {
      ad_storage: state,
      ad_user_data: state,
      ad_personalization: state,
      analytics_storage: state,
    });
  }

  // AdSense non-personalized ads toggle when user declines personalized cookies
  window.adsbygoogle = window.adsbygoogle || [];
  window.adsbygoogle.requestNonPersonalizedAds = personalized ? 0 : 1;
}

function renderSlot(container, slotKey, meta) {
  if (!container) return;
  const slotId = (ADS_CONFIG.slots[slotKey] || '').trim();

  if (slotId && !isLocalHost) {
    container.hidden = false;
    container.classList.remove('ad-slot-preview');
    const body = container.querySelector('.ad-slot-body');
    if (!body || body.dataset.mounted === '1') return;
    body.dataset.mounted = '1';

    const ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.style.display = 'block';
    ins.setAttribute('data-ad-client', ADS_CONFIG.publisherId);
    ins.setAttribute('data-ad-slot', slotId);
    ins.setAttribute('data-ad-format', meta.format || 'auto');
    ins.setAttribute('data-full-width-responsive', meta.responsive ? 'true' : 'false');
    body.innerHTML = '';
    body.appendChild(ins);

    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // AdSense script blocked by extension or offline — keep layout clean
      container.hidden = true;
    }
    return;
  }

  if (isLocalHost && ADS_CONFIG.showLocalPlaceholders) {
    container.hidden = false;
    container.classList.add('ad-slot-preview');
    const body = container.querySelector('.ad-slot-body');
    if (body) {
      body.innerHTML =
        `<div class="ad-preview-copy">` +
        `<strong>AdSense Slot: ${meta.label}</strong>` +
        `<span>${slotId ? `Slot #${slotId} ready` : `Add slot ID in js/ads.js (Auto Ads use ${ADS_CONFIG.publisherId})`}</span>` +
        `</div>`;
    }
    return;
  }

  // Hide empty manual slots on live domains so visitors never see blank boxes
  container.hidden = true;
}

export function initAdSlots() {
  renderSlot(document.querySelector('[data-ad-slot="leaderboard"]'), 'leaderboard', {
    label: 'Leaderboard (Responsive)',
    format: 'horizontal',
    responsive: true,
  });
  renderSlot(document.querySelector('[data-ad-slot="sidebar"]'), 'sidebar', {
    label: 'Sidebar (300×250)',
    format: 'rectangle',
    responsive: false,
  });
  renderSlot(document.querySelector('[data-ad-slot="exportModal"]'), 'exportModal', {
    label: 'Export Modal Banner',
    format: 'horizontal',
    responsive: true,
  });
}

export function initConsentBanner() {
  const banner = document.getElementById('consentBanner');
  if (!banner) return;

  const saved = getSavedConsent();
  if (saved) {
    applyConsent(saved);
    banner.hidden = true;
  } else {
    banner.hidden = false;
  }

  const btnAccept = document.getElementById('btnConsentAccept');
  const btnDecline = document.getElementById('btnConsentDecline');
  const btnOpenPrefs = document.getElementById('btnCookiePrefs');

  if (btnAccept) {
    btnAccept.addEventListener('click', () => {
      applyConsent('granted');
      banner.hidden = true;
    });
  }
  if (btnDecline) {
    btnDecline.addEventListener('click', () => {
      applyConsent('denied');
      banner.hidden = true;
    });
  }
  if (btnOpenPrefs) {
    btnOpenPrefs.addEventListener('click', (e) => {
      e.preventDefault();
      banner.hidden = false;
    });
  }
}
