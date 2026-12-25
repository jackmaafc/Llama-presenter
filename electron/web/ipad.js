(function () {
  'use strict';

  var STORAGE_PREFS_KEY = 'churchdesk.ipad.prefs.v1';
  var STORAGE_CACHE_KEY = 'churchdesk.ipad.offline.v1';

  var SHARP_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var FLAT_NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  var NOTE_MAP = {
    C: 0, 'B#': 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4,
    F: 5, 'E#': 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11
  };
  var CHORD_RE = /^([A-G][#b]?)((?:6\/9|maj|min|m|M|dim|aug|sus|add|no|alt|o|ø|°|\+|-|\d|\([^)]*\)|[#b]\d+)*)(?:\/([A-G][#b]?))?$/;

  function trNote(note, semitones, preferFlats) {
    var pc = NOTE_MAP[note.replace(/♭/g, 'b').replace(/♯/g, '#')];
    if (pc === undefined) return null;
    var arr = preferFlats ? FLAT_NOTES : SHARP_NOTES;
    return arr[((pc + semitones) % 12 + 12) % 12];
  }

  function trChord(chord, semitones, preferFlats) {
    var t = (chord || '').trim();
    if (!t || /^(n\.?c\.?|tacet|hold|break|rest)$/i.test(t)) return chord;
    var m = CHORD_RE.exec(t.replace(/♭/g, 'b').replace(/♯/g, '#'));
    if (!m) return chord;
    var root = trNote(m[1], semitones, preferFlats);
    if (!root) return chord;
    var out = root + (m[2] || '');
    if (m[3]) {
      var bass = trNote(m[3], semitones, preferFlats);
      if (!bass) return chord;
      out += '/' + bass;
    }
    return out;
  }

  function trLine(line, semitones, preferFlats) {
    return line.replace(/\[([^\]]+)\]/g, function (full, inner) {
      var next = trChord(inner, semitones, preferFlats);
      return next === inner ? full : '[' + next + ']';
    });
  }

  function parseChordLine(line) {
    var re = /\[([^\]]+)\]/g;
    var segs = [];
    var last = 0;
    var pending = null;
    var hasChords = false;
    var m;
    while ((m = re.exec(line)) !== null) {
      var before = line.slice(last, m.index);
      if (before.length > 0 || pending !== null) {
        segs.push({ chord: pending, text: before });
      }
      pending = m[1].trim();
      hasChords = true;
      last = re.lastIndex;
    }
    var tail = line.slice(last);
    if (tail.length > 0 || pending !== null) {
      segs.push({ chord: pending, text: tail });
    }
    if (segs.length === 0) segs.push({ chord: null, text: '' });
    return { segs: segs, hasChords: hasChords };
  }

  function loadJson(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  function defaultPrefs() {
    return {
      transpose: 0,
      preferFlats: false,
      fontSize: 20,
      showChords: true,
      selectedLangs: ['en'],
      syncOn: true
    };
  }

  var prefs = Object.assign(defaultPrefs(), loadJson(STORAGE_PREFS_KEY, {}));
  if (!Array.isArray(prefs.selectedLangs) || prefs.selectedLangs.length === 0) {
    prefs.selectedLangs = ['en'];
  }

  var offlineCache = loadJson(STORAGE_CACHE_KEY, null);

  var appState = {
    authenticated: false,
    pinRequired: false,
    songs: [],
    playlists: [],
    languages: [
      { code: 'en', label: 'English', nativeLabel: 'English' },
      { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்' },
      { code: 'ml', label: 'Malayalam', nativeLabel: 'മലയാളം' },
      { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' }
    ],
    liveState: {
      songId: null,
      songTitle: '',
      playlistId: null,
      playlistItemId: null,
      activeSlideIndex: null,
      sectionId: null,
      totalSlides: 0,
      cleared: true,
      updatedAt: 0
    },
    viewingSongId: null,
    playlistFilter: 'all',
    searchQuery: '',
    connected: false,
    offlineMode: false,
    sidebarOpen: window.innerWidth > 820
  };

  var sse = null;
  var reconnectTimer = null;
  var reconnectAttempt = 0;
  var lastAutoScrolledKey = '';

  function el(id) {
    return document.getElementById(id);
  }

  function persistPrefs() {
    saveJson(STORAGE_PREFS_KEY, prefs);
  }

  function setConnStatus(status) {
    var dot = el('conn-dot');
    var label = el('conn-label');
    var banner = el('offline-banner');
    var bannerText = el('offline-banner-text');

    dot.className = 'dot';
    if (status === 'live') {
      appState.connected = true;
      dot.classList.add('green');
      label.textContent = prefs.syncOn ? 'Live Sync' : 'Connected';
      banner.classList.add('hidden');
    } else if (status === 'offline') {
      appState.connected = false;
      dot.classList.add('amber');
      label.textContent = 'Offline';
      banner.classList.remove('hidden');
      bannerText.textContent = appState.offlineMode
        ? 'Offline copy active — live sync will resume automatically when Wi-Fi returns.'
        : 'Offline — reconnecting…';
    } else {
      appState.connected = false;
      dot.classList.add('amber');
      label.textContent = 'Connecting…';
      banner.classList.add('hidden');
    }
  }

  function formatTimestamp(iso) {
    if (!iso) return 'Unknown';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function renderOfflineMeta() {
    var metaEl = el('offline-meta');
    if (offlineCache && Array.isArray(offlineCache.songs)) {
      metaEl.textContent =
        offlineCache.songs.length +
        ' song' + (offlineCache.songs.length === 1 ? '' : 's') +
        ' cached • ' +
        formatTimestamp(offlineCache.savedAt);
    } else {
      metaEl.textContent = 'No offline copy saved yet.';
    }
  }

  function saveOfflineSnapshot(songs, playlists, languages) {
    offlineCache = {
      songs: songs,
      playlists: playlists,
      languages: languages,
      savedAt: new Date().toISOString()
    };
    saveJson(STORAGE_CACHE_KEY, offlineCache);
    renderOfflineMeta();
  }

  function showLogin(errorMsg) {
    el('app-view').classList.add('hidden');
    el('login-view').classList.remove('hidden');
    var errEl = el('login-error');
    if (errorMsg) {
      errEl.textContent = errorMsg;
      errEl.classList.remove('hidden');
    } else {
      errEl.classList.add('hidden');
    }
    var fallbackBtn = el('offline-fallback-btn');
    if (offlineCache && Array.isArray(offlineCache.songs) && offlineCache.songs.length > 0) {
      fallbackBtn.classList.remove('hidden');
    } else {
      fallbackBtn.classList.add('hidden');
    }
  }

  function showApp() {
    el('login-view').classList.add('hidden');
    el('app-view').classList.remove('hidden');
    el('signout-btn').classList.toggle('hidden', !appState.pinRequired);
    el('sidebar').classList.toggle('collapsed', !appState.sidebarOpen);
    syncToolbar();
    renderPlaylistOptions();
    renderSongList();
    renderCurrentSong();
    renderOfflineMeta();
  }

  function syncToolbar() {
    var syncBtn = el('sync-toggle');
    var backBtn = el('back-to-live');
    syncBtn.textContent = prefs.syncOn ? 'Sync ON' : 'Sync OFF';
    syncBtn.classList.toggle('active', prefs.syncOn);

    var liveSongDiffers =
      !appState.liveState.cleared &&
      (isScriptureLiveState(appState.liveState) ||
        (Boolean(appState.liveState.songId) && appState.liveState.songId !== appState.viewingSongId));

    backBtn.classList.toggle('hidden', prefs.syncOn && !liveSongDiffers);

    el('tr-reset').textContent = prefs.transpose > 0 ? '+' + prefs.transpose : String(prefs.transpose);
    el('acc-toggle').textContent = prefs.preferFlats ? 'b' : '#';
    el('chords-toggle').classList.toggle('active', prefs.showChords);

    if (appState.connected) {
      el('conn-label').textContent = prefs.syncOn ? 'Live Sync' : 'Connected';
    }
  }

  function getFilteredSongs() {
    var songs = appState.songs.slice();
    if (appState.playlistFilter !== 'all') {
      var pl = appState.playlists.find(function (p) { return p.id === appState.playlistFilter; });
      if (pl && Array.isArray(pl.items)) {
        var byId = {};
        songs.forEach(function (s) { byId[s.id] = s; });
        songs = pl.items.map(function (it) { return byId[it.songId]; }).filter(Boolean);
      }
    }
    var q = appState.searchQuery.trim().toLowerCase();
    if (!q) return songs;
    return songs.filter(function (s) {
      return (s.title || '').toLowerCase().indexOf(q) !== -1 ||
             (s.artist || '').toLowerCase().indexOf(q) !== -1;
    });
  }

  function renderPlaylistOptions() {
    var sel = el('playlist-select');
    var prev = appState.playlistFilter;
    sel.textContent = '';

    var allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'Full Library (' + appState.songs.length + ')';
    sel.appendChild(allOpt);

    appState.playlists.forEach(function (p) {
      var opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = 'Playlist: ' + p.name + ' (' + (p.items ? p.items.length : 0) + ')';
      sel.appendChild(opt);
    });

    if (prev !== 'all' && !appState.playlists.some(function (p) { return p.id === prev; })) {
      appState.playlistFilter = 'all';
    }
    sel.value = appState.playlistFilter;
  }

  function renderSongList() {
    var listEl = el('song-list');
    listEl.textContent = '';
    var items = getFilteredSongs();

    if (items.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.style.margin = '20px auto';
      empty.textContent = 'No songs match your search.';
      listEl.appendChild(empty);
      return;
    }

    items.forEach(function (song) {
      var btn = document.createElement('button');
      btn.type = 'button';
      var isSelected = song.id === appState.viewingSongId;
      var isLive = !appState.liveState.cleared && appState.liveState.songId === song.id;
      btn.className = 'song-item' + (isSelected ? ' selected' : '') + (isLive ? ' live' : '');

      var titleRow = document.createElement('span');
      titleRow.className = 'song-item-title';

      var tSpan = document.createElement('span');
      tSpan.textContent = song.title || song.id;
      titleRow.appendChild(tSpan);

      if (isLive) {
        var tag = document.createElement('span');
        tag.className = 'live-tag';
        tag.textContent = 'LIVE';
        titleRow.appendChild(tag);
      }

      var sub = document.createElement('span');
      sub.className = 'song-item-sub';
      var parts = [];
      if (song.key) parts.push('Key ' + trChord(song.key, prefs.transpose, prefs.preferFlats));
      if (song.artist) parts.push(song.artist);
      sub.textContent = parts.join(' • ') || 'Song';

      btn.appendChild(titleRow);
      btn.appendChild(sub);

      btn.addEventListener('click', function () {
        // Browsing another song automatically switches Sync OFF so the musician is never yanked away
        if (prefs.syncOn && song.id !== appState.liveState.songId) {
          prefs.syncOn = false;
          persistPrefs();
        }
        appState.viewingSongId = song.id;
        if (window.innerWidth <= 820) {
          appState.sidebarOpen = false;
          el('sidebar').classList.add('collapsed');
        }
        syncToolbar();
        renderSongList();
        renderCurrentSong();
      });

      listEl.appendChild(btn);
    });
  }

  function availableLangsForSong(song) {
    var seen = {};
    (song.slides || []).forEach(function (sl) {
      Object.keys(sl.lyricsByLang || {}).forEach(function (code) {
        if ((sl.lyricsByLang[code] || '').trim()) {
          seen[code] = true;
        }
      });
    });
    var list = Object.keys(seen);
    return list.length > 0 ? list : [song.primaryLang || 'en'];
  }

  function getLangLabel(code) {
    var found = appState.languages.find(function (l) { return l.code === code; });
    return found ? (found.nativeLabel || found.label) : code.toUpperCase();
  }

  function isScriptureLiveState(state) {
    if (!state || state.cleared) return false;
    if (state.songId && String(state.songId).indexOf('scripture:') === 0) return true;
    if (!state.songId && (state.reference || state.lyricsByLang)) return true;
    return false;
  }

  function renderCurrentSong() {
    var header = el('song-header');
    var container = el('sections-container');
    header.textContent = '';
    container.textContent = '';

    // Show live Scripture verse cleanly without crashing when songId is null or starts with scripture:
    if (prefs.syncOn && isScriptureLiveState(appState.liveState)) {
      var refLabel = appState.liveState.reference || appState.liveState.songTitle || 'Scripture';
      var titleRowS = document.createElement('div');
      titleRowS.className = 'song-title-row';
      var h1S = document.createElement('h1');
      h1S.className = 'song-title';
      h1S.textContent = refLabel;
      titleRowS.appendChild(h1S);
      var tagS = document.createElement('span');
      tagS.className = 'live-tag';
      tagS.textContent = 'LIVE SCRIPTURE';
      titleRowS.appendChild(tagS);
      header.appendChild(titleRowS);

      var cardS = document.createElement('section');
      cardS.className = 'section-card is-live';
      cardS.style.fontSize = prefs.fontSize + 'px';
      var byLang = appState.liveState.lyricsByLang || {};
      var langKeys = Object.keys(byLang).filter(function (c) { return (byLang[c] || '').trim(); });
      if (langKeys.length === 0) {
        var emptyVerse = document.createElement('div');
        emptyVerse.className = 'plain-line';
        emptyVerse.textContent = refLabel;
        cardS.appendChild(emptyVerse);
      } else {
        langKeys.forEach(function (code) {
          var blockS = document.createElement('div');
          blockS.className = 'lang-block';
          if (langKeys.length > 1) {
            var ltS = document.createElement('div');
            ltS.className = 'lang-tag';
            ltS.textContent = getLangLabel(code);
            blockS.appendChild(ltS);
          }
          var txtS = document.createElement('div');
          txtS.className = 'plain-line';
          txtS.textContent = byLang[code];
          blockS.appendChild(txtS);
          cardS.appendChild(blockS);
        });
      }
      var refFoot = document.createElement('div');
      refFoot.className = 'section-label';
      refFoot.style.marginTop = '12px';
      refFoot.textContent = '— ' + refLabel;
      cardS.appendChild(refFoot);
      container.appendChild(cardS);
      return;
    }

    var song = appState.songs.find(function (s) { return s.id === appState.viewingSongId; });
    if (!song) {
      var empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = appState.songs.length === 0
        ? 'No songs loaded yet. Open a song on ChurchDesk or tap Refresh Offline Copy.'
        : 'Waiting for a live song — or open the song list (☰) to pick any song.';
      container.appendChild(empty);
      return;
    }

    var titleRow = document.createElement('div');
    titleRow.className = 'song-title-row';

    var h1 = document.createElement('h1');
    h1.className = 'song-title';
    h1.textContent = song.title || song.id;
    titleRow.appendChild(h1);

    if (song.key) {
      var kp = document.createElement('span');
      kp.className = 'song-key-pill';
      var dispKey = trChord(song.key, prefs.transpose, prefs.preferFlats);
      kp.textContent = 'Key ' + dispKey + (prefs.transpose !== 0 ? ' (orig ' + song.key + ')' : '');
      titleRow.appendChild(kp);
    }
    header.appendChild(titleRow);

    var meta = document.createElement('div');
    meta.className = 'song-meta';
    if (song.tempo) {
      var tEl = document.createElement('span');
      tEl.textContent = 'Tempo ' + song.tempo + ' BPM';
      meta.appendChild(tEl);
    }
    if (song.artist) {
      var aEl = document.createElement('span');
      aEl.textContent = song.artist;
      meta.appendChild(aEl);
    }
    header.appendChild(meta);

    var availLangs = availableLangsForSong(song);
    if (availLangs.length > 1) {
      var langBar = document.createElement('div');
      langBar.className = 'lang-bar';
      var lbLabel = document.createElement('span');
      lbLabel.className = 'field-label';
      lbLabel.textContent = 'Languages:';
      langBar.appendChild(lbLabel);

      availLangs.forEach(function (code) {
        var btn = document.createElement('button');
        btn.type = 'button';
        var on = prefs.selectedLangs.indexOf(code) !== -1;
        btn.className = 'btn' + (on ? ' active' : '');
        btn.style.minHeight = '34px';
        btn.style.fontSize = '12.5px';
        btn.textContent = getLangLabel(code);
        btn.addEventListener('click', function () {
          var idx = prefs.selectedLangs.indexOf(code);
          if (idx !== -1) {
            if (prefs.selectedLangs.length > 1) {
              prefs.selectedLangs.splice(idx, 1);
            }
          } else {
            prefs.selectedLangs.push(code);
          }
          persistPrefs();
          renderCurrentSong();
        });
        langBar.appendChild(btn);
      });
      header.appendChild(langBar);
    }

    var activeLangs = prefs.selectedLangs.filter(function (c) { return availLangs.indexOf(c) !== -1; });
    if (activeLangs.length === 0) {
      activeLangs = [availLangs[0]];
    }

    var liveSlideEl = null;
    (song.slides || []).forEach(function (sl, idx) {
      var card = document.createElement('section');
      var isLiveCard =
        !appState.liveState.cleared &&
        appState.liveState.songId === song.id &&
        (appState.liveState.activeSlideIndex === idx ||
          (appState.liveState.activeSlideIndex === null && appState.liveState.sectionId === sl.sectionId));

      card.className = 'section-card' + (isLiveCard ? ' is-live' : '');
      card.style.fontSize = prefs.fontSize + 'px';
      card.setAttribute('data-slide-index', String(idx));

      var sHead = document.createElement('div');
      sHead.className = 'section-head';
      var lbl = document.createElement('span');
      lbl.className = 'section-label';
      lbl.textContent = sl.label || sl.type;
      sHead.appendChild(lbl);

      if (isLiveCard) {
        var liveBadge = document.createElement('span');
        liveBadge.className = 'live-tag';
        liveBadge.textContent = 'LIVE NOW';
        sHead.appendChild(liveBadge);
        liveSlideEl = card;
      }
      card.appendChild(sHead);

      activeLangs.forEach(function (code) {
        var raw = (sl.lyricsByLang && sl.lyricsByLang[code]) || '';
        if (!raw.trim()) return;
        var block = document.createElement('div');
        block.className = 'lang-block';

        if (activeLangs.length > 1) {
          var lt = document.createElement('div');
          lt.className = 'lang-tag';
          lt.textContent = getLangLabel(code);
          block.appendChild(lt);
        }

        var lines = raw.replace(/\r\n?/g, '\n').split('\n');
        lines.forEach(function (line) {
          if (!line.trim()) return;
          if (prefs.showChords) {
            var tr = trLine(line, prefs.transpose, prefs.preferFlats);
            var parsed = parseChordLine(tr);
            if (parsed.hasChords) {
              var row = document.createElement('div');
              row.className = 'chord-line';
              parsed.segs.forEach(function (seg) {
                var segEl = document.createElement('span');
                segEl.className = 'chord-seg';
                var chEl = document.createElement('span');
                chEl.className = 'chord';
                chEl.textContent = seg.chord || ' ';
                var txEl = document.createElement('span');
                txEl.className = 'lyric-text';
                txEl.textContent = seg.text || ' ';
                segEl.appendChild(chEl);
                segEl.appendChild(txEl);
                row.appendChild(segEl);
              });
              block.appendChild(row);
              return;
            }
          }
          var plain = document.createElement('div');
          plain.className = 'plain-line';
          plain.textContent = line.replace(/\[[^\]]+\]/g, '').replace(/[ \t]{2,}/g, ' ').trimEnd();
          block.appendChild(plain);
        });

        card.appendChild(block);
      });

      container.appendChild(card);
    });

    if (liveSlideEl && prefs.syncOn) {
      var scrollKey = song.id + ':' + String(appState.liveState.activeSlideIndex) + ':' + String(appState.liveState.updatedAt);
      if (scrollKey !== lastAutoScrolledKey) {
        lastAutoScrolledKey = scrollKey;
        liveSlideEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }

  function liveStateSignature(state) {
    if (!state || typeof state !== 'object') return '';
    return JSON.stringify({
      songId: state.songId || null,
      songTitle: state.songTitle || '',
      playlistId: state.playlistId || null,
      playlistItemId: state.playlistItemId || null,
      activeSlideIndex: state.cleared ? null : (state.activeSlideIndex !== undefined ? state.activeSlideIndex : null),
      sectionId: state.cleared ? null : (state.sectionId || null),
      totalSlides: state.totalSlides || 0,
      cleared: Boolean(state.cleared),
      reference: state.reference || null,
      lyricsByLang: state.lyricsByLang || null
    });
  }

  function applyLiveState(nextState, forceJump) {
    if (!nextState || typeof nextState !== 'object') return;
    var prevSig = liveStateSignature(appState.liveState);
    var nextSig = liveStateSignature(nextState);
    appState.liveState = nextState;

    if (!forceJump && prevSig === nextSig) {
      return;
    }

    if ((prefs.syncOn || forceJump) && nextState.songId && !isScriptureLiveState(nextState)) {
      if (appState.songs.some(function (s) { return s.id === nextState.songId; })) {
        appState.viewingSongId = nextState.songId;
      }
    } else if (!appState.viewingSongId && appState.songs.length > 0 && !isScriptureLiveState(nextState)) {
      appState.viewingSongId = appState.songs[0].id;
    }

    syncToolbar();
    renderSongList();
    renderCurrentSong();
  }

  async function fetchJson(url) {
    var res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
    if (res.status === 401) {
      var err = new Error('UNAUTHORIZED');
      err.code = 401;
      throw err;
    }
    if (!res.ok) {
      throw new Error('Request failed (' + res.status + ')');
    }
    return res.json();
  }

  async function loadLibraryData(alsoUpdateOfflineCache) {
    var results = await Promise.all([
      fetchJson('/api/songs'),
      fetchJson('/api/playlists'),
      fetchJson('/api/state')
    ]);
    var songsPayload = results[0];
    var playlistsPayload = results[1];
    var statePayload = results[2];

    appState.songs = Array.isArray(songsPayload.songs) ? songsPayload.songs : [];
    if (Array.isArray(songsPayload.languages) && songsPayload.languages.length > 0) {
      appState.languages = songsPayload.languages;
    }
    appState.playlists = Array.isArray(playlistsPayload.playlists) ? playlistsPayload.playlists : [];
    appState.offlineMode = false;

    if (alsoUpdateOfflineCache) {
      saveOfflineSnapshot(appState.songs, appState.playlists, appState.languages);
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'CACHE_REFRESH' });
      }
    }

    if (statePayload && (statePayload.songId || isScriptureLiveState(statePayload))) {
      applyLiveState(statePayload, prefs.syncOn);
    } else if (!appState.viewingSongId && appState.songs.length > 0) {
      appState.viewingSongId = appState.songs[0].id;
    }

    showApp();
  }

  function closeSse() {
    if (sse) {
      try { sse.close(); } catch (_) {}
      sse = null;
    }
    if (reconnectTimer) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function scheduleReconnect() {
    if (reconnectTimer) return;
    var delay = Math.min(30000, 1000 * Math.pow(1.6, reconnectAttempt));
    reconnectAttempt += 1;
    reconnectTimer = window.setTimeout(function () {
      reconnectTimer = null;
      connectStream();
    }, delay);
  }

  function connectStream() {
    closeSse();
    if (!appState.authenticated) return;
    setConnStatus(reconnectAttempt === 0 ? 'connecting' : 'offline');

    try {
      var source = new EventSource('/api/stream');
      sse = source;

      source.addEventListener('open', function () {
        reconnectAttempt = 0;
        appState.offlineMode = false;
        setConnStatus('live');
      });

      source.addEventListener('state', function (event) {
        try {
          var next = JSON.parse(event.data);
          applyLiveState(next, false);
        } catch (_) {}
      });

      source.addEventListener('library', function () {
        loadLibraryData(false).catch(function () {});
      });

      source.addEventListener('error', function () {
        try { source.close(); } catch (_) {}
        sse = null;
        setConnStatus('offline');
        // Verify session wasn't revoked (e.g. PIN changed)
        fetch('/api/auth/status', { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (status) {
            if (status && status.pinRequired && !status.authenticated) {
              closeSse();
              appState.authenticated = false;
              showLogin('Your session expired or the PIN was changed. Please sign in again.');
              return;
            }
            scheduleReconnect();
          })
          .catch(function () {
            scheduleReconnect();
          });
      });
    } catch (_) {
      setConnStatus('offline');
      scheduleReconnect();
    }
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(function () {
        // Non-fatal on HTTP or older browsers
      });
    }
  }

  function enterOfflineFallback() {
    if (!offlineCache || !Array.isArray(offlineCache.songs) || offlineCache.songs.length === 0) {
      return;
    }
    appState.songs = offlineCache.songs;
    appState.playlists = Array.isArray(offlineCache.playlists) ? offlineCache.playlists : [];
    if (Array.isArray(offlineCache.languages) && offlineCache.languages.length > 0) {
      appState.languages = offlineCache.languages;
    }
    appState.offlineMode = true;
    appState.viewingSongId = appState.songs[0].id;
    showApp();
    setConnStatus('offline');
  }

  async function bootstrap() {
    registerServiceWorker();
    try {
      var res = await fetch('/api/auth/status', { credentials: 'same-origin', cache: 'no-store' });
      var status = await res.json();
      appState.pinRequired = Boolean(status.pinRequired);
      appState.authenticated = Boolean(status.authenticated);

      if (!appState.authenticated) {
        showLogin('');
        return;
      }

      await loadLibraryData(true);
      connectStream();
    } catch (err) {
      if (err && err.code === 401) {
        showLogin('');
        return;
      }
      if (offlineCache && Array.isArray(offlineCache.songs) && offlineCache.songs.length > 0) {
        enterOfflineFallback();
      } else {
        showLogin('Cannot reach the ChurchDesk computer on Wi-Fi right now.');
      }
    }
  }

  // ---- Wire DOM events ----
  el('login-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var pin = el('pin-input').value.trim();
    var btn = el('login-submit');
    var errEl = el('login-error');
    errEl.classList.add('hidden');
    btn.disabled = true;

    try {
      var res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ pin: pin })
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) {
        errEl.textContent = data.error || 'Incorrect PIN. Please try again.';
        errEl.classList.remove('hidden');
        el('pin-input').select();
        return;
      }
      el('pin-input').value = '';
      appState.authenticated = true;
      appState.pinRequired = Boolean(data.pinRequired);
      await loadLibraryData(true);
      connectStream();
    } catch (_) {
      errEl.textContent = 'Could not reach ChurchDesk. Check Wi-Fi and try again.';
      errEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
    }
  });

  el('offline-fallback-btn').addEventListener('click', function () {
    enterOfflineFallback();
  });

  el('signout-btn').addEventListener('click', async function () {
    closeSse();
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    } catch (_) {}
    appState.authenticated = false;
    showLogin('');
  });

  el('drawer-toggle').addEventListener('click', function () {
    appState.sidebarOpen = !appState.sidebarOpen;
    el('sidebar').classList.toggle('collapsed', !appState.sidebarOpen);
  });

  el('sync-toggle').addEventListener('click', function () {
    prefs.syncOn = !prefs.syncOn;
    persistPrefs();
    if (prefs.syncOn && (appState.liveState.songId || isScriptureLiveState(appState.liveState))) {
      applyLiveState(appState.liveState, true);
    } else {
      syncToolbar();
    }
  });

  el('back-to-live').addEventListener('click', function () {
    prefs.syncOn = true;
    persistPrefs();
    lastAutoScrolledKey = '';
    if (appState.liveState.songId || isScriptureLiveState(appState.liveState)) {
      applyLiveState(appState.liveState, true);
    } else {
      syncToolbar();
    }
  });

  el('tr-down').addEventListener('click', function () {
    prefs.transpose = Math.max(-12, prefs.transpose - 1);
    persistPrefs();
    syncToolbar();
    renderSongList();
    renderCurrentSong();
  });

  el('tr-up').addEventListener('click', function () {
    prefs.transpose = Math.min(12, prefs.transpose + 1);
    persistPrefs();
    syncToolbar();
    renderSongList();
    renderCurrentSong();
  });

  el('tr-reset').addEventListener('click', function () {
    prefs.transpose = 0;
    persistPrefs();
    syncToolbar();
    renderSongList();
    renderCurrentSong();
  });

  el('acc-toggle').addEventListener('click', function () {
    prefs.preferFlats = !prefs.preferFlats;
    persistPrefs();
    syncToolbar();
    renderSongList();
    renderCurrentSong();
  });

  el('font-down').addEventListener('click', function () {
    prefs.fontSize = Math.max(13, prefs.fontSize - 2);
    persistPrefs();
    renderCurrentSong();
  });

  el('font-up').addEventListener('click', function () {
    prefs.fontSize = Math.min(36, prefs.fontSize + 2);
    persistPrefs();
    renderCurrentSong();
  });

  el('chords-toggle').addEventListener('click', function () {
    prefs.showChords = !prefs.showChords;
    persistPrefs();
    syncToolbar();
    renderCurrentSong();
  });

  el('playlist-select').addEventListener('change', function (e) {
    appState.playlistFilter = e.target.value || 'all';
    renderSongList();
  });

  el('search-input').addEventListener('input', function (e) {
    appState.searchQuery = e.target.value || '';
    renderSongList();
  });

  el('refresh-offline-btn').addEventListener('click', async function () {
    var btn = el('refresh-offline-btn');
    var original = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Saving offline copy…';
    try {
      await loadLibraryData(true);
      btn.textContent = 'Offline Copy Updated!';
      window.setTimeout(function () {
        btn.textContent = original;
        btn.disabled = false;
      }, 1800);
    } catch (err) {
      if (err && err.code === 401) {
        btn.textContent = original;
        btn.disabled = false;
        showLogin('Please enter the PIN to refresh your offline copy.');
        return;
      }
      btn.textContent = 'Offline — using saved copy';
      window.setTimeout(function () {
        btn.textContent = original;
        btn.disabled = false;
      }, 2200);
    }
  });

  window.addEventListener('online', function () {
    if (appState.authenticated && !sse) {
      reconnectAttempt = 0;
      connectStream();
      loadLibraryData(false).catch(function () {});
    }
  });

  window.addEventListener('offline', function () {
    setConnStatus('offline');
  });

  bootstrap();
})();
