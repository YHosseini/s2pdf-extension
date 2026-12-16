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
         '/Resources << /XObject << /Im0 ' + im + ' 0 R >> >> /Contents ' + ct + ' 0 R >>');
    endObj();

    const content = 'q ' + matrix + ' cm /Im0 Do Q';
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

  const total = 3 + 3 * n;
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

