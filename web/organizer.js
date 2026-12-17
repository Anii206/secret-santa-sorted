'use strict';

(function () {
  const STORAGE_KEY = 'secretSantaOrganizerState';
  const apiBaseUrl = String(window.SECRET_SANTA_CONFIG?.apiBaseUrl || '').replace(/\/+$/, '');

  const els = {
    errorBanner: document.getElementById('error-banner'),
    statusBanner: document.getElementById('status-banner'),
    createSection: document.getElementById('create-section'),
    createForm: document.getElementById('create-group-form'),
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
    runDrawBtn: document.getElementById('run-draw-btn'),
    drawnPanel: document.getElementById('drawn-panel'),
    tokensList: document.getElementById('tokens-list')
  };

  let state = loadState();
  let busy = false;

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
      // Ignore storage quota/privacy-mode errors; state still remains in memory.
    }
  }

  function clearMessages() {
    els.errorBanner.textContent = '';
    els.errorBanner.classList.add('hidden');
    els.statusBanner.textContent = '';
    els.statusBanner.classList.add('hidden');
  }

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
    els.addParticipantBtn.disabled = isBusy;
    els.addOffLimitsBtn.disabled = isBusy || !state || state.participants.length < 2;
    els.runDrawBtn.disabled = isBusy || !state || state.participants.length < 2;

    if (activeBtn && busyLabel && idleLabel) {
      activeBtn.textContent = isBusy ? busyLabel : idleLabel;
    }

    const dynamicButtons = els.tokensList.querySelectorAll('button[data-action="dropout"]');
    for (const btn of dynamicButtons) {
      btn.disabled = isBusy;
    }
  }

  function buildRevealUrl(token) {
    return new URL(`reveal.html?token=${encodeURIComponent(token)}`, window.location.href).href;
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

  function render() {
    if (!state) {
      els.createSection.classList.remove('hidden');
      els.groupSection.classList.add('hidden');
      return;
    }

    els.createSection.classList.add('hidden');
    els.groupSection.classList.remove('hidden');

    els.activeTitle.textContent = state.name;
    els.activeBudget.textContent = `$${Number(state.budget).toFixed(2).replace(/\.00$/, '')}`;
    els.activeStatus.textContent = state.status;
    els.activeCount.textContent = String(state.participants.length);

    const isDrawn = state.status === 'DRAWN';
    els.setupPanel.classList.toggle('hidden', isDrawn);
    els.drawnPanel.classList.toggle('hidden', !isDrawn);

    // Render participants
    els.participantsList.innerHTML = '';
    for (const person of state.participants) {
      const li = document.createElement('li');
      li.className = 'pill';
      li.textContent = person;
      els.participantsList.appendChild(li);
    }

    // Render off-limits selects and pills
    renderSelectOptions(els.offLimitsA, state.participants, 'Select first person...');
    renderSelectOptions(els.offLimitsB, state.participants, 'Select second person...');

    els.offLimitsList.innerHTML = '';
    for (const pair of state.offLimits) {
      const li = document.createElement('li');
      li.className = 'pill pill-warn';
      li.textContent = Array.isArray(pair) ? `${pair[0]} ↔ ${pair[1]}` : `${pair.from} → ${pair.to}`;
      els.offLimitsList.appendChild(li);
    }

    els.addOffLimitsBtn.disabled = busy || state.participants.length < 2;
    els.runDrawBtn.disabled = busy || state.participants.length < 2;

    // Render private links + dropout buttons
    els.tokensList.innerHTML = '';
    if (isDrawn && state.tokens) {
      for (const participant of state.participants) {
        const token = state.tokens[participant];
        if (!token) continue;

        const revealUrl = buildRevealUrl(token);

        const li = document.createElement('li');
        li.className = 'token-item';

        const top = document.createElement('div');
        top.className = 'token-item-top';

        const nameSpan = document.createElement('span');
        nameSpan.className = 'token-name';
        nameSpan.textContent = participant;

        const actions = document.createElement('div');
        actions.className = 'token-actions';

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'btn-outline btn-sm';
        copyBtn.textContent = 'Copy Link';
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(revealUrl);
            copyBtn.textContent = 'Copied!';
            setTimeout(() => {
              copyBtn.textContent = 'Copy Link';
            }, 1500);
          } catch {
            showStatus(`Share this link with ${participant}: ${revealUrl}`);
          }
        });

        const dropoutBtn = document.createElement('button');
        dropoutBtn.type = 'button';
        dropoutBtn.className = 'btn-danger-outline btn-sm';
        dropoutBtn.dataset.action = 'dropout';
        dropoutBtn.textContent = 'Dropout & Redraw';
        dropoutBtn.disabled = busy;
        dropoutBtn.addEventListener('click', () => handleDropout(participant, dropoutBtn));

        actions.appendChild(copyBtn);
        actions.appendChild(dropoutBtn);
        top.appendChild(nameSpan);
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

  els.createForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearMessages();

    const name = els.groupNameInput.value.trim();
    const budget = Number(els.groupBudgetInput.value);

    if (!name) {
      showError('Please enter a group name.');
      return;
    }
    if (!Number.isFinite(budget) || budget < 0) {
      showError('Please enter a valid non-negative budget.');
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
        tokens: null
      });

      els.createForm.reset();
      showStatus(`Created "${created.name}". Now add participants and any off-limits pairs.`);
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

    const raw = els.participantInput.value;
    const names = raw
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
    }
  });

  els.addOffLimitsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!state) return;
    clearMessages();

    const a = els.offLimitsA.value;
    const b = els.offLimitsB.value;

    if (!a || !b) {
      showError('Select two participants for an off-limits pair.');
      return;
    }
    if (a === b) {
      showError('Please choose two different participants.');
      return;
    }

    const alreadyExists = state.offLimits.some(
      (pair) => Array.isArray(pair) && ((pair[0] === a && pair[1] === b) || (pair[0] === b && pair[1] === a))
    );
    if (alreadyExists) {
      showError(`${a} and ${b} are already marked off-limits.`);
      return;
    }

    setBusy(true, els.addOffLimitsBtn, 'Saving...', 'Mark Off-Limits Pair');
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
      showStatus(`Marked ${a} and ${b} as off-limits.`);
      render();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false, els.addOffLimitsBtn, 'Saving...', 'Mark Off-Limits Pair');
    }
  });

  els.runDrawBtn.addEventListener('click', async () => {
    if (!state) return;
    clearMessages();

    setBusy(true, els.runDrawBtn, 'Drawing...', 'Run Secret Santa Draw');
    try {
      const result = await apiRequest(`/groups/${encodeURIComponent(state.groupId)}/draw`, {
        method: 'POST',
        headers: { 'x-organizer-token': state.organizerToken }
      });

      saveState({
        ...state,
        status: result.status,
        tokens: result.tokens
      });
      showStatus('Draw complete! Share each private link only with that participant.');
      render();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false, els.runDrawBtn, 'Drawing...', 'Run Secret Santa Draw');
    }
  });

  async function handleDropout(participant, buttonEl) {
    if (!state) return;
    clearMessages();

    const confirmed = window.confirm(
      `Remove ${participant} and run a minimal redraw for affected participants?`
    );
    if (!confirmed) return;

    setBusy(true, buttonEl, 'Redrawing...', 'Dropout & Redraw');
    try {
      const result = await apiRequest(`/groups/${encodeURIComponent(state.groupId)}/dropout`, {
        method: 'POST',
        headers: { 'x-organizer-token': state.organizerToken },
        body: { participant }
      });

      const nextTokens = { ...(state.tokens || {}) };
      delete nextTokens[participant];

      saveState({
        ...state,
        participants: state.participants.filter((p) => p !== participant),
        tokens: nextTokens
      });

      showStatus(
        `${result.removedParticipant} was removed and affected assignments were redrawn. Existing links remain valid.`
      );
      render();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false, buttonEl, 'Redrawing...', 'Dropout & Redraw');
    }
  }

  els.resetBtn.addEventListener('click', () => {
    clearMessages();
    saveState(null);
    render();
  });

  render();
})();
