(function () {
  'use strict';

  var params = new URLSearchParams(window.location.search || '');
  var token = (params.get('token') || '').trim();

  var bottomDock = document.getElementById('lt-bottom-dock');
  var bandEl = document.getElementById('lower3rd-band');
  var contentEl = document.getElementById('lower3rd-content');
  var speakerCardEl = document.getElementById('speaker-card');
  var speakerAccentEl = document.getElementById('speaker-accent');
  var speakerTitleEl = document.getElementById('speaker-title');
  var speakerSubtitleEl = document.getElementById('speaker-subtitle');
  var messagesLayerEl = document.getElementById('stream-messages');
  var propsLayerEl = document.getElementById('stream-props');

  var eventSource = null;
  var reconnectTimer = null;
  var backoffMs = 1000;
  var lastPayload = null;

  function withToken(pathname) {
    if (!token) return pathname;
    return pathname + '?token=' + encodeURIComponent(token);
  }

  function clearChildren(el) {
    if (!el) return;
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function hexToRgba(hex, opacity) {
    var clean = typeof hex === 'string' ? hex.trim() : '#141418';
    var m3 = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.exec(clean);
    var r = 20;
    var g = 20;
    var b = 24;
    if (m3) {
      r = parseInt(m3[1] + m3[1], 16);
      g = parseInt(m3[2] + m3[2], 16);
      b = parseInt(m3[3] + m3[3], 16);
    } else {
      var m6 = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(clean);
      if (m6) {
        r = parseInt(m6[1], 16);
        g = parseInt(m6[2], 16);
        b = parseInt(m6[3], 16);
      }
    }
    var alpha = typeof opacity === 'number' && isFinite(opacity)
      ? Math.max(0, Math.min(1, opacity))
      : 0.84;
    return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
  }

  function clearAllOverlays() {
    lastPayload = null;
    if (bandEl) {
      bandEl.classList.add('is-hidden');
    }
    if (speakerCardEl) {
      speakerCardEl.classList.add('is-hidden');
    }
    clearChildren(contentEl);
    if (speakerTitleEl) speakerTitleEl.textContent = '';
    if (speakerSubtitleEl) speakerSubtitleEl.textContent = '';
    clearChildren(messagesLayerEl);
    clearChildren(propsLayerEl);
  }

  function buildFontMap(languages) {
    var map = {};
    if (Array.isArray(languages)) {
      for (var i = 0; i < languages.length; i += 1) {
        var lang = languages[i];
        if (lang && lang.code && lang.fontFamily) {
          map[String(lang.code).toLowerCase()] = String(lang.fontFamily);
        }
      }
    }
    return map;
  }

  function appendLineWithOptionalChords(lineEl, text, accentColor) {
    var re = /\[([^\]]+)\]/g;
    var lastIdx = 0;
    var match;
    while ((match = re.exec(text)) !== null) {
      if (match.index > lastIdx) {
        lineEl.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
      }
      var chordSpan = document.createElement('span');
      chordSpan.className = 'lt-chord-tag';
      chordSpan.textContent = match[1];
      if (accentColor) {
        chordSpan.style.color = accentColor;
      }
      lineEl.appendChild(chordSpan);
      lastIdx = re.lastIndex;
    }
    if (lastIdx < text.length) {
      lineEl.appendChild(document.createTextNode(text.slice(lastIdx)));
    }
  }

  function applyTransitionClass(el, transition, transitionMs) {
    el.classList.remove('trans-fade', 'trans-cut', 'trans-slide-up');
    if (transition === 'cut') {
      el.classList.add('trans-cut');
      el.style.transitionDuration = '0ms';
    } else if (transition === 'slide-up') {
      el.classList.add('trans-slide-up');
      el.style.transitionDuration = String(transitionMs) + 'ms';
    } else {
      el.classList.add('trans-fade');
      el.style.transitionDuration = String(transitionMs) + 'ms';
    }
  }

  function renderOverlayLayer(containerEl, items) {
    clearChildren(containerEl);
    if (!containerEl || !Array.isArray(items) || items.length === 0) return;

    for (var i = 0; i < items.length; i += 1) {
      var item = items[i];
      if (!item || !item.text) continue;
      var box = document.createElement('div');
      box.className = 'overlay-banner';
      var pos = String(item.position || 'top').toLowerCase();
      if (
        pos === 'top' ||
        pos === 'center' ||
        pos === 'bottom' ||
        pos === 'bottom-bar' ||
        pos === 'top-left' ||
        pos === 'top-right' ||
        pos === 'bottom-left' ||
        pos === 'bottom-right'
      ) {
        box.classList.add('overlay-pos-' + pos);
      } else {
        box.classList.add('overlay-pos-top');
      }
      box.style.color = item.textColor || '#FDF7E8';
      box.style.backgroundColor = hexToRgba(item.bgColor || '#191818', item.bgOpacity);
      var scale = typeof item.fontScale === 'number' && isFinite(item.fontScale)
        ? Math.max(0.6, Math.min(2.0, item.fontScale))
        : 1;
      box.style.fontSize = String(Math.round(24 * scale)) + 'px';
      box.textContent = item.text;
      containerEl.appendChild(box);
    }
  }

  function renderSpeakerCard(card, transition, transitionMs) {
    if (!speakerCardEl) return;
    applyTransitionClass(speakerCardEl, transition, transitionMs);
    if (!card || !card.title) {
      speakerCardEl.classList.add('is-hidden');
      return;
    }
    if (speakerAccentEl) {
      speakerAccentEl.style.backgroundColor = card.accentColor || '#FCDF50';
    }
    if (speakerTitleEl) {
      speakerTitleEl.textContent = card.title;
    }
    if (speakerSubtitleEl) {
      speakerSubtitleEl.textContent = card.subtitle || '';
      speakerSubtitleEl.style.display = card.subtitle ? 'block' : 'none';
    }
    speakerCardEl.classList.remove('is-hidden');
  }

  function renderPayload(payload) {
    if (!payload || typeof payload !== 'object') {
      clearAllOverlays();
      return;
    }
    lastPayload = payload;

    var lt = payload.lowerThird || {};
    var bottomMargin = typeof lt.bottomMarginPx === 'number' ? lt.bottomMarginPx : 42;
    var sideMargin = typeof lt.sideMarginPx === 'number' ? lt.sideMarginPx : 56;
    var position = lt.position || 'bottom-center';
    var bandStyle = lt.bandStyle || 'clean-bar';
    var transition = lt.transition || 'fade';
    var transitionMs = typeof lt.transitionMs === 'number' ? lt.transitionMs : 280;

    if (bottomDock) {
      bottomDock.classList.remove('pos-bottom-center', 'pos-bottom-left', 'pos-bottom-right', 'pos-bottom-full');
      bottomDock.classList.add('pos-' + position);
      bottomDock.style.bottom = String(bottomMargin) + 'px';
      bottomDock.style.left = String(sideMargin) + 'px';
      bottomDock.style.right = String(sideMargin) + 'px';
    }

    if (payload.streamBlanked) {
      clearAllOverlays();
      return;
    }

    var look = payload.look || { showLyrics: true, showMessages: true, showProps: true, showChords: false };
    renderOverlayLayer(messagesLayerEl, look.showMessages ? payload.messages : []);
    renderOverlayLayer(propsLayerEl, look.showProps ? payload.props : []);
    renderSpeakerCard(payload.activeSpeakerCard || null, transition, transitionMs);

    if (!bandEl || !contentEl) return;

    bandEl.classList.remove(
      'band-clean-bar',
      'band-glass-pill',
      'band-accent-left',
      'band-solid-strip',
      'band-minimal-shadow'
    );
    bandEl.classList.add('band-' + bandStyle);
    applyTransitionClass(bandEl, transition, transitionMs);

    var align = lt.textAlign === 'left' || lt.textAlign === 'right' ? lt.textAlign : 'center';
    bandEl.style.textAlign = align;

    var plateEnabled = lt.plateEnabled !== false && bandStyle !== 'minimal-shadow';
    if (plateEnabled) {
      bandEl.style.backgroundColor = hexToRgba(lt.bgColor || '#141418', lt.plateOpacity);
      var radius = bandStyle === 'glass-pill'
        ? Math.max(20, typeof lt.plateRadius === 'number' ? lt.plateRadius : 24)
        : (typeof lt.plateRadius === 'number' ? lt.plateRadius : 12);
      bandEl.style.borderRadius = String(radius) + 'px';
      bandEl.style.backdropFilter = lt.blurBackdrop !== false ? 'blur(12px)' : 'none';
      bandEl.style.borderColor = 'rgba(255, 255, 255, 0.14)';
    } else {
      bandEl.style.backgroundColor = 'transparent';
      bandEl.style.borderRadius = '0px';
      bandEl.style.backdropFilter = 'none';
      bandEl.style.borderColor = 'transparent';
    }

    if (bandStyle === 'accent-left') {
      bandEl.style.borderLeftColor = lt.accentColor || '#FCDF50';
    } else if (bandStyle === 'solid-strip') {
      bandEl.style.borderTopColor = lt.accentColor || '#FCDF50';
    }

    var shouldShowSlide = Boolean(
      !payload.cleared &&
      lt.enabled !== false &&
      look.showLyrics !== false &&
      payload.slide &&
      payload.slide.lyricsByLang
    );

    if (!shouldShowSlide) {
      bandEl.classList.add('is-hidden');
      clearChildren(contentEl);
      return;
    }

    clearChildren(contentEl);
    var slide = payload.slide;
    var fontScale = typeof lt.fontScale === 'number' && isFinite(lt.fontScale) ? lt.fontScale : 1.0;
    var maxLines = typeof lt.maxLines === 'number' && isFinite(lt.maxLines) ? Math.max(1, Math.round(lt.maxLines)) : 4;
    var fontMap = buildFontMap(payload.languages);

    if (lt.showReference !== false && slide.reference) {
      var refEl = document.createElement('div');
      refEl.className = 'lt-reference';
      refEl.textContent = slide.reference;
      refEl.style.color = lt.referenceColor || '#FCDF50';
      refEl.style.fontSize = String(Math.round(18 * fontScale)) + 'px';
      contentEl.appendChild(refEl);
    }

    var selectedLangs = Array.isArray(lt.languages) && lt.languages.length > 0 ? lt.languages : ['en'];
    var lyricsMap = slide.lyricsByLang || {};
    var renderedAny = false;

    function appendLangBlock(langCode, isPrimary) {
      var rawText = lyricsMap[langCode];
      if (typeof rawText !== 'string' || !rawText.trim()) return false;
      var lines = rawText
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .filter(function (l) { return l.trim().length > 0; })
        .slice(0, maxLines);
      if (lines.length === 0) return false;

      var block = document.createElement('div');
      block.className = 'lt-lang-block';
      var family = fontMap[String(langCode).toLowerCase()];
      if (family) {
        block.style.fontFamily = family;
      }
      var lineColor = isPrimary ? (lt.textColor || '#FDF7E8') : (lt.secondaryColor || '#F5E5A4');
      var basePx = isPrimary ? 32 : 25;

      for (var li = 0; li < lines.length; li += 1) {
        var lineEl = document.createElement('div');
        lineEl.className = isPrimary ? 'lt-line' : 'lt-line lt-line-secondary';
        lineEl.style.color = lineColor;
        lineEl.style.fontSize = String(Math.round(basePx * fontScale)) + 'px';
        if (lt.showChords || look.showChords) {
          appendLineWithOptionalChords(lineEl, lines[li], lt.accentColor || '#FCDF50');
        } else {
          lineEl.textContent = lines[li];
        }
        block.appendChild(lineEl);
      }

      contentEl.appendChild(block);
      return true;
    }

    for (var idx = 0; idx < selectedLangs.length; idx += 1) {
      if (appendLangBlock(selectedLangs[idx], !renderedAny)) {
        renderedAny = true;
      }
    }

    // Fallback to first available language if selected language has no text on this slide
    if (!renderedAny) {
      var keys = Object.keys(lyricsMap);
      for (var k = 0; k < keys.length; k += 1) {
        if (appendLangBlock(keys[k], true)) {
          renderedAny = true;
          break;
        }
      }
    }

    if (!renderedAny) {
      bandEl.classList.add('is-hidden');
      return;
    }

    bandEl.classList.remove('is-hidden');
  }

  function scheduleReconnect() {
    if (reconnectTimer) return;
    var delay = backoffMs;
    backoffMs = Math.min(8000, backoffMs * 2);
    reconnectTimer = window.setTimeout(function () {
      reconnectTimer = null;
      connect();
    }, delay);
  }

  function closeEventSource() {
    if (eventSource) {
      try {
        eventSource.close();
      } catch (_) {
        // Ignore close error
      }
      eventSource = null;
    }
  }

  function fetchCurrentState() {
    return window.fetch(withToken('/api/stream/state'), { cache: 'no-store' })
      .then(function (res) {
        if (res.status === 401 || res.status === 403) {
          clearAllOverlays();
          throw new Error('unauthorized');
        }
        if (!res.ok) {
          throw new Error('http_' + String(res.status));
        }
        return res.json();
      })
      .then(function (payload) {
        backoffMs = 1000;
        renderPayload(payload);
        return true;
      });
  }

  function openSse() {
    closeEventSource();
    var es = new window.EventSource(withToken('/api/stream/events'));
    eventSource = es;

    es.addEventListener('open', function () {
      backoffMs = 1000;
    });

    es.addEventListener('state', function (ev) {
      try {
        var parsed = JSON.parse(ev.data);
        renderPayload(parsed);
      } catch (_) {
        // Ignore malformed SSE JSON
      }
    });

    es.onerror = function () {
      closeEventSource();
      // Probe state endpoint to check if token was revoked (401 -> immediately clear stale overlays)
      fetchCurrentState()
        .then(function () {
          scheduleReconnect();
        })
        .catch(function () {
          scheduleReconnect();
        });
    };
  }

  function connect() {
    fetchCurrentState()
      .then(function () {
        openSse();
      })
      .catch(function () {
        scheduleReconnect();
      });
  }

  // Re-render cleanly if window resizes
  window.addEventListener('resize', function () {
    if (lastPayload) {
      renderPayload(lastPayload);
    }
  });

  connect();
})();
