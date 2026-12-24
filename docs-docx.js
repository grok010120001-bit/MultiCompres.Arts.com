/* MultiCompres.Arts — pembaca DOCX + mesin tata letak halaman → model halaman berposisi */
(function () {
'use strict';
const D = window.__docs, { kids, kid, at, attr, num, desc } = D;
const TW = 1 / 20, EMU = 12700;
const nn = (a, b) => a != null ? a : b;
const HL = { yellow: '#FFFF00', green: '#00FF00', cyan: '#00FFFF', magenta: '#FF00FF', blue: '#0000FF', red: '#FF0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#C0C0C0', black: '#000000', white: '#FFFFFF' };
const on = e => { if (!e) return undefined; const v = attr(e, 'val'); return !(v === '0' || v === 'false' || v === 'off'); };
const hexc = v => (v && v !== 'auto' && /^[0-9a-fA-F]{6}$/.test(v)) ? '#' + v : null;
const ROM = [['M', 1000], ['CM', 900], ['D', 500], ['CD', 400], ['C', 100], ['XC', 90], ['L', 50], ['XL', 40], ['X', 10], ['IX', 9], ['V', 5], ['IV', 4], ['I', 1]];
const roman = n => { let s = ''; for (const [r, v] of ROM) while (n >= v) { s += r; n -= v; } return s; };
const alpha = n => { let s = ''; while (n > 0) { n--; s = String.fromCharCode(97 + n % 26) + s; n = Math.floor(n / 26); } return s; };
const BUL = { '\uF0B7': '\u2022', '\uF0A7': '\u25AA', '\uF0D8': '\u27A2', '\uF0FC': '\u2713', '\uF076': '\u2756', '\uF0A8': '\u25FB', '\uF06E': '\u25A0', '\uF071': '\u2751', '\uF0E0': '\u2192', '\uF0B2': '\u25AB' };
function fmtNum(f, n) {
  switch (f) {
    case 'decimalZero': return n < 10 ? '0' + n : String(n);
    case 'lowerLetter': return alpha(n); case 'upperLetter': return alpha(n).toUpperCase();
    case 'lowerRoman': return roman(n).toLowerCase(); case 'upperRoman': return roman(n);
    case 'ordinal': return n + '.'; case 'none': return '';
    default: return String(n);
  }
}

D.readDocx = async function (z, onProg) {
  await D.need('fonts');
  const rels = await D.relsOf(z, 'word/document.xml');
  const docX = D.xml(await z.text('word/document.xml'));
  const body = kid(docX, 'body');
  const stylesT = await z.text('word/styles.xml'), numT = await z.text('word/numbering.xml'), setT = await z.text('word/settings.xml');
  const themeRel = Object.values(rels).find(r => r.type === 'theme');
  const th = { major: 'Calibri', minor: 'Calibri', clr: {} };
  if (themeRel) { const tt = await z.text(themeRel.target); if (tt) { const tx = D.xml(tt); const mj = at(desc(tx, 'majorFont')[0], 'latin'), mn = at(desc(tx, 'minorFont')[0], 'latin'); if (mj) th.major = attr(mj, 'typeface') || th.major; if (mn) th.minor = attr(mn, 'typeface') || th.minor; const cs = desc(tx, 'clrScheme')[0]; if (cs) for (const c of kids(cs)) { const v = kid(c, 'srgbClr') ? attr(kid(c, 'srgbClr'), 'val') : kid(c, 'sysClr') ? attr(kid(c, 'sysClr'), 'lastClr') : null; if (v) th.clr[c.localName] = v; } } }
  const settings = setT ? D.xml(setT) : null;
  const defTab = settings && kid(settings, 'defaultTabStop') ? num(kid(settings, 'defaultTabStop'), 'val', 720) * TW : 36;
  const evenOdd = !!(settings && kid(settings, 'evenAndOddHeaders'));
  let compat = 12; if (settings) for (const c of desc(settings, 'compatSetting')) if (attr(c, 'name') === 'compatibilityMode') compat = num(c, 'val', 12);
  const warns = new Set();

  /* ---------- gaya ---------- */
  const styles = {}; let dP = {}, dR = {};
  const sRoot = stylesT ? D.xml(stylesT) : null;
  const themeFont = (v) => /major/i.test(v) ? th.major : th.minor;
  function applyR(R, el) {
    if (!el) return R;
    for (const c of kids(el)) {
      const n = c.localName;
      if (n === 'rFonts') { const a = attr(c, 'ascii') || attr(c, 'hAnsi'), tf = attr(c, 'asciiTheme') || attr(c, 'hAnsiTheme'); if (tf) R.fn = themeFont(tf); else if (a) R.fn = a; }
      else if (n === 'sz') R.size = num(c, 'val', 22) / 2;
      else if (n === 'b') R.b = on(c); else if (n === 'i') R.i = on(c);
      else if (n === 'u') R.u = attr(c, 'val') !== 'none';
      else if (n === 'strike' || n === 'dstrike') R.st = on(c);
      else if (n === 'caps') R.caps = on(c); else if (n === 'smallCaps') R.small = on(c);
      else if (n === 'vertAlign') { const v = attr(c, 'val'); R.sup = v === 'superscript'; R.sub = v === 'subscript'; }
      else if (n === 'color') { const v = attr(c, 'val'); let h = hexc(v); if (!h && attr(c, 'themeColor')) { const tc = attr(c, 'themeColor').replace(/^(tx|text)(\d)/, 'dk$2').replace(/^(bg|background)(\d)/, 'lt$2'); h = th.clr[tc] ? '#' + th.clr[tc] : null; } R.color = h || (v === 'auto' ? '#000000' : R.color); }
      else if (n === 'highlight') R.hl = HL[attr(c, 'val')] || null;
      else if (n === 'shd') { const f = hexc(attr(c, 'fill')); if (f) R.hl = f; }
      else if (n === 'spacing') R.cs = num(c, 'val', 0) * TW;
      else if (n === 'vanish') R.hidden = on(c);
    }
    return R;
  }
  const tabsOf = el => kids(el, 'tab').map(t => ({ pos: num(t, 'pos', 0) * TW, val: ({ start: 'left', end: 'right', left: 'left', right: 'right', center: 'center', decimal: 'decimal', clear: 'clear' })[attr(t, 'val')] || 'left', leader: attr(t, 'leader') && attr(t, 'leader') !== 'none' ? attr(t, 'leader') : null }));
  function applyP(P, el) {
    if (!el) return P;
    for (const c of kids(el)) {
      const n = c.localName;
      if (n === 'jc') P.jc = attr(c, 'val');
      else if (n === 'ind') { const l = nn(attr(c, 'left'), attr(c, 'start')), r = nn(attr(c, 'right'), attr(c, 'end')); if (l != null) P.indL = parseFloat(l) * TW; if (r != null) P.indR = parseFloat(r) * TW; if (attr(c, 'firstLine') != null) P.first = num(c, 'firstLine', 0) * TW; if (attr(c, 'hanging') != null) P.first = -num(c, 'hanging', 0) * TW; if (attr(c, 'leftChars') != null && l == null) P.indL = num(c, 'leftChars', 0) / 100 * 11; }
      else if (n === 'spacing') { if (attr(c, 'before') != null) P.before = num(c, 'before', 0) * TW; if (attr(c, 'after') != null) P.after = num(c, 'after', 0) * TW; if (attr(c, 'beforeAutospacing') === '1') P.before = 14; if (attr(c, 'afterAutospacing') === '1') P.after = 14; if (attr(c, 'line') != null) { const ln = num(c, 'line', 240), rule = attr(c, 'lineRule') || 'auto'; P.line = rule === 'auto' ? { mode: 'auto', v: ln / 240 } : { mode: rule === 'exact' ? 'exact' : 'atLeast', v: ln * TW }; } }
      else if (n === 'keepNext') P.keepNext = on(c); else if (n === 'keepLines') P.keepLines = on(c);
      else if (n === 'pageBreakBefore') P.pbb = on(c);
      else if (n === 'contextualSpacing') P.ctx = on(c);
      else if (n === 'widowControl') P.widow = on(c);
      else if (n === 'tabs') P.tabs = (P.tabs || []).concat(tabsOf(c));
      else if (n === 'shd') { const f = hexc(attr(c, 'fill')); P.shd = f; }
      else if (n === 'pBdr') { P.bdr = P.bdr || {}; for (const b of kids(c)) { const v = attr(b, 'val'); P.bdr[b.localName] = (!v || v === 'nil' || v === 'none') ? null : { sz: num(b, 'sz', 4) / 8, color: hexc(attr(b, 'color')) || '#000000', space: num(b, 'space', 0) }; } }
      else if (n === 'numPr') { const ni = kid(c, 'numId'), il = kid(c, 'ilvl'); if (ni) P.numId = num(ni, 'val', 0); if (il) P.ilvl = num(il, 'val', 0); }
      else if (n === 'outlineLvl') P.outline = num(c, 'val', 9);
    }
    return P;
  }
  if (sRoot) {
    const dd = kid(sRoot, 'docDefaults');
    dR = applyR({}, at(dd, 'rPrDefault', 'rPr')); dP = applyP({}, at(dd, 'pPrDefault', 'pPr'));
    for (const s of kids(sRoot, 'style')) styles[attr(s, 'styleId')] = { id: attr(s, 'styleId'), type: attr(s, 'type'), based: attr(kid(s, 'basedOn'), 'val'), pPr: kid(s, 'pPr'), rPr: kid(s, 'rPr'), el: s, def: attr(s, 'default') === '1', next: attr(kid(s, 'next'), 'val') };
  }
  if (!dR.size) dR.size = 10; if (!dR.fn) dR.fn = th.minor || 'Times New Roman';
  const defPara = Object.values(styles).find(s => s.type === 'paragraph' && s.def), defTbl = Object.values(styles).find(s => s.type === 'table' && s.def);
  const cacheS = {};
  function styleProps(id, type) {          /* {P, R} setelah rantai basedOn */
    const key = (type || 'p') + ':' + id; if (cacheS[key]) return cacheS[key];
    const chain = []; let cur = styles[id], guard = 0; while (cur && guard++ < 20) { chain.unshift(cur); cur = cur.based ? styles[cur.based] : null; }
    const P = {}, R = {}; for (const s of chain) { applyP(P, s.pPr); applyR(R, s.rPr); }
    return cacheS[key] = { P, R, chain };
  }
  /* ---------- penomoran ---------- */
  const abs = {}, nums = {};
  if (numT) {
    const nx = D.xml(numT);
    for (const a of kids(nx, 'abstractNum')) { const lv = {}; for (const l of kids(a, 'lvl')) { const il = num(l, 'ilvl', 0); lv[il] = { start: num(kid(l, 'start'), 'val', 1), fmt: attr(kid(l, 'numFmt'), 'val') || 'decimal', text: attr(kid(l, 'lvlText'), 'val') || '', jc: attr(kid(l, 'lvlJc'), 'val'), P: applyP({}, kid(l, 'pPr')), R: applyR({}, kid(l, 'rPr')), suff: attr(kid(l, 'suff'), 'val') || 'tab', style: attr(kid(l, 'pStyle'), 'val') }; } abs[attr(a, 'abstractNumId')] = lv; }
    for (const n of kids(nx, 'num')) { const ov = {}; for (const o of kids(n, 'lvlOverride')) { const so = kid(o, 'startOverride'); ov[num(o, 'ilvl', 0)] = so ? num(so, 'val', 1) : null; } nums[attr(n, 'numId')] = { abs: attr(kid(n, 'abstractNumId'), 'val'), ov }; }
  }
  const media = {}; const getImg = async (path) => { if (media[path] !== undefined) return media[path]; const u = await z.read(path); return media[path] = u ? await D.normImage(u) : null; };

  /* ---------- bagian lain: header/footer ---------- */
  const partCache = {};
  const loadPart = async (path) => partCache[path] || (partCache[path] = { root: D.xml(await z.text(path)), rels: await D.relsOf(z, path) });
  const fnotes = {};
  { const ft = await z.text('word/footnotes.xml'); if (ft) for (const f of kids(D.xml(ft), 'footnote')) { const id = attr(f, 'id'); if (+id > 0) fnotes[id] = desc(f, 'p').map(p => desc(p, 't').map(t => t.textContent).join('')).join(' ').trim(); } }
  const usedNotes = [];

  /* ---------- hasil ---------- */
  const doc = { pages: [], kind: 'docx' };
  let totalPages = 1, curPageNo = 1;
  const counters = {};

  /* =========================================================
     Tata letak
     ========================================================= */
  async function layoutAll(totalGuess) {
    doc.pages = []; usedNotes.length = 0; for (const k of Object.keys(counters)) delete counters[k];
    const sects = [];                       /* daftar section: {props, blocks[]} */
    let curBlocks = [];
    const bodyKids = kids(body);
    for (const el of bodyKids) {
      if (el.localName === 'sectPr') { sects.push({ sp: el, blocks: curBlocks }); curBlocks = []; continue; }
      curBlocks.push(el);
      if (el.localName === 'p') { const sp = at(el, 'pPr', 'sectPr'); if (sp) { sects.push({ sp, blocks: curBlocks }); curBlocks = []; } }
    }
    if (curBlocks.length) sects.push({ sp: null, blocks: curBlocks });
    let L = null, prev = null;
    const newPage = (S, fresh) => {
      const pg = { w: S.pw, h: S.ph, bg: null, els: [], floats: [] }; doc.pages.push(pg);
      L.page = pg; L.pageNo = doc.pages.length; curPageNo = L.pageNo;
      L.top = S.mt; L.bottom = S.ph - S.mb; L.hdrEls = [];
      return pg;
    };
    for (let si = 0; si < sects.length; si++) {
      const sc = sects[si]; if (onProg) await onProg(si / sects.length * .8);
      const sp = sc.sp, pgSz = sp && kid(sp, 'pgSz'), pgMar = sp && kid(sp, 'pgMar');
      let pw = pgSz ? num(pgSz, 'w', 11906) * TW : (prev ? prev.pw : 595.3), ph = pgSz ? num(pgSz, 'h', 16838) * TW : (prev ? prev.ph : 841.9);
      const S = { pw, ph, ml: pgMar ? num(pgMar, 'left', 1440) * TW : (prev ? prev.ml : 72), mr: pgMar ? num(pgMar, 'right', 1440) * TW : (prev ? prev.mr : 72), mt: pgMar ? Math.abs(num(pgMar, 'top', 1440)) * TW : (prev ? prev.mt : 72), mb: pgMar ? Math.abs(num(pgMar, 'bottom', 1440)) * TW : (prev ? prev.mb : 72), hd: pgMar ? num(pgMar, 'header', 720) * TW : (prev ? prev.hd : 36), fd: pgMar ? num(pgMar, 'footer', 720) * TW : (prev ? prev.fd : 36), titlePg: !!(sp && kid(sp, 'titlePg')), refs: {}, type: sp && attr(kid(sp, 'type'), 'val') };
      S.refs = Object.assign({}, prev ? prev.refs : {}); if (sp) for (const r of kids(sp)) if (/^(header|footer)Reference$/.test(r.localName)) { const rid = D.attr(r, 'id'); S.refs[r.localName[0] + ':' + attr(r, 'type')] = rels[rid] && rels[rid].target; }
      const cols = sp && kid(sp, 'cols'); S.cols = cols ? num(cols, 'num', 1) : 1; S.colSp = cols ? num(cols, 'space', 720) * TW : 36;
      prev = S;
      const newSheet = !(si > 0 && S.type === 'continuous');
      if (si === 0) { L = { S, page: null, y: 0, pageNo: 0 }; newPage(S); }
      else if (newSheet) { L.S = S; newPage(S); }
      else L.S = S;
      L.S = S;
      await startPage(L, S);
      await layoutBlocks(sc.blocks, { x: S.ml, w: S.pw - S.ml - S.mr, L, paginate: true, rels, S, els: null, tblR: null });
    }
    /* catatan kaki: di akhir dokumen */
    if (usedNotes.length) {
      const S = L.S; const ctx = { x: S.ml, w: S.pw - S.ml - S.mr, L, paginate: true, rels, S, els: null };
      if (L.y > L.bottom - 40) { newPage(S); await startPage(L, S); }
      L.page.els.push({ k: 'l', x1: S.ml, y1: L.y + 6, x2: S.ml + 120, y2: L.y + 6, color: '#000000', sw: .5 }); L.y += 12;
      for (const n of usedNotes) { await layoutText(ctx, (n.i) + ' ' + n.t, { fn: dR.fn, size: 9 }); }
    }
    return doc.pages.length;
  }

  async function startPage(L, S) {
    /* header & footer halaman ini */
    const isFirst = L.page.els.length === 0 && (L.pageNo === 1 || (S.titlePg && L.firstOfSect));
    const pick = (k) => { const first = S.titlePg && L.sectFirst !== false && L.sectFirstPage === L.pageNo; const t = first ? 'first' : (evenOdd && L.pageNo % 2 === 0) ? 'even' : 'default'; return S.refs[k + ':' + t] || (first ? null : S.refs[k + ':default']); };
    if (L.sectFirstPage == null || L.lastSect !== S) { L.sectFirstPage = L.pageNo; L.lastSect = S; }
    const hp = pick('h'), fp = pick('f');
    L.top = S.mt; L.bottom = S.ph - S.mb;
    L.page.els0 = 0;
    const lay = async (path, anchorTop) => {
      if (!path) return 0;
      const part = await loadPart(path); const els = [];
      const ctx = { x: S.ml, w: S.pw - S.ml - S.mr, L: Object.assign({}, L, { page: { els, floats: [] }, y: 0, top: 0, bottom: 1e6 }), paginate: false, rels: part.rels, S, els, hdr: true };
      const h = await layoutBlocksFlat(kids(part.root), ctx);
      return { els, h };
    };
    const H = await lay(hp), F = await lay(fp);
    if (H) { const dy = S.hd; for (const e of H.els) shift(e, 0, dy); L.page.els.push(...H.els); L.top = Math.max(S.mt, dy + H.h); }
    if (F) { const dy = S.ph - S.fd - F.h; for (const e of F.els) shift(e, 0, dy); L.page.els.push(...F.els); L.bottom = Math.min(S.ph - S.mb, dy); }
    L.y = L.top;
  }
  function shift(e, dx, dy) {
    if (e.k === 'l') { e.x1 += dx; e.x2 += dx; e.y1 += dy; e.y2 += dy; } else { e.x += dx; e.y += dy; if (e.poly) e.poly = e.poly.map(p => [p[0] + dx, p[1] + dy]); if (e.clip) e.clip = [e.clip[0] + dx, e.clip[1] + dy, e.clip[2], e.clip[3]]; }
  }

  /* blok tanpa paginasi (header/footer/sel): hasil elemen relatif, tinggi */
  async function layoutBlocksFlat(blocks, ctx) {
    const sub = { x: ctx.x, w: ctx.w, L: { pageNo: ctx.L.pageNo, page: { els: ctx.els, floats: [] }, y: 0, top: 0, bottom: 1e7, S: ctx.S }, paginate: false, rels: ctx.rels, S: ctx.S, els: ctx.els, tblR: ctx.tblR, hdr: ctx.hdr };
    sub.L.y = 0;
    await layoutBlocks(blocks, sub);
    return sub.L.y;
  }

  async function layoutBlocks(blocks, ctx) {
    const L = ctx.L;
    for (let bi = 0; bi < blocks.length; bi++) {
      const el = blocks[bi], n = el.localName;
      if (n === 'p') await layoutPara(el, ctx, blocks[bi + 1]);
      else if (n === 'tbl') await layoutTable(el, ctx);
      else if (n === 'sdt') { const c = kid(el, 'sdtContent'); if (c) await layoutBlocks(kids(c), ctx); }
      else if (n === 'customXml' || n === 'ins' || n === 'smartTag') await layoutBlocks(kids(el), ctx);
    }
  }
  const out = (ctx, e) => { (ctx.els || ctx.L.page.els).push(e); };

  async function newPageFor(ctx) {
    const L = ctx.L, S = L.S; const pg = { w: S.pw, h: S.ph, bg: null, els: [], floats: [] }; doc.pages.push(pg);
    L.page = pg; L.pageNo = doc.pages.length; curPageNo = L.pageNo; L.autoBreak = true;
    await startPage(L, S);
  }

  /* ---------- gambar ---------- */
  async function readDrawing(dr, ctx) {
    const inl = kid(dr, 'inline'), anc = kid(dr, 'anchor'), host = inl || anc; if (!host) return null;
    const ex = kid(host, 'extent'); const w = num(ex, 'cx', 0) / EMU, h = num(ex, 'cy', 0) / EMU;
    const bl = desc(host, 'blip')[0]; if (!bl) { if (desc(host, 'txbxContent').length) warns.add('textbox'); else if (desc(host, 'chart').length) warns.add('chart'); else warns.add('shape'); return { skip: true }; }
    const rid = D.attr(bl, 'embed'), tg = rid && ctx.rels[rid]; if (!tg) return { skip: true };
    const im = await getImg(tg.target); if (!im) return { skip: true };
    const o = { k: 'img', w, h, data: im.data, type: im.type };
    const sr = desc(host, 'srcRect')[0]; if (sr) { const l = num(sr, 'l', 0) / 1e5, t = num(sr, 't', 0) / 1e5, r = num(sr, 'r', 0) / 1e5, b = num(sr, 'b', 0) / 1e5; if (l || t || r || b) o.crop = { l, t, r, b }; }
    const xf = desc(host, 'xfrm')[0]; if (xf && attr(xf, 'rot')) o.rot = num(xf, 'rot', 0) / 60000;
    if (anc) {
      const ph = kid(anc, 'positionH'), pv = kid(anc, 'positionV'), wrap = kids(anc).find(k => /^wrap/.test(k.localName));
      o.anchor = { behind: attr(anc, 'behindDoc') === '1', wrap: wrap ? wrap.localName : 'wrapNone', hFrom: attr(ph, 'relativeFrom') || 'column', vFrom: attr(pv, 'relativeFrom') || 'paragraph', hOff: kid(ph, 'posOffset') ? parseFloat(kid(ph, 'posOffset').textContent) / EMU : null, vOff: kid(pv, 'posOffset') ? parseFloat(kid(pv, 'posOffset').textContent) / EMU : null, hAlign: kid(ph, 'align') && kid(ph, 'align').textContent, vAlign: kid(pv, 'align') && kid(pv, 'align').textContent, dist: [num(anc, 'distT', 0) / EMU, num(anc, 'distR', 0) / EMU, num(anc, 'distB', 0) / EMU, num(anc, 'distL', 0) / EMU] };
    }
    return o;
  }
  const cropOf = (o, x, y) => { const c = o.crop; if (!c) return {}; const fw = o.w / Math.max(.01, 1 - c.l - c.r), fh = o.h / Math.max(.01, 1 - c.t - c.b); return { clip: [x, y, o.w, o.h], dx: -c.l * fw, dy: -c.t * fh, fw, fh }; };

  /* ---------- paragraf ---------- */
  function paraProps(p, ctx) {
    const pPr = kid(p, 'pPr'); const sid = attr(kid(pPr, 'pStyle'), 'val') || (defPara && defPara.id);
    const sp = sid ? styleProps(sid, 'p') : { P: {}, R: {} };
    const P = Object.assign({}, dP, sp.P); const R = Object.assign({}, dR);
    if (ctx.tblR) Object.assign(R, ctx.tblR.R);
    if (ctx.tblR && ctx.tblR.P) for (const k of Object.keys(ctx.tblR.P)) if (!(k in sp.P)) P[k] = ctx.tblR.P[k];
    Object.assign(R, sp.R);
    /* tabs dari gaya digabung dengan direct */
    const sTabs = sp.P.tabs; applyP(P, pPr); if (pPr && kid(pPr, 'tabs') && sTabs) P.tabs = sTabs.concat(tabsOf(kid(pPr, 'tabs'))); else if (sTabs && !P.tabs) P.tabs = sTabs;
    const mR = pPr && kid(pPr, 'rPr'); const endR = applyR(Object.assign({}, R), mR);
    return { P, R, endR, sid, pPr };
  }
  const stOf = R => ({ fn: R.fn, size: R.size || 10, b: !!R.b, i: !!R.i, u: !!R.u, st: !!R.st, color: R.color || '#000000', hl: R.hl, sup: !!R.sup, sub: !!R.sub, caps: !!R.caps || !!R.small, cs: R.cs });

  async function paraRuns(p, base, ctx, anchors) {
    const runs = []; const fstack = [];
    const sym = (c) => { const code = parseInt(attr(c, 'char') || '0', 16); const f = attr(c, 'font') || ''; return BUL[String.fromCharCode(code)] || (/symbol|wingdings/i.test(f) ? '\u2022' : String.fromCharCode(code & 0xFFFF)); };
    const rStyleOf = (rPr) => { const id = attr(kid(rPr, 'rStyle'), 'val'); return id ? styleProps(id, 'c').R : null; };
    async function walk(parent, inLink) {
      for (const c of kids(parent)) {
        const n = c.localName;
        if (n === 'r') {
          const rPr = kid(c, 'rPr'); let R = Object.assign({}, base); const rs = rStyleOf(rPr); if (rs) Object.assign(R, rs); applyR(R, rPr);
          if (R.hidden) continue;
          if (inLink && !rs && !(rPr && kid(rPr, 'color'))) { /* hyperlink tanpa gaya: biarkan */ }
          const st = stOf(R);
          for (const t of kids(c)) {
            const tn = t.localName;
            if (tn === 't') { if (fstack.length && fstack[fstack.length - 1].skip) continue; runs.push({ s: t.textContent, st }); }
            else if (tn === 'tab') runs.push({ tab: 1, st });
            else if (tn === 'br' || tn === 'cr') { const ty = attr(t, 'type'); if (ty === 'page') runs.push({ pbr: 1, st }); else if (ty === 'column') runs.push({ pbr: 1, st }); else runs.push({ br: 1, st }); }
            else if (tn === 'noBreakHyphen') runs.push({ s: '\u2011', st });
            else if (tn === 'sym') runs.push({ s: sym(t), st });
            else if (tn === 'instrText') { const f = fstack[fstack.length - 1]; if (f) f.instr += t.textContent; }
            else if (tn === 'fldChar') {
              const ty = attr(t, 'fldCharType');
              if (ty === 'begin') fstack.push({ instr: '', skip: false, st });
              else if (ty === 'separate') { const f = fstack[fstack.length - 1]; if (f) { const ins = f.instr.trim(); if (/^PAGE\b/i.test(ins)) { runs.push({ s: String(ctx.L.pageNo || 1), st: f.st }); f.skip = true; } else if (/^NUMPAGES\b/i.test(ins)) { runs.push({ s: String(totalGuess), st: f.st }); f.skip = true; } } }
              else if (ty === 'end') fstack.pop();
            }
            else if (tn === 'footnoteReference') { const id = attr(t, 'id'); if (fnotes[id] != null) { const i = usedNotes.length + 1; usedNotes.push({ i, t: fnotes[id] }); runs.push({ s: String(i), st: Object.assign({}, st, { sup: true }) }); } }
            else if (tn === 'drawing') { const o = await readDrawing(t, ctx); if (o && !o.skip) { if (o.anchor && o.anchor.wrap !== 'wrapTopAndBottom') anchors.push(o); else runs.push({ img: { w: o.w, h: o.h, data: o.data, type: o.type, rot: o.rot, crop: o.crop }, st }); } }
            else if (tn === 'pict') { const im = desc(t, 'imagedata')[0]; if (im) { const rid = D.attr(im, 'id'), tg = rid && ctx.rels[rid]; if (tg) { const img = await getImg(tg.target); const sh = desc(t, 'shape')[0]; const style = sh ? attr(sh, 'style') || '' : ''; const mw = /width:([\d.]+)(pt|in|px)/.exec(style), mh = /height:([\d.]+)(pt|in|px)/.exec(style); const u = x => x[2] === 'pt' ? +x[1] : x[2] === 'in' ? +x[1] * 72 : +x[1] * .75; if (img && mw && mh) runs.push({ img: { w: u(mw), h: u(mh), data: img.data, type: img.type }, st }); } } else warns.add('shape'); }
            else if (tn === 'AlternateContent') { const ch = kid(t, 'Choice'); if (ch) { const fake = { localName: 'r', children: [] }; } }
          }
        }
        else if (n === 'hyperlink') await walk(c, true);
        else if (n === 'fldSimple') { const ins = (attr(c, 'instr') || '').trim(); if (/^PAGE\b/i.test(ins)) runs.push({ s: String(ctx.L.pageNo || 1), st: stOf(base) }); else if (/^NUMPAGES\b/i.test(ins)) runs.push({ s: String(totalGuess), st: stOf(base) }); else await walk(c, inLink); }
        else if (n === 'ins' || n === 'smartTag' || n === 'sdtContent' || n === 'customXml' || n === 'bdo' || n === 'dir') await walk(c, inLink);
        else if (n === 'sdt') { const sc = kid(c, 'sdtContent'); if (sc) await walk(sc, inLink); }
        else if (n === 'AlternateContent') { const ch = kid(c, 'Choice') || kid(c, 'Fallback'); if (ch) await walk(ch, inLink); }
        else if (n === 'oMath' || n === 'oMathPara') { runs.push({ s: desc(c, 't').map(x => x.textContent).join(''), st: stOf(base) }); }
      }
    }
    await walk(p, false);
    return runs;
  }

  function numberFor(P, R, ctx) {
    if (!P.numId) return null; const nm = nums[P.numId]; if (!nm) return null; const lv = abs[nm.abs]; if (!lv) return null;
    const il = Math.min(P.ilvl || 0, 8), L0 = lv[il]; if (!L0) return null;
    const key = nm.abs, cs = counters[key] || (counters[key] = {});
    for (let i = il + 1; i < 9; i++) delete cs[i];
    if (cs[il] == null) { const ov = nm.ov[il]; cs[il] = (ov != null ? ov : L0.start); } else cs[il]++;
    for (let i = 0; i < il; i++) if (cs[i] == null) cs[i] = (lv[i] ? lv[i].start : 1);
    let t = L0.text;
    if (L0.fmt === 'bullet' || !/%\d/.test(t)) { const s = BUL[t] || t; return { text: (L0.fmt === 'bullet' && /^[\uF000-\uF0FF]$/.test(s)) ? '\u2022' : s, lv: L0 }; }
    t = t.replace(/%(\d)/g, (m, d) => { const k = +d - 1, l2 = lv[k]; return l2 ? fmtNum(l2.fmt, cs[k] != null ? cs[k] : l2.start) : ''; });
    return { text: t, lv: L0 };
  }

  async function layoutText(ctx, text, st0) {
    const p = D.xml('<w:p xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:r><w:t xml:space="preserve">' + D.esc(text) + '</w:t></w:r></w:p>');
    const pr = paraProps(p, ctx); Object.assign(pr.R, st0); await layoutPara(p, ctx, null, pr);
  }

  async function layoutPara(p, ctx, nextEl, pre) {
    const L = ctx.L, S = L.S; const pr = pre || paraProps(p, ctx); const { P, R, endR } = pr;
    const anchors = []; const runs = await paraRuns(p, R, ctx, anchors);
    /* nomor / butir */
    let num0 = pre ? null : numberFor(P, R, ctx);
    let indL = P.indL || 0, first = P.first || 0, indR = P.indR || 0;
    if (num0) { const lp = num0.lv.P; if (P.indL == null || !(pr.pPr && kid(pr.pPr, 'ind'))) { if (lp.indL != null) indL = lp.indL; if (lp.first != null) first = lp.first; } else { if (lp.first != null && !(kid(pr.pPr, 'ind') && (attr(kid(pr.pPr, 'ind'), 'hanging') != null || attr(kid(pr.pPr, 'ind'), 'firstLine') != null))) first = lp.first; } }
    const tabs = (P.tabs || []).slice();
    const stEnd = stOf(endR);
    let atoms = D.atomize(runs);
    if (num0) {
      const nR = Object.assign({}, endR); applyR(nR, null); Object.assign(nR, num0.lv.R); if (num0.lv.R.fn && /symbol|wingdings/i.test(num0.lv.R.fn)) nR.fn = R.fn;
      const nst = stOf(Object.assign({}, endR, num0.lv.R, { fn: (num0.lv.R.fn && !/symbol|wingdings/i.test(num0.lv.R.fn)) ? num0.lv.R.fn : endR.fn }));
      if (!num0.lv.R.color) nst.color = (runs[0] && runs[0].st && runs[0].st.color) || nst.color;
      const na = D.atomize([{ s: num0.text, st: nst }]);
      if (num0.lv.suff === 'tab') { na.push({ k: 'tab', st: nst, w: 0 }); if (first < 0) tabs.push({ pos: indL, val: 'left' }); else tabs.push({ pos: indL + first, val: 'left' }); }
      else if (num0.lv.suff === 'space') na.push(...D.atomize([{ s: ' ', st: nst }]));
      atoms = na.concat(atoms);
    }
    const x1 = Math.max(0, indL + first), x2 = Math.max(0, indL), xr = ctx.w - indR;
    /* kotak baris dinamis akibat gambar mengambang di halaman */
    const floats = ctx.paginate ? (L.page.floats || []) : [];
    const lhEst = D.lineH(stEnd.fn, stEnd.b, stEnd.i, stEnd.size) * ((P.line && P.line.mode === 'auto') ? P.line.v : 1) || 12;
    const topY = L.y;
    const boxFn = floats.length ? (n => { const y0 = topY + n * lhEst, y1 = y0 + lhEst; let xl = 0, xrr = xr; for (const f of floats) { if (y1 > f.y && y0 < f.y + f.h) { const fx0 = f.x - ctx.x, fx1 = f.x + f.w - ctx.x; if (fx0 < ctx.w / 2 && fx1 < ctx.w * .75) xl = Math.max(xl, fx1 + f.gap); else xrr = Math.min(xrr, fx0 - f.gap); } } return { xl, xr: Math.max(xl + 20, xrr) }; }) : null;
    const lines = D.breakLines(atoms, { x1, x2, xr, tabs, defTab, box: boxFn });
    const metrics = lines.map(l => D.lineMetrics(l, stEnd, P.line || { mode: 'auto', v: 1 }));
    const total = metrics.reduce((a, m) => a + m.h, 0);
    let before = P.before || 0; const after = P.after || 0;
    /* ruang sebelum: di awal halaman karena pemisahan otomatis dibuang */
    const atTop = () => Math.abs(L.y - L.top) < .01;
    if (ctx.paginate) {
      if (P.pbb && !atTop()) { await newPageFor(ctx); L.autoBreak = false; }
      if (L.ctxPrev && P.ctx && L.ctxPrev === pr.sid) before = 0;
      /* keep-with-next */
      if (P.keepNext && nextEl && L.y + before + total + 30 > L.bottom && !atTop()) { await newPageFor(ctx); }
    }
    if (ctx.paginate && L.autoBreak && atTop()) { before = 0; }
    L.autoBreak = false;
    L.y += before;
    /* anchor absolut */
    for (const a of anchors) placeAnchor(a, ctx, L.y);
    /* tinggi nol untuk paragraf kosong tanpa isi */
    const baseX = ctx.x;
    let li = 0;
    const emitPara = (from, to, y0) => {
      let y = y0;
      /* latar & garis paragraf */
      const pH = metrics.slice(from, to).reduce((a, m) => a + m.h, 0);
      if (P.shd) out(ctx, { k: 'r', x: baseX + Math.max(0, indL), y: y0, w: ctx.w - Math.max(0, indL) - indR, h: pH, fill: P.shd });
      if (P.bdr) { const bx0 = baseX + Math.max(0, indL + Math.min(0, first)), bx1 = baseX + ctx.w - indR; const bl = (b, x1, y1, x2, y2) => { if (b) out(ctx, { k: 'l', x1, y1, x2, y2, color: b.color, sw: b.sz }); }; if (from === 0) bl(P.bdr.top, bx0, y0 - (P.bdr.top ? P.bdr.top.space : 0), bx1, y0 - (P.bdr.top ? P.bdr.top.space : 0)); if (to === lines.length) bl(P.bdr.bottom, bx0, y0 + pH + (P.bdr.bottom ? P.bdr.bottom.space : 0), bx1, y0 + pH + (P.bdr.bottom ? P.bdr.bottom.space : 0)); bl(P.bdr.left, bx0 - (P.bdr.left ? P.bdr.left.space : 0), y0, bx0 - (P.bdr.left ? P.bdr.left.space : 0), y0 + pH); bl(P.bdr.right, bx1 + (P.bdr.right ? P.bdr.right.space : 0), y0, bx1 + (P.bdr.right ? P.bdr.right.space : 0), y0 + pH); }
      for (let i = from; i < to; i++) {
        const l = lines[i], m = metrics[i], tmp = [];
        const jc = P.jc === 'center' ? 'center' : (P.jc === 'right' || P.jc === 'end') ? 'right' : (P.jc === 'both' || P.jc === 'distribute') ? 'both' : 'left';
        D.emitLine(tmp, l, { x0: baseX, xs: l.xs, xr: l.xr != null ? l.xr : xr, baseY: y + m.base, jc });
        for (const e of tmp) { if (e.k === 'i') { const src = l.items.find(it => it.a.k === 'img' && it.a.data === e.data); const cr = src && src.a.crop; if (cr) { const fw = e.w / Math.max(.01, 1 - cr.l - cr.r), fh = e.h / Math.max(.01, 1 - cr.t - cr.b); e.clip = [e.x, e.y, e.w, e.h]; e.x -= cr.l * fw; e.y -= cr.t * fh; e.w = fw; e.h = fh; } } out(ctx, e); }
        y += m.h;
      }
      return y;
    };
    if (!ctx.paginate) { L.y = emitPara(0, lines.length, L.y) + after; L.ctxPrev = pr.sid; return; }
    /* paginasi dengan kontrol janda/yatim */
    let from = 0;
    while (from < lines.length) {
      let avail = L.bottom - L.y, h = 0, k = from;
      while (k < lines.length && h + metrics[k].h <= avail + .5) { h += metrics[k].h; k++; }
      const remain = lines.length - from;
      if (k < lines.length) {                      /* perlu pecah */
        if (P.keepLines && from === 0 && !atTop()) { k = from; }
        else if (remain >= 4) { if (k - from < 2) k = from; else if (lines.length - k < 2) k = lines.length - 2; }
        else if (remain > 1 && remain <= 3) k = from;
        /* jika tidak ada yang muat di halaman kosong, paksa satu baris */
        if (k === from && atTop()) k = Math.min(lines.length, from + 1);
      }
      if (k === from) { await newPageFor(ctx); continue; }
      L.y = emitPara(from, k, L.y);
      from = k;
      if (lines[k - 1].end === 'pbr' && k <= lines.length) { if (from < lines.length || true) { await newPageFor(ctx); L.autoBreak = false; } }
      else if (from < lines.length) { await newPageFor(ctx); }
    }
    L.y += after; L.ctxPrev = pr.sid;
    if (atoms.length === 0 && false) L.y += 0;
  }

  function placeAnchor(o, ctx, paraY) {
    const L = ctx.L, S = L.S, a = o.anchor; const pg = L.page;
    let x, y; const colX = ctx.x, colW = ctx.w;
    const rx = a.hFrom === 'page' ? 0 : a.hFrom === 'margin' || a.hFrom === 'leftMargin' || a.hFrom === 'insideMargin' ? S.ml : colX, rw = a.hFrom === 'page' ? S.pw : a.hFrom === 'margin' ? S.pw - S.ml - S.mr : colW;
    if (a.hAlign) x = rx + (a.hAlign === 'center' ? (rw - o.w) / 2 : a.hAlign === 'right' ? rw - o.w : 0); else x = rx + (a.hOff || 0);
    const ry = a.vFrom === 'page' ? 0 : a.vFrom === 'margin' || a.vFrom === 'topMargin' ? S.mt : paraY, rh = a.vFrom === 'page' ? S.ph : S.ph - S.mt - S.mb;
    if (a.vAlign) y = ry + (a.vAlign === 'center' ? (rh - o.h) / 2 : a.vAlign === 'bottom' ? rh - o.h : 0); else y = ry + (a.vOff || 0);
    const e = { k: 'i', x, y, w: o.w, h: o.h, data: o.data, type: o.type, rot: o.rot };
    if (o.crop) { const c = o.crop, fw = o.w / Math.max(.01, 1 - c.l - c.r), fh = o.h / Math.max(.01, 1 - c.t - c.b); e.clip = [x, y, o.w, o.h]; e.x = x - c.l * fw; e.y = y - c.t * fh; e.w = fw; e.h = fh; }
    const dst = ctx.els || pg.els;
    if (a.behind) dst.unshift(e); else dst.push(e);
    if (/wrapSquare|wrapTight|wrapThrough/.test(a.wrap) && ctx.paginate && pg.floats) pg.floats.push({ x: x - a.dist[3], y: y - a.dist[0], w: o.w + a.dist[1] + a.dist[3], h: o.h + a.dist[0] + a.dist[2], gap: 6 });
  }

  /* ---------- tabel ---------- */
  const BDRN = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'];
  const readBorders = (el, into) => { if (!el) return into; for (const b of kids(el)) { const n = b.localName; const nn = n === 'start' ? 'left' : n === 'end' ? 'right' : n; const v = attr(b, 'val'); if (v == null) continue; into[nn] = (v === 'nil' || v === 'none') ? null : { sz: Math.max(.25, num(b, 'sz', 4) / 8), color: hexc(attr(b, 'color')) || '#000000', dbl: v === 'double' }; } return into; };
  function tableStyle(tblEl) {
    const tp = kid(tblEl, 'tblPr'), sid = attr(kid(tp, 'tblStyle'), 'val') || (defTbl && defTbl.id);
    const res = { borders: {}, cond: {}, R: {}, P: {}, mar: null, shd: null };
    if (sid && styles[sid]) {
      const chain = []; let cur = styles[sid], g = 0; while (cur && g++ < 10) { chain.unshift(cur); cur = cur.based ? styles[cur.based] : null; }
      for (const s of chain) {
        applyR(res.R, s.rPr); applyP(res.P, s.pPr);
        const tpr = kid(s.el, 'tblPr'); if (tpr) { readBorders(kid(tpr, 'tblBorders'), res.borders); const cm = kid(tpr, 'tblCellMar'); if (cm) res.mar = readMar(cm, res.mar); }
        const tc = kid(s.el, 'tcPr'); if (tc) { const sh = kid(tc, 'shd'); if (sh) res.shd = hexc(attr(sh, 'fill')); }
        for (const c of kids(s.el, 'tblStylePr')) { const ty = attr(c, 'type'); const o = res.cond[ty] || (res.cond[ty] = { R: {}, P: {}, borders: {}, shd: undefined }); applyR(o.R, kid(c, 'rPr')); applyP(o.P, kid(c, 'pPr')); const tcp = kid(c, 'tcPr'); if (tcp) { readBorders(kid(tcp, 'tcBorders'), o.borders); const sh = kid(tcp, 'shd'); if (sh) o.shd = hexc(attr(sh, 'fill')); } const tpp = kid(c, 'tblPr'); if (tpp) readBorders(kid(tpp, 'tblBorders'), o.borders); }
      }
    }
    return res;
  }
  const readMar = (el, base) => { const m = Object.assign({ top: 0, left: 5.4, bottom: 0, right: 5.4 }, base || {}); for (const c of kids(el)) { const n = c.localName === 'start' ? 'left' : c.localName === 'end' ? 'right' : c.localName; if (n in m) m[n] = num(c, 'w', 0) * TW; } return m; };

  async function layoutTable(tbl, ctx) {
    const L = ctx.L; const tp = kid(tbl, 'tblPr'); const ts = tableStyle(tbl);
    const look = kid(tp, 'tblLook'); const lk = {}; if (look) { const v = parseInt(attr(look, 'val') || '0', 16); lk.firstRow = attr(look, 'firstRow') != null ? attr(look, 'firstRow') === '1' : !!(v & 0x20); lk.lastRow = attr(look, 'lastRow') != null ? attr(look, 'lastRow') === '1' : !!(v & 0x40); lk.firstCol = attr(look, 'firstColumn') != null ? attr(look, 'firstColumn') === '1' : !!(v & 0x80); lk.lastCol = attr(look, 'lastColumn') != null ? attr(look, 'lastColumn') === '1' : !!(v & 0x100); lk.noH = attr(look, 'noHBand') != null ? attr(look, 'noHBand') === '1' : !!(v & 0x200); lk.noV = attr(look, 'noVBand') != null ? attr(look, 'noVBand') === '1' : !!(v & 0x400); }
    const borders = Object.assign({}, ts.borders); readBorders(kid(tp, 'tblBorders'), borders);
    const mar = kid(tp, 'tblCellMar') ? readMar(kid(tp, 'tblCellMar'), ts.mar) : (ts.mar || { top: 0, left: 5.4, bottom: 0, right: 5.4 });
    const rows = kids(tbl, 'tr');
    let grid = kids(kid(tbl, 'tblGrid'), 'gridCol').map(g => num(g, 'w', 0) * TW);
    const ncols = Math.max(grid.length, ...rows.map(r => kids(r, 'tc').reduce((a, c) => a + num(at(c, 'tcPr', 'gridSpan'), 'val', 1), 0)));
    if (!grid.length || grid.some(g => !g)) { grid = []; const r0 = rows[0]; if (r0) for (const c of kids(r0, 'tc')) { const sp = num(at(c, 'tcPr', 'gridSpan'), 'val', 1), w = (num(at(c, 'tcPr', 'tcW'), 'w', 0) * TW) || (ctx.w / ncols * sp); for (let i = 0; i < sp; i++) grid.push(w / sp); } }
    while (grid.length < ncols) grid.push(ctx.w / Math.max(1, ncols));
    let tot = grid.reduce((a, b) => a + b, 0);
    const tw = kid(tp, 'tblW'); let want = null; if (tw && attr(tw, 'type') === 'dxa') want = num(tw, 'w', 0) * TW; else if (tw && attr(tw, 'type') === 'pct') want = num(tw, 'w', 0) / 5000 * ctx.w / 1;
    if (tot > ctx.w + 1 && !(want && want > ctx.w + 1 && false)) { const k = ctx.w / tot; if (tot > ctx.w * 1.02) grid = grid.map(g => g * k); tot = grid.reduce((a, b) => a + b, 0); }
    else if (want && want > 0 && Math.abs(want - tot) > 2 && want <= ctx.w + 1 && attr(kid(tp, 'tblLayout'), 'type') !== 'fixed' && !kids(kid(tbl, 'tblGrid'), 'gridCol').length) { const k = want / tot; grid = grid.map(g => g * k); tot = want; }
    const ind = tp && kid(tp, 'tblInd') ? num(kid(tp, 'tblInd'), 'w', 0) * TW : 0;
    const jc = attr(kid(tp, 'jc'), 'val');
    let tx = ctx.x + ind - (compat < 15 ? mar.left : 0);
    if (jc === 'center') tx = ctx.x + (ctx.w - tot) / 2; else if (jc === 'right' || jc === 'end') tx = ctx.x + ctx.w - tot;
    const colX = [0]; for (const g of grid) colX.push(colX[colX.length - 1] + g);
    /* matriks sel */
    const R = rows.length; const cellAt = Array.from({ length: R }, () => []); const cells = [];
    for (let r = 0; r < R; r++) { let c = 0; for (const tc of kids(rows[r], 'tc')) { const pr = kid(tc, 'tcPr'); const span = num(kid(pr, 'gridSpan'), 'val', 1); const vm = kid(pr, 'vMerge'); const cell = { tc, r, c, span, vm: vm ? (attr(vm, 'val') === 'restart' ? 'restart' : 'cont') : null, rs: 1, pr }; cells.push(cell); for (let k = 0; k < span; k++) cellAt[r][c + k] = cell; c += span; } }
    for (const cell of cells) if (cell.vm === 'restart') { let r = cell.r + 1; while (r < R && cellAt[r][cell.c] && cellAt[r][cell.c].vm === 'cont') { cellAt[r][cell.c].owner = cell; cell.rs++; r++; } }
    /* gaya kondisional */
    const condFor = (cell) => {
      const list = []; const nR = R, nC = ncols;
      list.push('wholeTable');
      const hb = !lk.noH, vb = !lk.noV;
      if (hb) { const first = lk.firstRow ? 1 : 0; const idx = cell.r - first; if (idx >= 0) list.push(idx % 2 === 0 ? 'band1Horz' : 'band2Horz'); }
      if (vb) { const first = lk.firstCol ? 1 : 0; const idx = cell.c - first; if (idx >= 0) list.push(idx % 2 === 0 ? 'band1Vert' : 'band2Vert'); }
      if (lk.firstCol && cell.c === 0) list.push('firstCol'); if (lk.lastCol && cell.c + cell.span === nC) list.push('lastCol');
      if (lk.firstRow && cell.r === 0) list.push('firstRow'); if (lk.lastRow && cell.r === nR - 1) list.push('lastRow');
      if (lk.firstRow && lk.firstCol && cell.r === 0 && cell.c === 0) list.push('nwCell');
      return list.map(k => ts.cond[k]).filter(Boolean);
    };
    /* ukur isi tiap sel */
    const rowH = new Array(R).fill(0), rowMin = new Array(R).fill(0), rowExact = new Array(R).fill(false);
    for (let r = 0; r < R; r++) { const trh = at(rows[r], 'trPr', 'trHeight'); if (trh) { rowMin[r] = num(trh, 'val', 0) * TW; rowExact[r] = attr(trh, 'hRule') === 'exact'; } }
    for (const cell of cells) {
      if (cell.vm === 'cont') continue;
      const w = colX[cell.c + cell.span] - colX[cell.c]; const cm = Object.assign({}, mar); const tcm = kid(cell.pr, 'tcMar'); if (tcm) Object.assign(cm, readMar(tcm, cm));
      const conds = condFor(cell); const R2 = Object.assign({}, ts.R), P2 = Object.assign({}, ts.P); for (const c of conds) { Object.assign(R2, c.R); Object.assign(P2, c.P); }
      cell.cm = cm; cell.conds = conds;
      const els = []; const sub = { x: 0, w: w - cm.left - cm.right, L: { pageNo: L.pageNo, page: { els, floats: [] }, y: 0, top: 0, bottom: 1e7, S: L.S }, paginate: false, rels: ctx.rels, S: L.S, els, tblR: { R: R2, P: P2 }, hdr: ctx.hdr };
      await layoutBlocks(kids(cell.tc).filter(k => k.localName !== 'tcPr'), sub);
      cell.els = els; cell.h = sub.L.y + cm.top + cm.bottom; cell.w = w;
      if (cell.rs === 1) rowH[cell.r] = Math.max(rowH[cell.r], cell.h);
    }
    for (let r = 0; r < R; r++) { rowH[r] = rowExact[r] ? rowMin[r] : Math.max(rowH[r], rowMin[r]); if (!rows[r].firstElementChild) rowH[r] = rowMin[r]; }
    for (const cell of cells) if (cell.rs > 1) { let s = 0; for (let k = 0; k < cell.rs; k++) s += rowH[cell.r + k]; if (cell.h > s) rowH[cell.r + cell.rs - 1] += cell.h - s; }
    /* penempatan + paginasi per baris */
    const hdrRows = []; for (let r = 0; r < R; r++) { if (kid(at(rows[r], 'trPr'), 'tblHeader')) { if (hdrRows.length === r) hdrRows.push(r); } else break; }
    let ry = L.y; const page0 = L.page;
    const drawRows = async (from, to, y0) => {
      let y = y0;
      for (let r = from; r < to; r++) {
        for (const cell of cells) {
          if (cell.r !== r || cell.vm === 'cont') continue;
          let hh = 0; for (let k = 0; k < cell.rs; k++) hh += rowH[Math.min(R - 1, r + k)];
          const cx = tx + colX[cell.c], cwid = cell.w, tcPr = cell.pr;
          let fill = ts.shd; const conds = cell.conds; for (const c of conds) if (c.shd !== undefined) fill = c.shd;
          const shd = kid(tcPr, 'shd'); if (shd) { const f = attr(shd, 'fill'); fill = f && f !== 'auto' ? hexc(f) : (f === 'auto' ? null : fill); }
          const dst = ctx.els || L.page.els;
          if (fill) dst.push({ k: 'r', x: cx, y, w: cwid, h: hh, fill });
          const va = attr(kid(tcPr, 'vAlign'), 'val'); let oy = y + cell.cm.top; const innerH = hh - cell.cm.top - cell.cm.bottom, ch = cell.h - cell.cm.top - cell.cm.bottom; if (va === 'center') oy += (innerH - ch) / 2; else if (va === 'bottom') oy += innerH - ch;
          for (const e of cell.els) { const c2 = Object.assign({}, e); shift(c2, cx + cell.cm.left, oy); dst.push(c2); }
          /* garis */
          const cb = {}; for (const c of conds) Object.assign(cb, c.borders); readBorders(kid(tcPr, 'tcBorders'), cb);
          const last = cell.c + cell.span >= ncols, lastR = r + cell.rs >= R, firstC = cell.c === 0, firstR = r === 0;
          const pick = (side, outer, inner) => { if (side in cb) return cb[side]; const k = outer ? side : (side === 'top' || side === 'bottom' ? 'insideH' : 'insideV'); for (const c of conds) if (!(side in cb) && c.borders[k] !== undefined && !outer) return c.borders[k]; return borders[k] === undefined ? null : borders[k]; };
          const bt = pick('top', firstR), bb = pick('bottom', lastR), bl = pick('left', firstC), br = pick('right', last);
          const ln = (b, x1, y1, x2, y2) => { if (b) dst.push({ k: 'l', x1, y1, x2, y2, color: b.color, sw: b.sz }); };
          ln(bt, cx, y, cx + cwid, y); ln(bb, cx, y + hh, cx + cwid, y + hh); ln(bl, cx, y, cx, y + hh); ln(br, cx + cwid, y, cx + cwid, y + hh);
        }
        y += rowH[r];
      }
      return y;
    };
    if (!ctx.paginate) { L.y = await drawRows(0, R, L.y); return; }
    let r = 0, first = true;
    while (r < R) {
      let h = rowH[r]; let span = 1; { const c0 = cells.find(c => c.r === r && c.rs > 1); if (c0) { h = 0; span = c0.rs; for (let k = 0; k < span; k++) h += rowH[r + k]; } }
      const hdrH = (!first && hdrRows.length) ? hdrRows.reduce((a, x) => a + rowH[x], 0) : 0;
      const fits = L.y + h <= L.bottom + .5;
      if (!fits && L.y > L.top + .5 && !(first && r === 0 && false)) { await newPageFor(ctx); first = false; if (hdrRows.length && r >= hdrRows.length) { L.y = await drawRows(0, hdrRows.length, L.y); } continue; }
      L.y = await drawRows(r, r + span, L.y); r += span; first = false;
    }
  }

  /* ---------- jalankan: dua lintasan (untuk jumlah halaman total) ---------- */
  let totalGuess = 1;
  await layoutAll(1); totalGuess = doc.pages.length;
  const hasTotal = /NUMPAGES/.test((await z.text('word/document.xml')) || '') || Object.keys(partCache).length;
  if (hasTotal && totalGuess > 1) { totalGuess = doc.pages.length; await layoutAll(totalGuess); }
  if (onProg) await onProg(.95);
  for (const pg of doc.pages) delete pg.floats;
  doc.warns = warns;
  return doc;
};
})();
