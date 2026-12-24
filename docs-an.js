/* MultiCompres.Arts — analisis tata letak (baris → paragraf/tabel) + penulis PPTX dari model halaman */
(function () {
'use strict';
const D = window.__docs, esc = D.esc;
const EMU = 12700, emu = v => Math.round(v * EMU);
const sameSt = (a, b) => a.fn === b.fn && !!a.b === !!b.b && !!a.i === !!b.i && Math.abs(a.size - b.size) < .6 && a.color === b.color && !!a.u === !!b.u && !!a.st === !!b.st;

/* ---------- baris & segmen ---------- */
D.lineize = function (page) {
  const ts = page.els.filter(e => e.k === 't' && !e.rot && e.s != null && e.s !== '' && (e.s.trim() || e.hl)).slice();
  ts.sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = [];
  const vl = []; for (const l of (page.vec ? page.vec.lines : []).concat(page.els.filter(e => e.k === 'l'))) if (Math.abs(l.x1 - l.x2) < 1.2 && Math.abs(l.y1 - l.y2) > 6) vl.push({ x: (l.x1 + l.x2) / 2, y1: Math.min(l.y1, l.y2), y2: Math.max(l.y1, l.y2) });
  for (const r of (page.vec ? page.vec.rects : []).concat(page.els.filter(e => e.k === 'r'))) if (r.stroke && r.h > 6) { vl.push({ x: r.x, y1: r.y, y2: r.y + r.h }); vl.push({ x: r.x + r.w, y1: r.y, y2: r.y + r.h }); }
  for (const e of ts) {
    let L = null;
    for (let i = lines.length - 1; i >= 0 && i >= lines.length - 8; i--) { const l = lines[i]; if (Math.abs(l.y - e.y) <= Math.max(1.2, .38 * Math.min(l.size, e.size))) { L = l; break; } }
    if (!L) { L = { y: e.y, size: e.size, items: [] }; lines.push(L); }
    L.items.push(e); if (e.size > L.size) L.size = e.size;
  }
  for (const L of lines) {
    L.items.sort((a, b) => a.x - b.x);
    const segs = []; let seg = null, prevEnd = null;
    for (const it of L.items) {
      const w = it.w != null ? it.w : D.textW(it.fn, it.b, it.i, it.s, it.size), end = it.x + w, gap = prevEnd == null ? 0 : it.x - prevEnd;
      const thr = Math.max(1.5 * it.size, 10);
      const crossV = prevEnd != null && seg && vl.some(v => ((v.x > prevEnd - 2 && v.x < it.x + 2) || (v.x > seg.x0 + 1 && v.x <= it.x + 2 && v.x < prevEnd)) && L.y >= v.y1 - 2 && L.y <= v.y2 + 2);
      if (!seg || gap > thr || crossV) { seg = { x0: it.x, x1: end, runs: [] }; segs.push(seg); }
      else if (gap > .12 * it.size && !/\s$/.test(seg.runs[seg.runs.length - 1].s) && !/^\s/.test(it.s)) seg.runs[seg.runs.length - 1].s += ' ';
      const lr = seg.runs[seg.runs.length - 1], st = { fn: it.fn, b: !!it.b, i: !!it.i, size: it.size, color: it.color || '#000000', u: !!it.u, st: !!it.st, hl: it.hl };
      if (lr && sameSt(lr, st)) lr.s += it.s; else seg.runs.push(Object.assign(st, { s: it.s }));
      seg.x1 = Math.max(seg.x1, end); prevEnd = end;
    }
    L.segs = segs; L.x0 = segs[0].x0; L.x1 = segs[segs.length - 1].x1;
    L.text = segs.map(s => s.runs.map(r => r.s).join('')).join('  ');
  }
  lines.vl = vl;
  return lines;
};
const median = a => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const BUL = /^(\s*)([\u2022\u25AA\u25E6\u25CF\u25CB\u25A0\u25A1\u2023\u2043\u27A2\u2713\-\u2013\u2014*]|\(?\d{1,3}[.)]|[a-zA-Z][.)]|[ivxIVX]{1,4}[.)])\s+/;

/* ---------- tabel dari segmen sejajar ---------- */
function findTables(lines, page) {
  const tables = []; let i = 0;
  const multi = l => l.segs.length >= 2;
  while (i < lines.length) {
    if (!multi(lines[i])) { i++; continue; }
    let j = i; const pitchs = [];
    while (j + 1 < lines.length) {
      const a = lines[j], b = lines[j + 1]; const gap = b.y - a.y; if (gap > Math.max(2.6 * a.size, 40)) break;
      if (multi(b) || (b.segs.length === 1 && gap < 1.7 * a.size && j + 1 > i)) { j++; if (!multi(lines[j]) && (j + 1 >= lines.length || !multi(lines[j + 1]))) break; } else break;
    }
    const rows = lines.slice(i, j + 1);
    if (rows.filter(multi).length >= 2) {
      /* interval kolom */
      const iv = []; for (const r of rows) if (multi(r)) for (const s of r.segs) iv.push([s.x0, s.x1]);
      iv.sort((a, b) => a[0] - b[0]); const cols = [];
      for (const v of iv) { const l = cols[cols.length - 1]; if (l && v[0] <= l[1] + 1) l[1] = Math.max(l[1], v[1]); else cols.push([v[0], v[1]]); }
      /* validasi: setiap baris multi harus punya segmen yang jatuh di kolom berbeda */
      let ruled = false, cols2 = cols;
      const yA = rows[0].y - rows[0].size, yB = rows[rows.length - 1].y;
      const xsR = []; for (const v of (lines.vl || [])) { const ov = Math.min(v.y2, yB + 4) - Math.max(v.y1, yA); if (ov >= .5 * Math.max(10, yB - yA)) xsR.push(v.x); }
      xsR.sort((a, b) => a - b); const ux = []; for (const x of xsR) if (!ux.length || x - ux[ux.length - 1] > 2) ux.push(x);
      if (ux.length >= 3) { const c3 = []; for (let k = 0; k + 1 < ux.length; k++) c3.push([ux[k], ux[k + 1]]); if (c3.length >= 2) { cols2 = c3; ruled = true; } }
      if (cols2.length >= 2 && cols2.length <= 24) { tables.push({ from: i, to: j, rows, cols: cols2, ruled }); i = j + 1; continue; }
    }
    i++;
  }
  return tables;
}

/* ---------- paragraf ---------- */
function makeParas(lines, bounds) {
  const L0 = bounds.left, R0 = bounds.right;
  const pitches = {};
  for (let k = 1; k < lines.length; k++) { const a = lines[k - 1], b = lines[k]; const p = b.y - a.y; if (p > .7 * a.size && p < 2 * a.size && Math.abs(a.size - b.size) < 1) (pitches[Math.round(a.size)] = pitches[Math.round(a.size)] || []).push(p); }
  const base = {}; for (const k of Object.keys(pitches)) base[k] = median(pitches[k]);
  const paras = []; let cur = null;
  const width = R0 - L0;
  for (const l of lines) {
    const bp = (cur && base[Math.round(cur.lines[cur.lines.length - 1].size)]) || 1.2 * l.size;
    let join = false;
    if (cur) {
      const prev = cur.lines[cur.lines.length - 1], pitch = l.y - prev.y;
      const sizeOk = Math.abs(l.size - prev.size) < 1.2, pitchOk = pitch > .6 * prev.size && pitch <= bp * 1.32 + 0.5;
      let xOk = false;
      if (cur.lines.length === 1) xOk = l.x0 >= prev.x0 - 60 && l.x0 <= prev.x0 + 4 && !(prev.bullet && l.x0 < prev.x0 - 1) || Math.abs(l.x0 - prev.x0) <= 3;
      else xOk = Math.abs(l.x0 - cur.restX) <= 3;
      const longEnough = prev.x1 >= L0 + .62 * width || cur.lines.length === 1 && prev.x1 >= L0 + .5 * width;
      const startsBullet = BUL.test(l.segs[0].runs[0].s);
      join = sizeOk && pitchOk && xOk && longEnough && !startsBullet && l.segs.length === 1 && prev.segs.length === 1;
      if (join && cur.lines.length === 1) cur.restX = l.x0;
    }
    if (join) cur.lines.push(l);
    else { cur = { lines: [l], restX: l.x0 }; paras.push(cur); }
  }
  for (const p of paras) {
    const f = p.lines[0], last = p.lines[p.lines.length - 1];
    p.x0 = Math.min(...p.lines.map(l => l.x0)); p.x1 = Math.max(...p.lines.map(l => l.x1)); p.y0 = f.y; p.y1 = last.y; p.size = f.size;
    p.pitch = p.lines.length > 1 ? (last.y - f.y) / (p.lines.length - 1) : base[Math.round(f.size)] || 1.2 * f.size;
    p.first = p.lines.length > 1 ? f.x0 - p.restX : 0;
    p.left = p.lines.length > 1 ? p.restX : f.x0;
    const cx = (p.x0 + p.x1) / 2, mid = (L0 + R0) / 2;
    p.align = 'left';
    if (p.lines.length >= 3 && p.lines.slice(0, -1).every(l => Math.abs(l.x1 - R0) < Math.max(3, .012 * width))) p.align = 'both';
    else if (Math.abs(cx - mid) < .025 * width && p.x0 - L0 > .06 * width && R0 - p.x1 > .06 * width) p.align = 'center';
    else if (R0 - p.x1 < 3 && p.x0 - L0 > .4 * width && p.lines.length === 1) p.align = 'right';
    const bm = BUL.exec(f.segs[0].runs[0].s); p.marker = bm ? bm[2] : null;
  }
  return paras;
}
D.makeParas = makeParas;

D.analyze = function (page) {
  const lines = D.lineize(page);
  const withText = lines.filter(l => l.text.length >= 40);
  const rights = lines.filter(l => l.segs.length === 1).map(l => l.x1).sort((a, b) => a - b);
  const R = rights.length ? rights[Math.floor(rights.length * .9)] : page.w - 36;
  const left = lines.length ? Math.min(...lines.map(l => l.x0)) : 36;
  const bounds = { left, right: Math.max(R, left + 50) };
  const tables = findTables(lines, page), inT = new Set(); for (const t of tables) for (let k = t.from; k <= t.to; k++) inT.add(k);
  const blocks = []; let seq = [], seqStart = -1;
  const flush = () => { if (seq.length) { for (const p of makeParas(seq, bounds)) blocks.push({ type: 'para', p, y: p.y0 }); seq = []; } };
  for (let k = 0; k < lines.length; k++) {
    if (inT.has(k)) { flush(); const t = tables.find(t => t.from === k); if (t) blocks.push({ type: 'table', t, y: lines[t.from].y }); }
    else seq.push(lines[k]);
  }
  flush();
  blocks.sort((a, b) => a.y - b.y);
  /* kolom ganda: celah vertikal kosong di tengah halaman */
  let multiCol = false;
  { const segs = []; for (const l of lines) if (l.segs.length === 1) segs.push(l.segs[0]); if (segs.length > 12) { const w = page.w, bins = new Array(Math.ceil(w)).fill(0); for (const s of segs) for (let x = Math.max(0, Math.floor(s.x0)); x < Math.min(bins.length, Math.ceil(s.x1)); x++) bins[x]++; let run = 0, best = 0; for (let x = Math.floor(w * .3); x < w * .7; x++) { if (bins[x] === 0) { run++; best = Math.max(best, run); } else run = 0; } if (best >= 10) { const gx = (() => { let r = 0, st = 0; for (let x = Math.floor(w * .3); x < w * .7; x++) { if (bins[x] === 0) { if (!r) st = x; r++; if (r === best) return st + best / 2; } else r = 0; } return w / 2; })(); const lft = segs.filter(s => s.x1 < gx).length, rgt = segs.filter(s => s.x0 > gx).length; multiCol = lft >= 6 && rgt >= 6 && lft + rgt >= segs.length * .6; } } }
  return { lines, blocks, bounds, multiCol };
};

/* =========================================================
   Penulis PPTX
   ========================================================= */
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const hex6 = c => (c || '#000000').replace('#', '').toUpperCase().padStart(6, '0').slice(0, 6);
function runXml(r, scale) {
  const sz = Math.max(100, Math.round(r.size * (scale || 1) * 100));
  return '<a:r><a:rPr lang="id-ID" sz="' + sz + '"' + (r.b ? ' b="1"' : '') + (r.i ? ' i="1"' : '') + (r.u ? ' u="sng"' : '') + (r.st ? ' strike="sngStrike"' : '') + ' dirty="0"><a:solidFill><a:srgbClr val="' + hex6(r.color) + '"/></a:solidFill>' + (r.hl ? '<a:highlight><a:srgbClr val="' + hex6(r.hl) + '"/></a:highlight>' : '') + '<a:latin typeface="' + esc(r.fn || 'Calibri') + '"/><a:cs typeface="' + esc(r.fn || 'Calibri') + '"/></a:rPr><a:t>' + esc(r.s) + '</a:t></a:r>';
}
D.writePptx = async function (doc, opt) {
  opt = opt || {};
  const pw = doc.pages[0].w, ph = doc.pages[0].h;
  const files = [], media = []; let mid = 0;
  const slideXml = [];
  const mediaNames = new Map();
  for (let pi = 0; pi < doc.pages.length; pi++) {
    const pg = doc.pages[pi]; let id = 2; const sh = []; const rels = [];
    const addMedia = (im) => { let nm = mediaNames.get(im.data); if (!nm) { nm = 'image' + (++mid) + (im.type === 'jpeg' ? '.jpeg' : '.png'); mediaNames.set(im.data, nm); media.push({ name: 'ppt/media/' + nm, data: im.data }); } let rid = rels.findIndex(r => r.nm === nm); if (rid < 0) { rels.push({ nm }); rid = rels.length - 1; } return 'rId' + (rid + 2); };
    const pic = (e, extra) => { const rid = addMedia(e); const x = e.x, y = e.y, w = e.w, h = e.h; let src = ''; if (e.clip) { const cx = e.clip[0], cy = e.clip[1], cw = e.clip[2], ch = e.clip[3]; const l = (cx - e.x) / e.w, t = (cy - e.y) / e.h, r = 1 - (cx + cw - e.x) / e.w, b = 1 - (cy + ch - e.y) / e.h; if (l > .001 || t > .001 || r > .001 || b > .001) src = '<a:srcRect l="' + Math.round(Math.max(0, l) * 1e5) + '" t="' + Math.round(Math.max(0, t) * 1e5) + '" r="' + Math.round(Math.max(0, r) * 1e5) + '" b="' + Math.round(Math.max(0, b) * 1e5) + '"/>'; }
      const X = e.clip ? e.clip[0] : x, Y = e.clip ? e.clip[1] : y, W = e.clip ? e.clip[2] : w, H = e.clip ? e.clip[3] : h;
      sh.push('<p:pic><p:nvPicPr><p:cNvPr id="' + (id++) + '" name="Gambar ' + id + '"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="' + rid + '"/>' + src + '<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm' + (e.rot ? ' rot="' + Math.round(e.rot * 60000) + '"' : '') + '><a:off x="' + emu(X) + '" y="' + emu(Y) + '"/><a:ext cx="' + emu(W) + '" cy="' + emu(H) + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>'); };
    const rect = (e) => { const geom = e.ell ? 'ellipse' : e.r ? 'roundRect' : 'rect'; sh.push('<p:sp><p:nvSpPr><p:cNvPr id="' + (id++) + '" name="Bentuk ' + id + '"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm' + (e.rot ? ' rot="' + Math.round(e.rot * 60000) + '"' : '') + '><a:off x="' + emu(e.x) + '" y="' + emu(e.y) + '"/><a:ext cx="' + emu(e.w) + '" cy="' + emu(e.h) + '"/></a:xfrm><a:prstGeom prst="' + geom + '"><a:avLst/></a:prstGeom>' + (e.fill ? '<a:solidFill><a:srgbClr val="' + hex6(e.fill) + '"/></a:solidFill>' : '<a:noFill/>') + (e.stroke ? '<a:ln w="' + emu(e.sw || .75) + '"><a:solidFill><a:srgbClr val="' + hex6(e.stroke) + '"/></a:solidFill></a:ln>' : '<a:ln><a:noFill/></a:ln>') + '</p:spPr></p:sp>'); };
    const line = (e) => { const x = Math.min(e.x1, e.x2), y = Math.min(e.y1, e.y2), w = Math.abs(e.x2 - e.x1), h = Math.abs(e.y2 - e.y1); const flipV = (e.y2 < e.y1) !== (e.x2 < e.x1); sh.push('<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="' + (id++) + '" name="Garis ' + id + '"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm' + (flipV ? ' flipV="1"' : '') + '><a:off x="' + emu(x) + '" y="' + emu(y) + '"/><a:ext cx="' + emu(w) + '" cy="' + emu(h) + '"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="' + emu(Math.max(.25, e.sw || .75)) + '"><a:solidFill><a:srgbClr val="' + hex6(e.color) + '"/></a:solidFill>' + (e.dash ? '<a:prstDash val="dash"/>' : '') + '</a:ln></p:spPr></p:cxnSp>'); };
    /* latar */
    const bgFill = pg.bg ? '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="' + hex6(pg.bg) + '"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>' : '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>';
    if (doc.kind === 'pdf') {
      if (pg.bgImg && (pg.complex || pg.colored)) pic({ x: 0, y: 0, w: pg.w, h: pg.h, data: pg.bgImg.data, type: pg.bgImg.type });
      else { for (const r of pg.vec.rects) rect(r); for (const l of pg.vec.lines) line(l); for (const im of pg.images) pic(im); }
      if (pg.bgImg && (pg.complex || pg.colored)) { /* gambar sudah ada di latar */ }
    } else {
      for (const e of pg.els) { if (e.k === 'r') rect(e); else if (e.k === 'l') line(e); else if (e.k === 'i') pic(e); }
    }
    /* teks: per paragraf */
    const an = D.analyze(pg);
    const boxes = [];
    for (const b of an.blocks) {
      if (b.type === 'para') boxes.push(b.p);
      else for (const row of b.t.rows) for (const s of row.segs) boxes.push({ lines: [{ y: row.y, size: row.size, x0: s.x0, x1: s.x1, segs: [s] }], x0: s.x0, x1: s.x1, y0: row.y, y1: row.y, size: row.size, pitch: 1.2 * row.size, first: 0, left: s.x0, align: 'left' });
    }
    for (const p of boxes) {
      const w = (p.x1 - p.x0) * 1.015 + 2, single = p.lines.length === 1;
      const f = p.lines[0], asc = D.ascent(f.segs[0].runs[0].fn, f.segs[0].runs[0].b, f.segs[0].runs[0].i, f.size);
      const pitch = p.pitch, lineBox = D.lineH(f.segs[0].runs[0].fn, f.segs[0].runs[0].b, f.segs[0].runs[0].i, f.size);
      const exact = !single; const top = exact ? p.y0 - (pitch * .8) : p.y0 - asc;
      const left = p.align === 'left' ? p.left : p.x0;
      let boxX = p.align === 'left' ? Math.min(p.left, p.left + p.first) : p.x0, boxW = Math.max(w, 10) + (p.align === 'left' ? (p.left - boxX) : 0);
      const paras = [];
      p.lines.forEach((l, li) => {
        const runs = l.segs.flatMap((s, si) => (si ? [{ s: '   ', fn: s.runs[0].fn, size: s.runs[0].size, color: s.runs[0].color }] : []).concat(s.runs));
        paras.push(runs);
      });
      const align = p.align === 'both' ? 'just' : p.align === 'center' ? 'ctr' : p.align === 'right' ? 'r' : 'l';
      const marL = p.align === 'left' ? Math.max(0, p.left - boxX) : 0, indent = p.align === 'left' ? p.first : 0;
      const pPr = '<a:pPr algn="' + align + '" marL="' + emu(marL + Math.max(0, -Math.min(0, indent)) * 0) + '" indent="' + emu(indent) + '">' + (exact ? '<a:lnSpc><a:spcPts val="' + Math.round(pitch * 100) + '"/></a:lnSpc>' : '') + '<a:spcBef><a:spcPts val="0"/></a:spcBef><a:buNone/></a:pPr>';
      /* satu paragraf PPTX; baris sumber digabung (reflow) kecuali satu baris */
      const joined = []; paras.forEach((runs, i) => { if (i) { const lastR = joined[joined.length - 1]; if (lastR && !/\s$/.test(lastR.s)) joined.push({ s: ' ', fn: lastR.fn, size: lastR.size, color: lastR.color }); } joined.push(...runs); });
      const tb = '<p:sp><p:nvSpPr><p:cNvPr id="' + (id++) + '" name="Teks ' + id + '"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="' + emu(boxX) + '" y="' + emu(top) + '"/><a:ext cx="' + emu(boxW) + '" cy="' + emu(Math.max(lineBox, pitch * p.lines.length)) + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="' + (p.align === 'left' && single ? 'none' : 'square') + '" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t" rtlCol="0"><a:noAutofit/></a:bodyPr><a:lstStyle/><a:p>' + pPr + joined.map(r => runXml(r)).join('') + '</a:p></p:txBody></p:sp>';
      sh.push(tb);
    }
    /* teks berputar & elemen sisa: tulis apa adanya per teks */
    for (const e of pg.els) if (e.k === 't' && e.rot) {
      sh.push('<p:sp><p:nvSpPr><p:cNvPr id="' + (id++) + '" name="Teks ' + id + '"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm rot="' + Math.round(-e.rot * 60000) + '"><a:off x="' + emu(e.x) + '" y="' + emu(e.y - e.size) + '"/><a:ext cx="' + emu((e.w || 40) + 6) + '" cy="' + emu(e.size * 1.3) + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0"/><a:lstStyle/><a:p>' + runXml({ s: e.s, fn: e.fn, size: e.size, b: e.b, i: e.i, color: e.color }) + '</a:p></p:txBody></p:sp>');
    }
    slideXml.push({ xml: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld ' + NS + '><p:cSld>' + bgFill + '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' + sh.join('') + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>', rels });
  }
  const T = D.enc, ent = [];
  const add = (name, str) => ent.push({ name, data: typeof str === 'string' ? T.encode(str) : str });
  const n = slideXml.length;
  add('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' + slideXml.map((s, i) => '<Override PartName="/ppt/slides/slide' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>').join('') + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>');
  add('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>');
  add('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + esc(opt.title || 'MultiCompres.Arts') + '</dc:title><dc:creator>MultiCompres.Arts</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + new Date().toISOString() + '</dcterms:created></cp:coreProperties>');
  add('docProps/app.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>MultiCompres.Arts</Application><Slides>' + n + '</Slides></Properties>');
  add('ppt/presentation.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation ' + NS + '><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>' + slideXml.map((s, i) => '<p:sldId id="' + (256 + i) + '" r:id="rId' + (i + 2) + '"/>').join('') + '</p:sldIdLst><p:sldSz cx="' + emu(pw) + '" cy="' + emu(ph) + '"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>');
  add('ppt/_rels/presentation.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>' + slideXml.map((s, i) => '<Relationship Id="rId' + (i + 2) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide' + (i + 1) + '.xml"/>').join('') + '</Relationships>');
  const emptyTree = '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>';
  add('ppt/slideMasters/slideMaster1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster ' + NS + '>' + emptyTree + '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>');
  add('ppt/slideMasters/_rels/slideMaster1.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>');
  add('ppt/slideLayouts/slideLayout1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout ' + NS + ' type="blank" preserve="1">' + emptyTree + '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>');
  add('ppt/slideLayouts/_rels/slideLayout1.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>');
  add('ppt/theme/theme1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="MultiCompres.Arts"><a:themeElements><a:clrScheme name="AP"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F2937"/></a:dk2><a:lt2><a:srgbClr val="F3F4F6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="AP"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="AP"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>');
  slideXml.forEach((s, i) => {
    add('ppt/slides/slide' + (i + 1) + '.xml', s.xml);
    add('ppt/slides/_rels/slide' + (i + 1) + '.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>' + s.rels.map((r, k) => '<Relationship Id="rId' + (k + 2) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/' + r.nm + '"/>').join('') + '</Relationships>');
  });
  for (const m of media) ent.push({ name: m.name, data: m.data, store: true });
  return D.zip(ent, D.MIME.pptx);
};
})();
