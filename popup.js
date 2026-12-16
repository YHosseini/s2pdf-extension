for (const id of ['clean','review']) {
  $(id).checked = localStorage[id] !== 'false';
  $(id).onchange = () => localStorage[id] = $(id).checked;
}
const keys = ['name','paper','quality','wait','step','maxShots'];
try {
  const saved = JSON.parse(localStorage.getItem('s2pdf') || '{}');
  for (const id of keys) {
    if (saved[id] == null) continue;
    const field = $(id), original = field.value;
    field.value = saved[id];
    if (!field.checkValidity() || (field.tagName === 'SELECT' && !field.value)) field.value = original;
  }
} catch {}
$('settings').addEventListener('invalid', () => document.querySelector('details').open = true, true);
async function run(mode) {
  if (!$('settings').reportValidity()) return;
  const buttons = document.querySelectorAll('button');
  buttons.forEach(b => b.disabled = true);
  $('status').textContent = '';
  try {
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    if (!tab || !/^(https?|file):/.test(tab.url || '')) throw Error(tr('یک صفحهٔ وب قابل دسترسی باز کنید.','Open an accessible web page.'));
    const values = Object.fromEntries(keys.map(id => [id, $(id).value]));
    try { localStorage.setItem('s2pdf', JSON.stringify(values)); } catch {}
    const target = {tabId:tab.id};
    const [result] = await chrome.scripting.executeScript({
      target, func: options => {
        if (window.__s2pdfRunning) return false;
        window.__s2pdfOptions = options;
        return true;
      }, args:[{mode, english, clean:$('clean').checked, review:$('review').checked, filename:values.name.trim(), paper:values.paper, quality:+values.quality,
        wait:+values.wait, step:+values.step, maxShots:+values.maxShots}]
    });
    if (!result.result) throw Error(tr('ثبت در حال انجام است.','Capture already running.'));
    await chrome.scripting.executeScript({target:{tabId:tab.id,documentIds:[result.documentId]},files:['pdf.js','content.js']});
    window.close();
  } catch (e) {
    $('status').textContent = /cannot access|permission/i.test(e.message) ?
      tr('دسترسی به این صفحه ممکن نیست. مجوز فایل محلی را بررسی کنید.','Page unavailable. For local files, check file access.') : e.message;
    buttons.forEach(b => b.disabled = false);
  }
}
$('settings').onsubmit = e => { e.preventDefault(); run('auto'); };
for (const mode of ['pick','visible']) $(mode).onclick = () => run(mode);

