'use strict';

(function () {
  const SNOW_STORAGE_KEY = 'secretSantaSnowEnabled';
  const heroBanner = document.getElementById('hero-banner');
  const snowfallLayer = document.getElementById('snowfall-layer');
  const snowToggleBtn = document.getElementById('snow-toggle-btn');

  if (!heroBanner || !snowfallLayer || !snowToggleBtn) return;

  const flakes = [
    { left: '8%', size: 4, alpha: 0.42, dur: 9.0, delay: -2.0, drift: 12 },
    { left: '17%', size: 3, alpha: 0.34, dur: 11.2, delay: -6.2, drift: -10 },
    { left: '26%', size: 5, alpha: 0.46, dur: 8.5, delay: -1.4, drift: 14 },
    { left: '36%', size: 3.5, alpha: 0.32, dur: 12.0, delay: -7.8, drift: -12 },
    { left: '46%', size: 4, alpha: 0.44, dur: 9.6, delay: -4.2, drift: 10 },
    { left: '56%', size: 3, alpha: 0.3, dur: 10.8, delay: -7.0, drift: -8 },
    { left: '66%', size: 4.5, alpha: 0.44, dur: 8.8, delay: -3.1, drift: 14 },
    { left: '76%', size: 3.5, alpha: 0.36, dur: 11.6, delay: -9.1, drift: -13 },
    { left: '85%', size: 4, alpha: 0.42, dur: 9.4, delay: -0.9, drift: 10 },
    { left: '93%', size: 4.5, alpha: 0.46, dur: 8.7, delay: -5.3, drift: -11 }
  ];

  const frag = document.createDocumentFragment();
  for (const f of flakes) {
    const span = document.createElement('span');
    span.className = 'snowflake';
    span.style.left = f.left;
    span.style.width = `${f.size}px`;
    span.style.height = `${f.size}px`;
    span.style.setProperty('--alpha', String(f.alpha));
    span.style.setProperty('--dur', `${f.dur}s`);
    span.style.setProperty('--delay', `${f.delay}s`);
    span.style.setProperty('--drift', `${f.drift}px`);
    frag.appendChild(span);
  }
  snowfallLayer.appendChild(frag);

  let snowOn = true;
  try {
    snowOn = window.localStorage.getItem(SNOW_STORAGE_KEY) !== 'false';
  } catch {
    snowOn = true;
  }

  const applySnowState = (enabled) => {
    heroBanner.dataset.snow = enabled ? 'on' : 'off';
    snowToggleBtn.setAttribute('aria-pressed', String(enabled));
    snowToggleBtn.title = enabled ? 'Turn snowfall off' : 'Turn snowfall on';
  };

  applySnowState(snowOn);
  snowToggleBtn.addEventListener('click', () => {
    snowOn = !snowOn;
    applySnowState(snowOn);
    try {
      window.localStorage.setItem(SNOW_STORAGE_KEY, String(snowOn));
    } catch {
      // Ignore storage restrictions.
    }
  });
})();
