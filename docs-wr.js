/* MultiCompres.Arts — penulis DOCX dan XLSX dari model halaman */
(function () {
'use strict';
const D = window.__docs, esc = D.esc, T = D.enc;
const tw = v => Math.round(v * 20), emu = v => Math.round(v * 12700);
const hex6 = c => (c || '#000000').replace('#', '').toUpperCase().padStart(6, '0').slice(0, 6);
const XH = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

/* gambar semua elemen non-teks sebuah halaman ke satu raster (untuk latar) */
D.rasterGraphics = async function (pg, scale) {
  const sc = scale || 2, cv = document.createElement('canvas'); cv.width = Math.ceil(pg.w * sc); cv.height = Math.ceil(pg.h * sc);
  const x = cv.getContext('2d'); x.fillStyle = pg.bg || '#ffffff'; x.fillRect(0, 0, cv.width, cv.height); x.scale(sc, sc);
  let any = false;
  for (const e of pg.els) {
    if (e.k === 'r') { any = true; x.beginPath(); if (e.ell) x.ellipse(e.x + e.w / 2, e.y + e.h / 2, e.w / 2, e.h / 2, 0, 0, 7); else if (e.poly) { e.poly.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); } else if (e.r && x.roundRect) x.roundRect(e.x, e.y, e.w, e.h, e.r); else x.rect(e.x, e.y, e.w, e.h); if (e.fill) { x.fillStyle = e.fill; x.fill(); } if (e.stroke) { x.strokeStyle = e.stroke; x.lineWidth = e.sw || .75; x.stroke(); } }
    else if (e.k === 'l') { any = true; x.beginPath(); x.moveTo(e.x1, e.y1); x.lineTo(e.x2, e.y2); x.strokeStyle = e.color || '#000'; x.lineWidth = e.sw || .75; x.setLineDash(e.dash || []); x.stroke(); x.setLineDash([]); }
    else if (e.k === 'i') { any = true; try { const bmp = await createImageBitmap(new Blob([e.data])); x.save(); if (e.clip) { x.beginPath(); x.rect(e.clip[0], e.clip[1], e.clip[2], e.clip[3]); x.clip(); } if (e.rot) { x.translate(e.x + e.w / 2, e.y + e.h / 2); x.rotate(e.rot * Math.PI / 180); x.drawImage(bmp, -e.w / 2, -e.h / 2, e.w, e.h); } else x.drawImage(bmp, e.x, e.y, e.w, e.h); x.restore(); } catch (er) { /* abaikan */ } }
  }
  if (!any) return null;
  const b = await D.canvasBlob(cv, 'image/jpeg', .88);
  return { data: new Uint8Array(await b.arrayBuffer()), type: 'jpeg' };
};

/* ================= DOCX ================= */
const WNS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const rPrXml = r => '<w:rPr><w:rFonts w:ascii="' + esc(r.fn || 'Calibri') + '" w:hAnsi="' + esc(r.fn || 'Calibri') + '" w:cs="' + esc(r.fn || 'Calibri') + '"/>' + (r.b ? '<w:b/>' : '') + (r.i ? '<w:i/>' : '') + (r.st ? '<w:strike/>' : '') + '<w:color w:val="' + hex6(r.color) + '"/><w:sz w:val="' + Math.max(2, Math.round(r.size * 2)) + '"/><w:szCs w:val="' + Math.max(2, Math.round(r.size * 2)) + '"/>' + (r.u ? '<w:u w:val="single"/>' : '') + (r.hl ? '<w:shd w:val="clear" w:color="auto" w:fill="' + hex6(r.hl) + '"/>' : '') + '</w:rPr>';
const runXml = r => { const parts = String(r.s).split('\t'); return parts.map((s, i) => '<w:r>' + rPrXml(r) + (i ? '<w:tab/>' : '') + (s ? '<w:t xml:space="preserve">' + esc(s) + '</w:t>' : '') + '</w:r>').join(''); };

D.writeDocx = async function (doc, opt) {
  opt = opt || {};
  const mode = opt.mode || (doc.kind === 'pptx' ? 'exact' : 'flow');
  const ent = [], rels = []; const mediaNames = new Map(); let did = 1, bm = 0;
  const addMedia = im => { let nm = mediaNames.get(im.data); if (!nm) { nm = 'image' + (mediaNames.size + 1) + (im.type === 'jpeg' ? '.jpeg' : '.png'); mediaNames.set(im.data, nm); ent.push({ name: 'word/media/' + nm, data: im.data, store: true }); rels.push({ id: 'rId' + (rels.length + 10), nm }); } return rels.find(r => r.nm === nm).id; };
  const anchor = (e, behind) => {
    const rid = addMedia(e); let X = e.x, Y = e.y, W = e.w, H = e.h, src = '';
    if (e.clip) { const l = (e.clip[0] - e.x) / e.w, t = (e.clip[1] - e.y) / e.h, r = 1 - (e.clip[0] + e.clip[2] - e.x) / e.w, b = 1 - (e.clip[1] + e.clip[3] - e.y) / e.h; src = '<a:srcRect l="' + Math.round(Math.max(0, l) * 1e5) + '" t="' + Math.round(Math.max(0, t) * 1e5) + '" r="' + Math.round(Math.max(0, r) * 1e5) + '" b="' + Math.round(Math.max(0, b) * 1e5) + '"/>'; X = e.clip[0]; Y = e.clip[1]; W = e.clip[2]; H = e.clip[3]; }
    const id = ++did;
    return '<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="' + (behind ? 1 : 2 + id) + '" behindDoc="' + (behind ? 1 : 0) + '" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>' + emu(X) + '</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>' + emu(Y) + '</wp:posOffset></wp:positionV><wp:extent cx="' + emu(W) + '" cy="' + emu(H) + '"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="' + id + '" name="Gambar ' + id + '"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="' + id + '" name="g' + id + '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' + rid + '"/>' + src + '<a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm' + (e.rot ? ' rot="' + Math.round(e.rot * 60000) + '"' : '') + '><a:off x="0" y="0"/><a:ext cx="' + emu(W) + '" cy="' + emu(H) + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>';
  };
  const inlinePic = (e) => {
    const rid = addMedia(e), id = ++did; let src = '', W = e.w, H = e.h;
    if (e.clip) { const l = (e.clip[0] - e.x) / e.w, tp = (e.clip[1] - e.y) / e.h, r = 1 - (e.clip[0] + e.clip[2] - e.x) / e.w, b = 1 - (e.clip[1] + e.clip[3] - e.y) / e.h; src = '<a:srcRect l="' + Math.round(Math.max(0, l) * 1e5) + '" t="' + Math.round(Math.max(0, tp) * 1e5) + '" r="' + Math.round(Math.max(0, r) * 1e5) + '" b="' + Math.round(Math.max(0, b) * 1e5) + '"/>'; W = e.clip[2]; H = e.clip[3]; }
    return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + emu(W) + '" cy="' + emu(H) + '"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="' + id + '" name="Gambar ' + id + '"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="' + id + '" name="g' + id + '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' + rid + '"/>' + src + '<a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + emu(W) + '" cy="' + emu(H) + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
  };
  const body = [];
  const nP = doc.pages.length;
  for (let pi = 0; pi < nP; pi++) {
    const pg = doc.pages[pi], an = D.analyze(pg), exact = mode === 'exact' || an.multiCol;
    const last = pi === nP - 1;
    /* grafis latar */
    const gfx = []; let useBg = false; const inl = [];
    const pgImgs = doc.kind === 'pdf' ? pg.images : pg.els.filter(e => e.k === 'i');
    const overlapsText = im => an.lines.some(l => l.y > im.y + 2 && l.y - l.size < im.y + im.h - 2 && l.x1 > im.x + 2 && l.x0 < im.x + im.w - 2);
    const placeImgs = () => { for (const im of pgImgs) { if (!exact && !overlapsText(im) && !im.rot) inl.push(im); else gfx.push(anchor(im, overlapsText(im) ? false : false)); } };
    if (doc.kind === 'pdf') {
      if (pg.bgImg && (exact || pg.colored)) { gfx.push(anchor({ x: 0, y: 0, w: pg.w, h: pg.h, data: pg.bgImg.data, type: pg.bgImg.type }, true)); useBg = true; }
      else placeImgs();
    } else if (exact) { const r = await D.rasterGraphics(pg, 2); if (r) gfx.push(anchor({ x: 0, y: 0, w: pg.w, h: pg.h, data: r.data, type: r.type }, true)); }
    else { const coloredEls = pg.els.some(e => e.k === 'r' && e.fill && !/^#f[0-9a-f]f[0-9a-f]f[0-9a-f]$/i.test(e.fill)); if (coloredEls) { const r = await D.rasterGraphics(pg, 2); if (r) gfx.push(anchor({ x: 0, y: 0, w: pg.w, h: pg.h, data: r.data, type: r.type }, true)); } else placeImgs(); }
    const sect = (ml, mr, mt, mb) => '<w:sectPr><w:pgSz w:w="' + tw(pg.w) + '" w:h="' + tw(pg.h) + '"' + (pg.w > pg.h ? ' w:orient="landscape"' : '') + '/><w:pgMar w:top="' + tw(mt) + '" w:right="' + tw(mr) + '" w:bottom="' + tw(mb) + '" w:left="' + tw(ml) + '" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>';
    const pagePs = [];
    let ml = 36, mr = 36, mt = 36, mb = 36;
    if (exact) {
      /* satu bingkai per segmen teks */
      for (const l of an.lines) for (const s of l.segs) {
        const f = s.runs[0], lh = D.lineH(f.fn, f.b, f.i, l.size), top = l.y - D.ascent(f.fn, f.b, f.i, l.size);
        const w = Math.min(pg.w - s.x0 - 2, (s.x1 - s.x0) * 1.3 + 14);
        pagePs.push('<w:p><w:pPr><w:framePr w:w="' + tw(w) + '" w:hSpace="0" w:vSpace="0" w:wrap="around" w:vAnchor="page" w:hAnchor="page" w:x="' + tw(s.x0) + '" w:y="' + tw(top) + '"/><w:spacing w:before="0" w:after="0" w:line="' + tw(lh) + '" w:lineRule="exact"/></w:pPr>' + s.runs.map(runXml).join('') + '</w:p>');
      }
      for (const e of pg.els) if (e.k === 't' && e.rot) pagePs.push('<w:p><w:pPr><w:framePr w:w="' + tw((e.w || 40) + 4) + '" w:hSpace="0" w:wrap="around" w:vAnchor="page" w:hAnchor="page" w:x="' + tw(e.x) + '" w:y="' + tw(e.y - e.size) + '"/></w:pPr>' + runXml({ s: e.s, fn: e.fn, size: e.size, b: e.b, i: e.i, color: e.color }) + '</w:p>');
      if (!pagePs.length) pagePs.push('<w:p/>');
    } else {
      const bd = an.bounds; ml = Math.max(18, bd.left); mr = Math.max(18, pg.w - bd.right); mt = 36; mb = 0;
      const first = an.blocks[0]; if (first) { const f = first.type === 'para' ? first.p : first.t.rows[0]; const sz = f.size, lhh = first.type === 'para' ? first.p.pitch : 1.2 * sz; mt = Math.max(0, Math.min(pg.h - 60, (first.type === 'para' ? first.p.y0 : first.t.rows[0].y) - lhh * .8)); }
      let prevY = null;
      const items = an.blocks.concat(inl.map(im => ({ type: 'img', im, y: im.y + 1 }))).sort((a, b) => (a.type === 'img' ? a.im.y : a.y - (a.type === 'para' ? a.p.size : 0)) - (b.type === 'img' ? b.im.y : b.y - (b.type === 'para' ? b.p.size : 0)));
      for (const b of items) {
        if (b.type === 'img') {
          const im = b.im, before = prevY == null ? 0 : Math.max(0, im.y - prevY - 2);
          const cx = im.x + im.w / 2, centered = Math.abs(cx - pg.w / 2) < 12; const iw = Math.min(im.w, pg.w - ml - mr);
          pagePs.push('<w:p><w:pPr><w:spacing w:before="' + tw(before) + '" w:after="0" w:line="240" w:lineRule="auto"/>' + (centered ? '<w:jc w:val="center"/>' : '<w:ind w:left="' + tw(Math.max(0, im.x - ml)) + '"/>') + '</w:pPr>' + inlinePic(Object.assign({}, im, { w: iw, h: im.h * iw / im.w })) + '</w:p>');
          prevY = im.y + im.h; continue;
        }
        if (b.type === 'para') {
          const p = b.p, h = Math.max(p.size * 1.1, p.pitch), before = prevY == null ? 0 : Math.max(0, p.y0 - prevY - h);
          const left = Math.max(0, p.left - ml), first = p.first;
          const runs = []; p.lines.forEach((l, li) => { const rr = l.segs.flatMap((s, si) => (si ? [{ s: '\t', fn: s.runs[0].fn, size: s.runs[0].size, color: s.runs[0].color }] : []).concat(s.runs)); if (li) { const lr = runs[runs.length - 1]; if (lr && !/\s$/.test(lr.s)) runs.push({ s: ' ', fn: lr.fn, size: lr.size, color: lr.color }); } runs.push(...rr.map(r => Object.assign({}, r))); });
          if (p.marker && runs.length) runs[0].s = runs[0].s.replace(/^(\s*\S+)\s+/, '$1\t');
          const hang = p.marker ? Math.max(-first, 0) : 0;
          const jc = p.align === 'both' ? 'both' : p.align === 'center' ? 'center' : p.align === 'right' ? 'right' : 'left';
          const ind = (p.align === 'left' || p.align === 'both') ? '<w:ind w:left="' + tw(left) + '" ' + (first < 0 ? 'w:hanging="' + tw(-first) + '"' : 'w:firstLine="' + tw(first) + '"') + '/>' : '';
          pagePs.push('<w:p><w:pPr><w:spacing w:before="' + tw(before) + '" w:after="0" w:line="' + tw(h) + '" w:lineRule="exact"/>' + ind + (p.marker ? '<w:tabs><w:tab w:val="left" w:pos="' + tw(left) + '"/></w:tabs>' : '') + '<w:jc w:val="' + jc + '"/></w:pPr>' + runs.map(runXml).join('') + '</w:p>');
          prevY = p.y1;
        } else {
          const t = b.t, cols = t.cols, rowsN = t.rows;
          const hasRules = (pg.vec && (pg.vec.lines.length + pg.vec.rects.length) > 1) || pg.els.some(e => e.k === 'l');
          const x0 = cols[0][0], x1 = cols[cols.length - 1][1];
          const widths = cols.map((c, i) => (i < cols.length - 1 ? cols[i + 1][0] : c[1] + 4) - c[0]);
          const bdr = hasRules ? '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(n => '<w:' + n + ' w:val="single" w:sz="4" w:space="0" w:color="808080"/>').join('') + '</w:tblBorders>' : '';
          const before = prevY == null ? 0 : Math.max(0, t.rows[0].y - prevY - 1.2 * t.rows[0].size);
          if (before > 2) pagePs.push('<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="' + tw(before) + '" w:lineRule="exact"/></w:pPr></w:p>');
          let tbl = '<w:tbl><w:tblPr><w:tblW w:w="' + tw(widths.reduce((a, b) => a + b, 0)) + '" w:type="dxa"/><w:tblInd w:w="' + tw(Math.max(0, x0 - ml)) + '" w:type="dxa"/>' + bdr + '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="40" w:type="dxa"/><w:right w:w="40" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' + widths.map(w => '<w:gridCol w:w="' + tw(w) + '"/>').join('') + '</w:tblGrid>';
          for (let ri = 0; ri < rowsN.length; ri++) {
            const row = rowsN[ri], nxt = rowsN[ri + 1], h = nxt ? Math.max(row.size * 1.15, nxt.y - row.y) : row.size * 1.2;
            tbl += '<w:tr><w:trPr><w:trHeight w:val="' + tw(h) + '" w:hRule="atLeast"/></w:trPr>';
            let ci = 0;
            while (ci < cols.length) {
              const segs = row.segs.filter(s => t.ruled ? (s.x0 + 1 >= cols[ci][0] && s.x0 + 1 < cols[ci][1]) : (() => { const cx = (s.x0 + s.x1) / 2; return cx >= cols[ci][0] - 1 && cx <= cols[ci][1] + 1 || (s.x0 >= cols[ci][0] - 1 && s.x0 < cols[ci][1]); })());
              let span = 1; if (segs.length) { const s0 = segs[0]; while (!t.ruled && ci + span < cols.length && s0.x1 > cols[ci + span][0] + 2) span++; }
              const w = widths.slice(ci, ci + span).reduce((a, b) => a + b, 0);
              const runs = segs.flatMap(s => s.runs); const numeric = segs.length && /^[\s\-+(]*[\d.,%]+\)?\s*$/.test(runs.map(r => r.s).join('')) && segs[0].x0 > cols[ci][0] + 3;
              tbl += '<w:tc><w:tcPr><w:tcW w:w="' + tw(w) + '" w:type="dxa"/>' + (span > 1 ? '<w:gridSpan w:val="' + span + '"/>' : '') + '<w:vAlign w:val="top"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="' + tw(Math.max(row.size * 1.15, 10)) + '" w:lineRule="exact"/><w:jc w:val="' + (numeric ? 'right' : 'left') + '"/></w:pPr>' + runs.map(runXml).join('') + '</w:p></w:tc>';
              ci += span;
            }
            tbl += '</w:tr>';
          }
          tbl += '</w:tbl>'; pagePs.push(tbl);
          prevY = t.rows[t.rows.length - 1].y;
        }
      }
      if (!pagePs.length) pagePs.push('<w:p/>');
    }
    /* sisipkan grafis di paragraf pertama halaman */
    if (gfx.length) {
      if (exact) pagePs.unshift('<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr>' + gfx.join('') + '</w:p>');
      else { let fp = pagePs.findIndex(x => x.startsWith('<w:p>')); if (fp < 0) pagePs.unshift('<w:p>' + gfx.join('') + '</w:p>'); else pagePs[fp] = pagePs[fp].includes('</w:pPr>') ? pagePs[fp].replace('</w:pPr>', '</w:pPr>' + gfx.join('')) : pagePs[fp].replace('<w:p>', '<w:p>' + gfx.join('')); }
    }
    const sp = sect(exact ? 36 : ml, exact ? 36 : mr, exact ? 36 : mt, exact ? 36 : mb);
    if (last) { body.push(...pagePs); body.push(sp); }
    else { /* penutup bagian di paragraf kosong kecil agar halaman berikutnya mulai baru */ body.push(...pagePs); body.push('<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr>' + sp + '</w:pPr></w:p>'); }
  }
  const add = (n, s) => ent.push({ name: n, data: T.encode(s) });
  add('[Content_Types].xml', XH + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>');
  add('_rels/.rels', XH + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>');
  add('docProps/core.xml', XH + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + esc(opt.title || 'MultiCompres.Arts') + '</dc:title><dc:creator>MultiCompres.Arts</dc:creator></cp:coreProperties>');
  add('word/styles.xml', XH + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="id-ID"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>');
  add('word/_rels/document.xml.rels', XH + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' + rels.map(r => '<Relationship Id="' + r.id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + r.nm + '"/>').join('') + '</Relationships>');
  add('word/document.xml', XH + '<w:document ' + WNS + '><w:body>' + body.join('') + '</w:body></w:document>');
  ent.sort((a, b) => (a.name === '[Content_Types].xml' ? -1 : b.name === '[Content_Types].xml' ? 1 : 0));
  return D.zip(ent, D.MIME.docx);
};

/* ================= XLSX ================= */
const colLetters = n => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
function parseNum(s) {
  const t = String(s).trim(); if (!t || t.length > 24) return null;
  let m;
  if ((m = /^(-?\(?)\s*(?:Rp\.?|\$|€)?\s*(\d{1,3}(?:\.\d{3})+)(?:,(\d+))?\)?$/.exec(t))) return { v: parseFloat((m[1].includes('-') || m[1].includes('(') ? '-' : '') + m[2].replace(/\./g, '') + (m[3] ? '.' + m[3] : '')), fmt: m[3] ? '#,##0.00' : '#,##0' };
  if ((m = /^(-?)(\d{1,3}(?:,\d{3})+)(?:\.(\d+))?$/.exec(t))) return { v: parseFloat(m[1] + m[2].replace(/,/g, '') + (m[3] ? '.' + m[3] : '')), fmt: m[3] ? '#,##0.00' : '#,##0' };
  if ((m = /^(-?\d+(?:[.,]\d+)?)\s*%$/.exec(t))) return { v: parseFloat(m[1].replace(',', '.')) / 100, fmt: /[.,]\d/.test(m[1]) ? '0.0%' : '0%' };
  if (/^-?\d+$/.test(t)) { if (/^-?0\d/.test(t) || t.replace('-', '').length > 15) return null; return { v: parseInt(t, 10), fmt: null }; }
  if (/^-?\d+[.,]\d+$/.test(t)) { if (/^0\d/.test(t)) return null; return { v: parseFloat(t.replace(',', '.')), fmt: null }; }
  return null;
}
D.writeXlsx = async function (doc, opt) {
  opt = opt || {};
  const ent = []; const add = (n, s) => ent.push({ name: n, data: typeof s === 'string' ? T.encode(s) : s });
  const sst = [], sstIdx = new Map(); const si = s => { let i = sstIdx.get(s); if (i == null) { i = sst.length; sst.push(s); sstIdx.set(s, i); } return i; };
  const fonts = [], fontIdx = new Map(), fills = [null, 'gray125'], fillIdx = new Map(), xfs = [], xfIdx = new Map(), numFmts = []; 
  const fontOf = r => { const k = [r.fn, Math.round(r.size * 2), r.b ? 1 : 0, r.i ? 1 : 0, r.u ? 1 : 0, hex6(r.color)].join('|'); let i = fontIdx.get(k); if (i == null) { i = fonts.length; fonts.push('<font>' + (r.b ? '<b/>' : '') + (r.i ? '<i/>' : '') + (r.u ? '<u/>' : '') + '<sz val="' + (Math.round(r.size * 2) / 2) + '"/><color rgb="FF' + hex6(r.color) + '"/><name val="' + esc(r.fn || 'Calibri') + '"/></font>'); fontIdx.set(k, i); } return i; };
  const fillOf = c => { if (!c) return 0; let i = fillIdx.get(c); if (i == null) { i = fills.length; fills.push(c); fillIdx.set(c, i); } return i; };
  const fmtOf = f => { if (!f) return 0; let i = numFmts.indexOf(f); if (i < 0) { numFmts.push(f); i = numFmts.length - 1; } return 164 + i; };
  const xfOf = (r, al, fill, fmt) => { const k = [fontOf(r), al, fillOf(fill), fmtOf(fmt)].join('|'); let i = xfIdx.get(k); if (i == null) { i = xfs.length; xfs.push('<xf numFmtId="' + fmtOf(fmt) + '" fontId="' + fontOf(r) + '" fillId="' + fillOf(fill) + '" borderId="0" xfId="0" applyFont="1"' + (fill ? ' applyFill="1"' : '') + (fmt ? ' applyNumberFormat="1"' : '') + ' applyAlignment="1"><alignment horizontal="' + al + '" vertical="center"/></xf>'); xfIdx.set(k, i); } return i; };
  xfOf({ fn: 'Calibri', size: 11, color: '#000000' }, 'general', null, null);
  const sheets = []; const usedNames = new Set();
  for (let pi = 0; pi < doc.pages.length; pi++) {
    const pg = doc.pages[pi], an = D.analyze(pg);
    let name = (pg.sheetName || ((doc.kind === 'pptx' ? 'Slide ' : 'Hal ') + (pi + 1))).replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31); let nm = name, k = 2; while (usedNames.has(nm.toLowerCase())) nm = name.slice(0, 28) + ' ' + (k++); usedNames.add(nm.toLowerCase());
    const rows = []; const colW = [];
    const fillAt = (x, y) => { const rs = (pg.vec && pg.vec.rects || []).concat(pg.els.filter(e => e.k === 'r')); for (let i = rs.length - 1; i >= 0; i--) { const r = rs[i]; if (r.fill && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h && !/^#f[ef]f[ef]f[ef]$/i.test(r.fill) && !(r.w > pg.w * .9 && r.h > pg.h * .9)) return r.fill; } return null; };
    for (const b of an.blocks) {
      if (b.type === 'para') {
        const p = b.p; const cells = []; const f = p.lines[0].segs[0].runs[0];
        const text = p.lines.map(l => l.segs.map(s => s.runs.map(r => r.s).join('')).join(' ')).join(' ');
        cells.push({ c: 0, s: text, r: f, al: p.align === 'center' ? 'center' : p.align === 'right' ? 'right' : 'left', fill: fillAt(p.x0 + 1, p.y0 - p.size * .3) });
        rows.push({ y: p.y0, h: Math.max(p.size * 1.35, 15) * 1, cells });
      } else {
        const t = b.t;
        t.cols.forEach((c, i) => { const w = ((i < t.cols.length - 1 ? t.cols[i + 1][0] : c[1] + 6) - c[0]); colW[i] = Math.max(colW[i] || 0, w); });
        for (let ri = 0; ri < t.rows.length; ri++) {
          const row = t.rows[ri], cells = [];
          for (const s of row.segs) {
            let ci = t.ruled ? t.cols.findIndex(c => s.x0 + 1 >= c[0] && s.x0 + 1 < c[1]) : t.cols.findIndex(c => (s.x0 + s.x1) / 2 >= c[0] - 1 && (s.x0 + s.x1) / 2 <= c[1] + 1); if (ci < 0) ci = t.cols.findIndex(c => s.x0 < c[1]); if (ci < 0) ci = 0;
            const prev = cells.find(c => c.c === ci); const txt = s.runs.map(r => r.s).join('');
            if (prev) { prev.s += ' ' + txt; continue; }
            cells.push({ c: ci, s: txt, r: s.runs[0], al: 'left', x0: s.x0, x1: s.x1, fill: fillAt((s.x0 + s.x1) / 2, row.y - row.size * .3), colx: t.cols[ci] });
          }
          for (const c of cells) { const n = parseNum(c.s); if (n) { c.num = n; c.al = 'right'; } else if (c.colx && Math.abs(c.x1 - c.colx[1]) < 2 && Math.abs(c.x0 - c.colx[0]) > 6 && c.s.length < 14) c.al = 'right'; }
          const nxt = t.rows[ri + 1]; rows.push({ y: row.y, h: Math.max(15, Math.min(row.size * 1.4, nxt ? nxt.y - row.y : 99)), cells });
        }
      }
    }
    let sx = '<sheetData>';
    rows.forEach((r, ri) => { sx += '<row r="' + (ri + 1) + '" ht="' + Math.round(r.h * 4) / 4 + '" customHeight="1">'; for (const c of r.cells.sort((a, b) => a.c - b.c)) { const ref = colLetters(c.c) + (ri + 1), x = xfOf(c.r, c.al, c.fill, c.num && c.num.fmt); if (c.num) sx += '<c r="' + ref + '" s="' + x + '"><v>' + c.num.v + '</v></c>'; else sx += '<c r="' + ref + '" s="' + x + '" t="s"><v>' + si(c.s) + '</v></c>'; } sx += '</row>'; });
    sx += '</sheetData>';
    const colsXml = colW.length ? '<cols>' + colW.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + Math.max(4, Math.round((w / 5.25 + .7) * 10) / 10) + '" customWidth="1"/>').join('') + '</cols>' : '';
    sheets.push({ name: nm, xml: XH + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>' + colsXml + sx + '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="' + (pg.w > pg.h ? 'landscape' : 'portrait') + '" fitToWidth="1" fitToHeight="0"/></worksheet>' });
  }
  add('[Content_Types].xml', XH + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' + sheets.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>');
  add('_rels/.rels', XH + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  add('xl/workbook.xml', XH + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((s, i) => '<sheet name="' + esc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>');
  add('xl/_rels/workbook.xml.rels', XH + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId' + (sheets.length + 2) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>');
  add('xl/styles.xml', XH + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + (numFmts.length ? '<numFmts count="' + numFmts.length + '">' + numFmts.map((f, i) => '<numFmt numFmtId="' + (164 + i) + '" formatCode="' + esc(f) + '"/>').join('') + '</numFmts>' : '') + '<fonts count="' + (fonts.length || 1) + '">' + (fonts.join('') || '<font><sz val="11"/><name val="Calibri"/></font>') + '</fonts><fills count="' + fills.length + '">' + fills.map(f => f === null ? '<fill><patternFill patternType="none"/></fill>' : f === 'gray125' ? '<fill><patternFill patternType="gray125"/></fill>' : '<fill><patternFill patternType="solid"><fgColor rgb="FF' + hex6(f) + '"/><bgColor indexed="64"/></patternFill></fill>').join('') + '</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="' + xfs.length + '">' + xfs.join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
  add('xl/sharedStrings.xml', XH + '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="' + sst.length + '" uniqueCount="' + sst.length + '">' + sst.map(s => '<si><t xml:space="preserve">' + esc(s) + '</t></si>').join('') + '</sst>');
  sheets.forEach((s, i) => add('xl/worksheets/sheet' + (i + 1) + '.xml', s.xml));
  return D.zip(ent, D.MIME.xlsx);
};
})();
