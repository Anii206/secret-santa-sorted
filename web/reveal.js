'use strict';

(function () {
  const apiBaseUrl = String(window.SECRET_SANTA_CONFIG?.apiBaseUrl || '').replace(/\/+$/, '');
  const params = new URLSearchParams(window.location.search);
  const token = (params.get('token') || '').trim();

  const els = {
    errorBanner: document.getElementById('error-banner'),
    statusBanner: document.getElementById('status-banner'),
    loadingCard: document.getElementById('loading-card'),
    revealSection: document.getElementById('reveal-section'),
    wishlistSection: document.getElementById('wishlist-section'),
    greetingHeading: document.getElementById('greeting-heading'),
    groupName: document.getElementById('group-name'),
    groupBudget: document.getElementById('group-budget'),
    giftBoxBtn: document.getElementById('gift-box-btn'),
    giftPrompt: document.getElementById('gift-prompt'),
    revealCard: document.getElementById('reveal-card'),
    recipientName: document.getElementById('recipient-name'),
    recipientWishlistContainer: document.getElementById('recipient-wishlist-container'),
    wishlistForm: document.getElementById('wishlist-form'),
    wishlistInput: document.getElementById('wishlist-input'),
    saveWishlistBtn: document.getElementById('save-wishlist-btn')
  };

  let assignmentData = null;
  let revealed = false;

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

  function renderWishlist(wishlist) {
    els.recipientWishlistContainer.innerHTML = '';

    if (!wishlist || (Array.isArray(wishlist) && wishlist.length === 0)) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.style.margin = '0';
      p.textContent = 'No wishlist submitted yet — check back soon!';
      els.recipientWishlistContainer.appendChild(p);
      return;
    }

    if (Array.isArray(wishlist)) {
      const ul = document.createElement('ul');
      ul.className = 'wishlist-items';
      for (const item of wishlist) {
        const li = document.createElement('li');
        li.textContent = item;
        ul.appendChild(li);
      }
      els.recipientWishlistContainer.appendChild(ul);
      return;
    }

    const p = document.createElement('p');
    p.style.margin = '0';
    p.textContent = String(wishlist);
    els.recipientWishlistContainer.appendChild(p);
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

  async function loadAssignment() {
    if (!token) {
      els.loadingCard.classList.add('hidden');
      showError('Missing private token in URL. Open the exact reveal link shared by your organizer.');
      return;
    }

    try {
      assignmentData = await apiRequest(`/assignments/${encodeURIComponent(token)}`);
      els.loadingCard.classList.add('hidden');
      els.revealSection.classList.remove('hidden');
      els.wishlistSection.classList.remove('hidden');

      els.greetingHeading.textContent = `Hi, ${assignmentData.participant}!`;
      els.groupName.textContent = assignmentData.groupName || assignmentData.groupId;
      els.groupBudget.textContent =
        assignmentData.budget !== null && assignmentData.budget !== undefined
          ? `$${Number(assignmentData.budget).toFixed(2).replace(/\.00$/, '')}`
          : 'Any';

      els.recipientName.textContent = assignmentData.recipient;
      renderWishlist(assignmentData.recipientWishlist);
    } catch (err) {
      els.loadingCard.classList.add('hidden');
      showError(err.message || 'Could not load your Secret Santa assignment.');
    }
  }

  els.giftBoxBtn.addEventListener('click', () => {
    if (revealed || !assignmentData) return;
    revealed = true;

    els.giftBoxBtn.classList.add('is-opening');
    els.giftPrompt.textContent = 'Unwrapping...';

    setTimeout(() => {
      els.giftBoxBtn.classList.remove('is-opening');
      els.giftBoxBtn.classList.add('is-opened');
      els.giftBoxBtn.setAttribute('aria-expanded', 'true');
      els.giftPrompt.classList.add('hidden');
      els.revealCard.classList.remove('hidden');
    }, 420);
  });

  els.wishlistForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!assignmentData) return;

    const raw = els.wishlistInput.value;
    const items = raw
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    if (items.length === 0) {
      showError('Please enter at least one wishlist item.');
      return;
    }

    const wishlistPayload = items.length === 1 ? items[0] : items;
    els.saveWishlistBtn.disabled = true;
    els.saveWishlistBtn.textContent = 'Saving...';

    try {
      await apiRequest(`/groups/${encodeURIComponent(assignmentData.groupId)}/wishlist`, {
        method: 'POST',
        body: {
          token,
          wishlist: wishlistPayload
        }
      });
      showStatus('Your wishlist was saved! Your Secret Santa can now see it.');
    } catch (err) {
      showError(err.message || 'Failed to save your wishlist.');
    } finally {
      els.saveWishlistBtn.disabled = false;
      els.saveWishlistBtn.textContent = 'Save Wishlist';
    }
  });

  loadAssignment();
})();
