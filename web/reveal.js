'use strict';

(function () {
  const NOTES_PREFIX = 'Notes / Allergies / Dislikes: ';
  const apiBaseUrl = String(window.SECRET_SANTA_CONFIG?.apiBaseUrl || '').replace(/\/+$/, '');
  const params = new URLSearchParams(window.location.search);
  const token = (params.get('token') || '').trim();

  const els = {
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
    wishlistForm: document.getElementById('wishlist-form'),
    wishItem1: document.getElementById('wish-item-1'),
    wishItem2: document.getElementById('wish-item-2'),
    wishItem3: document.getElementById('wish-item-3'),
    wishNotes: document.getElementById('wish-notes'),
    saveWishlistBtn: document.getElementById('save-wishlist-btn')
  };

  let assignmentData = null;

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

  function renderWishlist(wishlist) {
    els.recipientWishlistContainer.innerHTML = '';
    const { items, notes } = parseRecipientWishlist(wishlist);

    if (items.length === 0 && !notes) {
      const p = document.createElement('p');
      p.className = 'empty-note';
      p.textContent = 'No wishlist items added yet — check back soon!';
      els.recipientWishlistContainer.appendChild(p);
      return;
    }

    if (items.length > 0) {
      const ul = document.createElement('ul');
      ul.className = 'recipient-wish-list';
      items.forEach((item, index) => {
        const li = document.createElement('li');
        li.className = 'recipient-wish-item';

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

  function revealMatch() {
    if (!assignmentData) return;
    els.preRevealView.classList.add('hidden');
    els.revealedView.classList.remove('hidden');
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
      renderWishlist(assignmentData.recipientWishlist);
    } catch (err) {
      els.loadingCard.classList.add('hidden');
      els.participantBannerGreeting.textContent = 'Link unavailable';
      showError(err.message || 'Could not load your Secret Santa match.');
    }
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

    els.saveWishlistBtn.disabled = true;
    els.saveWishlistBtn.textContent = 'Saving...';

    try {
      await apiRequest(`/groups/${encodeURIComponent(assignmentData.groupId)}/wishlist`, {
        method: 'POST',
        body: {
          token,
          wishlist: entries
        }
      });
      showStatus('Wishlist saved! Your Secret Santa can now see your gift ideas.');
    } catch (err) {
      showError(err.message || 'Failed to save wishlist.');
    } finally {
      els.saveWishlistBtn.disabled = false;
      els.saveWishlistBtn.textContent = 'Save Wishlist';
    }
  });

  loadAssignment();
})();
