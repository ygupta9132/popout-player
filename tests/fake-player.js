// A stand-in for YouTube's player element (#movie_player), with the subset of its
// API the extension uses. It keeps real state, so tests check what the player
// ends up doing, not which methods were called.

function createFakePlayer(overrides = {}) {
  const state = {
    time: 30,
    duration: 120,
    rate: 1,
    rates: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2],
    volume: 50,
    muted: false,
    playing: true,
    subtitles: false,
    index: 3,
    playlistLength: 10,
    ...overrides,
  };
  const player = {
    state,
    getCurrentTime: () => state.time,
    getDuration: () => state.duration,
    seekTo: (t) => { state.time = t; },
    getPlaybackRate: () => state.rate,
    setPlaybackRate: (r) => { state.rate = r; },
    getAvailablePlaybackRates: () => state.rates.slice(),
    getVolume: () => state.volume,
    setVolume: (v) => { state.volume = v; },
    isMuted: () => state.muted,
    mute: () => { state.muted = true; },
    unMute: () => { state.muted = false; },
    getPlayerState: () => (state.playing ? 1 : 2),
    playVideo: () => { state.playing = true; },
    pauseVideo: () => { state.playing = false; },
    isSubtitlesOn: () => state.subtitles,
    toggleSubtitles: () => { state.subtitles = !state.subtitles; },
    nextVideo: () => { state.index += 1; state.time = 0; },
    previousVideo: () => { state.index -= 1; state.time = 0; },
  };
  return player;
}

module.exports = { createFakePlayer };
