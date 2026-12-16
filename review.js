const [source,key] = location.hash.slice(1).split(':');
const ask = (type,index) => chrome.tabs.sendMessage(Number(source),{type,key,index},{frameId:0});
const pages = [], removed = [];
let busy = false, meta;
function selected() {
  const input = $('range').value.trim().replace(/[۰-۹]/g,c=>c.charCodeAt(0)-1776)
    .replace(/[٠-٩]/g,c=>c.charCodeAt(0)-1632).replace(/،/g,',');
  if (!input) return pages.slice();
  const result = new Set();
  for (const piece of input.split(',')) {
    const m = piece.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
    if (!m || +m[1]<1 || +(m[2]||m[1])>pages.length || +(m[2]||m[1])<+m[1])
      throw Error(tr('بازهٔ صفحات معتبر نیست.','Invalid page range.'));
    for (let i=+m[1];i<=+(m[2]||m[1]);i++) result.add(pages[i-1]);
  }
  return [...result];
}
function update() {
  const pdf = $('format').value==='PDF';
  $('paper').disabled = $('ocr').disabled = !pdf || busy;
  $('quality').disabled = busy || $('format').value==='PNG';
  $('percent').textContent = $('quality').value+'%';
  $('undo').disabled = busy || !removed.length;
  $('save').disabled = true;
  $('status').textContent = '';
  try {
    const n = selected().length;
    $('info').textContent = tr(n+' از '+pages.length+' صفحه',n+' of '+pages.length+' pages') +
      (!pdf && n>1 ? ' • ZIP' : '');
    $('save').disabled = busy || !n;
  } catch(e) { $('status').textContent=e.message; $('info').textContent=''; }
}
function draw(reset=false) {
  if (reset) $('range').value='';
  $('range').placeholder=tr('همه یا ۱-۳، ۵','All or 1-3, 5');
  $('pages').replaceChildren();
  pages.forEach((p,i)=>{
    const card=document.createElement('article');
    const img=new Image();
    img.loading='lazy'; img.src=p.url; img.tabIndex=0;
    img.alt=tr('صفحه ','Page ')+(i+1);
    img.onclick=()=>{ $('zoom').querySelector('img').src=p.url; $('zoom').showModal(); };
    img.onkeydown=e=>{if(e.key==='Enter') img.click();};
    const row=document.createElement('div'), label=document.createElement('span');
    label.textContent=img.alt;
    row.append(label);
    function control(text,title,disabled,fn) {
      const button=document.createElement('button');
      button.textContent=text;button.title=title;button.setAttribute('aria-label',title);
      button.disabled=disabled;
      button.onclick=()=>{if(!busy){fn();draw(true);}};
      row.append(button);
    }
    function move(j){ [pages[i],pages[j]]=[pages[j],pages[i]]; }
    control(tr('→','←'),tr('جلوتر','Move earlier'),i===0,()=>move(i-1));
    control(tr('←','→'),tr('عقب‌تر','Move later'),i===pages.length-1,()=>move(i+1));
    control(tr('حذف','Delete'),tr('حذف','Delete'),false,()=>removed.push({i,p:pages.splice(i,1)[0]}));
    card.append(img,row);$('pages').append(card);
  });
  update();
}
$('zoom').querySelector('button').onclick=()=>$('zoom').close();
$('undo').onclick=()=>{ const {i,p}=removed.pop();pages.splice(i,0,p);draw(true); };
for (const el of document.querySelectorAll('aside input,aside select')) el.oninput=update;
window.addEventListener('languagechange',()=>{if(meta && !busy) draw();});
async function loadBatch(){
  try {
    meta = await ask('meta');
    $('name').value=meta.name;
    $('paper').value=meta.paper;
    $('quality').value=Math.round(meta.quality*100);
    if(meta.partial) $('warning').textContent=meta.partial+tr(' خروجی ناقص است.',' Partial output.');
    for(let i=0;i<meta.count;i++){
      $('info').textContent=tr('دریافت صفحه ','Loading page ')+(i+1)+' / '+meta.count;
      const {src,wpt,hpt}=await ask('page',i);
      const blob=await (await fetch(src)).blob();
      pages.push({blob,url:URL.createObjectURL(blob),wpt,hpt});
    }
    await ask('done');
    draw();
  } catch(e) {
    $('status').textContent=tr('ارتباط با تب اصلی قطع شد. دوباره ثبت کنید.','Source tab unavailable. Capture again.');
    if(pages.length) {meta.partial=true; $('warning').textContent=tr('ثبت ناقص','Partial capture'); draw();}
  }
}
function download(blob,ext) {
  let name=$('name').value.replace(/[\\/:*?"<>|\u0000-\u001f]/g,' ').trim().replace(/\.(pdf|jpg|png|zip)$/i,'').replace(/[. ]+$/,'')||'S2PDF';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)) name='_'+name;
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download=name+(meta.partial?'-partial':'')+'.'+ext;
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
async function makeWorker(lang) {
  const base = new URL('.',location.href).href;
  return Tesseract.createWorker(lang.split('+'),1,{
    workerPath:base+'worker.min.js',workerBlobURL:false,corePath:base+'tesseract-core-lstm.js',
    langPath:base,cacheMethod:'none'
  });
}
async function encode(page,worker,format) {
  const bitmap=await createImageBitmap(page.blob);
  const c=document.createElement('canvas'),ctx=c.getContext('2d');
  c.width=Math.min(bitmap.width, +$('width').value || bitmap.width);
  c.height=Math.max(1,Math.round(bitmap.height*c.width/bitmap.width));
  ctx.imageSmoothingQuality='high';
  if ($('gray').checked) ctx.filter='grayscale(100%)';
  ctx.drawImage(bitmap,0,0,c.width,c.height);bitmap.close();
  const blob=await new Promise(r=>c.toBlob(r,format==='png'?'image/png':'image/jpeg',+$('quality').value/100));
  if(!blob) throw Error(tr('خطای تبدیل تصویر','Image encoding failed'));
  if(format!=='pdf')return blob;
  const words=[];
  if(worker){
    const {data}=await worker.recognize(c,{}, {blocks:true,text:true});
    for(const block of data.blocks || []) for(const para of block.paragraphs)
      for(const line of para.lines) for(const {text,bbox} of line.words) words.push({text,bbox});
  }
  const result={w:c.width,h:c.height,wpt:page.wpt,hpt:page.hpt,words,jpg:new Uint8Array(await blob.arrayBuffer())};
  c.width=c.height=0;
  return result;
}
$('save').onclick=async()=>{
  if(busy)return;
  const list=selected(),format=$('format').value.toLowerCase(),out=[];
  const controls=document.querySelectorAll('aside input,aside button,aside select,header button');
  busy=true;
  controls.forEach(el=>el.disabled=true);
  $('pages').inert=true;
  $('status').textContent='';
  let worker,notice='';
  try {
    if(format==='pdf' && $('ocr').value){
      $('info').textContent=tr('آماده‌سازی تشخیص متن…','Preparing OCR…');
      worker=await makeWorker($('ocr').value);
    }
    for (const page of list){
      $('info').textContent=(worker?'OCR • ':tr('پردازش ','Processing '))+(out.length+1)+' / '+list.length;
      out.push(await encode(page,worker,format));
    }
    let file,ext=format;
    if(format==='pdf'){
      const empty=worker && out.filter(p=>!p.words.length).length;
      if(empty)notice=tr('متن شناسایی نشد، تعداد صفحات: ','Pages without detected text: ')+empty;
      file=s2pdfBuild(out,$('paper').value);
    } else if(out.length===1) file=out[0];
    else {
      const zip=new JSZip();
      out.forEach((blob,i)=>zip.file(String(i+1).padStart(3,'0')+'.'+format,blob));
      file=await zip.generateAsync({type:'blob'});ext='zip';
    }
    download(file,ext);
    notice+=(notice?' • ':'')+tr('حجم فایل ','File size ')+(file.size/1024).toFixed(1)+' KB';
  }catch(e){notice=tr('خطا در خروجی. ','Export failed. ')+e.message;}
  finally{
    if(worker) await worker.terminate().catch(()=>{});
    busy=false;controls.forEach(el=>el.disabled=false);$('pages').inert=false;update();
    $('info').textContent=notice;
  }
};
loadBatch();
