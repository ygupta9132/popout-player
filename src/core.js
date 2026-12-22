// The logic of the pop-out player that does not touch the page: which key does
// what, and what each action does to YouTube's player.
//
// Loaded in two places: by the extension, as a plain script in the page (it then
// sets globalThis.__popoutCore), and by the tests, through require().

(function (root) {
  'use strict';

  const SEEK_SHORT = 5;      // arrow keys
  const SEEK_LONG = 10;      // J and L
  const VOLUME_STEP = 5;     // arrow up and down, as on YouTube
  const FRAME = 1 / 30;      // one frame at 30 fps, as on YouTube
  const EPSILON = 1e-6;

  // ---------------------------------------------------------------- keys

  // Letters are matched on the physical key (event.code), so Caps Lock and
  // keyboard layouts do not change what a key does.
  const LETTER_ACTIONS = {
    KeyK: { type: 'togglePlay' },
    KeyJ: { type: 'seekBy', seconds: -SEEK_LONG },
    KeyL: { type: 'seekBy', seconds: SEEK_LONG },
    KeyM: { type: 'toggleMute' },
    KeyC: { type: 'toggleCaptions' },
  };

  const NAMED_KEYS = {
    ' ': { type: 'togglePlay' },
    ArrowLeft: { type: 'seekBy', seconds: -SEEK_SHORT },
    ArrowRight: { type: 'seekBy', seconds: SEEK_SHORT },
    ArrowUp: { type: 'volumeBy', amount: VOLUME_STEP },
    ArrowDown: { type: 'volumeBy', amount: -VOLUME_STEP },
    Home: { type: 'seekPercent', percent: 0 },
    End: { type: 'seekPercent', percent: 100 },
  };

  function letterCode(event) {
    if (/^Key[A-Z]$/.test(event.code || '')) return event.code;
    const k = event.key || '';
    return k.length === 1 && /[a-z]/i.test(k) ? 'Key' + k.toUpperCase() : '';
  }

  function digit(event) {
    const m = /^(?:Digit|Numpad)(\d)$/.exec(event.code || '');
    if (m) return Number(m[1]);
    return /^\d$/.test(event.key || '') ? Number(event.key) : null;
  }

  // Returns the action for a keydown event, or null when the key is not ours.
  function keyToAction(event) {
    if (event.ctrlKey || event.metaKey) return null;
    const letter = letterCode(event);
    if (event.altKey) {
      return letter === 'KeyP' ? { type: 'togglePopout' } : null;
    }
    if (event.shiftKey) {
      if (event.key === '>' || event.code === 'Period') return { type: 'speed', direction: 1 };
      if (event.key === '<' || event.code === 'Comma') return { type: 'speed', direction: -1 };
      if (letter === 'KeyN') return { type: 'next' };
      if (letter === 'KeyP') return { type: 'previous' };
    }
    if (event.code === 'Period' || event.key === '.') return { type: 'frame', direction: 1 };
    if (event.code === 'Comma' || event.key === ',') return { type: 'frame', direction: -1 };
    const n = digit(event);
    if (n !== null && !event.shiftKey) return { type: 'seekPercent', percent: n * 10 };
    if (NAMED_KEYS[event.key]) return { ...NAMED_KEYS[event.key] };
    if (event.code === 'Space') return { type: 'togglePlay' };
    if (LETTER_ACTIONS[letter] && !event.shiftKey) return { ...LETTER_ACTIONS[letter] };
    return null;
  }

  // ---------------------------------------------------------------- helpers

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  // The next listed speed above (direction 1) or below (-1) the current one.
  function nextRate(current, rates, direction) {
    const sorted = (rates || []).slice().sort((a, b) => a - b);
    if (!sorted.length) return current;
    if (direction > 0) {
      const up = sorted.find((r) => r > current + EPSILON);
      return up === undefined ? sorted[sorted.length - 1] : up;
    }
    const down = sorted.slice().reverse().find((r) => r < current - EPSILON);
    return down === undefined ? sorted[0] : down;
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const total = Math.floor(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = String(total % 60).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  }

  // The pop-out's first size: the video's shape, 640 px on its longer side.
  function windowSize(videoWidth, videoHeight, longSide = 640) {
    const ratio = videoWidth > 0 && videoHeight > 0 ? videoWidth / videoHeight : 16 / 9;
    if (ratio >= 1) return { width: longSide, height: Math.round(longSide / ratio) };
    return { width: Math.round(longSide * ratio), height: longSide };
  }

  function formatRate(rate) {
    return `${Number(rate.toFixed(2))}x`;
  }

  // ---------------------------------------------------------------- actions

  // Applies an action through YouTube's player API, and returns the short text
  // shown in the pop-out ("1.25x", "+10s"...), or null when nothing changed.
  function applyAction(action, player, video) {
    const duration = player.getDuration();
    const seek = (t) => player.seekTo(clamp(t, 0, duration), true);
    switch (action.type) {
      case 'togglePlay':
        if (video.paused) { player.playVideo(); return 'Play'; }
        player.pauseVideo();
        return 'Pause';
      case 'seekBy':
        seek(player.getCurrentTime() + action.seconds);
        return `${action.seconds > 0 ? '+' : ''}${action.seconds}s`;
      case 'volumeBy': {
        const volume = clamp(player.getVolume() + action.amount, 0, 100);
        if (player.isMuted() && action.amount > 0) player.unMute();
        player.setVolume(volume);
        return `Volume ${volume}%`;
      }
      case 'toggleMute':
        if (player.isMuted()) { player.unMute(); return `Volume ${player.getVolume()}%`; }
        player.mute();
        return 'Muted';
      case 'speed': {
        const rate = nextRate(player.getPlaybackRate(), player.getAvailablePlaybackRates(), action.direction);
        player.setPlaybackRate(rate);
        return formatRate(rate);
      }
      case 'frame':
        if (!video.paused) return null;
        seek(player.getCurrentTime() + action.direction * FRAME);
        return null;
      case 'seekPercent':
        seek((duration * action.percent) / 100);
        return `${action.percent}%`;
      case 'toggleCaptions': {
        const wasOn = player.isSubtitlesOn();
        player.toggleSubtitles();
        return wasOn ? 'Captions off' : 'Captions on';
      }
      case 'next':
        player.nextVideo();
        return 'Next video';
      case 'previous':
        player.previousVideo();
        return 'Previous video';
      default:
        return null;
    }
  }

  const api = { keyToAction, nextRate, formatTime, formatRate, windowSize, applyAction, clamp };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.__popoutCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
