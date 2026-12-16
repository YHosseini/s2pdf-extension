// The content script asks for a screenshot of the visible part of the tab.
// Only the background worker is allowed to call captureVisibleTab.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'capture') {
    const windowId = sender && sender.tab ? sender.tab.windowId : undefined;
    chrome.tabs
      .captureVisibleTab(windowId, { format: 'png' })
      .then((dataUrl) => sendResponse({ dataUrl }))
      .catch((e) => sendResponse({ error: String((e && e.message) || e) }));
    return true; // async response
  }
});
