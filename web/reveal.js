'use strict';

(function () {
  const NOTES_PREFIX = 'Notes / Allergies / Dislikes: ';
  const apiBaseUrl = String(window.SECRET_SANTA_CONFIG?.apiBaseUrl || '').replace(/\/+$/, '');
  const params = new URLSearchParams(window.location.search);
  const token = (params.get('token') || '').trim();

  const els = {
    errorBanner: document.getElementById('error-banner'),
    statusBanner: document.getElementById('status-banner'),
    loadingCard: document.getElementById('loading-card'),
    revealSection: document.getElementById('reveal-section'),
    wishlistSection: document.getElementById('wishlist-section'),
    briefingStamp: document.getElementById('briefing-stamp'),
    caseNumber: document.getElementById('case-number'),
    greetingHeading: document.getElementById('greeting-heading'),
    groupName: document.getElementById('group-name'),
    briefingTimestamp: document.getElementById('briefing-timestamp'),
    redactionOverlay: document.getElementById('redaction-overlay'),
    recipientName: document.getElementById('recipient-name'),
    groupBudget: document.getElementById('group-budget'),
    recipientWishlistContainer: document.getElementById('recipient-wishlist-container'),
    wishlistForm: document.getElementById('wishlist-form'),
    wishItem1: document.getElementById('wish-item-1'),
    wishItem2: document.getElementById('wish-item-2'),
    wishItem3: document.getElementById('wish-item-3'),
    wishNotes: document.getElementById('wish-notes'),
    saveWishlistBtn: document.getElementById('save-wishlist-btn')
  };

  let assignmentData = null;
  let declassified = false;
  let holdTimer = null;

  function showError(message) {
    els.statusBanner.classList.add('hidden');
    els.errorBanner.textContent = message;
    els.errorBanner.classList.remove('hidden');
  }

  function showStatus(message) {
    els.errorBanner.classList.add('hidden');
    els.statusBanner.textContent = message;
    els.statusBanner.classList.remove('hidden');
  }

  function formatBudget(value) {
    if (value === null || value === undefined) return 'OPEN';
    const num = Number(value);
    if (!Number.isFinite(num)) return 'OPEN';
    return `$${num.toFixed(2).replace(/\.00$/, '')}`;
  }

  function buildCaseNumber(groupId, rawToken) {
    const g = String(groupId || 'GRP').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase() || 'GRP';
    const t = String(rawToken || 'TOK').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'TOK';
    return `CASE-${g}-${t}`;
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

  function renderWishlist(wishlist) {
    els.recipientWishlistContainer.innerHTML = '';
    const { items, notes } = parseRecipientWishlist(wishlist);

    if (items.length === 0 && !notes) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.style.margin = '0';
      p.textContent = 'No field report filed by target yet.';
      els.recipientWishlistContainer.appendChild(p);
      return;
    }

    if (items.length > 0) {
      const ul = document.createElement('ul');
      ul.className = 'wishlist-items';
      for (const item of items) {
        const li = document.createElement('li');
        li.textContent = item;
        ul.appendChild(li);
      }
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

  function declassify() {
    if (declassified || !assignmentData) return;
    declassified = true;
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    els.redactionOverlay.classList.remove('is-holding');
    els.redactionOverlay.classList.add('is-declassified');
    els.redactionOverlay.setAttribute('aria-expanded', 'true');
  }

  async function loadAssignment() {
    if (!token) {
      els.loadingCard.classList.add('hidden');
      els.briefingStamp.textContent = 'DENIED';
      els.briefingStamp.className = 'stamp stamp-crimson';
      showError('Missing private token in URL. Open the exact briefing link issued by dispatch.');
      return;
    }

    try {
      assignmentData = await apiRequest(`/assignments/${encodeURIComponent(token)}`);
      els.loadingCard.classList.add('hidden');
      els.revealSection.classList.remove('hidden');
      els.wishlistSection.classList.remove('hidden');

      els.caseNumber.textContent = buildCaseNumber(assignmentData.groupId, token);
      els.greetingHeading.textContent = assignmentData.participant;
      els.groupName.textContent = assignmentData.groupName || assignmentData.groupId;
      els.briefingTimestamp.textContent = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
      els.groupBudget.textContent = formatBudget(assignmentData.budget);

      els.recipientName.textContent = assignmentData.recipient;
      renderWishlist(assignmentData.recipientWishlist);
    } catch (err) {
      els.loadingCard.classList.add('hidden');
      els.briefingStamp.textContent = 'REVOKED';
      els.briefingStamp.className = 'stamp stamp-crimson';
      showError(err.message || 'Could not retrieve briefing slip.');
    }
  }

  els.redactionOverlay.addEventListener('pointerdown', () => {
    if (declassified || !assignmentData) return;
    els.redactionOverlay.classList.add('is-holding');
    holdTimer = setTimeout(declassify, 280);
  });

  els.redactionOverlay.addEventListener('pointerup', () => {
    els.redactionOverlay.classList.remove('is-holding');
    declassify();
  });

  els.redactionOverlay.addEventListener('pointerleave', () => {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    els.redactionOverlay.classList.remove('is-holding');
  });

  els.redactionOverlay.addEventListener('click', declassify);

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
      showError('Enter at least one wishlist item or note before submitting.');
      return;
    }

    const entries = [...itemValues];
    if (notesValue) {
      entries.push(`${NOTES_PREFIX}${notesValue}`);
    }

    els.saveWishlistBtn.disabled = true;
    els.saveWishlistBtn.textContent = 'Transmitting...';

    try {
      await apiRequest(`/groups/${encodeURIComponent(assignmentData.groupId)}/wishlist`, {
        method: 'POST',
        body: {
          token,
          wishlist: entries
        }
      });
      showStatus('Field report saved. Your assigned Santa can now view your wishlist.');
    } catch (err) {
      showError(err.message || 'Failed to submit field report.');
    } finally {
      els.saveWishlistBtn.disabled = false;
      els.saveWishlistBtn.textContent = 'Submit field report';
    }
  });

  loadAssignment();
})();
