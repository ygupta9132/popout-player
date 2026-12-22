# Pop-out Player for YouTube&trade;

A Chrome extension (it works in Brave and Edge too) that pops the YouTube video out into a
floating window that stays on top of your other windows, and keeps what the built-in
picture-in-picture window loses:

- **YouTube's keyboard shortcuts work in the pop-out**, speed included.
- **Playlists keep playing in it.** When a video ends, the next one starts in the same window;
  nothing to re-open.
- **On-screen controls:** back and forward 10 seconds, play/pause, previous and next, a seek
  bar with the time, captions and mute. They show when you move the mouse over the video.
- **Captions, ads and YouTube's messages show in the pop-out**, with a Skip button when an ad
  can be skipped and a Continue button for "Video paused. Continue watching?".

## Install (unpacked, for now)

1. Download or clone this folder.
2. Open `chrome://extensions` (in Brave: `brave://extensions`).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick this folder (the one with `manifest.json`).
5. Open or reload a YouTube video.

## Use

Pop the video out in any of three ways:

- the **pop-out button** in YouTube's player bar, next to Theater mode;
- **Alt+P**;
- the extension's **toolbar button** (pin it from the puzzle-piece menu).

Close the pop-out, press Alt+P again, or click **Bring the video back** in the YouTube tab,
and the video goes back into the page, still playing.

Shortcuts work while the pop-out is the window you last clicked. They are YouTube's:

| Key | Does |
|---|---|
| Space or K | play / pause |
| J / L | back / forward 10 seconds |
| Left / Right | back / forward 5 seconds |
| Up / Down | volume up / down |
| M | mute |
| Shift+> / Shift+< | faster / slower |
| 0 to 9 | jump to 0% to 90% of the video |
| Home / End | start / end |
| , / . | one frame back / forward (while paused) |
| C | captions on / off |
| Shift+N / Shift+P | next / previous video |
| Alt+P | close the pop-out |

**If Alt+P does nothing:** another extension (for example Google's Picture-in-Picture
extension) may already use it. Change it at `chrome://extensions/shortcuts`
(`brave://extensions/shortcuts`), or remove the other extension.

## How it works

The browser's newer pop-out window (the
[Document Picture-in-Picture API](https://developer.chrome.com/docs/web-platform/document-picture-in-picture))
can hold any page content, not just a video. The extension moves YouTube's own `<video>`
element into it and adds its own controls around it. YouTube keeps loading each next video
into that same element, which is why playlists continue without re-opening anything.

Every action goes through YouTube's player (its `#movie_player` element and the methods it
exposes), not by changing the video directly, so speed, volume and captions stay in step with
YouTube and carry over from one video to the next.

```
manifest.json        Manifest V3
src/core.js          keys -> actions, and what each action does to the player (unit-tested)
src/page.js          runs in YouTube pages: the player-bar button, the pop-out window,
                     its controls, captions, ads and messages
src/background.js    the toolbar button and the Alt+P shortcut
icons/               made by scripts/make_icons.py
tests/               unit tests (node --test), and an end-to-end probe for a YouTube page
```

## Limits

- Needs Chrome 116 or later (Brave and Edge are the same engine).
- youtube.com on desktop only: not YouTube Music, Shorts, or YouTube videos embedded in other
  sites.
- Captions are YouTube's text in a simple style; YouTube's caption colours and positions are
  not copied.
- A pop-out window cannot go full screen; resize it instead.

## Privacy

It collects nothing and sends nothing anywhere. See [PRIVACY.md](PRIVACY.md).

## Development

```bash
npm test        # unit tests, Node 18 or later, no dependencies
```

`tests/e2e/probe.js` reports the state of a YouTube page (where the video is, speed, volume,
the pop-out's labels) and is used to check each step against real YouTube with Chrome
DevTools.

YouTube&trade; is a trademark of Google LLC. This extension is not made or endorsed by Google
or YouTube.
