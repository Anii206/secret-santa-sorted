'use strict';

(function () {
  const STORAGE_KEY = 'secretSantaOrganizerState';
  const SENT_STORAGE_PREFIX = 'secretSantaSentInvites:';
  const SNOW_STORAGE_KEY = 'secretSantaSnowEnabled';
  const apiBaseUrl = String(window.SECRET_SANTA_CONFIG?.apiBaseUrl || '').replace(/\/+$/, '');

  const SAMPLE_GROUP = {
    name: 'Holiday Studio Exchange',
    budget: 30,
    participants: ['Aarav', 'Meera', 'Kabir', 'Ananya', 'Rohan'],
    offLimits: [
      ['Aarav', 'Meera'],
      ['Kabir', 'Ananya']
    ]
  };

  const els = {
    heroBanner: document.getElementById('hero-banner'),
    snowfallLayer: document.getElementById('snowfall-layer'),
    snowToggleBtn: document.getElementById('snow-toggle-btn'),
    quickCardMeta: document.getElementById('quick-card-meta'),
    loadSampleBtn: document.getElementById('load-sample-btn'),
    quickAddRuleBtn: document.getElementById('quick-add-rule-btn'),
    quickRunDrawBtn: document.getElementById('quick-run-draw-btn'),
    errorBanner: document.getElementById('error-banner'),
    statusBanner: document.getElementById('status-banner'),
    groupHelperBtn: document.getElementById('group-helper-btn'),
    createSection: document.getElementById('create-section'),
    createForm: document.getElementById('create-group-form'),
    groupNameInput: document.getElementById('group-name'),
    groupBudgetInput: document.getElementById('group-budget'),
    createBtn: document.getElementById('create-group-btn'),
    groupSummaryCard: document.getElementById('group-summary-card'),
    activeTitle: document.getElementById('active-group-title'),
    activeBudget: document.getElementById('active-group-budget'),
    activeStatus: document.getElementById('active-group-status'),
    activeCount: document.getElementById('active-group-count'),
    resetBtn: document.getElementById('reset-group-btn'),
    groupSection: document.getElementById('group-section'),
    setupPanel: document.getElementById('setup-panel'),
    focusParticipantBtn: document.getElementById('focus-participant-btn'),
    addParticipantForm: document.getElementById('add-participant-form'),
    participantInput: document.getElementById('participant-input'),
    addParticipantBtn: document.getElementById('add-participant-btn'),
    participantsList: document.getElementById('participants-list'),
    offLimitsSection: document.getElementById('offlimits-section'),
    offLimitsHelper: document.getElementById('offlimits-helper'),
    addOffLimitsForm: document.getElementById('add-offlimits-form'),
    offLimitsA: document.getElementById('offlimits-a'),
    offLimitsB: document.getElementById('offlimits-b'),
    addOffLimitsBtn: document.getElementById('add-offlimits-btn'),
    offLimitsList: document.getElementById('offlimits-list'),
    drawInlineError: document.getElementById('draw-inline-error'),
    runDrawBtn: document.getElementById('run-draw-btn'),
    drawnPanel: document.getElementById('drawn-panel'),
    invitesSentCounter: document.getElementById('invites-sent-counter'),
    tokensList: document.getElementById('tokens-list'),
    dropoutModal: document.getElementById('dropout-modal'),
    dropoutModalTitle: document.getElementById('dropout-modal-title'),
    dropoutModalDesc: document.getElementById('dropout-modal-desc'),
    dropoutCancelBtn: document.getElementById('dropout-cancel-btn'),
    dropoutConfirmBtn: document.getElementById('dropout-confirm-btn'),
    qrModal: document.getElementById('qr-modal'),
    qrModalTitle: document.getElementById('qr-modal-title'),
    qrCodeContainer: document.getElementById('qr-code-container'),
    qrModalWarning: document.getElementById('qr-modal-warning'),
    qrCloseBtn: document.getElementById('qr-close-btn')
  };

  let state = loadState();
  let busy = false;
  let pendingDropoutParticipant = null;

  function prefersReducedMotion() {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function initHeaderSnowfall() {
    if (!els.heroBanner || !els.snowfallLayer || !els.snowToggleBtn) return;

    const flakes = [
      { left: '6%', size: 4, alpha: 0.42, dur: 9.2, delay: -2.1, drift: 12 },
      { left: '14%', size: 3, alpha: 0.34, dur: 11.4, delay: -6.4, drift: -10 },
      { left: '22%', size: 5, alpha: 0.48, dur: 8.6, delay: -1.3, drift: 14 },
      { left: '31%', size: 3.5, alpha: 0.32, dur: 12.2, delay: -8.0, drift: -12 },
      { left: '39%', size: 4, alpha: 0.45, dur: 9.8, delay: -4.5, drift: 10 },
      { left: '47%', size: 3, alpha: 0.3, dur: 10.6, delay: -7.2, drift: -8 },
      { left: '56%', size: 4.5, alpha: 0.44, dur: 8.9, delay: -3.0, drift: 15 },
      { left: '64%', size: 3, alpha: 0.36, dur: 11.8, delay: -9.4, drift: -14 },
      { left: '72%', size: 4, alpha: 0.4, dur: 9.5, delay: -0.8, drift: 9 },
      { left: '80%', size: 5, alpha: 0.5, dur: 8.4, delay: -5.1, drift: -11 },
      { left: '88%', size: 3.5, alpha: 0.35, dur: 12.6, delay: -3.9, drift: 12 },
      { left: '94%', size: 4, alpha: 0.4, dur: 10.2, delay: -6.8, drift: -9 }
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

  function loadSentMap(groupId) {
    if (!groupId) return {};
    try {
      const raw = window.localStorage.getItem(`${SENT_STORAGE_PREFIX}${groupId}`);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveSentMap(groupId, map) {
    if (!groupId) return;
    try {
      window.localStorage.setItem(`${SENT_STORAGE_PREFIX}${groupId}`, JSON.stringify(map || {}));
    } catch {
      // Ignore storage restrictions.
    }
  }

  function clearSentForParticipants(groupId, participants) {
    if (!groupId) return;
    const map = loadSentMap(groupId);
    for (const p of participants) {
      delete map[p];
    }
    saveSentMap(groupId, map);
  }

  function updateSentCounter() {
    if (!els.invitesSentCounter) return;
    if (!state || !state.tokens) {
      els.invitesSentCounter.textContent = '0 / 0 invites sent';
      return;
    }
    const sentMap = loadSentMap(state.groupId);
    let total = 0;
    let sent = 0;
    for (const participant of state.participants) {
      if (!state.tokens[participant]) continue;
      total += 1;
      if (sentMap[participant]) sent += 1;
    }
    els.invitesSentCounter.textContent = `${sent} / ${total} invites sent`;
  }

  function markInviteSent(participant) {
    if (!state || !state.groupId) return;
    const map = loadSentMap(state.groupId);
    if (!map[participant]) {
      map[participant] = true;
      saveSentMap(state.groupId, map);
    }

    const row = Array.from(els.tokensList.children).find(
      (el) => el.dataset.participant === participant
    );
    if (row) {
      const titleLine = row.querySelector('.row-title-line');
      if (titleLine && !titleLine.querySelector('.sent-pill')) {
        const sentBadge = document.createElement('span');
        sentBadge.className = 'meta-badge meta-badge-sage sent-pill';
        sentBadge.textContent = 'Sent';
        titleLine.appendChild(sentBadge);
      }
    }
    updateSentCounter();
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

  function getInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function loadState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveState(nextState) {
    state = nextState;
    try {
      if (nextState) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage restrictions; state remains in memory.
    }
  }

  function clearMessages() {
    els.errorBanner.textContent = '';
    els.errorBanner.classList.add('hidden');
    els.statusBanner.textContent = '';
    els.statusBanner.classList.add('hidden');
    els.drawInlineError.textContent = '';
    els.drawInlineError.classList.add('hidden');
  }

  function showError(message, targetEl = els.errorBanner) {
    els.statusBanner.classList.add('hidden');
    targetEl.textContent = message;
    targetEl.classList.remove('hidden', 'is-shaking');
    void targetEl.offsetWidth;
    targetEl.classList.add('is-shaking');
  }

  function showStatus(message) {
    els.errorBanner.classList.add('hidden');
    els.drawInlineError.classList.add('hidden');
    els.statusBanner.textContent = message;
    els.statusBanner.classList.remove('hidden');
  }

  function formatBudget(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return '$0';
    return `$${num.toFixed(2).replace(/\.00$/, '')}`;
  }

  async function apiRequest(path, options = {}) {
    if (!apiBaseUrl) {
      throw new Error('API base URL is not configured in web/config.js.');
    }

    const headers = {
      'content-type': 'application/json',
      ...(options.headers || {})
    };

    const response = await fetch(`${apiBaseUrl}${path}`, {
      method: options.method || 'GET',
      headers,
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

  function setBusy(isBusy, activeBtn, busyLabel, idleLabel) {
    busy = isBusy;
    els.createBtn.disabled = isBusy;
    els.loadSampleBtn.disabled = isBusy;
    els.quickAddRuleBtn.disabled = isBusy;
    els.quickRunDrawBtn.disabled = isBusy;
    els.addParticipantBtn.disabled = isBusy;
    els.addOffLimitsBtn.disabled = isBusy || !state || state.participants.length < 2;
    els.runDrawBtn.disabled = isBusy || !state || state.participants.length < 2;
    els.dropoutCancelBtn.disabled = isBusy;
    els.dropoutConfirmBtn.disabled = isBusy;

    if (activeBtn && busyLabel && idleLabel) {
      const label = activeBtn.querySelector('.action-label') || activeBtn.querySelector('span');
      if (label) {
        label.textContent = isBusy ? busyLabel : idleLabel;
      } else {
        activeBtn.textContent = isBusy ? busyLabel : idleLabel;
      }
    }

    for (const btn of els.tokensList.querySelectorAll('button[data-action="dropout"]')) {
      btn.disabled = isBusy;
    }
    for (const btn of els.offLimitsList.querySelectorAll('button[data-action="remove-exclusion"]')) {
      btn.disabled = isBusy;
    }
  }

  function buildRevealUrl(token) {
    return new URL(`reveal.html?token=${encodeURIComponent(token)}`, window.location.href).href;
  }

  function setCopyFeedback(buttonEl, labelSpan, originalText, originalPathD) {
    const svg = buttonEl.querySelector('svg');
    const path = svg ? svg.querySelector('path') : null;
    if (buttonEl._copyTimer) {
      clearTimeout(buttonEl._copyTimer);
    }

    buttonEl.classList.add('btn-copied');
    labelSpan.textContent = 'Copied';
    if (svg && path) {
      path.setAttribute('d', 'M5 13l4 4L19 7');
      svg.classList.remove('icon-check-pop');
      void svg.offsetWidth;
      svg.classList.add('icon-check-pop');
    }

    buttonEl._copyTimer = setTimeout(() => {
      buttonEl.classList.remove('btn-copied');
      labelSpan.textContent = originalText;
      if (svg && path && originalPathD) {
        path.setAttribute('d', originalPathD);
        svg.classList.remove('icon-check-pop');
      }
    }, 2000);
  }

  async function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
    return false;
  }

  function renderSelectOptions(selectEl, participants, placeholder) {
    selectEl.innerHTML = '';
    const emptyOpt = document.createElement('option');
    emptyOpt.value = '';
    emptyOpt.textContent = placeholder;
    selectEl.appendChild(emptyOpt);

    for (const person of participants) {
      const opt = document.createElement('option');
      opt.value = person;
      opt.textContent = person;
      selectEl.appendChild(opt);
    }
  }

  function getExclusionCountForPerson(person) {
    if (!state || !Array.isArray(state.offLimits)) return 0;
    let count = 0;
    for (const pair of state.offLimits) {
      if (Array.isArray(pair) && (pair[0] === person || pair[1] === person)) {
        count += 1;
      } else if (pair && (pair.from === person || pair.to === person)) {
        count += 1;
      }
    }
    return count;
  }

  async function removeExclusionPair(index) {
    if (!state || busy) return;
    clearMessages();

    const nextOffLimits = state.offLimits.filter((_, idx) => idx !== index);
    setBusy(true);
    try {
      const updated = await apiRequest(`/groups/${encodeURIComponent(state.groupId)}/participants`, {
        method: 'POST',
        headers: { 'x-organizer-token': state.organizerToken },
        body: { offLimits: nextOffLimits, replaceOffLimits: true }
      });

      saveState({
        ...state,
        participants: updated.participants,
        offLimits: updated.offLimits
      });
      showStatus('Off-limits rule removed.');
      render();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
      render();
    }
  }

  function openQrModal(participant, revealUrl) {
    if (!els.qrModal || !els.qrCodeContainer) return;
    els.qrModalTitle.textContent = participant;
    els.qrModalWarning.textContent = `Only let ${participant} scan this`;
    els.qrCodeContainer.innerHTML = '';

    if (window.SecretSantaQR && typeof window.SecretSantaQR.toSvgElement === 'function') {
      const svg = window.SecretSantaQR.toSvgElement(revealUrl, {
        label: `Private Secret Santa QR code for ${participant}`
      });
      els.qrCodeContainer.appendChild(svg);
    }

    els.qrModal.classList.remove('hidden');
    els.qrCloseBtn.focus();
  }

  function closeQrModal() {
    if (!els.qrModal) return;
    els.qrModal.classList.add('hidden');
  }

  function openDropoutModal(participant) {
    pendingDropoutParticipant = participant;
    els.dropoutModalTitle.textContent = `Drop ${participant}?`;
    els.dropoutModalDesc.textContent =
      `Only affected matches will be reassigned where possible. No past pairings are revealed, and ${participant}'s link will stop working.`;
    els.dropoutModal.classList.remove('hidden');
    els.dropoutCancelBtn.focus();
  }

  function closeDropoutModal() {
    pendingDropoutParticipant = null;
    els.dropoutModal.classList.add('hidden');
  }

  async function confirmDropout() {
    if (!state || !pendingDropoutParticipant || busy) return;
    const participant = pendingDropoutParticipant;
    clearMessages();

    setBusy(true, els.dropoutConfirmBtn, 'Updating...', 'Confirm');
    try {
      const result = await apiRequest(`/groups/${encodeURIComponent(state.groupId)}/dropout`, {
        method: 'POST',
        headers: { 'x-organizer-token': state.organizerToken },
        body: { participant }
      });

      const nextTokens = { ...(state.tokens || {}) };
      delete nextTokens[participant];
      const remaining = state.participants.filter((p) => p !== participant);

      clearSentForParticipants(state.groupId, [participant, ...remaining]);

      saveState({
        ...state,
        participants: remaining,
        tokens: nextTokens,
        updatedLinksAfterRedraw: remaining
      });

      closeDropoutModal();
      showStatus(
        `${result.removedParticipant} removed. Affected matches were safely reassigned.`
      );
      render();
    } catch (err) {
      closeDropoutModal();
      showError(err.message);
    } finally {
      setBusy(false, els.dropoutConfirmBtn, 'Updating...', 'Confirm');
      render();
    }
  }

  async function loadSampleGroup() {
    if (busy) return;
    clearMessages();
    els.groupNameInput.value = SAMPLE_GROUP.name;
    els.groupBudgetInput.value = String(SAMPLE_GROUP.budget);

    setBusy(true, els.loadSampleBtn, 'Loading...', 'Load Sample');
    try {
      const created = await apiRequest('/groups', {
        method: 'POST',
        body: { name: SAMPLE_GROUP.name, budget: SAMPLE_GROUP.budget }
      });

      const updated = await apiRequest(`/groups/${encodeURIComponent(created.groupId)}/participants`, {
        method: 'POST',
        headers: { 'x-organizer-token': created.organizerToken },
        body: {
          participants: SAMPLE_GROUP.participants,
          offLimits: SAMPLE_GROUP.offLimits
        }
      });

      saveState({
        groupId: created.groupId,
        organizerToken: created.organizerToken,
        name: created.name,
        budget: created.budget,
        status: created.status,
        participants: updated.participants,
        offLimits: updated.offLimits,
        tokens: null,
        updatedLinksAfterRedraw: []
      });

      showStatus('Sample group loaded with 5 participants and 2 off-limits pairs.');
      render();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false, els.loadSampleBtn, 'Loading...', 'Load Sample');
      render();
    }
  }

  async function runDraw() {
    if (!state || busy) return;
    clearMessages();

    setBusy(true);
    els.runDrawBtn.classList.add('is-shuffling');
    els.runDrawBtn.innerHTML = '';
    els.runDrawBtn.appendChild(createSvgIcon('M21 12a9 9 0 1 1-6.22-8.56', 'icon icon-sm shuffle-icon'));
    const shuffleText = document.createElement('span');
    shuffleText.textContent = 'Shuffling matches...';
    els.runDrawBtn.appendChild(shuffleText);

    const minDelay = prefersReducedMotion()
      ? Promise.resolve()
      : new Promise((resolve) => setTimeout(resolve, 420));

    try {
      const [result] = await Promise.all([
        apiRequest(`/groups/${encodeURIComponent(state.groupId)}/draw`, {
          method: 'POST',
          headers: { 'x-organizer-token': state.organizerToken }
        }),
        minDelay
      ]);

      saveState({
        ...state,
        status: result.status,
        tokens: result.tokens,
        updatedLinksAfterRedraw: []
      });
      els.drawnPanel.classList.add('panel-reveal');
      showStatus('Draw complete! Share each private link only with that person.');
      render();
    } catch (err) {
      showError(err.message, els.drawInlineError);
      els.drawInlineError.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
    } finally {
      els.runDrawBtn.classList.remove('is-shuffling');
      els.runDrawBtn.textContent = 'Run Draw';
      setBusy(false);
      render();
    }
  }

  function render() {
    const participantCount = state ? state.participants.length : 0;
    const ruleCount = state ? state.offLimits.length : 0;

    if (!state) {
      els.quickCardMeta.textContent = 'No group yet';
      els.groupHelperBtn.textContent = 'Use sample';
      els.createSection.classList.remove('hidden');
      els.groupSummaryCard.classList.add('hidden');
      els.groupSection.classList.add('hidden');
      return;
    }

    const isDrawn = state.status === 'DRAWN';
    els.quickCardMeta.textContent = isDrawn
      ? `${participantCount} links ready`
      : `${participantCount} added`;
    els.groupHelperBtn.textContent = 'New group';

    els.createSection.classList.add('hidden');
    els.groupSummaryCard.classList.remove('hidden');
    els.groupSection.classList.remove('hidden');

    els.activeTitle.textContent = state.name;
    els.activeBudget.textContent = formatBudget(state.budget);
    els.activeCount.textContent = String(participantCount);
    els.activeStatus.textContent = isDrawn ? 'DRAWN' : 'OPEN';
    els.activeStatus.className = isDrawn ? 'meta-badge meta-badge-sage' : 'meta-badge meta-badge-coral';

    els.setupPanel.classList.toggle('hidden', isDrawn);
    els.drawnPanel.classList.toggle('hidden', !isDrawn);
    els.offLimitsHelper.textContent = `${ruleCount} ${ruleCount === 1 ? 'rule' : 'rules'}`;

    // Participants list rows (rounded white square initial badge + name & subtitle)
    els.participantsList.innerHTML = '';
    if (participantCount === 0) {
      const emptyLi = document.createElement('li');
      emptyLi.className = 'empty-note';
      emptyLi.textContent = 'Add at least 2 participants above to run a draw.';
      els.participantsList.appendChild(emptyLi);
    } else {
      state.participants.forEach((person, index) => {
        const li = document.createElement('li');
        li.className = 'app-row stagger-item';
        li.style.setProperty('--stagger-index', String(Math.min(index, 10)));

        const avatar = document.createElement('div');
        avatar.className = 'avatar-tile';
        avatar.textContent = getInitials(person);

        const main = document.createElement('div');
        main.className = 'row-main';

        const title = document.createElement('div');
        title.className = 'row-title';
        title.textContent = person;

        const sub = document.createElement('div');
        sub.className = 'row-sub';
        const rulesForPerson = getExclusionCountForPerson(person);
        sub.textContent = rulesForPerson > 0
          ? `${rulesForPerson} off-limits ${rulesForPerson === 1 ? 'rule' : 'rules'}`
          : 'Ready for draw';

        main.appendChild(title);
        main.appendChild(sub);
        li.appendChild(avatar);
        li.appendChild(main);
        els.participantsList.appendChild(li);
      });
    }

    // Off-limits selects & removable chips
    renderSelectOptions(els.offLimitsA, state.participants, 'Select person A');
    renderSelectOptions(els.offLimitsB, state.participants, 'Select person B');

    els.offLimitsList.innerHTML = '';
    state.offLimits.forEach((pair, index) => {
      const li = document.createElement('li');
      li.className = 'exclusion-chip stagger-item';
      li.style.setProperty('--stagger-index', String(Math.min(index, 10)));

      const text = document.createElement('span');
      text.textContent = Array.isArray(pair)
        ? `${pair[0]} × ${pair[1]}`
        : `${pair.from} → ${pair.to}`;
      li.appendChild(text);

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'chip-remove';
      removeBtn.dataset.action = 'remove-exclusion';
      removeBtn.setAttribute('aria-label', `Remove ${text.textContent}`);
      removeBtn.appendChild(createSvgIcon('M18 6L6 18M6 6l12 12'));
      removeBtn.disabled = busy;
      removeBtn.addEventListener('click', () => removeExclusionPair(index));

      li.appendChild(removeBtn);
      els.offLimitsList.appendChild(li);
    });

    els.addOffLimitsBtn.disabled = busy || participantCount < 2;
    els.runDrawBtn.disabled = busy || participantCount < 2;

    // Private links list rows
    els.tokensList.innerHTML = '';
    const updatedSet = new Set(state.updatedLinksAfterRedraw || []);
    const sentMap = loadSentMap(state.groupId);

    if (isDrawn && state.tokens) {
      let tokenIndex = 0;
      for (const participant of state.participants) {
        const token = state.tokens[participant];
        if (!token) continue;

        const revealUrl = buildRevealUrl(token);
        const isUpdated = updatedSet.has(participant);
        const isSent = Boolean(sentMap[participant]);
        const inviteText = `Secret Santa (${state.name}, budget ${formatBudget(state.budget)}): Hi ${participant}, open your private link to reveal your match and add your wishlist: ${revealUrl}`;

        const li = document.createElement('li');
        li.className = isUpdated ? 'app-row link-row is-updated stagger-item' : 'app-row link-row stagger-item';
        li.dataset.participant = participant;
        li.style.setProperty('--stagger-index', String(Math.min(tokenIndex, 10)));
        tokenIndex += 1;

        const top = document.createElement('div');
        top.className = 'app-row-top';

        const avatar = document.createElement('div');
        avatar.className = 'avatar-tile avatar-tile-charcoal';
        avatar.textContent = getInitials(participant);

        const main = document.createElement('div');
        main.className = 'row-main';

        const titleLine = document.createElement('div');
        titleLine.className = 'row-title-line';

        const nameSpan = document.createElement('span');
        nameSpan.className = 'row-title';
        nameSpan.textContent = participant;
        titleLine.appendChild(nameSpan);

        if (isUpdated) {
          const badge = document.createElement('span');
          badge.className = 'meta-badge meta-badge-coral';
          badge.textContent = 'Updated';
          titleLine.appendChild(badge);
        }

        if (isSent) {
          const sentBadge = document.createElement('span');
          sentBadge.className = 'meta-badge meta-badge-sage sent-pill';
          sentBadge.textContent = 'Sent';
          titleLine.appendChild(sentBadge);
        }

        const link = document.createElement('a');
        link.className = 'row-link-url';
        link.href = revealUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = revealUrl;

        const actions = document.createElement('div');
        actions.className = 'row-actions';

        // Copy link button
        const copyLinkPath = 'M9 9h11v11H9zM5 15H4V4h11v1';
        const copyLinkBtn = document.createElement('button');
        copyLinkBtn.type = 'button';
        copyLinkBtn.className = 'btn-secondary btn-sm';
        copyLinkBtn.appendChild(createSvgIcon(copyLinkPath));
        const copyLinkLabel = document.createElement('span');
        copyLinkLabel.textContent = 'Copy link';
        copyLinkBtn.appendChild(copyLinkLabel);
        copyLinkBtn.addEventListener('click', async () => {
          try {
            const ok = await copyText(revealUrl);
            markInviteSent(participant);
            if (ok) {
              setCopyFeedback(copyLinkBtn, copyLinkLabel, 'Copy link', copyLinkPath);
            } else {
              showStatus(`Link for ${participant}: ${revealUrl}`);
            }
          } catch {
            markInviteSent(participant);
            showStatus(`Link for ${participant}: ${revealUrl}`);
          }
        });

        // Copy invite button
        const copyInvitePath = 'M4 4h16v16H4zM4 6l8 6 8-6';
        const copyInviteBtn = document.createElement('button');
        copyInviteBtn.type = 'button';
        copyInviteBtn.className = 'btn-secondary btn-sm';
        copyInviteBtn.appendChild(createSvgIcon(copyInvitePath));
        const copyInviteLabel = document.createElement('span');
        copyInviteLabel.textContent = 'Copy invite';
        copyInviteBtn.appendChild(copyInviteLabel);
        copyInviteBtn.addEventListener('click', async () => {
          try {
            const ok = await copyText(inviteText);
            markInviteSent(participant);
            if (ok) {
              setCopyFeedback(copyInviteBtn, copyInviteLabel, 'Copy invite', copyInvitePath);
            } else {
              showStatus(inviteText);
            }
          } catch {
            markInviteSent(participant);
            showStatus(inviteText);
          }
        });

        // WhatsApp button
        const whatsappLink = document.createElement('a');
        whatsappLink.className = 'btn-secondary btn-sm btn-whatsapp';
        whatsappLink.href = `https://wa.me/?text=${encodeURIComponent(inviteText)}`;
        whatsappLink.target = '_blank';
        whatsappLink.rel = 'noopener noreferrer';
        whatsappLink.appendChild(
          createSvgIcon('M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z')
        );
        const waLabel = document.createElement('span');
        waLabel.textContent = 'WhatsApp';
        whatsappLink.appendChild(waLabel);
        whatsappLink.addEventListener('click', () => markInviteSent(participant));

        // QR button
        const qrBtn = document.createElement('button');
        qrBtn.type = 'button';
        qrBtn.className = 'btn-secondary btn-sm';
        qrBtn.appendChild(
          createSvgIcon('M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM19 14h2v2h-2zM14 19h2v2h-2zM18 18h3v3h-3z')
        );
        const qrLabel = document.createElement('span');
        qrLabel.textContent = 'QR';
        qrBtn.appendChild(qrLabel);
        qrBtn.addEventListener('click', () => openQrModal(participant, revealUrl));

        // Dropout button
        const dropoutBtn = document.createElement('button');
        dropoutBtn.type = 'button';
        dropoutBtn.className = 'btn-secondary btn-sm btn-danger-soft';
        dropoutBtn.dataset.action = 'dropout';
        dropoutBtn.appendChild(createSvgIcon('M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M8.5 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM23 11h-6'));
        const dropoutLabel = document.createElement('span');
        dropoutLabel.textContent = 'Dropout';
        dropoutBtn.appendChild(dropoutLabel);
        dropoutBtn.disabled = busy;
        dropoutBtn.addEventListener('click', () => openDropoutModal(participant));

        actions.appendChild(copyLinkBtn);
        actions.appendChild(copyInviteBtn);
        actions.appendChild(whatsappLink);
        actions.appendChild(qrBtn);
        actions.appendChild(dropoutBtn);

        main.appendChild(titleLine);
        main.appendChild(link);
        main.appendChild(actions);
        top.appendChild(avatar);
        top.appendChild(main);
        li.appendChild(top);
        els.tokensList.appendChild(li);
      }
    }

    updateSentCounter();
  }

  els.loadSampleBtn.addEventListener('click', loadSampleGroup);

  els.groupHelperBtn.addEventListener('click', () => {
    if (!state) {
      loadSampleGroup();
      return;
    }
    clearMessages();
    closeDropoutModal();
    saveState(null);
    render();
  });

  els.quickAddRuleBtn.addEventListener('click', () => {
    clearMessages();
    if (!state) {
      els.createSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
      els.groupNameInput.focus();
      showStatus('Create a group or tap Load Sample first to add off-limits rules.');
      return;
    }
    if (state.status === 'DRAWN') {
      els.drawnPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      showStatus('Draw is already complete. Start a new group to edit rules.');
      return;
    }
    els.offLimitsSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
    els.offLimitsA.focus();
  });

  els.quickRunDrawBtn.addEventListener('click', () => {
    clearMessages();
    if (!state) {
      els.createSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
      els.groupNameInput.focus();
      showStatus('Create a group or tap Load Sample before running the draw.');
      return;
    }
    if (state.status === 'DRAWN') {
      els.drawnPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (state.participants.length < 2) {
      els.participantInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      els.participantInput.focus();
      showError('Add at least 2 participants before running the draw.');
      return;
    }
    els.runDrawBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
    runDraw();
  });

  els.focusParticipantBtn.addEventListener('click', () => {
    els.participantInput.focus();
  });

  els.createForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearMessages();

    const name = els.groupNameInput.value.trim();
    const budget = Number(els.groupBudgetInput.value);

    if (!name) {
      showError('Enter a group name.');
      return;
    }
    if (!Number.isFinite(budget) || budget < 0) {
      showError('Enter a valid non-negative gift budget.');
      return;
    }

    setBusy(true, els.createBtn, 'Creating...', 'Create Group');
    try {
      const created = await apiRequest('/groups', {
        method: 'POST',
        body: { name, budget }
      });

      saveState({
        groupId: created.groupId,
        organizerToken: created.organizerToken,
        name: created.name,
        budget: created.budget,
        status: created.status,
        participants: created.participants || [],
        offLimits: created.offLimits || [],
        tokens: null,
        updatedLinksAfterRedraw: []
      });

      els.createForm.reset();
      showStatus(`"${created.name}" created. Now add participants.`);
      render();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false, els.createBtn, 'Creating...', 'Create Group');
    }
  });

  els.addParticipantForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!state) return;
    clearMessages();

    const names = els.participantInput.value
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    if (names.length === 0) {
      showError('Enter at least one participant name.');
      return;
    }

    setBusy(true, els.addParticipantBtn, 'Adding...', 'Add');
    try {
      const updated = await apiRequest(`/groups/${encodeURIComponent(state.groupId)}/participants`, {
        method: 'POST',
        headers: { 'x-organizer-token': state.organizerToken },
        body: { participants: names }
      });

      saveState({
        ...state,
        participants: updated.participants,
        offLimits: updated.offLimits
      });
      els.participantInput.value = '';
      showStatus(`Added ${names.join(', ')}.`);
      render();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false, els.addParticipantBtn, 'Adding...', 'Add');
      render();
    }
  });

  els.addOffLimitsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!state) return;
    clearMessages();

    const a = els.offLimitsA.value;
    const b = els.offLimitsB.value;

    if (!a || !b) {
      showError('Select two people for an off-limits pair.');
      return;
    }
    if (a === b) {
      showError('Choose two different people.');
      return;
    }

    const alreadyExists = state.offLimits.some(
      (pair) => Array.isArray(pair) && ((pair[0] === a && pair[1] === b) || (pair[0] === b && pair[1] === a))
    );
    if (alreadyExists) {
      showError(`${a} and ${b} are already off-limits.`);
      return;
    }

    setBusy(true, els.addOffLimitsBtn, 'Saving...', 'Add Off-Limits Pair');
    try {
      const updated = await apiRequest(`/groups/${encodeURIComponent(state.groupId)}/participants`, {
        method: 'POST',
        headers: { 'x-organizer-token': state.organizerToken },
        body: { offLimits: [[a, b]] }
      });

      saveState({
        ...state,
        participants: updated.participants,
        offLimits: updated.offLimits
      });
      showStatus(`Added off-limits rule: ${a} × ${b}.`);
      render();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false, els.addOffLimitsBtn, 'Saving...', 'Add Off-Limits Pair');
      render();
    }
  });

  els.runDrawBtn.addEventListener('click', runDraw);

  els.dropoutCancelBtn.addEventListener('click', closeDropoutModal);
  els.dropoutConfirmBtn.addEventListener('click', confirmDropout);
  els.dropoutModal.addEventListener('click', (event) => {
    if (event.target === els.dropoutModal && !busy) {
      closeDropoutModal();
    }
  });
  els.qrCloseBtn.addEventListener('click', closeQrModal);
  els.qrModal.addEventListener('click', (event) => {
    if (event.target === els.qrModal) {
      closeQrModal();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (els.qrModal && !els.qrModal.classList.contains('hidden')) {
        closeQrModal();
      } else if (!els.dropoutModal.classList.contains('hidden') && !busy) {
        closeDropoutModal();
      }
    }
  });

  els.resetBtn.addEventListener('click', () => {
    clearMessages();
    closeDropoutModal();
    closeQrModal();
    saveState(null);
    render();
  });

  initHeaderSnowfall();
  render();
})();
