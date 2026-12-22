// Runs inside YouTube pages (the page's own JavaScript world, so it can use
// YouTube's player API). Pops the video out into a Document Picture-in-Picture
// window with its own controls and YouTube's keyboard shortcuts.
//
// How it stays open across a playlist: only YouTube's <video> element is moved
// into the pop-out. YouTube keeps loading each next video into that same
// element, so the pop-out never has to be re-opened.

(function () {
  'use strict';
  if (window.__popoutPlayer) return;              // already running in this page
  const core = window.__popoutCore;
  if (!core) return;

  const BUTTON_ID = 'popout-player-button';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const HIDE_CONTROLS_MS = 2500;
  const POLL_MS = 250;
  const SKIP_AD_SELECTORS = ['.ytp-skip-ad-button', '.ytp-ad-skip-button-modern', '.ytp-ad-skip-button'];

  let session = null;       // the open pop-out
  let lastToggle = 0;

  const getPlayer = () => document.getElementById('movie_player');
  const playerVideo = (player) => player && player.querySelector('video');
  const visible = (node) => !!node && node.offsetParent !== null;

  // YouTube's own captions button knows whether this video has captions.
  function captionsState(player) {
    const button = player.querySelector('.ytp-subtitles-button');
    if (!button) return { available: true, on: !!player.isSubtitlesOn() };
    const available = !/unavailable/i.test(button.getAttribute('aria-label') || '');
    return { available, on: available && button.getAttribute('aria-pressed') === 'true' };
  }

  // YouTube pauses with "Continue watching?" when it sees no activity in its
  // tab. Activity in the pop-out is activity too, so it is reported to YouTube
  // through the timestamp YouTube keeps for that.
  let lastActivityMark = 0;
  function markActive() {
    const now = Date.now();
    if (now - lastActivityMark < 1000) return;
    lastActivityMark = now;
    if (typeof window._lact === 'number') window._lact = now;
  }

  // ---------------------------------------------------------------- icons

  // Simple shapes drawn for this extension (24 x 24 grid).
  const ICONS = {
    play: [['path', { d: 'M8 5v14l11-7z' }]],
    pause: [['path', { d: 'M6 5h4v14H6zM14 5h4v14h-4z' }]],
    next: [['path', { d: 'M6 6l8.5 6L6 18zM16 6h2v12h-2z' }]],
    previous: [['path', { d: 'M6 6h2v12H6zM9.5 12L18 6v12z' }]],
    back10: [
      ['path', { d: 'M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z' }],
      ['text', { x: '12', y: '16.2', 'font-size': '6.5', 'font-weight': '700', 'text-anchor': 'middle', 'font-family': 'Arial, sans-serif' }, '10'],
    ],
    forward10: [
      ['path', { d: 'M12 5V2l5 4-5 4V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z' }],
      ['text', { x: '12', y: '16.2', 'font-size': '6.5', 'font-weight': '700', 'text-anchor': 'middle', 'font-family': 'Arial, sans-serif' }, '10'],
    ],
    volume: [
      ['path', { d: 'M4 9v6h4l5 4V5L8 9z' }],
      ['path', { d: 'M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' }],
    ],
    muted: [
      ['path', { d: 'M4 9v6h4l5 4V5L8 9z' }],
      ['path', { d: 'M16 9.5l5 5M21 9.5l-5 5', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' }],
    ],
    captions: [
      ['rect', { x: '3', y: '5', width: '18', height: '14', rx: '2.5', fill: 'none', stroke: 'currentColor', 'stroke-width': '2' }],
      ['text', { x: '12', y: '15', 'font-size': '7', 'font-weight': '700', 'text-anchor': 'middle', 'font-family': 'Arial, sans-serif' }, 'CC'],
    ],
    popout: [
      ['rect', { x: '3', y: '5', width: '18', height: '14', rx: '2', fill: 'none', stroke: 'currentColor', 'stroke-width': '2' }],
      ['rect', { x: '11.5', y: '11', width: '7.5', height: '6', rx: '1' }],
    ],
  };

  function icon(doc, name) {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('aria-hidden', 'true');
    for (const [tag, attrs, text] of ICONS[name]) {
      const node = doc.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      if (text) node.textContent = text;
      svg.append(node);
    }
    return svg;
  }

  function setIcon(button, name) {
    button.replaceChildren(icon(button.ownerDocument, name));
  }

  // Elements are built with DOM calls, never innerHTML: YouTube enforces
  // Trusted Types, which rejects HTML strings.
  function el(doc, tag, props = {}, children = []) {
    const node = doc.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'text') node.textContent = v;
      else node.setAttribute(k, v);
    }
    node.append(...children);
    return node;
  }

  // Constructed style sheets are not blocked by a page's style rules (CSP).
  function addStyles(doc, css) {
    const win = doc.defaultView;
    const sheet = new win.CSSStyleSheet();
    sheet.replaceSync(css);
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
  }

  // ---------------------------------------------------------------- the page

  const PAGE_CSS = `
    .popout-player-button svg { width: 60%; height: 60%; margin: 20%; }
    .popout-player-placeholder {
      position: absolute; inset: 0; z-index: 10; display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 12px; background: #000;
      color: #fff; font: 500 16px Roboto, Arial, sans-serif; pointer-events: none;
    }
    .popout-player-placeholder button {
      pointer-events: auto; cursor: pointer; border: 1px solid #fff6; border-radius: 18px;
      background: #ffffff1a; color: #fff; font: 500 14px Roboto, Arial, sans-serif; padding: 8px 16px;
    }
    .popout-player-placeholder button:hover { background: #ffffff33; }
    .popout-player-notice {
      position: absolute; top: 12px; left: 50%; transform: translateX(-50%); z-index: 70;
      background: #000c; color: #fff; padding: 8px 14px; border-radius: 6px;
      font: 500 14px Roboto, Arial, sans-serif; pointer-events: none;
    }
  `;
  addStyles(document, PAGE_CSS);

  function notice(message) {
    const player = getPlayer();
    if (!player) return;
    player.querySelector('.popout-player-notice')?.remove();
    const box = el(document, 'div', { class: 'popout-player-notice', text: message });
    player.append(box);
    setTimeout(() => box.remove(), 3500);
  }

  // The button in YouTube's player bar. YouTube rebuilds its controls now and
  // then, so it is checked for and put back regularly.
  function ensureButton() {
    if (document.getElementById(BUTTON_ID)) return;
    // Newer YouTube layouts split the right side in two groups; join the one with
    // Theater mode and Full screen.
    const bar = document.querySelector('#movie_player .ytp-right-controls-right')
      || document.querySelector('#movie_player .ytp-right-controls');
    if (!bar) return;
    const button = el(document, 'button', {
      id: BUTTON_ID, class: 'ytp-button popout-player-button',
      title: 'Pop out (Alt+P)', 'aria-label': 'Pop out (Alt+P)',
    });
    setIcon(button, 'popout');
    button.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
    bar.prepend(button);
  }

  // ---------------------------------------------------------------- the pop-out

  const POPOUT_CSS = `
    html, body { margin: 0; height: 100%; background: #000; overflow: hidden;
      font-family: Roboto, "Segoe UI", Arial, sans-serif; color: #fff; user-select: none; }
    #stage { position: fixed; inset: 0; }
    #stage video { position: absolute !important; inset: 0 !important; left: 0 !important; top: 0 !important;
      width: 100% !important; height: 100% !important; object-fit: contain !important; }
    #hit { position: absolute; inset: 0; }
    #captions { position: absolute; left: 6%; right: 6%; bottom: 14px; text-align: center;
      pointer-events: none; transition: bottom .15s; }
    #captions div { display: inline-block; margin: 2px 0; padding: 2px 8px; background: #000b;
      font-size: clamp(13px, 4.2vh, 26px); line-height: 1.3; white-space: pre-wrap; }
    #bubble { position: absolute; top: 12%; left: 50%; transform: translateX(-50%);
      background: #000a; padding: 6px 14px; border-radius: 18px; font-size: 15px; font-weight: 500;
      opacity: 0; transition: opacity .2s; pointer-events: none; white-space: nowrap; }
    #bubble.on { opacity: 1; }
    #controls { position: absolute; inset: 0; pointer-events: none; opacity: 0; transition: opacity .2s; }
    #controls.on { opacity: 1; }
    #controls.on button, #controls.on input { pointer-events: auto; }
    #top { position: absolute; top: 0; left: 0; right: 0; padding: 10px 12px 28px;
      background: linear-gradient(#000a, #0000); font-size: 14px; font-weight: 500;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #center { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
      display: flex; align-items: center; gap: 4vw; }
    #bottom { position: absolute; left: 0; right: 0; bottom: 0; padding: 26px 10px 6px;
      background: linear-gradient(#0000, #000b); }
    .row { display: flex; align-items: center; gap: 8px; }
    .spacer { flex: 1; }
    button { background: none; border: 0; color: #fff; padding: 0; cursor: pointer; display: flex;
      align-items: center; justify-content: center; border-radius: 50%; }
    button:hover { background: #ffffff22; }
    button svg { width: 24px; height: 24px; }
    #center button { width: 44px; height: 44px; }
    #center #play { width: 56px; height: 56px; background: #0006; }
    #center #play svg { width: 34px; height: 34px; }
    #center button svg { width: 30px; height: 30px; }
    .row button { width: 32px; height: 32px; }
    #seek { flex: 1; height: 4px; accent-color: #f03; cursor: pointer; margin: 0 4px; }
    #time { font-size: 13px; font-variant-numeric: tabular-nums; padding-left: 4px; }
    #rate { font-size: 13px; font-weight: 700; padding: 0 4px; }
    #captionsBtn.active { color: #f03; }
    #ad { display: none; position: absolute; left: 10px; bottom: 74px; gap: 8px; align-items: center; }
    #ad.on { display: flex; }
    #ad span { background: #fc0; color: #000; font-size: 12px; font-weight: 700; padding: 2px 6px; border-radius: 3px; }
    #skip { display: none; border-radius: 4px; background: #000a; border: 1px solid #fff8;
      padding: 6px 12px; font-size: 13px; pointer-events: auto; }
    #skip.on { display: block; }
    #controls.on ~ #captions { bottom: 78px; }
    #captionsBtn.unavailable { opacity: .45; }
    #notice { display: none; position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
      max-width: 80%; flex-direction: column; align-items: center; gap: 10px; text-align: center;
      background: #000d; padding: 14px 18px; border-radius: 10px; font-size: 14px; line-height: 1.4; }
    #notice.on { display: flex; }
    #notice button { border-radius: 16px; background: #fff; color: #000; padding: 6px 16px;
      font-size: 13px; font-weight: 600; pointer-events: auto; }
  `;

  function controlButton(doc, id, iconName, label, onClick) {
    const button = el(doc, 'button', { id, title: label, 'aria-label': label, tabindex: '-1' });
    setIcon(button, iconName);
    // Buttons never take focus, so Space and Enter always mean play/pause.
    button.addEventListener('mousedown', (e) => e.preventDefault());
    button.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    return button;
  }

  function buildPopout(doc, actions) {
    addStyles(doc, POPOUT_CSS);
    const ui = {};
    ui.stage = el(doc, 'div', { id: 'stage' });
    ui.hit = el(doc, 'div', { id: 'hit' });
    ui.captions = el(doc, 'div', { id: 'captions', 'aria-live': 'off' });
    ui.bubble = el(doc, 'div', { id: 'bubble', role: 'status' });
    ui.title = el(doc, 'div', { id: 'top' });
    ui.play = controlButton(doc, 'play', 'pause', 'Play/pause (k)', actions.togglePlay);
    ui.back = controlButton(doc, 'back', 'back10', 'Back 10 seconds (j)', () => actions.run({ type: 'seekBy', seconds: -10 }));
    ui.forward = controlButton(doc, 'forward', 'forward10', 'Forward 10 seconds (l)', () => actions.run({ type: 'seekBy', seconds: 10 }));
    ui.previous = controlButton(doc, 'previous', 'previous', 'Previous (Shift+P)', () => actions.run({ type: 'previous' }));
    ui.next = controlButton(doc, 'next', 'next', 'Next (Shift+N)', () => actions.run({ type: 'next' }));
    ui.mute = controlButton(doc, 'mute', 'volume', 'Mute (m)', () => actions.run({ type: 'toggleMute' }));
    ui.captionsBtn = controlButton(doc, 'captionsBtn', 'captions', 'Captions (c)', () => actions.run({ type: 'toggleCaptions' }));
    ui.seek = el(doc, 'input', { id: 'seek', type: 'range', min: '0', max: '0', step: '0.1', value: '0', tabindex: '-1', 'aria-label': 'Seek' });
    ui.time = el(doc, 'span', { id: 'time', text: '0:00 / 0:00' });
    ui.rate = el(doc, 'span', { id: 'rate' });
    ui.skip = el(doc, 'button', { id: 'skip', text: 'Skip ad', tabindex: '-1' });
    ui.ad = el(doc, 'div', { id: 'ad' }, [el(doc, 'span', { text: 'Ad' }), ui.skip]);
    ui.noticeText = el(doc, 'div');
    ui.noticeButton = el(doc, 'button', { tabindex: '-1' });
    ui.notice = el(doc, 'div', { id: 'notice', role: 'alert' }, [ui.noticeText, ui.noticeButton]);
    ui.controls = el(doc, 'div', { id: 'controls' }, [
      ui.title,
      el(doc, 'div', { id: 'center' }, [ui.back, ui.play, ui.forward]),
      el(doc, 'div', { id: 'bottom' }, [
        el(doc, 'div', { class: 'row' }, [ui.previous, ui.seek, ui.next]),
        el(doc, 'div', { class: 'row' }, [ui.time, el(doc, 'div', { class: 'spacer' }), ui.rate, ui.captionsBtn, ui.mute]),
      ]),
    ]);
    ui.stage.append(ui.hit, ui.controls, ui.captions, ui.ad, ui.notice, ui.bubble);
    doc.body.append(ui.stage);
    return ui;
  }

  function createSession(win, player, video) {
    const doc = win.document;
    const s = { win, player, video, marker: document.createComment('popout-player'), timers: [] };
    let videoEvents = new AbortController();
    let hideTimer = 0;
    let bubbleTimer = 0;
    let seeking = false;

    const run = (action) => {
      markActive();
      try {
        if (action.type === 'toggleCaptions' && !captionsState(player).available) {
          showBubble('No captions for this video');
          return;
        }
        const text = core.applyAction(action, player, s.video);
        if (text) showBubble(text);
        refresh();
      } catch (err) {
        console.warn('[pop-out player]', err);
      }
    };
    const ui = buildPopout(doc, { run, togglePlay: () => run({ type: 'togglePlay' }) });

    function showBubble(text) {
      ui.bubble.textContent = text;
      ui.bubble.classList.add('on');
      clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(() => ui.bubble.classList.remove('on'), 700);
    }

    function showControls() {
      ui.controls.classList.add('on');
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => { if (!s.video.paused) ui.controls.classList.remove('on'); }, HIDE_CONTROLS_MS);
    }

    function refreshTime() {
      const duration = player.getDuration() || 0;
      const current = player.getCurrentTime() || 0;
      const live = !!(player.getVideoData && (player.getVideoData() || {}).isLive);
      ui.time.textContent = live ? 'LIVE' : `${core.formatTime(current)} / ${core.formatTime(duration)}`;
      if (!seeking) {
        ui.seek.max = String(duration);
        ui.seek.value = String(current);
      }
    }

    function refresh() {
      setIcon(ui.play, s.video.paused ? 'play' : 'pause');
      setIcon(ui.mute, player.isMuted() ? 'muted' : 'volume');
      const rate = player.getPlaybackRate();
      ui.rate.textContent = Math.abs(rate - 1) > 1e-6 ? core.formatRate(rate) : '';
      const cc = captionsState(player);
      ui.captionsBtn.classList.toggle('active', cc.on);
      ui.captionsBtn.classList.toggle('unavailable', !cc.available);
      ui.captionsBtn.title = cc.available ? 'Captions (c)' : 'No captions for this video';
      refreshTime();
      if (s.video.paused) ui.controls.classList.add('on');
    }

    // The captions are drawn by YouTube in the page, so their text is copied over.
    function refreshCaptions() {
      const box = player.querySelector('.ytp-caption-window-container');
      const lines = box ? [...box.querySelectorAll('.caption-visual-line')].map((l) => l.textContent.trim()).filter(Boolean) : [];
      const text = lines.join('\n');
      if (ui.captions.dataset.text === text) return;
      ui.captions.dataset.text = text;
      ui.captions.replaceChildren(...lines.map((line) => el(doc, 'div', { text: line })));
    }

    function refreshAd() {
      const adShowing = player.classList.contains('ad-showing');
      ui.ad.classList.toggle('on', adShowing);
      const skip = adShowing && SKIP_AD_SELECTORS.map((sel) => player.querySelector(sel))
        .find((b) => b && b.offsetParent !== null);
      ui.skip.classList.toggle('on', !!skip);
    }

    // YouTube's messages ("Continue watching?", playback errors) appear in the
    // page, where nobody is looking; show them in the pop-out too.
    let noticeAction = null;
    function refreshNotice() {
      const dialog = [...document.querySelectorAll('ytd-popup-container yt-confirm-dialog-renderer')].find(visible);
      const error = player.querySelector('.ytp-error');
      let text = '';
      let buttonLabel = '';
      noticeAction = null;
      if (dialog) {
        const confirm = dialog.querySelector('#confirm-button button, #confirm-button');
        text = (dialog.querySelector('#scrollable, #main') || dialog).textContent.replace(/\s+/g, ' ').trim();
        if (confirm) {
          buttonLabel = confirm.textContent.trim() || 'Continue';
          noticeAction = () => { confirm.click(); markActive(); };
        }
      } else if (visible(error)) {
        const reason = error.querySelector('.ytp-error-content-wrap-reason') || error;
        text = 'YouTube: ' + reason.textContent.replace(/\s+/g, ' ').trim();
      }
      ui.notice.classList.toggle('on', !!text);
      if (ui.noticeText.textContent !== text) ui.noticeText.textContent = text;
      ui.noticeButton.textContent = buttonLabel;
      ui.noticeButton.style.display = buttonLabel ? '' : 'none';
    }

    function refreshTitle() {
      const title = (player.getVideoData && (player.getVideoData() || {}).title) || '';
      if (ui.title.textContent !== title) ui.title.textContent = title;
    }

    function bindVideo(video) {
      videoEvents.abort();
      videoEvents = new AbortController();
      const opts = { signal: videoEvents.signal };
      for (const name of ['play', 'pause', 'ratechange', 'volumechange', 'durationchange', 'loadedmetadata']) {
        video.addEventListener(name, refresh, opts);
      }
      video.addEventListener('timeupdate', refreshTime, opts);
    }

    // If YouTube ever replaces its <video> element, follow the new one.
    function followVideo() {
      const current = playerVideo(player);
      if (!current || current === s.video) return;
      s.marker.remove();
      current.parentNode.insertBefore(s.marker, current);
      s.video.remove();
      s.video = current;
      ui.stage.prepend(current);
      bindVideo(current);
      refresh();
    }

    function poll() {
      try {
        followVideo();
        refreshCaptions();
        refreshAd();
        refreshNotice();
        refreshTitle();
      } catch (err) {
        console.warn('[pop-out player]', err);
      }
    }

    // Keys: the same as on YouTube.
    doc.addEventListener('keydown', (e) => {
      const action = core.keyToAction(e);
      if (!action) return;
      e.preventDefault();
      e.stopPropagation();
      const toggles = ['togglePlay', 'toggleMute', 'toggleCaptions', 'next', 'previous', 'togglePopout'];
      if (e.repeat && toggles.includes(action.type)) return;
      if (action.type === 'togglePopout') { close(); return; }
      run(action);
      showControls();
    }, true);

    ui.hit.addEventListener('click', () => { run({ type: 'togglePlay' }); showControls(); });
    doc.addEventListener('mousemove', () => { showControls(); markActive(); });
    ui.noticeButton.addEventListener('mousedown', (e) => e.preventDefault());
    ui.noticeButton.addEventListener('click', (e) => {
      e.stopPropagation();
      if (noticeAction) noticeAction();
    });
    doc.addEventListener('mouseleave', () => { if (!s.video.paused) ui.controls.classList.remove('on'); });
    ui.seek.addEventListener('pointerdown', () => { seeking = true; });
    ui.seek.addEventListener('input', () => {
      ui.time.textContent = `${core.formatTime(Number(ui.seek.value))} / ${core.formatTime(player.getDuration())}`;
    });
    ui.seek.addEventListener('change', () => {
      player.seekTo(Number(ui.seek.value), true);
      seeking = false;
      refreshTime();
    });
    ui.skip.addEventListener('click', () => {
      const skip = SKIP_AD_SELECTORS.map((sel) => player.querySelector(sel)).find(Boolean);
      if (skip) skip.click();
    });

    // Move the video in, and leave a placeholder where it was.
    video.parentNode.insertBefore(s.marker, video);
    ui.stage.prepend(video);
    bindVideo(video);
    const bringBack = el(document, 'button', { text: 'Bring the video back' });
    bringBack.addEventListener('click', (e) => { e.stopPropagation(); close(); });
    s.placeholder = el(document, 'div', { class: 'popout-player-placeholder' },
      [el(document, 'div', { text: 'Playing in the pop-out window' }), bringBack]);
    player.append(s.placeholder);

    s.timers.push(setInterval(poll, POLL_MS));
    poll();
    refresh();
    showControls();

    // Closing the window, by any route, puts the video back.
    win.addEventListener('pagehide', () => {
      s.timers.forEach(clearInterval);
      clearTimeout(hideTimer);
      clearTimeout(bubbleTimer);
      videoEvents.abort();
      const home = s.marker.isConnected ? s.marker : null;
      if (home) home.parentNode.insertBefore(s.video, home);
      else player.querySelector('.html5-video-container')?.append(s.video);
      s.marker.remove();
      s.placeholder.remove();
      if (session === s) session = null;
      window.dispatchEvent(new Event('resize'));   // let YouTube size the video again
    }, { once: true });

    return s;
  }

  // ---------------------------------------------------------------- open / close

  async function open() {
    const player = getPlayer();
    const video = playerVideo(player);
    if (!player || !video) { notice('Open a video first.'); return; }
    if (!('documentPictureInPicture' in window)) {
      notice('This browser cannot pop out videos. It needs Chrome 116 or later.');
      return;
    }
    const size = core.windowSize(video.videoWidth, video.videoHeight);
    let win;
    try {
      win = await window.documentPictureInPicture.requestWindow(size);
    } catch (err) {
      notice('Click the pop-out button on the player, or press Alt+P.');
      return;
    }
    session = createSession(win, player, video);
  }

  function close() {
    if (session) session.win.close();
  }

  function toggle() {
    const now = Date.now();
    if (now - lastToggle < 400) return;            // one press, one toggle
    lastToggle = now;
    if (session) close();
    else open();
  }

  // Alt+P on the YouTube page itself, for when the extension's shortcut is
  // taken by another extension.
  document.addEventListener('keydown', (e) => {
    const action = core.keyToAction(e);
    if (!action || action.type !== 'togglePopout') return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    e.preventDefault();
    toggle();
  }, true);

  setInterval(ensureButton, 1500);
  ensureButton();

  window.__popoutPlayer = { toggle, isOpen: () => !!session };
})();
