const $ = id => document.getElementById(id);
let english = localStorage.lang === 'en';
let dark = localStorage.theme ? localStorage.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
const tr = (fa,en) => english ? en : fa;
function refresh() {
  document.documentElement.lang = tr('fa','en');
  document.documentElement.dir = tr('rtl','ltr');
  document.documentElement.classList.toggle('dark',dark);
  $('theme').textContent = dark ? '☀' : '☾';
  $('lang').textContent = tr('EN','فا');
  for (const el of document.querySelectorAll('[data-en]')) {
    el.dataset.fa ??= el.textContent;
    el.textContent = tr(el.dataset.fa,el.dataset.en);
  }
  if ($('step')) $('step').placeholder = tr('خودکار','Auto');
  $('name').placeholder = tr('عنوان صفحه','Page title');
  window.dispatchEvent(new Event('languagechange'));
}
$('theme').onclick = () => { dark=!dark;localStorage.theme=dark?'dark':'light';refresh(); };
$('lang').onclick = () => { english=!english;localStorage.lang=tr('fa','en');refresh(); };
refresh();
