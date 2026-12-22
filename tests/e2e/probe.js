// Evaluated in a YouTube watch page (chrome-devtools evaluate_script, format
// "function"): reports where the video is and what state the player is in, so an
// end-to-end run can check each step against the real YouTube page.
() => {
  const player = document.getElementById('movie_player');
  const pip = window.documentPictureInPicture && window.documentPictureInPicture.window;
  const pipDoc = pip && pip.document;
  const pipVideo = pipDoc && pipDoc.querySelector('#stage video');
  const pageVideo = player && player.querySelector('video');
  const data = (player && player.getVideoData && player.getVideoData()) || {};
  const ids = ['play', 'back', 'forward', 'previous', 'next', 'seek', 'time', 'mute', 'captionsBtn'];
  return {
    loaded: !!window.__popoutPlayer,
    button: !!document.getElementById('popout-player-button'),
    open: !!(window.__popoutPlayer && window.__popoutPlayer.isOpen()),
    pipWindow: !!pip,
    videoIn: pipVideo ? 'popout' : pageVideo ? 'page' : 'nowhere',
    placeholder: !!(player && player.querySelector('.popout-player-placeholder')),
    controlsPresent: pipDoc ? ids.filter((id) => pipDoc.getElementById(id)) .length + '/' + ids.length : null,
    controlsShown: pipDoc ? pipDoc.getElementById('controls').classList.contains('on') : null,
    bubble: pipDoc ? pipDoc.getElementById('bubble').textContent : null,
    timeLabel: pipDoc ? pipDoc.getElementById('time').textContent : null,
    rateLabel: pipDoc ? pipDoc.getElementById('rate').textContent : null,
    title: pipDoc ? pipDoc.getElementById('top').textContent : null,
    captionsText: pipDoc ? pipDoc.getElementById('captions').textContent : null,
    videoId: data.video_id,
    index: player && player.getPlaylistIndex ? player.getPlaylistIndex() : null,
    time: player ? Number(player.getCurrentTime().toFixed(2)) : null,
    duration: player ? Number(player.getDuration().toFixed(1)) : null,
    rate: player ? player.getPlaybackRate() : null,
    volume: player ? player.getVolume() : null,
    muted: player ? player.isMuted() : null,
    paused: (pipVideo || pageVideo) ? (pipVideo || pageVideo).paused : null,
    subtitles: player && player.isSubtitlesOn ? player.isSubtitlesOn() : null,
    adShowing: !!(player && player.classList.contains('ad-showing')),
  };
}
