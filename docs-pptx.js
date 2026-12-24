/* MultiCompres.Arts — pembaca PPTX → model halaman berposisi */
(function () {
'use strict';
const D = window.__docs, { kids, kid, at, attr, num, desc } = D;
const EMU = 12700;
const nn = (a, b) => a != null ? a : b;

/* ---------- warna & tema ---------- */
function rgbToHsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; }
function hslToRgb(h, s, l) { const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; if (!s) return [l * 255, l * 255, l * 255]; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255]; }
const PRESET = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080', grey: '808080', orange: 'FFA500', darkBlue: '00008B', lightGray: 'D3D3D3' };
function makeTheme(root) {
  const th = { clr: {}, major: null, minor: null, ln: [] };
  if (!root) return th;
  const cs = desc(root, 'clrScheme')[0];
  if (cs) for (const c of kids(cs)) { const v = kid(c, 'srgbClr') ? attr(kid(c, 'srgbClr'), 'val') : kid(c, 'sysClr') ? attr(kid(c, 'sysClr'), 'lastClr') : null; if (v) th.clr[c.localName] = v; }
  const fs = desc(root, 'fontScheme')[0];
  if (fs) { const mj = at(fs, 'majorFont', 'latin'), mn = at(fs, 'minorFont', 'latin'); th.major = mj && attr(mj, 'typeface'); th.minor = mn && attr(mn, 'typeface'); }
  const ls = desc(root, 'lnStyleLst')[0]; if (ls) th.ln = kids(ls, 'ln').map(l => num(l, 'w', 9525) / EMU);
  return th;
}
function colorOf(el, ctx) {           /* el = elemen berisi srgbClr/schemeClr/... ; ctx: {theme, map} */
  if (!el) return null;
  let c = null, n = null;
  for (const k of kids(el)) { if (/Clr$/.test(k.localName)) { n = k; break; } }
  if (!n) return null;
  let hex = null;
  switch (n.localName) {
    case 'srgbClr': hex = attr(n, 'val'); break;
    case 'sysClr': hex = attr(n, 'lastClr') || (attr(n, 'val') === 'windowText' ? '000000' : 'FFFFFF'); break;
    case 'prstClr': hex = PRESET[attr(n, 'val')] || '000000'; break;
    case 'scrgbClr': hex = D.hex(num(n, 'r', 0) / 1000 * 2.55, num(n, 'g', 0) / 1000 * 2.55, num(n, 'b', 0) / 1000 * 2.55).slice(1); break;
    case 'schemeClr': {
      let v = attr(n, 'val'); const map = ctx.map || {};
      if (v === 'phClr') return null;
      v = map[v] || v; if (v === 'bg1') v = 'lt1'; if (v === 'tx1') v = 'dk1'; if (v === 'bg2') v = 'lt2'; if (v === 'tx2') v = 'dk2';
      hex = ctx.theme.clr[v] || '000000'; break;
    }
    default: return null;
  }
  let [r, g, b] = D.rgb(hex);
  for (const t of kids(n)) {
    const v = num(t, 'val', 0) / 100000;
    if (t.localName === 'lumMod' || t.localName === 'lumOff' || t.localName === 'satMod') {
      let [h, s, l] = rgbToHsl(r, g, b);
      if (t.localName === 'lumMod') l *= v; else if (t.localName === 'lumOff') l += v; else s = Math.min(1, s * v);
      [r, g, b] = hslToRgb(h, s, Math.max(0, Math.min(1, l)));
    } else if (t.localName === 'tint') { r = 255 - (255 - r) * v; g = 255 - (255 - g) * v; b = 255 - (255 - b) * v; }
    else if (t.localName === 'shade') { r *= v; g *= v; b *= v; }
  }
  return D.hex(r, g, b);
}

/* ---------- gaya paragraf bertingkat ---------- */
function mergeLvl(dst, p, ctx) {
  if (!p) return dst;
  for (const k of ['algn', 'marL', 'indent', 'marR']) { const v = attr(p, k); if (v != null) dst[k] = v; }
  for (const c of kids(p)) {
    const n = c.localName;
    if (n === 'lnSpc' || n === 'spcBef' || n === 'spcAft') {
      const pc = kid(c, 'spcPct'), pt = kid(c, 'spcPts');
      dst[n] = pc ? { pct: num(pc, 'val', 100000) / 100000 } : pt ? { pt: num(pt, 'val', 0) / 100 } : dst[n];
    } else if (n === 'buNone') dst.bu = { none: true };
    else if (n === 'buChar') dst.bu = Object.assign({}, dst.bu && !dst.bu.none ? dst.bu : {}, { ch: attr(c, 'char') });
    else if (n === 'buAutoNum') dst.bu = Object.assign({}, dst.bu && !dst.bu.none ? dst.bu : {}, { auto: attr(c, 'type'), start: num(c, 'startAt', 1) });
    else if (n === 'buFont') dst.buFont = attr(c, 'typeface');
    else if (n === 'buClr') dst.buClr = colorOf(c, ctx);
    else if (n === 'buSzPct') dst.buSz = num(c, 'val', 100000) / 100000;
    else if (n === 'defRPr') dst.def = mergeRPr(Object.assign({}, dst.def || {}), c, ctx);
    else if (n === 'tabLst') dst.tabs = kids(c, 'tab').map(t => ({ pos: num(t, 'pos', 0) / EMU, val: ({ l: 'left', r: 'right', ctr: 'center', dec: 'decimal' })[attr(t, 'algn')] || 'left' }));
  }
  return dst;
}
function mergeRPr(dst, r, ctx) {
  if (!r) return dst;
  const sz = attr(r, 'sz'); if (sz != null) dst.size = parseInt(sz, 10) / 100;
  for (const k of ['b', 'i']) { const v = attr(r, k); if (v != null) dst[k] = v === '1' || v === 'true'; }
  const u = attr(r, 'u'); if (u != null) dst.u = u !== 'none';
  const st = attr(r, 'strike'); if (st != null) dst.st = st !== 'noStrike';
  const bl = attr(r, 'baseline'); if (bl != null) { const v = parseInt(bl, 10); dst.sup = v > 0; dst.sub = v < 0; }
  const cp = attr(r, 'cap'); if (cp != null) dst.caps = cp === 'all';
  const sp = attr(r, 'spc'); if (sp != null) dst.cs = parseInt(sp, 10) / 100;
  const sf = kid(r, 'solidFill'); if (sf) { const c = colorOf(sf, ctx); if (c) dst.color = c; }
  const lt = kid(r, 'latin'); if (lt && attr(lt, 'typeface')) dst.latin = attr(lt, 'typeface');
  const hl = kid(r, 'highlight'); if (hl) { const c = colorOf(hl, ctx); if (c) dst.hl = c; }
  return dst;
}
const lvlEl = (lst, l) => lst ? kid(lst, 'lvl' + (l + 1) + 'pPr') : null;

/* ---------- penomoran otomatis ---------- */
const ROM = [['M', 1000], ['CM', 900], ['D', 500], ['CD', 400], ['C', 100], ['XC', 90], ['L', 50], ['XL', 40], ['X', 10], ['IX', 9], ['V', 5], ['IV', 4], ['I', 1]];
const roman = n => { let s = ''; for (const [r, v] of ROM) while (n >= v) { s += r; n -= v; } return s; };
const alpha = n => { let s = ''; while (n > 0) { n--; s = String.fromCharCode(97 + n % 26) + s; n = Math.floor(n / 26); } return s; };
function autoNum(type, n) {
  const base = /Period|ParenR|ParenBoth|Plain/.exec(type); const t = String(type);
  let v = /^arabic/.test(t) ? String(n) : /^alphaLc/.test(t) ? alpha(n) : /^alphaUc/.test(t) ? alpha(n).toUpperCase() : /^romanLc/.test(t) ? roman(n).toLowerCase() : /^romanUc/.test(t) ? roman(n) : String(n);
  if (/ParenR/.test(t)) return v + ')'; if (/ParenBoth/.test(t)) return '(' + v + ')'; if (/Period/.test(t)) return v + '.'; return v;
}
const BULLET_FIX = { '\u00A7': '\u25AA', '\u00D8': '\u27A2', '\u00FC': '\u2713', 'q': '\u2751', 'v': '\u2756', '\uF0B7': '\u2022', '\uF0A7': '\u25AA', '\uF0D8': '\u27A2', '\uF0FC': '\u2713', '\uF076': '\u2756' };

/* ---------- bentuk bawaan ---------- */
function geom(prst, x, y, w, h, adj) {      /* → bagian elemen rect: {r}, {ell}, {poly} atau null untuk persegi */
  switch (prst) {
    case 'ellipse': return { ell: true };
    case 'roundRect': return { r: Math.min(w, h) * (adj != null ? adj / 100000 : .16667) };
    case 'triangle': return { poly: [[x + w / 2, y], [x + w, y + h], [x, y + h]] };
    case 'rtTriangle': return { poly: [[x, y], [x + w, y + h], [x, y + h]] };
    case 'diamond': return { poly: [[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]] };
    case 'parallelogram': return { poly: [[x + w * .25, y], [x + w, y], [x + w * .75, y + h], [x, y + h]] };
    case 'trapezoid': return { poly: [[x + w * .2, y], [x + w * .8, y], [x + w, y + h], [x, y + h]] };
    case 'pentagon': case 'homePlate': return { poly: [[x, y], [x + w * .75, y], [x + w, y + h / 2], [x + w * .75, y + h], [x, y + h]] };
    case 'rightArrow': return { poly: [[x, y + h * .25], [x + w * .6, y + h * .25], [x + w * .6, y], [x + w, y + h / 2], [x + w * .6, y + h], [x + w * .6, y + h * .75], [x, y + h * .75]] };
    case 'leftArrow': return { poly: [[x + w, y + h * .25], [x + w * .4, y + h * .25], [x + w * .4, y], [x, y + h / 2], [x + w * .4, y + h], [x + w * .4, y + h * .75], [x + w, y + h * .75]] };
    case 'upArrow': return { poly: [[x + w * .25, y + h], [x + w * .25, y + h * .4], [x, y + h * .4], [x + w / 2, y], [x + w, y + h * .4], [x + w * .75, y + h * .4], [x + w * .75, y + h]] };
    case 'downArrow': return { poly: [[x + w * .25, y], [x + w * .75, y], [x + w * .75, y + h * .6], [x + w, y + h * .6], [x + w / 2, y + h], [x, y + h * .6], [x + w * .25, y + h * .6]] };
    case 'chevron': return { poly: [[x, y], [x + w * .7, y], [x + w, y + h / 2], [x + w * .7, y + h], [x, y + h], [x + w * .3, y + h / 2]] };
    case 'hexagon': return { poly: [[x + w * .25, y], [x + w * .75, y], [x + w, y + h / 2], [x + w * .75, y + h], [x + w * .25, y + h], [x, y + h / 2]] };
    case 'star5': { const cx = x + w / 2, cy = y + h / 2, p = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .382 : 1; p.push([cx + Math.cos(a) * w / 2 * r, cy + Math.sin(a) * h / 2 * r]); } return { poly: p }; }
    default: return null;
  }
}

/* =========================================================
   Pembaca utama
   ========================================================= */
D.readPptx = async function (z, onProg) {
  await D.need('fonts');
  const pres = D.xml(await z.text('ppt/presentation.xml')), prels = await D.relsOf(z, 'ppt/presentation.xml');
  const sz = kid(pres, 'sldSz'), PW = num(sz, 'cx', 9144000) / EMU, PH = num(sz, 'cy', 6858000) / EMU;
  const sldRids = kids(kid(pres, 'sldIdLst'), 'sldId').map(s => { const a = s.attributes; for (let i = 0; i < a.length; i++) if (a[i].localName === 'id' && a[i].prefix === 'r') return a[i].value; return null; });
  const slides = sldRids.map(r => prels[r] && prels[r].target).filter(Boolean);
  if (!slides.length) D.fail('Tidak ada slide di berkas PPTX ini.');
  const defTxt = kid(pres, 'defaultTextStyle');
  const cache = { xml: {}, theme: {}, img: {} };
  const getXml = async p => cache.xml[p] || (cache.xml[p] = D.xml(await z.text(p)));
  const media = async p => { if (cache.img[p] !== undefined) return cache.img[p]; const u = await z.read(p); cache.img[p] = u ? await D.normImage(u) : null; return cache.img[p]; };
  const doc = { pages: [], kind: 'pptx' };

  for (let si = 0; si < slides.length; si++) {
    if (onProg) await onProg(si / slides.length);
    const sp = slides[si], sx = await getXml(sp), srels = await D.relsOf(z, sp);
    const layoutPath = Object.values(srels).find(r => r.type === 'slideLayout'), lp = layoutPath && layoutPath.target;
    const lx = lp ? await getXml(lp) : null, lrels = lp ? await D.relsOf(z, lp) : {};
    const mp = Object.values(lrels).find(r => r.type === 'slideMaster'), mpath = mp && mp.target;
    const mx = mpath ? await getXml(mpath) : null, mrels = mpath ? await D.relsOf(z, mpath) : {};
    const tp = Object.values(mrels).find(r => r.type === 'theme');
    const theme = tp ? (cache.theme[tp.target] || (cache.theme[tp.target] = makeTheme(await getXml(tp.target)))) : makeTheme(null);
    const cm = mx && kid(mx, 'clrMap'), map = {}; if (cm) for (let i = 0; i < cm.attributes.length; i++) map[cm.attributes[i].localName] = cm.attributes[i].value;
    const ctx = { theme, map };
    const page = { w: PW, h: PH, bg: '#FFFFFF', els: [] };

    /* latar */
    const findBg = async x => {
      const bg = x && kid(x, 'cSld') && kid(kid(x, 'cSld'), 'bg'); if (!bg) return null;
      const pr = kid(bg, 'bgPr'); if (pr) { const sf = kid(pr, 'solidFill'); if (sf) return colorOf(sf, ctx); const gf = kid(pr, 'gradFill'); if (gf) return gradMid(gf, ctx); }
      const rf = kid(bg, 'bgRef'); if (rf) return colorOf(rf, ctx);
      return null;
    };
    page.bg = (await findBg(sx)) || (await findBg(lx)) || (await findBg(mx)) || '#FFFFFF';

    const phIndex = (x) => { const m = {}; if (!x) return m; const tree = at(x, 'cSld', 'spTree'); for (const s of kids(tree, 'sp')) { const ph = at(s, 'nvSpPr', 'nvPr', 'ph'); if (ph) { m[(attr(ph, 'type') || 'body') + '|' + (attr(ph, 'idx') || '0')] = s; (m['_t' + (attr(ph, 'type') || 'body')] = m['_t' + (attr(ph, 'type') || 'body')] || s); if (attr(ph, 'idx')) m['_i' + attr(ph, 'idx')] = s; } } return m; };
    const lph = phIndex(lx), mph = phIndex(mx);
    const findPh = (idx, ph, tab) => {
      const type = attr(ph, 'type') || 'body', id = attr(ph, 'idx');
      const norm = t => t === 'ctrTitle' ? 'title' : t === 'subTitle' ? 'body' : t;
      let s = (id && tab['_i' + id]) || tab['_t' + type] || tab['_t' + norm(type)];
      if (!s && /^(obj|tbl|chart|pic|media)$/.test(type)) s = tab['_tbody'];
      return s || null;
    };
    const txStyle = type => { const ts = mx && kid(mx, 'txStyles'); if (!ts) return null; return /title|ctrTitle/.test(type) ? kid(ts, 'titleStyle') : /^(body|subTitle|obj)$/.test(type) || !type ? kid(ts, 'bodyStyle') : kid(ts, 'otherStyle'); };

    const rels = srels;
    /* --------- gambar elemen satu pohon --------- */
    async function drawTree(tree, treeRels, tx, opts) {
      for (const node of kids(tree)) {
        const nm = node.localName;
        if (nm === 'sp' || nm === 'cxnSp') await drawSp(node, treeRels, tx, opts);
        else if (nm === 'pic') await drawPic(node, treeRels, tx, opts);
        else if (nm === 'graphicFrame') await drawFrame(node, treeRels, tx, opts);
        else if (nm === 'grpSp') {
          const gp = kid(node, 'grpSpPr'), xf = kid(gp, 'xfrm');
          let t2 = tx;
          if (xf) {
            const off = kid(xf, 'off'), ext = kid(xf, 'ext'), co = kid(xf, 'chOff'), ce = kid(xf, 'chExt');
            const gx = num(off, 'x', 0), gy = num(off, 'y', 0), gw = num(ext, 'cx', 1), gh = num(ext, 'cy', 1), cx0 = num(co, 'x', 0), cy0 = num(co, 'y', 0), cw = num(ce, 'cx', gw) || 1, ch = num(ce, 'cy', gh) || 1;
            const sxs = gw / cw, sys = gh / ch;
            t2 = { f: (x, y) => tx.f(gx + (x - cx0) * sxs, gy + (y - cy0) * sys), sx: tx.sx * sxs, sy: tx.sy * sys, rot: (tx.rot || 0) + num(xf, 'rot', 0) / 60000 };
          }
          await drawTree(node, treeRels, t2, opts);
        }
      }
    }
    const idT = { f: (x, y) => [x, y], sx: 1, sy: 1, rot: 0 };
    function xfOf(el, tx) {
      const xf = el && kid(el, 'xfrm'); if (!xf) return null;
      const off = kid(xf, 'off'), ext = kid(xf, 'ext'); if (!off || !ext) return null;
      const [x, y] = tx.f(num(off, 'x', 0), num(off, 'y', 0)), w = num(ext, 'cx', 0) * tx.sx, h = num(ext, 'cy', 0) * tx.sy;
      return { x: x / EMU, y: y / EMU, w: w / EMU, h: h / EMU, rot: num(xf, 'rot', 0) / 60000 + (tx.rot || 0), flipH: attr(xf, 'flipH') === '1', flipV: attr(xf, 'flipV') === '1' };
    }
    const fillOf = (spPr, style) => {
      if (spPr) {
        if (kid(spPr, 'noFill')) return null;
        const sf = kid(spPr, 'solidFill'); if (sf) return colorOf(sf, ctx);
        const gf = kid(spPr, 'gradFill'); if (gf) return gradMid(gf, ctx);
        const pf = kid(spPr, 'pattFill'); if (pf) return colorOf(kid(pf, 'fgClr'), ctx);
        if (kid(spPr, 'blipFill')) return undefined;
      }
      if (style) { const fr = kid(style, 'fillRef'); if (fr && num(fr, 'idx', 0) > 0) return colorOf(fr, ctx); }
      return null;
    };
    const lineOf = (spPr, style) => {
      const ln = spPr && kid(spPr, 'ln'); let color = null, w = null, dash = null, none = false;
      if (ln) {
        if (kid(ln, 'noFill')) none = true;
        const sf = kid(ln, 'solidFill'); if (sf) color = colorOf(sf, ctx);
        if (attr(ln, 'w') != null) w = num(ln, 'w', 9525) / EMU;
        const pd = kid(ln, 'prstDash'); if (pd && attr(pd, 'val') !== 'solid') { const v = attr(pd, 'val'); dash = /sysDot|dot/.test(v) ? [1, 2] : /dash/i.test(v) ? [4, 3] : [3, 2]; }
      }
      if (!none && color == null && style) { const lr = kid(style, 'lnRef'); if (lr && num(lr, 'idx', 0) > 0) { color = colorOf(lr, ctx); if (w == null) w = theme.ln[num(lr, 'idx', 1) - 1] || .75; } }
      if (none || !color) return null;
      return { color, w: w == null ? .75 : w, dash };
    };
    function rot2(e, xf) {              /* putar elemen mengelilingi pusat bentuk */
      if (!xf || !xf.rot) return e;
      const a = xf.rot * Math.PI / 180, cx = xf.x + xf.w / 2, cy = xf.y + xf.h / 2;
      if (e.k === 't') { const dx = e.x - cx, dy = e.y - cy; e.x = cx + dx * Math.cos(a) - dy * Math.sin(a); e.y = cy + dx * Math.sin(a) + dy * Math.cos(a); e.rot = xf.rot; }
      return e;
    }

    async function drawSp(node, treeRels, tx, opts) {
      const spPr = kid(node, 'spPr'), style = kid(node, 'style'), ph = at(node, 'nvSpPr', 'nvPr', 'ph');
      if (opts && opts.nonPh && ph) return;
      let xf = xfOf(spPr, tx);
      let lay = null, mas = null;
      if (ph && opts.slide) { lay = lph && findPh(0, ph, lph); mas = mph && findPh(0, ph, mph); }
      if (!xf && ph) { for (const s of [lay, mas]) { if (s && !xf) xf = xfOf(kid(s, 'spPr'), idT); } }
      if (!xf) return;
      const isLine = node.localName === 'cxnSp' || (spPr && /^(line|straightConnector1|bentConnector\d)$/.test(attr(kid(spPr, 'prstGeom'), 'prst') || ''));
      const fill = fillOf(spPr, style), ln = lineOf(spPr, style);
      const pg = spPr && kid(spPr, 'prstGeom'), prst = pg && attr(pg, 'prst'); let adj = null;
      if (pg) { const gd = desc(pg, 'gd')[0]; if (gd) { const m = /val (\d+)/.exec(attr(gd, 'fmla') || ''); if (m) adj = +m[1]; } }
      if (isLine) {
        if (ln) {
          let x1 = xf.x, y1 = xf.y, x2 = xf.x + xf.w, y2 = xf.y + xf.h; if (xf.flipH) [x1, x2] = [x2, x1]; if (xf.flipV) [y1, y2] = [y2, y1];
          page.els.push({ k: 'l', x1, y1, x2, y2, color: ln.color, sw: ln.w, dash: ln.dash });
        }
      } else if (fill || ln) {
        if (fill !== undefined || ln) {
          const e = { k: 'r', x: xf.x, y: xf.y, w: xf.w, h: xf.h, fill: fill || null, stroke: ln ? ln.color : null, sw: ln ? ln.w : 0, dash: ln && ln.dash };
          const g = geom(prst, xf.x, xf.y, xf.w, xf.h, adj); if (g) Object.assign(e, g);
          if (xf.rot && !g) e.rot = xf.rot;
          if (xf.rot && g && g.poly) { const a = xf.rot * Math.PI / 180, cx = xf.x + xf.w / 2, cy = xf.y + xf.h / 2; e.poly = g.poly.map(([px, py]) => [cx + (px - cx) * Math.cos(a) - (py - cy) * Math.sin(a), cy + (px - cx) * Math.sin(a) + (py - cy) * Math.cos(a)]); }
          page.els.push(e);
        }
      }
      if (fill === undefined && spPr && kid(spPr, 'blipFill')) {      /* isi gambar */
        const bl = at(spPr, 'blipFill', 'blip'), rid = bl && D.attr(bl, 'embed'); const tg = rid && treeRels[rid];
        if (tg) { const im = await media(tg.target); if (im) page.els.push({ k: 'i', x: xf.x, y: xf.y, w: xf.w, h: xf.h, data: im.data, type: im.type }); }
      }
      const tb = kid(node, 'txBody'); if (!tb) return;
      await drawText(tb, xf, lay, mas, ph, style, opts);
    }

    async function drawPic(node, treeRels, tx, opts) {
      const xf = xfOf(kid(node, 'spPr'), tx), bf = kid(node, 'blipFill'), bl = bf && kid(bf, 'blip'); if (!xf || !bl) return;
      const rid = D.attr(bl, 'embed'), tg = rid && treeRels[rid]; if (!tg) return;
      const im = await media(tg.target); if (!im) return;
      const e = { k: 'i', x: xf.x, y: xf.y, w: xf.w, h: xf.h, data: im.data, type: im.type, rot: xf.rot || 0, flipH: xf.flipH, flipV: xf.flipV };
      const sr = kid(bf, 'srcRect');
      if (sr) {
        const l = num(sr, 'l', 0) / 100000, t = num(sr, 't', 0) / 100000, r = num(sr, 'r', 0) / 100000, b = num(sr, 'b', 0) / 100000;
        if (l || t || r || b) { const fw = xf.w / Math.max(.01, 1 - l - r), fh = xf.h / Math.max(.01, 1 - t - b); e.clip = [xf.x, xf.y, xf.w, xf.h]; e.x = xf.x - l * fw; e.y = xf.y - t * fh; e.w = fw; e.h = fh; }
      }
      page.els.push(e);
    }

    async function drawFrame(node, treeRels, tx, opts) {
      const xfe = kid(node, 'xfrm'); let xf = null;
      if (xfe) { const off = kid(xfe, 'off'), ext = kid(xfe, 'ext'); const [x, y] = tx.f(num(off, 'x', 0), num(off, 'y', 0)); xf = { x: x / EMU, y: y / EMU, w: num(ext, 'cx', 0) * tx.sx / EMU, h: num(ext, 'cy', 0) * tx.sy / EMU }; }
      const tbl = desc(node, 'tbl')[0];
      if (tbl && xf) { await drawTable(tbl, xf, opts); return; }
      if (xf && desc(node, 'chart').length) {          /* grafik: tidak bisa digambar, beri bingkai penanda */
        page.els.push({ k: 'r', x: xf.x, y: xf.y, w: xf.w, h: xf.h, fill: '#F3F4F6', stroke: '#C7CAD1', sw: .75 });
        page.els.push({ k: 't', x: xf.x + 8, y: xf.y + 18, s: D.lang === 'en' ? '[Chart — not rendered]' : '[Grafik — tidak dapat ditampilkan]', fn: 'Calibri', size: 11, color: '#6B7280' });
        doc.warns = (doc.warns || new Set()); doc.warns.add('chart');
      }
    }

    async function drawTable(tbl, xf, opts) {
      const grid = kids(kid(tbl, 'tblGrid'), 'gridCol').map(g => num(g, 'w', 0) / EMU), rows = kids(tbl, 'tr');
      const tot = grid.reduce((a, b) => a + b, 0) || 1, k = xf.w / tot; const cols = grid.map(g => g * k);
      let y = xf.y; const tp = kid(tbl, 'tblPr'); const hdr = tp && attr(tp, 'firstRow') === '1', band = tp && attr(tp, 'bandRow') === '1';
      const th = theme; const accent = th.clr.accent1 || '4472C4';
      for (let ri = 0; ri < rows.length; ri++) {
        const tr = rows[ri], rh = num(tr, 'h', 0) / EMU; let x = xf.x, ci = 0;
        const cells = kids(tr, 'tc');
        /* tinggi sebenarnya = maks (tinggi tersimpan, isi teks) */
        let need = rh;
        const pending = [];
        for (const tc of cells) {
          if (attr(tc, 'hMerge') === '1' || attr(tc, 'vMerge') === '1') { x += cols[ci] || 0; ci++; continue; }
          const span = num(tc, 'gridSpan', 1); let cw = 0; for (let s = 0; s < span; s++) cw += cols[ci + s] || 0;
          const tcPr = kid(tc, 'tcPr'); const e0 = page.els.length;
          let fill = tcPr && kid(tcPr, 'solidFill') ? colorOf(kid(tcPr, 'solidFill'), ctx) : null;
          if (!fill && !(tcPr && kid(tcPr, 'noFill'))) { if (hdr && ri === 0) fill = '#' + accent; else if (band && ri % 2 === 1) fill = D.hex(...D.rgb(accent).map(v => 255 - (255 - v) * .2)); else if (band) fill = D.hex(...D.rgb(accent).map(v => 255 - (255 - v) * .1)); }
          pending.push({ tc, x, cw, tcPr, fill, ci, first: hdr && ri === 0 });
          x += cw; ci += span;
        }
        /* ukur isi */
        for (const c of pending) {
          const tb = kid(c.tc, 'txBody'); if (!tb) { c.h = 0; continue; }
          const tmp = []; const save = page.els; page.els = tmp;
          const h = await drawText(tb, { x: c.x, y, w: c.cw, h: 1e6, rot: 0 }, null, null, null, null, opts, { cell: true, measure: true, ins: [5.4, 3.6, 5.4, 3.6], hdrWhite: c.first && c.fill });
          page.els = save; c.h = h || 0; need = Math.max(need, c.h);
        }
        for (const c of pending) {
          if (c.fill) page.els.push({ k: 'r', x: c.x, y, w: c.cw, h: need, fill: c.fill });
          const tb = kid(c.tc, 'txBody');
          if (tb) await drawText(tb, { x: c.x, y, w: c.cw, h: need, rot: 0 }, null, null, null, null, opts, { cell: true, ins: [5.4, 3.6, 5.4, 3.6], hdrWhite: c.first && c.fill });
          /* garis tepi */
          const bd = (n, x1, y1, x2, y2) => { const l = c.tcPr && kid(c.tcPr, n); if (!l) return; if (kid(l, 'noFill')) return; const sf = kid(l, 'solidFill'); if (!sf) return; const col = colorOf(sf, ctx); if (col) page.els.push({ k: 'l', x1, y1, x2, y2, color: col, sw: Math.max(.5, num(l, 'w', 12700) / EMU) }); };
          bd('lnL', c.x, y, c.x, y + need); bd('lnR', c.x + c.cw, y, c.x + c.cw, y + need); bd('lnT', c.x, y, c.x + c.cw, y); bd('lnB', c.x, y + need, c.x + c.cw, y + need);
        }
        y += need;
      }
    }

    /* teks dalam bentuk / sel */
    async function drawText(tb, xf, lay, mas, ph, style, opts, cellOpt) {
      const type = ph ? (attr(ph, 'type') || 'body') : null;
      const bp = kid(tb, 'bodyPr'); const lbp = lay && at(lay, 'txBody', 'bodyPr'), mbp = mas && at(mas, 'txBody', 'bodyPr');
      const bpv = (n, d) => { for (const b of [bp, lbp, mbp]) { const v = b && attr(b, n); if (v != null) return v; } return d; };
      const ins = cellOpt && cellOpt.ins ? cellOpt.ins : [nn(num(bp, 'lIns', null), nn(num(lbp, 'lIns', null), num(mbp, 'lIns', 91440))), nn(num(bp, 'tIns', null), nn(num(lbp, 'tIns', null), num(mbp, 'tIns', 45720))), nn(num(bp, 'rIns', null), nn(num(lbp, 'rIns', null), num(mbp, 'rIns', 91440))), nn(num(bp, 'bIns', null), nn(num(lbp, 'bIns', null), num(mbp, 'bIns', 45720)))].map(v => v / EMU);
      const anchor = bpv('anchor', 't'), wrap = bpv('wrap', 'square') !== 'none';
      const vert = bpv('vert', 'horz');
      let fscale = 1, lred = 0;
      const naf = (bp && kid(bp, 'normAutofit')) || (lbp && !(bp && bp.firstElementChild) && kid(lbp, 'normAutofit')); if (naf) { fscale = num(naf, 'fontScale', 100000) / 100000; lred = num(naf, 'lnSpcReduction', 0) / 100000; }
      const x0 = xf.x + ins[0], availW = Math.max(4, xf.w - ins[0] - ins[2]), availH = xf.h - ins[1] - ins[3];
      const lists = [defTxt, txStyle(type || ''), mas && at(mas, 'txBody', 'lstStyle'), lay && at(lay, 'txBody', 'lstStyle'), kid(tb, 'lstStyle')];
      const defFont = theme.minor || 'Calibri';
      const ps = kids(tb, 'p'); const blocks = []; let counters = {};
      const styleCol = style && kid(style, 'fontRef') ? colorOf(kid(style, 'fontRef'), ctx) : null;
      for (const p of ps) {
        const pPr = kid(p, 'pPr'), lvl = num(pPr, 'lvl', 0);
        const P = {}; for (const l of lists) mergeLvl(P, lvlEl(l, lvl), ctx); mergeLvl(P, pPr, ctx);
        const base = Object.assign({}, P.def || {});
        const runs = [];
        const mk = (rp) => {
          const r = mergeRPr(Object.assign({}, base), rp, ctx);
          let fn = r.latin || defFont; if (fn === '+mn-lt') fn = theme.minor || 'Calibri'; else if (fn === '+mj-lt') fn = theme.major || 'Calibri';
          let col = r.color || (cellOpt && cellOpt.hdrWhite ? '#FFFFFF' : styleCol) || '#000000';
          if (!r.color && !styleCol && ph === null && !style && false) col = '#000000';
          return { fn, size: (r.size || 18) * fscale, b: !!r.b, i: !!r.i, u: !!r.u, st: !!r.st, color: col, hl: r.hl, sup: !!r.sup, sub: !!r.sub, caps: !!r.caps, cs: r.cs };
        };
        for (const c of kids(p)) {
          if (c.localName === 'r') { const t = kid(c, 't'); runs.push({ s: t ? t.textContent : '', st: mk(kid(c, 'rPr')) }); }
          else if (c.localName === 'br') runs.push({ br: 1, st: mk(kid(c, 'rPr')) });
          else if (c.localName === 'fld') { const t = kid(c, 't'); let s = t ? t.textContent : ''; if (/slidenum/i.test(attr(c, 'type') || '')) s = String(si + 1); runs.push({ s, st: mk(kid(c, 'rPr')) }); }
        }
        const endSt = mk(kid(p, 'endParaRPr'));
        const pv = (k) => { const v = parseFloat(P[k]); return isFinite(v) ? v : 0; }; const marL = pv('marL') / EMU, ind = pv('indent') / EMU;
        const hasText = runs.some(r => (r.s || '').trim() || r.br);
        let bullet = null;
        if (hasText && P.bu && !P.bu.none && (P.bu.ch || P.bu.auto)) {
          if (P.bu.auto) { const key = lvl; counters[key] = (counters[key] == null ? (P.bu.start || 1) : counters[key] + 1); for (const k of Object.keys(counters)) if (+k > lvl) delete counters[k]; bullet = { s: autoNum(P.bu.auto, counters[key]) }; }
          else { bullet = { s: BULLET_FIX[P.bu.ch] || P.bu.ch }; delete counters[lvl]; }
          bullet.font = P.buFont && !/wingdings|symbol/i.test(P.buFont) ? P.buFont : null; bullet.color = P.buClr; bullet.sz = P.buSz;
        } else if (hasText) { for (const k of Object.keys(counters)) if (+k >= lvl) delete counters[k]; }
        let lnRule = { mode: 'auto', v: 1 };
        if (P.lnSpc) { if (P.lnSpc.pct != null) lnRule = { mode: 'auto', v: Math.max(.5, P.lnSpc.pct - lred) }; else lnRule = { mode: 'exact', v: P.lnSpc.pt }; } else if (lred) lnRule = { mode: 'auto', v: 1 - lred };
        const sb = P.spcBef ? (P.spcBef.pt != null ? P.spcBef.pt : (P.spcBef.pct || 0) * (endSt.size || 18)) : 0, sa = P.spcAft ? (P.spcAft.pt != null ? P.spcAft.pt : (P.spcAft.pct || 0) * (endSt.size || 18)) : 0;
        blocks.push({ runs, endSt, algn: P.algn || 'l', marL, ind, bullet, lnRule, sb: sb * (fscale < 1 ? fscale : 1), sa: sa * (fscale < 1 ? fscale : 1), tabs: P.tabs });
      }
      /* ---- tata letak (dua lintasan bila perlu auto-fit) ---- */
      const layout = (scale) => {
        const out = []; let y = 0;
        for (let bi = 0; bi < blocks.length; bi++) {
          const b = blocks[bi];
          const runs = scale === 1 ? b.runs : b.runs.map(r => r.st ? Object.assign({}, r, { st: Object.assign({}, r.st, { size: r.st.size * scale }) }) : r);
          const atoms = D.atomize(runs);
          const hasBullet = !!b.bullet;
          const xt = b.marL, x1 = hasBullet ? b.marL : b.marL + b.ind;
          const xr = wrap ? availW : 1e5;
          const lines = D.breakLines(atoms, { x1, x2: b.marL, xr: wrap ? availW : 1e5, tabs: b.tabs, defTab: 72 });
          const endSt = Object.assign({}, b.endSt, { size: b.endSt.size * scale });
          if (bi > 0) y += b.sb; else y += 0;
          const lns = [];
          for (let li = 0; li < lines.length; li++) {
            const l = lines[li], m = D.lineMetrics(l, endSt, b.lnRule);
            lns.push({ l, m, y }); y += m.h;
          }
          y += b.sa;
          out.push({ b, lns, hasBullet, endSt });
        }
        return { out, h: y };
      };
      let sc = 1, L1 = layout(1);
      if (naf && !attr(naf, 'fontScale') && L1.h > availH && availH > 10) { for (sc = .95; sc >= .5; sc -= .05) { L1 = layout(sc); if (L1.h <= availH) break; } }
      if (cellOpt && cellOpt.measure) return L1.h + ins[1] + ins[3];
      let top = xf.y + ins[1];
      if (anchor === 'ctr') top = xf.y + ins[1] + (availH - L1.h) / 2; else if (anchor === 'b') top = xf.y + xf.h - ins[3] - L1.h;
      if (cellOpt && cellOpt.cell && false) top = xf.y + ins[1];
      const els = [];
      for (const bl of L1.out) {
        const b = bl.b;
        for (let li = 0; li < bl.lns.length; li++) {
          const { l, m, y } = bl.lns[li];
          const by = top + y + m.base;
          const jc = b.algn === 'ctr' ? 'center' : b.algn === 'r' ? 'right' : b.algn === 'just' ? 'both' : 'left';
          D.emitLine(els, l, { x0, xs: l.xs, xr: wrap ? availW : (l.x + 1), baseY: by, jc: wrap ? jc : (jc === 'both' ? 'left' : jc) });
          if (li === 0 && bl.hasBullet) {
            const bs = b.bullet, st = Object.assign({}, bl.lns[0].l.items.find(i => i.a.k === 'w' || i.a.k === 'sp') ? bl.lns[0].l.items.find(i => i.a.k === 'w' || i.a.k === 'sp').a.st : bl.endSt);
            if (bs.font) st.fn = bs.font; if (bs.color) st.color = bs.color; if (bs.sz) st.size = st.size * bs.sz; st.u = false; st.st = false;
            els.push({ k: 't', x: x0 + b.marL + b.ind, y: by, s: bs.s, fn: st.fn, size: st.size, b: st.b, i: st.i, color: st.color });
          }
        }
      }
      for (const e of els) { if (xf.rot) rot2(e, xf); if (vert !== 'horz' && false) e.rot = 90; page.els.push(e); }
      return L1.h + ins[1] + ins[3];
    }

    /* urutan: master → layout (bentuk non-placeholder) → slide */
    const showM = attr(sx, 'showMasterSp') !== '0' && (!lx || attr(lx, 'showMasterSp') !== '0');
    if (mx && showM) await drawTree(at(mx, 'cSld', 'spTree'), mrels, idT, { slide: false, nonPh: true, master: true });
    if (lx && attr(sx, 'showMasterSp') !== '0') await drawTree(at(lx, 'cSld', 'spTree'), lrels, idT, { slide: false, nonPh: true });
    await drawTree(at(sx, 'cSld', 'spTree'), rels, idT, { slide: true });
    page.els = page.els.filter(Boolean);
    doc.pages.push(page);
  }
  /* buang placeholder master/layout yang ikut tergambar: filter dilakukan dengan menandai di drawSp (lihat bawah) */
  return doc;
};
function gradMid(gf, ctx) {
  const gs = desc(gf, 'gs'); if (!gs.length) return null;
  const cols = gs.map(g => colorOf(g, ctx)).filter(Boolean); if (!cols.length) return null;
  const c = cols[Math.floor(cols.length / 2)]; return c;
}
})();
