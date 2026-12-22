// The toolbar button and the Alt+P shortcut both toggle the pop-out in the
// current tab. The call is injected while the click or key press is still a
// user gesture, which the browser requires before it opens a pop-out window.

function togglePopout(tabId) {
  return chrome.scripting.executeScript({
    target: { tabId },
    world: 'MAIN',
    func: () => {
      if (window.__popoutPlayer) window.__popoutPlayer.toggle();
    },
  }).catch(() => {
    // Not a page the extension can run on (a browser page, the Web Store...).
  });
}

chrome.action.onClicked.addListener((tab) => {
  if (tab && tab.id !== undefined) togglePopout(tab.id);
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'toggle-popout' && tab && tab.id !== undefined) togglePopout(tab.id);
});
