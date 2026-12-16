const $ = (id) => document.getElementById(id);

try {
  const saved = JSON.parse(localStorage.getItem('s2pdf') || '{}');
  if (saved.wait) $('wait').value = saved.wait;
  if (saved.name) $('name').value = saved.name;
  if (saved.step) $('step').value = saved.step;
} catch (e) {}

async function run(mode) {
  const status = $('status');
  status.textContent = '';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^(https?|file):/.test(tab.url || '')) {
      status.textContent = 'این صفحه قابل اسکرین‌شات نیست. صفحه‌ی ویوری را باز کنید.';
      return;
    }
    const wait = Math.max(500, Number($('wait').value) || 800);
    const filename = $('name').value.trim();
    const step = Math.max(0, Number($('step').value) || 0);
    try { localStorage.setItem('s2pdf', JSON.stringify({ wait, name: filename, step })); } catch (e) {}

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (o) => { window.__s2pdfOptions = o; },
      args: [{ mode, wait, filename, step }],
    });
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['pdf.js', 'content.js'],
    });
    window.close();
  } catch (e) {
    status.textContent = 'خطا: ' + (e && e.message ? e.message : e);
  }
}

$('auto').addEventListener('click', () => run('auto'));
$('pick').addEventListener('click', () => run('pick'));
