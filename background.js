// Discard a frame if the active tab changed at either side of the capture.
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg?.type !== 'capture' || !sender.tab || sender.frameId !== 0) return;
  const {id, windowId} = sender.tab;
  let changed = false;
  const onChange = info => { if (info.windowId === windowId) changed = true; };
  chrome.tabs.onActivated.addListener(onChange);
  async function check() {
    const [active] = await chrome.tabs.query({active:true, windowId});
    if (changed || active?.id !== id) throw Error('تب فعال تغییر کرد. ثبت متوقف شد.');
  }
  (async () => {
    try {
      await check();
      const dataUrl = await chrome.tabs.captureVisibleTab(windowId, {format:'png'});
      await check();
      respond({dataUrl});
    } catch (e) {
      respond({error:e.message, fatal: changed || !/MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND/i.test(e.message)});
    } finally { chrome.tabs.onActivated.removeListener(onChange); }
  })();
  return true;
});
