// Discard a frame if the active tab changed at either side of the capture.
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg?.type !== 'capture' || !sender.tab || sender.frameId !== 0) return;
  const {id, windowId} = sender.tab;
  let changed = false;
  const onChange = info => { if (info.windowId === windowId) changed = true; };
  chrome.tabs.onActivated.addListener(onChange);
  async function check() {
    const [active] = await chrome.tabs.query({active:true, windowId});
    if (changed || active?.id !== id) throw Error(msg.english ? 'Active tab changed. Capture stopped.' : 'تب فعال تغییر کرد. ثبت متوقف شد.');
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

chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if (msg?.type !== 'review' || sender.frameId !== 0 || !sender.tab || !/^[a-f0-9]{32}$/.test(msg.key)) return;
  const url = chrome.runtime.getURL('review.html') + '#' + sender.tab.id + ':' + msg.key;
  chrome.tabs.create({url,windowId:sender.tab.windowId}).then(()=>reply({ok:true}),e=>reply({error:e.message}));
  return true;
});

