'use strict';

(function () {
  const STORAGE_KEY = 'secretSantaOrganizerState';
  const apiBaseUrl = String(window.SECRET_SANTA_CONFIG?.apiBaseUrl || '').replace(/\/+$/, '');

  const SAMPLE_GROUP = {
    name: 'Operation Winter Studio',
    budget: 30,
    participants: ['Aarav', 'Meera', 'Kabir', 'Ananya', 'Rohan'],
    offLimits: [
      ['Aarav', 'Meera'],
      ['Kabir', 'Ananya']
    ]
  };

  const els = {
    consoleStatusStamp: document.getElementById('console-status-stamp'),
    ledgerParticipants: document.getElementById('ledger-participants'),
    ledgerRestricted: document.getElementById('ledger-restricted'),
    errorBanner: document.getElementById('error-banner'),
    statusBanner: document.getElementById('status-banner'),
    createSection: document.getElementById('create-section'),
    createForm: document.getElementById('create-group-form'),
    loadSampleBtn: document.getElementById('load-sample-btn'),
    groupNameInput: document.getElementById('group-name'),
    groupBudgetInput: document.getElementById('group-budget'),
    createBtn: document.getElementById('create-group-btn'),
    groupSection: document.getElementById('group-section'),
    resetBtn: document.getElementById('reset-group-btn'),
    activeTitle: document.getElementById('active-group-title'),
    activeBudget: document.getElementById('active-group-budget'),
    activeStatus: document.getElementById('active-group-status'),
    activeCount: document.getElementById('active-group-count'),
    setupPanel: document.getElementById('setup-panel'),
    addParticipantForm: document.getElementById('add-participant-form'),
    participantInput: document.getElementById('participant-input'),
    addParticipantBtn: document.getElementById('add-participant-btn'),
    participantsList: document.getElementById('participants-list'),
    addOffLimitsForm: document.getElementById('add-offlimits-form'),
    offLimitsA: document.getElementById('offlimits-a'),
    offLimitsB: document.getElementById('offlimits-b'),
    addOffLimitsBtn: document.getElementById('add-offlimits-btn'),
    offLimitsList: document.getElementById('offlimits-list'),
    drawInlineError: document.getElementById('draw-inline-error'),
    runDrawBtn: document.getElementById('run-draw-btn'),
    drawnPanel: document.getElementById('drawn-panel'),
    tokensList: document.getElementById('tokens-list'),
    dropoutModal: document.getElementById('dropout-modal'),
    dropoutModalTitle: document.getElementById('dropout-modal-title'),
    dropoutModalDesc: document.getElementById('dropout-modal-desc'),
    dropoutCancelBtn: document.getElementById('dropout-cancel-btn'),
    dropoutConfirmBtn: document.getElementById('dropout-confirm-btn')
  };

  let state = loadState();
  let busy = false;
  let pendingDropoutParticipant = null;

  function createSvgIcon(pathD) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', pathD);
    svg.appendChild(path);
    return svg;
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
    targetEl.classList.remove('hidden');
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
    els.addParticipantBtn.disabled = isBusy;
    els.addOffLimitsBtn.disabled = isBusy || !state || state.participants.length < 2;
    els.runDrawBtn.disabled = isBusy || !state || state.participants.length < 2;
    els.dropoutCancelBtn.disabled = isBusy;
    els.dropoutConfirmBtn.disabled = isBusy;

    if (activeBtn && busyLabel && idleLabel) {
      const span = activeBtn.querySelector('span');
      if (span) {
        span.textContent = isBusy ? busyLabel : idleLabel;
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

  function setCopyFeedback(buttonEl, labelSpan, originalText) {
    buttonEl.classList.add('btn-copied');
    labelSpan.textContent = 'Copied';
    setTimeout(() => {
      buttonEl.classList.remove('btn-copied');
      labelSpan.textContent = originalText;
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
      showStatus('Restricted pair removed from dossier.');
      render();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
      render();
    }
  }

  function openDropoutModal(participant) {
    pendingDropoutParticipant = participant;
    els.dropoutModalTitle.textContent = `AGENT DROPPED — REROUTE (${participant})`;
    els.dropoutModalDesc.textContent =
      `Only affected participants will be reassigned where possible. No previous pairings will be exposed, and ${participant}'s briefing link will be revoked.`;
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

    setBusy(true, els.dropoutConfirmBtn, 'Rerouting...', 'Confirm reroute');
    try {
      const result = await apiRequest(`/groups/${encodeURIComponent(state.groupId)}/dropout`, {
        method: 'POST',
        headers: { 'x-organizer-token': state.organizerToken },
        body: { participant }
      });

      const nextTokens = { ...(state.tokens || {}) };
      delete nextTokens[participant];
      const remaining = state.participants.filter((p) => p !== participant);

      saveState({
        ...state,
        participants: remaining,
        tokens: nextTokens,
        updatedLinksAfterRedraw: remaining
      });

      closeDropoutModal();
      showStatus(
        `${result.removedParticipant} removed. Only affected pairings were rerouted; remaining links are highlighted as active and updated.`
      );
      render();
    } catch (err) {
      closeDropoutModal();
      showError(err.message);
    } finally {
      setBusy(false, els.dropoutConfirmBtn, 'Rerouting...', 'Confirm reroute');
      render();
    }
  }

  function updateConsoleStamp() {
    if (!state) {
      els.consoleStatusStamp.textContent = 'CLEARANCE VERIFIED';
      els.consoleStatusStamp.className = 'stamp stamp-olive';
      return;
    }

    if (state.status === 'DRAWN' && (state.updatedLinksAfterRedraw || []).length > 0) {
      els.consoleStatusStamp.textContent = 'REROUTED';
      els.consoleStatusStamp.className = 'stamp stamp-crimson';
      return;
    }

    if (state.status === 'DRAWN') {
      els.consoleStatusStamp.textContent = 'DRAW LOCKED';
      els.consoleStatusStamp.className = 'stamp stamp-crimson';
      return;
    }

    els.consoleStatusStamp.textContent = 'CLEARANCE VERIFIED';
    els.consoleStatusStamp.className = 'stamp stamp-olive';
  }

  function render() {
    const participantCount = state ? state.participants.length : 0;
    const restrictedCount = state ? state.offLimits.length : 0;
    els.ledgerParticipants.textContent = String(participantCount);
    els.ledgerRestricted.textContent = String(restrictedCount);
    updateConsoleStamp();

    if (!state) {
      els.createSection.classList.remove('hidden');
      els.groupSection.classList.add('hidden');
      return;
    }

    els.createSection.classList.add('hidden');
    els.groupSection.classList.remove('hidden');

    els.activeTitle.textContent = state.name;
    els.activeBudget.textContent = formatBudget(state.budget);
    els.activeStatus.textContent = state.status === 'DRAWN' ? 'DRAW LOCKED' : 'OPEN';
    els.activeCount.textContent = String(participantCount);

    const isDrawn = state.status === 'DRAWN';
    els.setupPanel.classList.toggle('hidden', isDrawn);
    els.drawnPanel.classList.toggle('hidden', !isDrawn);

    // Participants
    els.participantsList.innerHTML = '';
    for (const person of state.participants) {
      const li = document.createElement('li');
      li.className = 'pill';
      li.textContent = person;
      els.participantsList.appendChild(li);
    }

    // Off-limits selects & removable restricted pair chips
    renderSelectOptions(els.offLimitsA, state.participants, 'Select Agent A');
    renderSelectOptions(els.offLimitsB, state.participants, 'Select Agent B');

    els.offLimitsList.innerHTML = '';
    state.offLimits.forEach((pair, index) => {
      const li = document.createElement('li');
      li.className = 'pill pill-restricted';

      const text = document.createElement('span');
      text.textContent = Array.isArray(pair)
        ? `RESTRICTED PAIRS: ${pair[0]} X ${pair[1]}`
        : `RESTRICTED: ${pair.from} -> ${pair.to}`;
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

    // Private links + copy + dropout
    els.tokensList.innerHTML = '';
    const updatedSet = new Set(state.updatedLinksAfterRedraw || []);

    if (isDrawn && state.tokens) {
      for (const participant of state.participants) {
        const token = state.tokens[participant];
        if (!token) continue;

        const revealUrl = buildRevealUrl(token);
        const isUpdated = updatedSet.has(participant);

        const li = document.createElement('li');
        li.className = isUpdated ? 'token-item is-updated' : 'token-item';

        const top = document.createElement('div');
        top.className = 'token-item-top';

        const identity = document.createElement('div');
        identity.className = 'token-identity';

        const nameSpan = document.createElement('span');
        nameSpan.className = 'token-name';
        nameSpan.textContent = participant;
        identity.appendChild(nameSpan);

        if (isUpdated) {
          const badge = document.createElement('span');
          badge.className = 'stamp stamp-olive stamp-inline';
          badge.textContent = 'REROUTED';
          identity.appendChild(badge);
        }

        const actions = document.createElement('div');
        actions.className = 'token-actions';

        // Copy link button
        const copyLinkBtn = document.createElement('button');
        copyLinkBtn.type = 'button';
        copyLinkBtn.className = 'btn-secondary btn-sm';
        copyLinkBtn.appendChild(createSvgIcon('M9 9h11v11H9zM5 15H4V4h11v1'));
        const copyLinkLabel = document.createElement('span');
        copyLinkLabel.textContent = 'Copy link';
        copyLinkBtn.appendChild(copyLinkLabel);
        copyLinkBtn.addEventListener('click', async () => {
          try {
            const ok = await copyText(revealUrl);
            if (ok) {
              setCopyFeedback(copyLinkBtn, copyLinkLabel, 'Copy link');
            } else {
              showStatus(`Briefing link for ${participant}: ${revealUrl}`);
            }
          } catch {
            showStatus(`Briefing link for ${participant}: ${revealUrl}`);
          }
        });

        // Copy invite message button
        const copyInviteBtn = document.createElement('button');
        copyInviteBtn.type = 'button';
        copyInviteBtn.className = 'btn-secondary btn-sm';
        copyInviteBtn.appendChild(createSvgIcon('M4 4h16v16H4zM4 6l8 6 8-6'));
        const copyInviteLabel = document.createElement('span');
        copyInviteLabel.textContent = 'Copy invite message';
        copyInviteBtn.appendChild(copyInviteLabel);
        copyInviteBtn.addEventListener('click', async () => {
          const inviteText = `CONFIDENTIAL BRIEFING (${state.name}, cap ${formatBudget(state.budget)}): ${participant}, open your single-use link to declassify your target and file your field report: ${revealUrl}`;
          try {
            const ok = await copyText(inviteText);
            if (ok) {
              setCopyFeedback(copyInviteBtn, copyInviteLabel, 'Copy invite message');
            } else {
              showStatus(inviteText);
            }
          } catch {
            showStatus(inviteText);
          }
        });

        // Dropout button
        const dropoutBtn = document.createElement('button');
        dropoutBtn.type = 'button';
        dropoutBtn.className = 'btn-crimson btn-sm';
        dropoutBtn.dataset.action = 'dropout';
        dropoutBtn.appendChild(createSvgIcon('M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M8.5 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM23 11h-6'));
        const dropoutLabel = document.createElement('span');
        dropoutLabel.textContent = 'Dropout';
        dropoutBtn.appendChild(dropoutLabel);
        dropoutBtn.disabled = busy;
        dropoutBtn.addEventListener('click', () => openDropoutModal(participant));

        actions.appendChild(copyLinkBtn);
        actions.appendChild(copyInviteBtn);
        actions.appendChild(dropoutBtn);
        top.appendChild(identity);
        top.appendChild(actions);

        const link = document.createElement('a');
        link.className = 'token-link';
        link.href = revealUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = revealUrl;

        li.appendChild(top);
        li.appendChild(link);
        els.tokensList.appendChild(li);
      }
    }
  }

  els.loadSampleBtn.addEventListener('click', async () => {
    clearMessages();
    els.groupNameInput.value = SAMPLE_GROUP.name;
    els.groupBudgetInput.value = String(SAMPLE_GROUP.budget);

    setBusy(true, els.loadSampleBtn, 'Loading...', 'Load sample group');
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

      showStatus('Sample dossier loaded: 5 agents, 2 restricted pairs.');
      render();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false, els.loadSampleBtn, 'Loading...', 'Load sample group');
      render();
    }
  });

  els.createForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearMessages();

    const name = els.groupNameInput.value.trim();
    const budget = Number(els.groupBudgetInput.value);

    if (!name) {
      showError('Enter an operation/group name.');
      return;
    }
    if (!Number.isFinite(budget) || budget < 0) {
      showError('Enter a valid non-negative budget cap.');
      return;
    }

    setBusy(true, els.createBtn, 'Initializing...', 'Create dossier');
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
      showStatus(`Dossier "${created.name}" initialized. Add participants and restricted pairs.`);
      render();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false, els.createBtn, 'Initializing...', 'Create dossier');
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
      showStatus(`Added to roster: ${names.join(', ')}.`);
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
      showError('Select two participants for a restricted pair.');
      return;
    }
    if (a === b) {
      showError('Choose two different participants.');
      return;
    }

    const alreadyExists = state.offLimits.some(
      (pair) => Array.isArray(pair) && ((pair[0] === a && pair[1] === b) || (pair[0] === b && pair[1] === a))
    );
    if (alreadyExists) {
      showError(`${a} X ${b} is already restricted.`);
      return;
    }

    setBusy(true, els.addOffLimitsBtn, 'Recording...', 'Add restricted pair');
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
      showStatus(`Recorded restriction: ${a} X ${b}.`);
      render();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false, els.addOffLimitsBtn, 'Recording...', 'Add restricted pair');
      render();
    }
  });

  els.runDrawBtn.addEventListener('click', async () => {
    if (!state) return;
    clearMessages();

    setBusy(true, els.runDrawBtn, 'EXECUTING...', 'EXECUTE DRAW');
    try {
      const result = await apiRequest(`/groups/${encodeURIComponent(state.groupId)}/draw`, {
        method: 'POST',
        headers: { 'x-organizer-token': state.organizerToken }
      });

      saveState({
        ...state,
        status: result.status,
        tokens: result.tokens,
        updatedLinksAfterRedraw: []
      });
      showStatus('Draw locked. Distribute each sealed link only to its named recipient.');
      render();
    } catch (err) {
      showError(err.message, els.drawInlineError);
    } finally {
      setBusy(false, els.runDrawBtn, 'EXECUTING...', 'EXECUTE DRAW');
      render();
    }
  });

  els.dropoutCancelBtn.addEventListener('click', closeDropoutModal);
  els.dropoutConfirmBtn.addEventListener('click', confirmDropout);
  els.dropoutModal.addEventListener('click', (event) => {
    if (event.target === els.dropoutModal && !busy) {
      closeDropoutModal();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.dropoutModal.classList.contains('hidden') && !busy) {
      closeDropoutModal();
    }
  });

  els.resetBtn.addEventListener('click', () => {
    clearMessages();
    closeDropoutModal();
    saveState(null);
    render();
  });

  render();
})();
