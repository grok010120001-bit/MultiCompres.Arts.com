/* MultiCompres.Arts — pembaca PDF (pdf.js) → model halaman berposisi */
(function () {
'use strict';
const D = window.__docs;

function cleanFont(raw) {
  let n = String(raw || '').replace(/^[A-Z]{6}\+/, '').replace(/^\//, '');
  let b = /bold|black|heavy|semibold|demi/i.test(n), i = /italic|oblique|ital\b/i.test(n);
  n = n.replace(/[-,]?(Bold|Italic|Oblique|Regular|Roman|Light|Medium|Semibold|Black|BoldItalic|BoldMT|ItalicMT|MT|PSMT|PS|Book|Normal)+$/gi, '').replace(/[-,]?(Bold|Italic|Oblique|Regular|Light|Medium|Semibold)/gi, '');
  n = n.replace(/(PSMT|MT|PS)$/g, '').replace(/[-_,]+$/g, '');
  n = n.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').trim();
  if (!n || /^g_d\d|^f\d+$/i.test(n)) n = 'Arial';
  const MAPF = { 'Caladea': 'Cambria', 'Carlito': 'Calibri', 'Liberation Sans Narrow': 'Arial Narrow', 'Liberation Sans': 'Arial', 'Liberation Serif': 'Times New Roman', 'Liberation Mono': 'Courier New', 'DejaVu Sans': 'Verdana', 'DejaVu Serif': 'Georgia', 'Noto Sans': 'Arial', 'Helvetica': 'Arial', 'Times': 'Times New Roman', 'Courier': 'Courier New' };
  if (MAPF[n]) n = MAPF[n];
  return { fn: n, b, i };
}
const PUA = { '\uF0B7': '\u2022', '\uF0A7': '\u25AA', '\uF0D8': '\u27A2', '\uF0FC': '\u2713', '\uF076': '\u2756', '\uF0A8': '\u25FB', '\uF06E': '\u25A0', '\uF071': '\u2751', '\uF0E0': '\u2192', '\uF0B2': '\u25AB', '\uF0A2': '\u25A0' };
const fixPua = s => s.replace(/[\uE000-\uF8FF]/g, c => PUA[c] || '\u2022');
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);

D.readPdf = async function (u8, o, onProg, ctrl) {
  o = o || {};
  const lib = await D.need('pdfjs'); await D.need('fonts');
  let pdf;
  try { pdf = await lib.getDocument({ data: u8.slice(), isEvalSupported: false, useWorkerFetch: false, disableFontFace: false }).promise; }
  catch (e) { if (e && (e.name === 'PasswordException' || /password/i.test(e.message))) D.fail('PDF ini dikunci dengan kata sandi. Buka kuncinya dulu.'); throw e; }
  const OPS = lib.OPS, SC = o.scale || 2;
  const doc = { pages: [], kind: 'pdf', numPages: pdf.numPages, warns: new Set() };
  const TEXTOPS = new Set([OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText].filter(v => v != null));
  const IMGOPS = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, OPS.paintJpegXObject].filter(v => v != null));
  const PATHOPS = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke, OPS.stroke, OPS.closeStroke, OPS.shadingFill, OPS.paintFormXObjectBegin].filter(v => v != null));
  for (let pn = 1; pn <= pdf.numPages; pn++) {
    if (onProg) await onProg((pn - 1) / pdf.numPages);
    if (ctrl && ctrl.cancelled) throw Object.assign(new Error('Dibatalkan'), { cancel: true });
    const page = await pdf.getPage(pn), vp = page.getViewport({ scale: 1 });
    const pg = { w: vp.width, h: vp.height, bg: null, els: [], num: pn };
    const tc = await page.getTextContent();
    const opl = await page.getOperatorList();
    /* ---- peta font ---- */
    const fcache = {};
    const fontOf = id => {
      if (fcache[id]) return fcache[id];
      let raw = null, bold = false, ital = false;
      try { const f = page.commonObjs.has(id) ? page.commonObjs.get(id) : null; if (f) { raw = f.name || f.fallbackName; bold = !!f.bold; ital = !!f.italic; } } catch (e) { /* abaikan */ }
      if (!raw) { const st = tc.styles[id]; raw = st && st.fontFamily || 'Arial'; }
      const c = cleanFont(raw); if (bold) c.b = true; if (ital) c.i = true;
      if (/^(sans-serif|serif|monospace)$/i.test(c.fn)) c.fn = /^serif$/i.test(c.fn) ? 'Times New Roman' : /mono/i.test(c.fn) ? 'Courier New' : 'Arial';
      return fcache[id] = c;
    };
    /* ---- gambar & deteksi grafik ---- */
    let hasGraphics = false, hasImages = false, complex = false; const imgs = []; const vec = { rects: [], lines: [] };
    {
      const ctm = [1, 0, 0, 1, 0, 0], stack = []; const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
      let cur = ctm.slice(); let fillC = '#000000', strokeC = '#000000', lw = 1; const gst = [];
      const PAINT = new Set([OPS.fill, OPS.eoFill, OPS.stroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].filter(v => v != null));
      const STROKES = new Set([OPS.stroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].filter(v => v != null));
      const FILLS = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].filter(v => v != null));
      for (let i = 0; i < opl.fnArray.length; i++) {
        const fn = opl.fnArray[i], a = opl.argsArray[i];
        if (fn === OPS.save) { stack.push(cur.slice()); gst.push([fillC, strokeC, lw]); }
        else if (fn === OPS.restore) { if (stack.length) cur = stack.pop(); if (gst.length) [fillC, strokeC, lw] = gst.pop(); }
        else if (fn === OPS.setFillRGBColor) fillC = a[0];
        else if (fn === OPS.setStrokeRGBColor) strokeC = a[0];
        else if (fn === OPS.setLineWidth) lw = a[0];
        else if (fn === OPS.constructPath && a && PAINT.has(a[0])) {
          hasGraphics = true;
          const data = a[1] && a[1][0]; if (!data) { complex = true; continue; }
          const m = mul(vp.transform, cur), P = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
          const subs = []; let sub = null; let k = 0;
          while (k < data.length) { const c = data[k++]; if (c === 0) { sub = [P(data[k], data[k + 1])]; subs.push(sub); k += 2; } else if (c === 1) { if (sub) sub.push(P(data[k], data[k + 1])); k += 2; } else if (c === 2) { complex = true; k += 6; } else if (c === 3) { complex = true; k += 4; } else if (c === 4) { if (sub && sub.length > 2) sub.push(sub[0]); } else break; }
          const isFill = FILLS.has(a[0]), isStroke = STROKES.has(a[0]); const sw = Math.max(.25, lw * Math.hypot(m[0], m[1]));
          for (const s of subs) {
            const pts = s.length > 2 && Math.abs(s[0][0] - s[s.length - 1][0]) < .01 && Math.abs(s[0][1] - s[s.length - 1][1]) < .01 ? s.slice(0, -1) : s;
            if (pts.length === 2) { if (isStroke) vec.lines.push({ x1: pts[0][0], y1: pts[0][1], x2: pts[1][0], y2: pts[1][1], color: strokeC, sw }); continue; }
            if (pts.length === 4 && (Math.abs(pts[0][0] - pts[1][0]) < .01 || Math.abs(pts[0][1] - pts[1][1]) < .01) && (Math.abs(pts[1][0] - pts[2][0]) < .01 || Math.abs(pts[1][1] - pts[2][1]) < .01)) {
              const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
              if (isFill && (w < 1.6 || h < 1.6)) { const hor = w >= h; vec.lines.push({ x1: x, y1: hor ? y + h / 2 : y, x2: hor ? x + w : x + w / 2, y2: hor ? y + h / 2 : y + h, color: fillC, sw: Math.max(.25, hor ? h : w) }); }
              else if (!(w > vp.width * .98 && h > vp.height * .98 && /^#f{6}$/i.test(fillC))) vec.rects.push({ x, y, w, h, fill: isFill ? fillC : null, stroke: isStroke ? strokeC : null, sw });
            } else if (isFill || isStroke) { complex = true; }
          }
        }
        else if (fn === OPS.transform) cur = mul(cur, a);
        else if (fn === OPS.shadingFill) { complex = true; hasGraphics = true; }
        else if (IMGOPS.has(fn)) {
          hasImages = true; hasGraphics = true;
          const full = mul(vp.transform, cur);                 /* satuan → halaman (y ke bawah) */
          const x = Math.min(full[4], full[4] + full[0] + full[2]), w = Math.abs(full[0]) + Math.abs(full[2]), h = Math.abs(full[1]) + Math.abs(full[3]);
          const y = Math.min(full[5], full[5] + full[1] + full[3]);
          if (fn === OPS.paintImageXObject && a && a[0]) imgs.push({ id: a[0], x, y, w: Math.abs(full[0]) || w, h: Math.abs(full[3]) || h, full });
          else imgs.push({ x, y, w, h, inline: true, args: a, fn, full });
        }
        else if (PATHOPS.has(fn) && fn !== OPS.fill && fn !== OPS.stroke) hasGraphics = true;
      }
    }
    /* ---- teks ---- */
    const T = lib.Util.transform;
    const items = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.length && !it.hasEOL) continue;
      if (!it.str.trim() && !it.str.length) continue;
      const m = T(vp.transform, it.transform), size = Math.hypot(m[0], m[1]) || Math.abs(m[3]) || 10, fi = fontOf(it.fontName);
      const rot = Math.abs(m[1]) > .01 * size ? -Math.atan2(m[1], m[0]) * 180 / Math.PI : 0;
      items.push({ k: 't', x: m[4], y: m[5], s: fixPua(it.str), fn: fi.fn, b: fi.b, i: fi.i, size, w: it.width * (Math.hypot(m[0], m[1]) / (Math.hypot(it.transform[0], it.transform[1]) || 1)), rot: rot || undefined, color: '#000000' });
    }
    /* ---- render untuk warna teks & latar grafis ---- */
    const needRaster = o.raster !== false;
    let full = null, gonly = null;
    const rend = async (filter) => {
      const cv = document.createElement('canvas'); cv.width = Math.ceil(vp.width * SC); cv.height = Math.ceil(vp.height * SC);
      const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: ctx, canvas: cv, viewport: page.getViewport({ scale: SC }), operationsFilter: filter }).promise;
      return { cv, ctx };
    };
    if (items.length || hasGraphics) {
      try { full = await rend(null); } catch (e) { full = null; }
      if (hasGraphics && o.graphics !== false && items.length) { try { gonly = await rend(i => !TEXTOPS.has(opl.fnArray[i])); } catch (e) { gonly = null; } }
      else if (hasGraphics) gonly = full;
    }
    /* warna teks: piksel paling jauh dari latar di dalam kotak teks */
    if (full) {
      const ref = gonly || full;
      for (const e of items) {
        if (e.rot) continue;
        const bw = Math.max(2, Math.min(e.w * SC, 400)), bh = Math.max(2, e.size * SC * .8);
        let x = Math.max(0, Math.floor(e.x * SC)), y = Math.max(0, Math.floor((e.y - e.size * .8) * SC)); const w = Math.min(full.cv.width - x, Math.ceil(bw)), h = Math.min(full.cv.height - y, Math.ceil(bh));
        if (w < 1 || h < 1) continue;
        try {
          const dF = full.ctx.getImageData(x, y, w, h).data, dB = gonly ? ref.ctx.getImageData(x, y, w, h).data : null;
          let bgc = [255, 255, 255];
          if (dB) { const cnt = new Map(); for (let k = 0; k < dB.length; k += 16) { const key = (dB[k] >> 4) + ',' + (dB[k + 1] >> 4) + ',' + (dB[k + 2] >> 4); cnt.set(key, (cnt.get(key) || 0) + 1); } let bk = null, bn = 0; for (const [kk, n] of cnt) if (n > bn) { bn = n; bk = kk; } const p = bk.split(',').map(v => +v * 16 + 8); bgc = p; }
          else { const cnt = new Map(); for (let k = 0; k < dF.length; k += 16) { const key = (dF[k] >> 4) + ',' + (dF[k + 1] >> 4) + ',' + (dF[k + 2] >> 4); cnt.set(key, (cnt.get(key) || 0) + 1); } let bk = null, bn = 0; for (const [kk, n] of cnt) if (n > bn) { bn = n; bk = kk; } bgc = bk.split(',').map(v => +v * 16 + 8); }
          let best = null, bd = -1; for (let k = 0; k < dF.length; k += 4) { const d = dist([dF[k], dF[k + 1], dF[k + 2]], bgc); if (d > bd) { bd = d; best = [dF[k], dF[k + 1], dF[k + 2]]; } }
          if (best && bd > 90) { e.color = D.hex(best[0], best[1], best[2]); const near = (c) => c.every(v => v < 40) ? '#000000' : D.hex(...c); e.color = near(best); }
          if (dB && (bgc[0] + bgc[1] + bgc[2]) < 690) e.bgc = D.hex(bgc[0], bgc[1], bgc[2]);
        } catch (er) { /* abaikan */ }
      }
    }
    pg.vec = vec; pg.complex = complex; pg.hasImages = hasImages;
    const nearWhite = c => { const v = D.rgb(c); return v[0] > 238 && v[1] > 238 && v[2] > 238; };
    pg.colored = complex || vec.rects.some(r => r.fill && !nearWhite(r.fill) && r.w * r.h > 60);
    pg.els.push(...items);
    pg.hasText = items.length > 0; pg.hasGraphics = hasGraphics;
    /* raster latar grafis (tanpa teks), sebagai JPEG */
    if (needRaster && gonly) {
      const b = await D.canvasBlob(gonly.cv, 'image/jpeg', .86);
      pg.bgImg = { data: new Uint8Array(await b.arrayBuffer()), type: 'jpeg', w: vp.width, h: vp.height };
    }
    /* gambar terpisah (untuk mode mengalir) */
    pg.images = [];
    for (const im of imgs) {
      if (im.w < 4 || im.h < 4) continue;
      try {
        /* potong dari render grafis bila gambar bukan XObject biasa; kalau XObject, ambil dari render halaman agar warna/transparansi benar */
        const src = gonly || full; if (!src) continue;
        const x = Math.max(0, Math.floor(im.x * SC)), y = Math.max(0, Math.floor(im.y * SC)), w = Math.min(src.cv.width - x, Math.ceil(im.w * SC)), h = Math.min(src.cv.height - y, Math.ceil(im.h * SC));
        if (w < 2 || h < 2) continue;
        const c2 = document.createElement('canvas'); c2.width = w; c2.height = h; c2.getContext('2d').drawImage(src.cv, x, y, w, h, 0, 0, w, h);
        const bl = await D.canvasBlob(c2, 'image/jpeg', .9);
        pg.images.push({ k: 'i', x: im.x, y: im.y, w: im.w, h: im.h, data: new Uint8Array(await bl.arrayBuffer()), type: 'jpeg' });
      } catch (e) { /* abaikan */ }
    }
    if (!items.length && !hasGraphics) pg.blank = true;
    if (!items.length && hasGraphics) doc.warns.add('scan');
    doc.pages.push(pg);
    try { page.cleanup(); } catch (e) { /* abaikan */ }
  }
  try { await (pdf.loadingTask ? pdf.loadingTask.destroy() : pdf.destroy()); } catch (e) { /* abaikan */ }
  return doc;
};
D.cleanFontName = cleanFont;
})();
