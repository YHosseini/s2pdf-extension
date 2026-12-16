// Minimal PDF writer: one JPEG image per page, no external libraries.
// pages: [{ jpg: Uint8Array, w: px, h: px, wpt: points, hpt: points }]
function s2pdfBuild(pages, paper) {
  const enc = new TextEncoder();
  const chunks = [];
  const offsets = [];
  let offset = 0;

  const push = (data) => {
    const u = typeof data === 'string' ? enc.encode(data) : data;
    chunks.push(u);
    offset += u.length;
  };
  const startObj = (id) => { offsets[id] = offset; push(id + ' 0 obj\n'); };
  const endObj = () => push('\nendobj\n');

  const n = pages.length;
  const font = 3 + n*3;
  const codes = new Set();
  const hex = code => code.toString(16).padStart(4,'0');
  const searchable = pages.some(p=>p.words?.length);
  push('%PDF-1.4\n');

  startObj(1);
  push('<< /Type /Catalog /Pages 2 0 R >>');
  endObj();

  const kids = pages.map((_, i) => (3 + 3 * i) + ' 0 R').join(' ');
  startObj(2);
  push('<< /Type /Pages /Kids [' + kids + '] /Count ' + n + ' >>');
  endObj();

  pages.forEach((p, i) => {
    const pg = 3 + 3 * i, ct = 4 + 3 * i, im = 5 + 3 * i;
    const a4 = paper === 'a4';
    const W = a4 ? 595.28 : p.wpt, H = a4 ? 841.89 : p.hpt;
    const scale = Math.min(W / p.wpt, H / p.hpt);
    const width = p.wpt * scale, height = p.hpt * scale;
    const matrix = [width, 0, 0, height, (W-width)/2, (H-height)/2]
      .map(value => value.toFixed(3)).join(' ');

    startObj(pg);
    push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] ' +
         '/Resources << ' + (searchable ? '/Font << /OCR '+font+' 0 R >> ' : '') + '/XObject << /Im0 ' + im + ' 0 R >> >> /Contents ' + ct + ' 0 R >>');
    endObj();

    let content = 'q ' + matrix + ' cm /Im0 Do Q';
    for (const {text,bbox} of p.words || []) {
      const {x0,y0,x1,y1} = bbox;
      const chars = Array.from(text.trim()).filter(c=>c.codePointAt(0)<=65535);
      if (!chars.length || x1<=x0 || y1<=y0) continue;
      // PDF readers reorder RTL runs from their visual positions.
      if (/[\u0600-\u06ff]/.test(text) && /\p{L}/u.test(text)) chars.reverse();
      const encoded = chars.map(ch=>{
        const code = ch.charCodeAt(0);
        codes.add(code);
        return hex(code);
      }).join('');
      const tm = [(x1-x0)*width/p.w/chars.length,0,0,(y1-y0)*height/p.h,
        (W-width)/2+x0*width/p.w,(H-height)/2+(p.h-y1)*height/p.h];
      content += '\nBT /OCR 1 Tf 3 Tr '+tm.map(x=>x.toFixed(4)).join(' ')+' Tm <'+encoded+'> Tj ET';
    }
    startObj(ct);
    push('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
    endObj();

    startObj(im);
    push('<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h +
         ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpg.length +
         ' >>\nstream\n');
    push(p.jpg);
    push('\nendstream');
    endObj();
  });

  if (searchable) {
    startObj(font);
    push('<< /Type /Font /Subtype /Type0 /BaseFont /S2PDF /Encoding /Identity-H /DescendantFonts ['+(font+1)+' 0 R] /ToUnicode '+(font+3)+' 0 R >>');
    endObj();
    startObj(font+1);
    push('<< /Type /Font /Subtype /CIDFontType2 /BaseFont /S2PDF /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /DW 1000 /FontDescriptor '+(font+2)+' 0 R >>');
    endObj();
    startObj(font+2);
    push('<< /Type /FontDescriptor /FontName /S2PDF /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 1000 /Descent 0 /CapHeight 1000 /StemV 80 >>');
    endObj();
    let cmap = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /S2PDF-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n';
    const list = [...codes].sort((a,b)=>a-b);
    for(let i=0;i<list.length;i+=100){
      const group=list.slice(i,i+100);
      cmap+=group.length+' beginbfchar\n'+group.map(c=>'<'+hex(c)+'> <'+hex(c)+'>').join('\n')+'\nendbfchar\n';
    }
    cmap+='endcmap\nCMapName currentdict /CMap defineresource pop\nend end';
    startObj(font+3);
    push('<< /Length '+cmap.length+' >>\nstream\n'+cmap+'\nendstream');
    endObj();
  }
  const total = font + (searchable ? 4 : 0);
  const xrefPos = offset;
  let x = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
  for (let id = 1; id < total; id++) {
    x += String(offsets[id]).padStart(10, '0') + ' 00000 n \n';
  }
  push(x);
  push('trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF');

  return new Blob(chunks, { type: 'application/pdf' });
}

if (typeof module !== 'undefined') module.exports = { s2pdfBuild };


