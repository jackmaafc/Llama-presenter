(function () {
  const loginView = document.getElementById('login-view');
  const controlView = document.getElementById('control-view');
  const loginForm = document.getElementById('login-form');
  const pinInput = document.getElementById('pin-input');
  const loginError = document.getElementById('login-error');
  const logoutBtn = document.getElementById('logout-btn');
  const songTitleEl = document.getElementById('song-title');
  const connStatusEl = document.getElementById('conn-status');
  const slideMetaEl = document.getElementById('slide-meta');
  const slideTextEl = document.getElementById('slide-text');
  const nextTextEl = document.getElementById('next-text');
  const looksRowEl = document.getElementById('looks-row');
  const timerLabelEl = document.getElementById('timer-label');
  const timerValueEl = document.getElementById('timer-value');
  const timerToggleBtn = document.getElementById('timer-toggle');
  const slidesGridEl = document.getElementById('slides-grid');
  const playlistTitleEl = document.getElementById('playlist-title');
  const playlistListEl = document.getElementById('playlist-list');
  const blankAudienceBtn = document.getElementById('blank-audience');
  const blankStreamBtn = document.getElementById('blank-stream');
  const blankStageBtn = document.getElementById('blank-stage');
  const stageMsgForm = document.getElementById('stage-msg-form');
  const stageMsgInput = document.getElementById('stage-msg-input');

  let es = null;
  let lastState = null;

  function formatTimer(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }

  function showError(msg) {
    if (!msg) {
      loginError.classList.add('hidden');
      loginError.textContent = '';
      return;
    }
    loginError.textContent = msg;
    loginError.classList.remove('hidden');
  }

  async function sendCmd(payload) {
    try {
      const res = await fetch('/api/remote/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        enterLogin();
      }
    } catch {
      connStatusEl.textContent = 'Offline — retrying…';
      connStatusEl.classList.add('offline');
    }
  }

  function renderState(state) {
    lastState = state;
    songTitleEl.textContent = state.songTitle || 'Ready';
    if (state.cleared || state.activeSlideIndex === null) {
      slideMetaEl.textContent = 'CLEARED';
      slideTextEl.textContent = 'Outputs are currently clear';
    } else {
      slideMetaEl.textContent =
        (state.currentLabel || 'Slide') +
        ' · ' +
        (state.activeSlideIndex + 1) +
        ' / ' +
        (state.totalSlides || 1);
      slideTextEl.textContent = state.currentText || '';
    }
    nextTextEl.textContent = state.nextText ? 'Next: ' + state.nextText : '';

    // Blank status buttons
    const blankMap = { audience: blankAudienceBtn, stream: blankStreamBtn, stage: blankStageBtn };
    Object.values(blankMap).forEach((b) => b.classList.remove('btn-active-blank'));
    if (Array.isArray(state.outputs)) {
      state.outputs.forEach((o) => {
        const key = String(o.category || '').toLowerCase();
        if (blankMap[key] && o.blanked) {
          blankMap[key].classList.add('btn-active-blank');
        }
      });
    }

    // Timer
    timerLabelEl.textContent = state.timerLabel || 'Stage Timer';
    timerValueEl.textContent = formatTimer(state.timerRemainingSec);
    timerToggleBtn.textContent = state.timerRunning ? 'Pause' : 'Start';

    // Looks A-D (safe DOM creation only)
    looksRowEl.textContent = '';
    const slots = Array.isArray(state.lookSlots) ? state.lookSlots : [];
    slots.forEach((s, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn' + (s.lookId && s.lookId === state.activeLookId ? ' btn-accent' : '');
      btn.textContent = s.slot;
      btn.title = s.name || s.slot;
      btn.disabled = !s.lookId;
      btn.addEventListener('click', () => sendCmd({ type: 'recall-look', slotIndex: idx }));
      looksRowEl.appendChild(btn);
    });

    // Slides grid
    slidesGridEl.textContent = '';
    const slideLabels = Array.isArray(state.slideLabels) ? state.slideLabels : [];
    slideLabels.forEach((sl) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'slide-chip' + (!state.cleared && state.activeSlideIndex === sl.index ? ' active' : '');
      const lbl = document.createElement('div');
      lbl.className = 'slide-chip-label';
      lbl.textContent = (sl.index + 1) + '. ' + (sl.label || 'Slide');
      const prev = document.createElement('div');
      prev.className = 'slide-chip-preview';
      prev.textContent = sl.preview || '';
      btn.appendChild(lbl);
      btn.appendChild(prev);
      btn.addEventListener('click', () => sendCmd({ type: 'goto-slide', index: sl.index }));
      slidesGridEl.appendChild(btn);
    });

    // Playlist items
    playlistTitleEl.textContent = state.playlistName || 'Playlist';
    playlistListEl.textContent = '';
    const plItems = Array.isArray(state.playlistItems) ? state.playlistItems : [];
    plItems.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'playlist-item' + (item.active ? ' active' : '');
      btn.textContent = item.title || item.songId;
      btn.addEventListener('click', () =>
        sendCmd({
          type: 'select-playlist-item',
          playlistId: state.playlistName || 'default',
          itemId: item.id,
        }),
      );
      playlistListEl.appendChild(btn);
    });
  }

  function connectEvents() {
    if (es) es.close();
    es = new EventSource('/api/remote/events');
    es.addEventListener('state', (ev) => {
      connStatusEl.textContent = 'Connected';
      connStatusEl.classList.remove('offline');
      try {
        renderState(JSON.parse(ev.data));
      } catch {
        // Ignore malformed event
      }
    });
    es.onerror = () => {
      connStatusEl.textContent = 'Reconnecting…';
      connStatusEl.classList.add('offline');
    };
  }

  function enterControl() {
    loginView.classList.add('hidden');
    controlView.classList.remove('hidden');
    showError('');
    connectEvents();
  }

  function enterLogin() {
    if (es) {
      es.close();
      es = null;
    }
    controlView.classList.add('hidden');
    loginView.classList.remove('hidden');
    pinInput.value = '';
  }

  loginForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    showError('');
    try {
      const res = await fetch('/api/remote/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput.value.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showError(data.error || 'Could not sign in.');
        return;
      }
      enterControl();
    } catch {
      showError('Cannot reach ChurchDesk on this Wi-Fi.');
    }
  });

  logoutBtn.addEventListener('click', async () => {
    await fetch('/api/remote/logout', { method: 'POST' }).catch(() => {});
    enterLogin();
  });

  document.getElementById('prev-btn').addEventListener('click', () => sendCmd({ type: 'prev-slide' }));
  document.getElementById('next-btn').addEventListener('click', () => sendCmd({ type: 'next-slide' }));
  document.getElementById('clear-lyrics-btn').addEventListener('click', () => sendCmd({ type: 'clear-lyrics' }));
  document.getElementById('clear-all-btn').addEventListener('click', () => sendCmd({ type: 'clear-everything' }));
  blankAudienceBtn.addEventListener('click', () => sendCmd({ type: 'toggle-blank', target: 'audience' }));
  blankStreamBtn.addEventListener('click', () => sendCmd({ type: 'toggle-blank', target: 'stream' }));
  blankStageBtn.addEventListener('click', () => sendCmd({ type: 'toggle-blank', target: 'stage' }));
  document.getElementById('timer-minus').addEventListener('click', () => sendCmd({ type: 'timer-action', action: 'minus-1m' }));
  document.getElementById('timer-plus').addEventListener('click', () => sendCmd({ type: 'timer-action', action: 'plus-1m' }));
  document.getElementById('timer-reset').addEventListener('click', () => sendCmd({ type: 'timer-action', action: 'reset' }));
  timerToggleBtn.addEventListener('click', () =>
    sendCmd({
      type: 'timer-action',
      action: lastState && lastState.timerRunning ? 'pause' : 'start',
    }),
  );

  stageMsgForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const text = stageMsgInput.value.trim();
    if (!text) return;
    sendCmd({ type: 'stage-message', text });
    stageMsgInput.value = '';
  });
  document.getElementById('stage-msg-clear').addEventListener('click', () => {
    sendCmd({ type: 'stage-message', text: '', clear: true });
    stageMsgInput.value = '';
  });

  fetch('/api/remote/session')
    .then((r) => r.json())
    .then((d) => {
      if (d && d.authenticated) enterControl();
      else {
        enterLogin();
        if (d && !d.hasPin) showError('Set a Remote PIN inside ChurchDesk on your computer first.');
      }
    })
    .catch(() => enterLogin());
})();
