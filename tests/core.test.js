const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/core.js');
const { createFakePlayer } = require('./fake-player.js');

// A keydown event as the browser would deliver it.
const key = (k, extra = {}) => ({
  key: k, code: extra.code || '', shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...extra,
});

// ------------------------------------------------------------------ keyToAction

test('Space and K toggle play', () => {
  assert.deepEqual(core.keyToAction(key(' ', { code: 'Space' })), { type: 'togglePlay' });
  assert.deepEqual(core.keyToAction(key('k', { code: 'KeyK' })), { type: 'togglePlay' });
});

test('letters work with Caps Lock on', () => {
  assert.deepEqual(core.keyToAction(key('K', { code: 'KeyK' })), { type: 'togglePlay' });
  assert.deepEqual(core.keyToAction(key('M', { code: 'KeyM' })), { type: 'toggleMute' });
});

test('J and L seek 10 seconds, arrows seek 5', () => {
  assert.deepEqual(core.keyToAction(key('j', { code: 'KeyJ' })), { type: 'seekBy', seconds: -10 });
  assert.deepEqual(core.keyToAction(key('l', { code: 'KeyL' })), { type: 'seekBy', seconds: 10 });
  assert.deepEqual(core.keyToAction(key('ArrowLeft')), { type: 'seekBy', seconds: -5 });
  assert.deepEqual(core.keyToAction(key('ArrowRight')), { type: 'seekBy', seconds: 5 });
});

test('Up and Down change the volume by 5', () => {
  assert.deepEqual(core.keyToAction(key('ArrowUp')), { type: 'volumeBy', amount: 5 });
  assert.deepEqual(core.keyToAction(key('ArrowDown')), { type: 'volumeBy', amount: -5 });
});

test('M toggles mute and C toggles captions', () => {
  assert.deepEqual(core.keyToAction(key('m', { code: 'KeyM' })), { type: 'toggleMute' });
  assert.deepEqual(core.keyToAction(key('c', { code: 'KeyC' })), { type: 'toggleCaptions' });
});

test('Shift+> and Shift+< change the speed', () => {
  assert.deepEqual(core.keyToAction(key('>', { code: 'Period', shiftKey: true })), { type: 'speed', direction: 1 });
  assert.deepEqual(core.keyToAction(key('<', { code: 'Comma', shiftKey: true })), { type: 'speed', direction: -1 });
});

test('speed keys work on layouts where Shift+. is not ">"', () => {
  assert.deepEqual(core.keyToAction(key(':', { code: 'Period', shiftKey: true })), { type: 'speed', direction: 1 });
});

test('period and comma step one frame', () => {
  assert.deepEqual(core.keyToAction(key('.', { code: 'Period' })), { type: 'frame', direction: 1 });
  assert.deepEqual(core.keyToAction(key(',', { code: 'Comma' })), { type: 'frame', direction: -1 });
});

test('number keys jump to a tenth of the video', () => {
  assert.deepEqual(core.keyToAction(key('0', { code: 'Digit0' })), { type: 'seekPercent', percent: 0 });
  assert.deepEqual(core.keyToAction(key('7', { code: 'Digit7' })), { type: 'seekPercent', percent: 70 });
  assert.deepEqual(core.keyToAction(key('3', { code: 'Numpad3' })), { type: 'seekPercent', percent: 30 });
});

test('Home and End jump to the start and the end', () => {
  assert.deepEqual(core.keyToAction(key('Home')), { type: 'seekPercent', percent: 0 });
  assert.deepEqual(core.keyToAction(key('End')), { type: 'seekPercent', percent: 100 });
});

test('Shift+N and Shift+P go to the next and previous video', () => {
  assert.deepEqual(core.keyToAction(key('N', { code: 'KeyN', shiftKey: true })), { type: 'next' });
  assert.deepEqual(core.keyToAction(key('P', { code: 'KeyP', shiftKey: true })), { type: 'previous' });
});

test('N and P without Shift do nothing', () => {
  assert.equal(core.keyToAction(key('n', { code: 'KeyN' })), null);
  assert.equal(core.keyToAction(key('p', { code: 'KeyP' })), null);
});

test('Alt+P closes the pop-out, whatever character Alt+P types', () => {
  assert.deepEqual(core.keyToAction(key('p', { code: 'KeyP', altKey: true })), { type: 'togglePopout' });
  assert.deepEqual(core.keyToAction(key('\u03c0', { code: 'KeyP', altKey: true })), { type: 'togglePopout' });
});

test('keys with Ctrl or Cmd are left to the browser', () => {
  assert.equal(core.keyToAction(key('l', { code: 'KeyL', ctrlKey: true })), null);
  assert.equal(core.keyToAction(key('k', { code: 'KeyK', metaKey: true })), null);
  assert.equal(core.keyToAction(key('ArrowLeft', { altKey: true })), null);
});

test('unmapped keys do nothing', () => {
  assert.equal(core.keyToAction(key('x', { code: 'KeyX' })), null);
  assert.equal(core.keyToAction(key('Shift', { code: 'ShiftLeft', shiftKey: true })), null);
});

// ------------------------------------------------------------------ nextRate

const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

test('nextRate steps up and down through the available speeds', () => {
  assert.equal(core.nextRate(1, RATES, 1), 1.25);
  assert.equal(core.nextRate(1, RATES, -1), 0.75);
});

test('nextRate stops at the fastest and slowest speed', () => {
  assert.equal(core.nextRate(2, RATES, 1), 2);
  assert.equal(core.nextRate(0.25, RATES, -1), 0.25);
});

test('nextRate moves to the nearest listed speed from a custom one', () => {
  assert.equal(core.nextRate(1.1, RATES, 1), 1.25);
  assert.equal(core.nextRate(1.1, RATES, -1), 1);
});

test('nextRate ignores floating point noise', () => {
  assert.equal(core.nextRate(1.2500000001, RATES, 1), 1.5);
});

test('nextRate keeps the speed when no speeds are listed', () => {
  assert.equal(core.nextRate(1.5, [], 1), 1.5);
});

// ------------------------------------------------------------------ formatTime

test('formatTime shows minutes and seconds', () => {
  assert.equal(core.formatTime(0), '0:00');
  assert.equal(core.formatTime(65.9), '1:05');
  assert.equal(core.formatTime(381), '6:21');
});

test('formatTime shows hours for long videos', () => {
  assert.equal(core.formatTime(3725), '1:02:05');
});

test('formatTime shows 0:00 for unknown times', () => {
  assert.equal(core.formatTime(NaN), '0:00');
  assert.equal(core.formatTime(Infinity), '0:00');
  assert.equal(core.formatTime(-4), '0:00');
});

// ------------------------------------------------------------------ windowSize

test('windowSize keeps the video aspect ratio at the default width', () => {
  assert.deepEqual(core.windowSize(1920, 1080), { width: 640, height: 360 });
  assert.deepEqual(core.windowSize(1280, 720, 480), { width: 480, height: 270 });
});

test('windowSize falls back to 16:9 before the video size is known', () => {
  assert.deepEqual(core.windowSize(0, 0), { width: 640, height: 360 });
});

test('windowSize caps tall videos so the window fits on screen', () => {
  assert.deepEqual(core.windowSize(1080, 1920), { width: 360, height: 640 });
});

// ------------------------------------------------------------------ applyAction

const video = (paused = false) => ({ paused });

test('togglePlay pauses a playing video and plays a paused one', () => {
  const p = createFakePlayer({ playing: true });
  assert.equal(core.applyAction({ type: 'togglePlay' }, p, video(false)), 'Pause');
  assert.equal(p.state.playing, false);
  assert.equal(core.applyAction({ type: 'togglePlay' }, p, video(true)), 'Play');
  assert.equal(p.state.playing, true);
});

test('seekBy moves the playhead and stays inside the video', () => {
  const p = createFakePlayer({ time: 30, duration: 120 });
  assert.equal(core.applyAction({ type: 'seekBy', seconds: 10 }, p, video()), '+10s');
  assert.equal(p.state.time, 40);
  assert.equal(core.applyAction({ type: 'seekBy', seconds: -5 }, p, video()), '-5s');
  assert.equal(p.state.time, 35);
  core.applyAction({ type: 'seekBy', seconds: -60 }, p, video());
  assert.equal(p.state.time, 0);
  p.state.time = 115;
  core.applyAction({ type: 'seekBy', seconds: 10 }, p, video());
  assert.equal(p.state.time, 120);
});

test('volumeBy changes the volume within 0 to 100', () => {
  const p = createFakePlayer({ volume: 50 });
  assert.equal(core.applyAction({ type: 'volumeBy', amount: 5 }, p, video()), 'Volume 55%');
  assert.equal(p.state.volume, 55);
  p.state.volume = 98;
  assert.equal(core.applyAction({ type: 'volumeBy', amount: 5 }, p, video()), 'Volume 100%');
  p.state.volume = 3;
  assert.equal(core.applyAction({ type: 'volumeBy', amount: -5 }, p, video()), 'Volume 0%');
  assert.equal(p.state.volume, 0);
});

test('volume up unmutes a muted video', () => {
  const p = createFakePlayer({ volume: 40, muted: true });
  core.applyAction({ type: 'volumeBy', amount: 5 }, p, video());
  assert.equal(p.state.muted, false);
  assert.equal(p.state.volume, 45);
});

test('toggleMute mutes and unmutes', () => {
  const p = createFakePlayer({ muted: false, volume: 60 });
  assert.equal(core.applyAction({ type: 'toggleMute' }, p, video()), 'Muted');
  assert.equal(p.state.muted, true);
  assert.equal(core.applyAction({ type: 'toggleMute' }, p, video()), 'Volume 60%');
  assert.equal(p.state.muted, false);
});

test('speed steps through the player speeds and reports the new one', () => {
  const p = createFakePlayer({ rate: 1 });
  assert.equal(core.applyAction({ type: 'speed', direction: 1 }, p, video()), '1.25x');
  assert.equal(p.state.rate, 1.25);
  core.applyAction({ type: 'speed', direction: -1 }, p, video());
  core.applyAction({ type: 'speed', direction: -1 }, p, video());
  assert.equal(p.state.rate, 0.75);
  assert.equal(core.applyAction({ type: 'speed', direction: 1 }, p, video()), '1x');
});

test('frame steps only while paused', () => {
  const p = createFakePlayer({ time: 10 });
  assert.equal(core.applyAction({ type: 'frame', direction: 1 }, p, video(false)), null);
  assert.equal(p.state.time, 10);
  core.applyAction({ type: 'frame', direction: 1 }, p, video(true));
  assert.ok(Math.abs(p.state.time - (10 + 1 / 30)) < 1e-9);
  core.applyAction({ type: 'frame', direction: -1 }, p, video(true));
  assert.ok(Math.abs(p.state.time - 10) < 1e-9);
});

test('seekPercent jumps to that share of the video', () => {
  const p = createFakePlayer({ duration: 200 });
  assert.equal(core.applyAction({ type: 'seekPercent', percent: 30 }, p, video()), '30%');
  assert.equal(p.state.time, 60);
  core.applyAction({ type: 'seekPercent', percent: 100 }, p, video());
  assert.equal(p.state.time, 200);
});

test('toggleCaptions reports the new captions state', () => {
  const p = createFakePlayer({ subtitles: false });
  assert.equal(core.applyAction({ type: 'toggleCaptions' }, p, video()), 'Captions on');
  assert.equal(p.state.subtitles, true);
  assert.equal(core.applyAction({ type: 'toggleCaptions' }, p, video()), 'Captions off');
});

test('next and previous move through the playlist', () => {
  const p = createFakePlayer({ index: 3 });
  assert.equal(core.applyAction({ type: 'next' }, p, video()), 'Next video');
  assert.equal(p.state.index, 4);
  assert.equal(core.applyAction({ type: 'previous' }, p, video()), 'Previous video');
  assert.equal(p.state.index, 3);
});

test('an unknown action changes nothing', () => {
  const p = createFakePlayer();
  const before = { ...p.state };
  assert.equal(core.applyAction({ type: 'dance' }, p, video()), null);
  assert.deepEqual(p.state, before);
});
