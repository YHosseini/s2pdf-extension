void (async () => {
  if (window.__s2pdfRunning) return;
  window.__s2pdfRunning = true;

  const opts = Object.assign(
    { mode: 'auto', wait: 800, maxShots: 500, filename: '', step: 0 },
    window.__s2pdfOptions || {}
  );
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const nextFrames = async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await sleep(120);
  };

  let stopRequested = false;
  let discard = false;
  let interrupted = false;
  let partial = '';
  const visible = opts.mode === 'visible';
  const interrupt = () => {
    if (document.hidden) {
      interrupted = true;
      stopRequested = true;
    }
  };
  document.addEventListener('visibilitychange', interrupt);

  // ---------- small status box ----------
  const box = document.createElement('div');
  box.style.cssText =
    'position:fixed;z-index:2147483647;bottom:16px;left:16px;background:#073f42;color:#fff;' +
    'font:14px/1.6 Tahoma,system-ui,sans-serif;padding:10px 14px;border-radius:10px;' +
    'box-shadow:0 4px 16px rgba(0,0,0,.4);direction:rtl;max-width:320px;white-space:pre-line;';
  const msgEl = document.createElement('div');
  const btn = document.createElement('button');
  btn.style.cssText =
    'margin-top:8px;padding:5px 10px;border:0;border-radius:6px;background:#008073;color:#fff;' +
    'font:inherit;cursor:pointer;';
  box.appendChild(msgEl);
  box.appendChild(btn);
  document.documentElement.appendChild(box);

  const setMsg = (t) => { msgEl.textContent = t; };
  const setBtn = (label, fn) => {
    if (!label) { btn.style.display = 'none'; return; }
    btn.style.display = '';
    btn.textContent = label;
    btn.onclick = fn;
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { discard = true; stopRequested = true; }
  };
  document.addEventListener('keydown', onKey, true);

  // ---------- scroll container helpers ----------
  const isDoc = (el) =>
    el === document.scrollingElement || el === document.documentElement || el === document.body;

  const findScrollable = (el) => {
    for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (/(auto|scroll|overlay)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 20) return e;
    }
    return document.scrollingElement;
  };

  const autoDetect = () => {
    const vw = window.innerWidth, vh = window.innerHeight;
    let best = null, bestArea = 0;
    for (const e of document.querySelectorAll('*')) {
      if (e === document.body || e === document.documentElement) continue;
      const s = getComputedStyle(e);
      if (!/(auto|scroll|overlay)/.test(s.overflowY)) continue;
      if (e.scrollHeight <= e.clientHeight + 50 || e.clientWidth < 300 || e.clientHeight < 200) continue;
      const r = e.getBoundingClientRect();
      const w = Math.min(vw, r.right) - Math.max(0, r.left);
      const h = Math.min(vh, r.bottom) - Math.max(0, r.top);
      if (w <= 0 || h <= 0) continue;
      if (w * h > bestArea) { best = e; bestArea = w * h; }
    }
    const doc = document.scrollingElement;
    const docScrollable = doc.scrollHeight > doc.clientHeight + 50;
    if (best && (bestArea >= 0.5 * vw * vh || !docScrollable)) return best;
    return doc;
  };

  // visible part of the scroll container, in viewport CSS pixels
  const geom = (el) => {
    const vw = window.innerWidth, vh = window.innerHeight;
    if (isDoc(el)) {
      const d = document.documentElement;
      const sc = document.scrollingElement;
      return { x: 0, y: 0, w: d.clientWidth, h: d.clientHeight, top: sc.scrollTop, total: sc.scrollHeight, off: 0 };
    }
    const r = el.getBoundingClientRect();
    const cx = r.left + el.clientLeft, cy = r.top + el.clientTop;
    const x = Math.max(0, cx), y = Math.max(0, cy);
    const x2 = Math.min(vw, cx + el.clientWidth), y2 = Math.min(vh, cy + el.clientHeight);
    return { x, y, w: x2 - x, h: y2 - y, top: el.scrollTop, total: el.scrollHeight, off: y - cy };
  };

  // ---------- manual pick ----------
  const pickElement = () =>
    new Promise((resolve) => {
      const layer = document.createElement('div');
      layer.style.cssText =
        'position:fixed;inset:0;z-index:2147483646;cursor:crosshair;background:rgba(0,0,0,.04);';
      const hl = document.createElement('div');
      hl.style.cssText =
        'position:fixed;z-index:2147483646;pointer-events:none;border:3px solid #008073;' +
        'background:rgba(0,128,115,.12);display:none;';
      document.documentElement.appendChild(layer);
      document.documentElement.appendChild(hl);

      const under = (x, y) => {
        layer.style.pointerEvents = 'none';
        box.style.pointerEvents = 'none';
        const e = document.elementFromPoint(x, y);
        layer.style.pointerEvents = 'auto';
        box.style.pointerEvents = 'auto';
        return findScrollable(e);
      };
      const done = (val) => {
        layer.remove(); hl.remove();
        document.removeEventListener('keydown', esc, true);
        resolve(val);
      };
      const esc = (e) => { if (e.key === 'Escape') done(null); };
      document.addEventListener('keydown', esc, true);

      layer.addEventListener('mousemove', (ev) => {
        const g = geom(under(ev.clientX, ev.clientY));
        hl.style.display = 'block';
        hl.style.left = g.x + 'px'; hl.style.top = g.y + 'px';
        hl.style.width = g.w + 'px'; hl.style.height = g.h + 'px';
      });
      layer.addEventListener('click', (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        done(under(ev.clientX, ev.clientY));
      });
      setBtn('لغو', () => done(null));
    });

  // ---------- capture ----------
  let lastCapture = 0;
  const capture = async () => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const wait = 600 - (Date.now() - lastCapture);
      if (wait > 0) await sleep(wait);
      const res = await new Promise((resolve) => {
        chrome.runtime.sendMessage({ type: 'capture' }, (r) => {
          if (chrome.runtime.lastError) resolve({ error: chrome.runtime.lastError.message });
          else resolve(r || { error: 'no response' });
        });
      });
      lastCapture = Date.now();
      if (res.dataUrl) return res.dataUrl;
      if (res.fatal || attempt === 3) throw new Error(res.error || 'capture failed');
      await sleep(900);
    }
  };

  const loadImage = (src) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('image load failed'));
      img.src = src;
    });

  // ---------- page detection ----------
  // Finds the repeated "page" blocks of the viewer (3+ similar siblings) and returns
  // their top edges in scroll-content coordinates. Re-evaluated on every step because
  // many viewers render pages lazily.
  const toContent = (v, g) => v - g.y + g.top + g.off;

  const findPageTops = (el, g) => {
    const root = isDoc(el) ? document.body : el;
    const minW = g.w * 0.3;
    let best = null;
    let seen = 0;
    const queue = [[root, 0]];
    while (queue.length && seen < 4000) {
      const [node, depth] = queue.shift();
      seen++;
      const kids = node.children;
      if (kids.length >= 3) {
        const groups = new Map();
        for (const k of kids) {
          if (k === box) continue;
          const cls = typeof k.className === 'string' ? k.className.replace(/\s+/g, ' ').trim() : '';
          const key = k.tagName + '|' + cls;
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(k);
        }
        for (const members of groups.values()) {
          if (members.length < 3) continue;
          const tops = [];
          for (const m of members) {
            const r = m.getBoundingClientRect();
            if (r.height >= 80 && r.width >= minW) tops.push(toContent(r.top, g));
          }
          if (tops.length >= 3 && (!best || tops.length > best.length)) best = tops;
        }
      }
      if (depth < 6) for (const k of kids) if (k !== box) queue.push([k, depth + 1]);
    }
    return best ? best.sort((a, b) => a - b) : null;
  };

  // Decide where this shot ends and where the next one has to start.
  // `end` is also the crop line of this shot, so every PDF page stops exactly at a
  // page boundary and a tiny scroll error can never accumulate.
  const planStep = (el, g, state) => {
    const cur = g.top + g.off;
    const maxStep = g.h;
    if (visible) return {end:cur+g.h, target:g.top};
    if (opts.step > 0) {
      if (state.manualBase == null) state.manualBase = cur;
      const step = Math.min(opts.step, maxStep);
      state.manualBase += step;
      state.how = 'ثابت ' + Math.round(step) + 'px';
      return { end: state.manualBase, target: state.manualBase - g.off };
    }
    const tops = findPageTops(el, g);
    if (tops) {
      const t = tops.find((x) => x > cur + g.h * 0.25 && x <= cur + g.h + 2);
      if (t != null) {
        state.how = 'مرز صفحه‌ها';
        return { end: t, target: t - g.off };
      }
    }
    state.how = 'ارتفاع پنجره';
    return { end: cur + maxStep, target: g.top + maxStep };
  };

  const maxScrollOf = (sc) => sc.scrollHeight - sc.clientHeight;

  const scrollToExact = async (sc, target, first) => {
    for (let i = 0; i < 3; i++) {
      sc.scrollTo({ top: target, behavior: 'instant' });
      await sleep(i === 0 ? first : 250);
      if (Math.abs(sc.scrollTop - target) <= 1) return;
      if (target > sc.scrollTop && sc.scrollTop >= maxScrollOf(sc) - 1) return; // clamped at the end
    }
  };

  const captureAll = async (el, sc) => {
    const pages = [];
    let bytes = 0;
    const viewport = [innerWidth, innerHeight, devicePixelRatio];
    const verify = g => {
      if (interrupted || document.hidden) throw Error('تب تغییر کرد. دوباره شروع کنید.');
      if (viewport.some((v,i) => v !== [innerWidth,innerHeight,devicePixelRatio][i])
          || Math.abs(sc.scrollTop - g.top) > 1)
        throw Error('اندازه یا موقعیت صفحه تغییر کرد. دوباره شروع کنید.');
    };
    const state = { how: '', manualBase: null };
    const snapTargets = isDoc(el) ? [document.documentElement, document.body, sc] : [sc];
    const savedStyles = snapTargets.map((t) => [t, t.style.scrollSnapType, t.style.scrollBehavior]);
    snapTargets.forEach((t) => { t.style.scrollSnapType = 'none'; t.style.scrollBehavior = 'auto'; });

    try {
      if (!visible) await scrollToExact(sc, 0, opts.wait);
      if (!visible && (Math.abs(sc.scrollTop) > 1 || geom(el).off > 1))
        throw Error('ابتدای ناحیه پیدا نشد. آن را کامل در پنجره قرار دهید.');

      let prevEnd = null; // content y up to which everything is already captured
      setBtn('توقف و ذخیره PDF', () => { stopRequested = true; });

      while (pages.length < opts.maxShots && !stopRequested) {
        const g = geom(el);
        if (g.w < 50 || g.h < 50) throw new Error('ناحیه‌ی اسکرول خیلی کوچک است');
        const coveredTop = g.top + g.off;
        const bottom = coveredTop + g.h;
        if (prevEnd != null && coveredTop > prevEnd + 1)
          throw Error('بخشی از صفحه جا افتاد. گام کوچک‌تری انتخاب کنید.');
        const atEnd = visible || bottom >= g.total - 1;
        const plan = planStep(el, g, state);
        const end = atEnd ? bottom : Math.min(bottom, plan.end);

        box.style.visibility = 'hidden';
        await nextFrames();
        if (stopRequested) { box.style.visibility = 'visible'; break; }
        verify(g);
        let dataUrl;
        try { dataUrl = await capture(); } finally { box.style.visibility = 'visible'; }

        verify(g);
        if (discard) break;
        // drop the part that the previous shot already contains
        const skip = prevEnd == null ? 0 : Math.max(0, prevEnd - coveredTop);
        const hCss = end - (coveredTop + skip);
        if (hCss < 1) { partial = 'ادامهٔ صفحه قابل ثبت نبود.'; break; }

        const img = await loadImage(dataUrl);
        const scale = img.naturalWidth / window.innerWidth;
        const sx = Math.round(g.x * scale);
        const sy = Math.round((g.y + skip) * scale);
        const sw = Math.min(Math.round(g.w * scale), img.naturalWidth - sx);
        const sh = Math.min(Math.round((g.y + skip + hCss) * scale) - sy, img.naturalHeight - sy);
        const canvas = document.createElement('canvas');
        canvas.width = sw; canvas.height = sh;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, sw, sh);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
        const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', opts.quality || 0.92));
        canvas.width = canvas.height = 0;
        if (!blob) throw Error('تبدیل عکس ناموفق بود. اندازهٔ پنجره را کاهش دهید.');
        bytes += blob.size;
        if (bytes > 160 * 1024 * 1024) { partial = 'سقف حجم تصاویر رسید.'; break; }
        const jpg = new Uint8Array(await blob.arrayBuffer());
        pages.push({ jpg, w: sw, h: sh, wpt: g.w * 0.75, hpt: hCss * 0.75 });

        prevEnd = end;
        const pct = Math.min(100, Math.round((end / g.total) * 100));
        setMsg('در حال گرفتن اسکرین‌شات... بخش ' + pages.length + ' (' + pct + '٪)\n' +
               'گام: ' + state.how + '\nبرای لغو بدون ذخیره: Esc');

        if (atEnd || stopRequested) break;
        if (pages.length >= opts.maxShots) { partial = 'سقف تعداد تصاویر رسید.'; break; }
        verify(g);

        await scrollToExact(sc, plan.target, opts.wait);
        if (sc.scrollTop === g.top) {
          // maybe content is still loading: wait longer once
          await sleep(Math.max(1500, opts.wait * 2));
          await scrollToExact(sc, plan.target, opts.wait);
          if (sc.scrollTop === g.top) { partial = 'اسکرول ادامه پیدا نکرد.'; break; }
        }
      }
      return pages;
    } finally {
      savedStyles.forEach(([t, snap, beh]) => { t.style.scrollSnapType = snap; t.style.scrollBehavior = beh; });
    }
  };

  // ---------- main ----------
  let sc = null, origTop = 0;
  try {
    let el;
    if (opts.mode === 'pick') {
      setMsg('روی بخشی که اسکرول می‌شود کلیک کنید (Esc = لغو)');
      el = await pickElement();
      if (!el) return;
    } else {
      setMsg('در حال پیدا کردن ناحیه‌ی اسکرول...');
      setBtn(null);
      el = visible ? document.scrollingElement : autoDetect();
    }
    sc = isDoc(el) ? document.scrollingElement : el;
    origTop = sc.scrollTop;

    const pages = await captureAll(el, sc);
    if (discard) return;
    if (interrupted) throw Error('تب تغییر کرد. ثبت متوقف شد.');
    if (!pages.length) {
      setMsg('تصویری گرفته نشد.');
      setBtn(null);
      await sleep(3000);
      return;
    }

    setBtn(null);
    setMsg('در حال ساخت PDF از ' + pages.length + ' تصویر...');
    await sleep(50);
    if (discard || interrupted) return;
    const pdf = s2pdfBuild(pages, opts.paper);

    let name = (opts.filename || document.title || 'screenshots')
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'screenshots';
    name = name.replace(/(\.pdf)+$/i, '').replace(/[. ]+$/, '') || 'screenshots';
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)) name = '_' + name;
    name += partial ? '-partial.pdf' : '.pdf';

    const url = URL.createObjectURL(pdf);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);

    setMsg((partial ? partial + ' خروجی ناقص است.\n' : '') + 'درخواست دانلود PDF ارسال شد • ' + pages.length + ' صفحه');
    await sleep(partial ? 6000 : 2500);
  } catch (e) {
    console.error('[Scroll Capture to PDF]', e);
    setBtn(null);
    setMsg('خطا: ' + (e && e.message ? e.message : e));
    await sleep(6000);
  } finally {
    try { if (sc && !visible) sc.scrollTo({ top: origTop, behavior: 'instant' }); } catch (e) {}
    document.removeEventListener('visibilitychange', interrupt);
    document.removeEventListener('keydown', onKey, true);
    box.remove();
    window.__s2pdfRunning = false;
  }
})();

