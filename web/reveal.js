'use strict';

(function () {
  const NOTES_PREFIX = 'Notes / Allergies / Dislikes: ';
  const SNOW_STORAGE_KEY = 'secretSantaSnowEnabled';
  const apiBaseUrl = String(window.SECRET_SANTA_CONFIG?.apiBaseUrl || '').replace(/\/+$/, '');
  const params = new URLSearchParams(window.location.search);
  const token = (params.get('token') || '').trim();

  const els = {
    heroBanner: document.getElementById('hero-banner'),
    snowfallLayer: document.getElementById('snowfall-layer'),
    snowToggleBtn: document.getElementById('snow-toggle-btn'),
    confettiLayer: document.getElementById('confetti-layer'),
    participantBannerGreeting: document.getElementById('participant-banner-greeting'),
    errorBanner: document.getElementById('error-banner'),
    statusBanner: document.getElementById('status-banner'),
    loadingCard: document.getElementById('loading-card'),
    preRevealView: document.getElementById('pre-reveal-view'),
    groupName: document.getElementById('group-name'),
    groupBudget: document.getElementById('group-budget'),
    revealMatchBtn: document.getElementById('reveal-match-btn'),
    revealedView: document.getElementById('revealed-view'),
    recipientName: document.getElementById('recipient-name'),
    revealedGroupName: document.getElementById('revealed-group-name'),
    revealedBudget: document.getElementById('revealed-budget'),
    recipientWishlistContainer: document.getElementById('recipient-wishlist-container'),
    wishlistSection: document.getElementById('wishlist-section'),
    wishlistSuggestions: document.getElementById('wishlist-suggestions'),
    wishlistForm: document.getElementById('wishlist-form'),
    wishItem1: document.getElementById('wish-item-1'),
    wishItem2: document.getElementById('wish-item-2'),
    wishItem3: document.getElementById('wish-item-3'),
    wishNotes: document.getElementById('wish-notes'),
    saveWishlistBtn: document.getElementById('save-wishlist-btn')
  };

  let assignmentData = null;
  let revealing = false;
  let saveFeedbackTimer = null;

  function prefersReducedMotion() {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function createSvgIcon(pathD, className = 'icon icon-sm') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', className);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', pathD);
    svg.appendChild(path);
    return svg;
  }

  function initHeaderSnowfall() {
    if (!els.heroBanner || !els.snowfallLayer || !els.snowToggleBtn) return;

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
    els.snowfallLayer.appendChild(frag);

    let snowOn = true;
    try {
      snowOn = window.localStorage.getItem(SNOW_STORAGE_KEY) !== 'false';
    } catch {
      snowOn = true;
    }

    const applySnowState = (enabled) => {
      els.heroBanner.dataset.snow = enabled ? 'on' : 'off';
      els.snowToggleBtn.setAttribute('aria-pressed', String(enabled));
      els.snowToggleBtn.title = enabled ? 'Turn snowfall off' : 'Turn snowfall on';
    };

    applySnowState(snowOn);
    els.snowToggleBtn.addEventListener('click', () => {
      snowOn = !snowOn;
      applySnowState(snowOn);
      try {
        window.localStorage.setItem(SNOW_STORAGE_KEY, String(snowOn));
      } catch {
        // Ignore storage restrictions.
      }
    });
  }

  function showError(message) {
    els.statusBanner.classList.add('hidden');
    els.errorBanner.textContent = message;
    els.errorBanner.classList.remove('hidden', 'is-shaking');
    void els.errorBanner.offsetWidth;
    els.errorBanner.classList.add('is-shaking');
  }

  function showStatus(message) {
    els.errorBanner.classList.add('hidden');
    els.statusBanner.textContent = message;
    els.statusBanner.classList.remove('hidden');
  }

  function formatBudget(value) {
    if (value === null || value === undefined) return 'Open';
    const num = Number(value);
    if (!Number.isFinite(num)) return 'Open';
    return `$${num.toFixed(2).replace(/\.00$/, '')}`;
  }

  function parseRecipientWishlist(wishlist) {
    if (!wishlist) return { items: [], notes: '' };
    const entries = Array.isArray(wishlist) ? wishlist : [String(wishlist)];
    const items = [];
    const notesList = [];

    for (const entry of entries) {
      if (typeof entry !== 'string') continue;
      const trimmed = entry.trim();
      if (!trimmed) continue;

      if (trimmed.startsWith(NOTES_PREFIX)) {
        notesList.push(trimmed.slice(NOTES_PREFIX.length).trim());
      } else {
        items.push(trimmed);
      }
    }

    return { items, notes: notesList.join(' ') };
  }

  function getBudgetGiftIdeas(budget) {
    const num = Number(budget);
    if (Number.isFinite(num) && num <= 20) {
      return [
        'Artisan hot chocolate or specialty coffee bag',
        'Cozy patterned crew socks',
        'Pocket notebook & smooth gel pen'
      ];
    }
    if (Number.isFinite(num) && num > 50) {
      return [
        'Insulated travel tumbler or pour-over coffee set',
        'Soft merino scarf or knit throw blanket',
        'Gourmet tasting box or party board game'
      ];
    }
    return [
      'Ceramic mug with specialty coffee or tea',
      'Scented soy candle in a glass jar',
      'Bestselling paperback & gourmet snacks'
    ];
  }

  function renderWishlist(wishlist, budget) {
    els.recipientWishlistContainer.innerHTML = '';
    const { items, notes } = parseRecipientWishlist(wishlist);

    if (items.length === 0 && !notes) {
      const box = document.createElement('div');
      box.className = 'budget-ideas-box';

      const heading = document.createElement('div');
      heading.className = 'budget-ideas-title';
      heading.textContent = 'No wishlist yet — ideas within your budget';
      box.appendChild(heading);

      const ul = document.createElement('ul');
      ul.className = 'recipient-wish-list';
      getBudgetGiftIdeas(budget).forEach((idea, index) => {
        const li = document.createElement('li');
        li.className = 'recipient-wish-item budget-idea-item stagger-item';
        li.style.setProperty('--stagger-index', String(index));

        const badge = document.createElement('span');
        badge.className = 'wish-index-tile';
        badge.textContent = String(index + 1);

        const text = document.createElement('span');
        text.textContent = idea;

        li.appendChild(badge);
        li.appendChild(text);
        ul.appendChild(li);
      });
      box.appendChild(ul);
      els.recipientWishlistContainer.appendChild(box);
      return;
    }

    if (items.length > 0) {
      const ul = document.createElement('ul');
      ul.className = 'recipient-wish-list';
      items.forEach((item, index) => {
        const li = document.createElement('li');
        li.className = 'recipient-wish-item stagger-item';
        li.style.setProperty('--stagger-index', String(Math.min(index, 10)));

        const badge = document.createElement('span');
        badge.className = 'wish-index-tile';
        badge.textContent = String(index + 1);

        const text = document.createElement('span');
        text.textContent = item;

        li.appendChild(badge);
        li.appendChild(text);
        ul.appendChild(li);
      });
      els.recipientWishlistContainer.appendChild(ul);
    }

    if (notes) {
      const box = document.createElement('div');
      box.className = 'notes-callout';
      const label = document.createElement('strong');
      label.textContent = 'Notes / Allergies / Dislikes';
      const text = document.createElement('span');
      text.textContent = notes;
      box.appendChild(label);
      box.appendChild(text);
      els.recipientWishlistContainer.appendChild(box);
    }
  }

  async function apiRequest(path, options = {}) {
    if (!apiBaseUrl) {
      throw new Error('API base URL is not configured in web/config.js.');
    }

    const response = await fetch(`${apiBaseUrl}${path}`, {
      method: options.method || 'GET',
      headers: {
        'content-type': 'application/json',
        ...(options.headers || {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    });

    let data = {};
    try {
      data = await response.json();
    } catch {
      data = {};
    }

    if (!response.ok) {
      throw new Error(data.error || `Request failed (${response.status}).`);
    }
    return data;
  }

  function launchConfettiBurst() {
    if (!els.confettiLayer || prefersReducedMotion()) return;

    const palette = ['#C9524E', '#2B2B2B', '#D9A441'];
    els.confettiLayer.innerHTML = '';
    els.confettiLayer.classList.remove('hidden');

    const frag = document.createDocumentFragment();
    const count = 28;
    for (let i = 0; i < count; i += 1) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const distance = 75 + Math.random() * 145;
      const tx = Math.cos(angle) * distance;
      const ty = Math.sin(angle) * distance * 0.72 + 40;
      const rot = (Math.random() > 0.5 ? 1 : -1) * (180 + Math.round(Math.random() * 240));
      const isDot = i % 4 === 0;

      piece.style.setProperty('--c', palette[i % palette.length]);
      piece.style.setProperty('--tx', `${tx.toFixed(1)}px`);
      piece.style.setProperty('--ty', `${ty.toFixed(1)}px`);
      piece.style.setProperty('--rot', `${rot}deg`);
      piece.style.setProperty('--delay', `${(i % 6) * 24}ms`);
      piece.style.setProperty('--w', isDot ? '8px' : '7px');
      piece.style.setProperty('--h', isDot ? '8px' : '12px');
      piece.style.setProperty('--r', isDot ? '50%' : '2px');
      frag.appendChild(piece);
    }

    els.confettiLayer.appendChild(frag);
    setTimeout(() => {
      els.confettiLayer.classList.add('hidden');
      els.confettiLayer.innerHTML = '';
    }, 1550);
  }

  function revealMatch() {
    if (!assignmentData || revealing) return;
    revealing = true;

    if (prefersReducedMotion()) {
      els.preRevealView.classList.add('hidden');
      els.revealedView.classList.remove('hidden');
      revealing = false;
      return;
    }

    els.revealMatchBtn.disabled = true;
    els.revealMatchBtn.textContent = 'Unwrapping...';
    els.preRevealView.classList.add('is-revealing');

    setTimeout(() => {
      els.preRevealView.classList.add('hidden');
      els.preRevealView.classList.remove('is-revealing');
      els.revealedView.classList.remove('hidden');
      launchConfettiBurst();
      revealing = false;
    }, 240);
  }

  async function loadAssignment() {
    if (!token) {
      els.loadingCard.classList.add('hidden');
      els.participantBannerGreeting.textContent = 'Missing invite token';
      showError('Missing private token in URL. Open the exact link sent by your organizer.');
      return;
    }

    try {
      assignmentData = await apiRequest(`/assignments/${encodeURIComponent(token)}`);
      els.loadingCard.classList.add('hidden');
      els.preRevealView.classList.remove('hidden');
      els.wishlistSection.classList.remove('hidden');

      const groupLabel = assignmentData.groupName || assignmentData.groupId;
      const budgetLabel = formatBudget(assignmentData.budget);

      els.participantBannerGreeting.textContent = `Hi ${assignmentData.participant}, your match is ready`;
      els.groupName.textContent = groupLabel;
      els.groupBudget.textContent = budgetLabel;

      els.recipientName.textContent = assignmentData.recipient;
      els.revealedGroupName.textContent = groupLabel;
      els.revealedBudget.textContent = budgetLabel;
      renderWishlist(assignmentData.recipientWishlist, assignmentData.budget);
    } catch (err) {
      els.loadingCard.classList.add('hidden');
      els.participantBannerGreeting.textContent = 'Link unavailable';
      showError(err.message || 'Could not load your Secret Santa match.');
    }
  }

  function syncSuggestionChips() {
    if (!els.wishlistSuggestions) return;
    const currentValues = new Set(
      [els.wishItem1.value, els.wishItem2.value, els.wishItem3.value]
        .map((v) => v.trim().toLowerCase())
        .filter(Boolean)
    );
    for (const chip of els.wishlistSuggestions.querySelectorAll('.suggestion-chip')) {
      const idea = String(chip.dataset.idea || '').trim().toLowerCase();
      chip.classList.toggle('is-selected', currentValues.has(idea));
    }
  }

  function initWishlistSuggestions() {
    if (!els.wishlistSuggestions) return;
    const inputs = [els.wishItem1, els.wishItem2, els.wishItem3];

    for (const input of inputs) {
      input.addEventListener('input', syncSuggestionChips);
    }

    els.wishlistSuggestions.addEventListener('click', (event) => {
      const chip = event.target.closest('.suggestion-chip');
      if (!chip) return;
      const idea = String(chip.dataset.idea || '').trim();
      if (!idea) return;

      const existingInput = inputs.find((inp) => inp.value.trim().toLowerCase() === idea.toLowerCase());
      if (existingInput) {
        existingInput.focus();
        return;
      }

      const emptyInput = inputs.find((inp) => inp.value.trim() === '');
      if (!emptyInput) {
        els.wishItem3.focus();
        return;
      }

      emptyInput.value = idea;
      emptyInput.classList.remove('input-flash');
      void emptyInput.offsetWidth;
      emptyInput.classList.add('input-flash');
      emptyInput.focus();
      syncSuggestionChips();
    });
  }

  els.revealMatchBtn.addEventListener('click', revealMatch);

  els.wishlistForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!assignmentData) return;

    const itemValues = [
      els.wishItem1.value.trim(),
      els.wishItem2.value.trim(),
      els.wishItem3.value.trim()
    ].filter((s) => s.length > 0);
    const notesValue = els.wishNotes.value.trim();

    if (itemValues.length === 0 && !notesValue) {
      showError('Enter at least one wishlist item or note before saving.');
      return;
    }

    const entries = [...itemValues];
    if (notesValue) {
      entries.push(`${NOTES_PREFIX}${notesValue}`);
    }

    if (saveFeedbackTimer) {
      clearTimeout(saveFeedbackTimer);
      saveFeedbackTimer = null;
    }
    els.saveWishlistBtn.classList.remove('is-saved');
    els.saveWishlistBtn.disabled = true;
    els.saveWishlistBtn.textContent = 'Saving...';

    let savedOk = false;
    try {
      await apiRequest(`/groups/${encodeURIComponent(assignmentData.groupId)}/wishlist`, {
        method: 'POST',
        body: {
          token,
          wishlist: entries
        }
      });
      savedOk = true;
      showStatus('Wishlist saved! Your Secret Santa can now see your gift ideas.');
    } catch (err) {
      showError(err.message || 'Failed to save wishlist.');
    } finally {
      els.saveWishlistBtn.disabled = false;
      if (savedOk) {
        els.saveWishlistBtn.classList.add('is-saved');
        els.saveWishlistBtn.innerHTML = '';
        els.saveWishlistBtn.appendChild(createSvgIcon('M5 13l4 4L19 7', 'icon icon-sm icon-check-pop'));
        const savedLabel = document.createElement('span');
        savedLabel.textContent = 'Saved';
        els.saveWishlistBtn.appendChild(savedLabel);
        saveFeedbackTimer = setTimeout(() => {
          els.saveWishlistBtn.classList.remove('is-saved');
          els.saveWishlistBtn.textContent = 'Save Wishlist';
        }, 2200);
      } else {
        els.saveWishlistBtn.textContent = 'Save Wishlist';
      }
    }
  });

  initHeaderSnowfall();
  initWishlistSuggestions();
  loadAssignment();
})();
