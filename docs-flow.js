/* MultiCompres.Arts — mesin alir teks (dipakai DOCX, PPTX, XLSX).
   Atom: {k:'w'|'sp'|'tab'|'br'|'pbr'|'img', s, st, w, ...}; st = {fn,size,b,i,u,st,color,hl,sup,sub,caps,cs} */
(function () {
'use strict';
const D = window.__docs;
const SUPSCALE = 0.65;
const eff = st => (st.sup || st.sub) ? st.size * SUPSCALE : st.size;
D.effSize = eff;
function wordW(st, s) {
  const t = st.caps ? s.toUpperCase() : s;
  return D.textW(st.fn, st.b, st.i, t, eff(st)) + (st.cs || 0) * t.length;
}
const isAl = c => /[\p{L}\p{N}]/u.test(c);

/* runs → atoms. Run khusus: {tab:1} {br:1} {pbr:1} {img:{...}} {s,st} */
D.atomize = function (runs) {
  const at = [];
  for (const r of runs) {
    if (r.tab) { at.push({ k: 'tab', st: r.st, w: 0 }); continue; }
    if (r.br) { at.push({ k: 'br', st: r.st, w: 0 }); continue; }
    if (r.pbr) { at.push({ k: 'pbr', st: r.st, w: 0 }); continue; }
    if (r.img) { at.push(Object.assign({ k: 'img', st: r.st }, r.img)); continue; }
    const s = D.clean(r.s || ''); if (!s) continue;
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === ' ' || c === '\t' || c === '\n') { let j = i; while (j < s.length && (s[j] === ' ' || s[j] === '\n')) j++; if (j === i) { i++; continue; } const sw = wordW(r.st, ' '); at.push({ k: 'sp', s: ' '.repeat(j - i), n: j - i, st: r.st, w: sw * (j - i) }); i = j; continue; }
      let j = i;
      while (j < s.length && s[j] !== ' ' && s[j] !== '\n') {
        j++;
        if (j < s.length && /[-\u2013\u2014]/.test(s[j - 1]) && isAl(s[j]) && j - 1 > i && isAl(s[j - 2])) break;
      }
      const w = s.slice(i, j); at.push({ k: 'w', s: w, st: r.st, w: wordW(r.st, w) }); i = j;
    }
  }
  return at;
};

/* pemenggalan baris. o: {x1,x2,xr, tabs:[{pos,val,leader}], defTab, lineLimit} (semua x relatif ke tepi kiri bingkai) */
D.breakLines = function (atoms, o) {
  const lines = []; const tabs = (o.tabs || []).slice().sort((a, b) => a.pos - b.pos), defTab = o.defTab || 36;
  let XR = o.xr;
  const bx = n => { if (!o.box) return null; return o.box(n); };
  let b0 = bx(0); if (b0) XR = b0.xr;
  let cur = { items: [], x: b0 ? Math.max(o.x1, b0.xl) : o.x1, xs: b0 ? Math.max(o.x1, b0.xl) : o.x1, end: 'end', leaders: [] };
  const hasVis = l => l.items.some(it => it.a.k !== 'sp');
  const push = end => { cur.end = end; cur.xr = XR; lines.push(cur); const b = bx(lines.length); if (b) XR = b.xr; const x0 = b ? Math.max(o.x2, b.xl) : o.x2; cur = { items: [], x: x0, xs: x0, end: 'end', leaders: [] }; };
  for (let idx = 0; idx < atoms.length; idx++) {
    const a = atoms[idx];
    if (a.k === 'br') { cur.items.push({ a, x: cur.x, w: 0 }); push('br'); continue; }
    if (a.k === 'pbr') { cur.items.push({ a, x: cur.x, w: 0 }); push('pbr'); continue; }
    if (a.k === 'tab') {
      let stop = null, val = 'left', leader = null;
      for (const t of tabs) if (t.pos > cur.x + 0.5 && t.val !== 'clear') { stop = t.pos; val = t.val || 'left'; leader = t.leader; break; }
      if (stop == null) { stop = (Math.floor((cur.x - 0.01) / defTab) + 1) * defTab; if (stop <= cur.x + 0.5) stop += defTab; }
      let tx = stop;
      if (val === 'right' || val === 'center' || val === 'decimal') {
        let sw = 0;
        for (let j = idx + 1; j < atoms.length && atoms[j].k !== 'tab' && atoms[j].k !== 'br' && atoms[j].k !== 'pbr'; j++) {
          const b = atoms[j];
          if (val === 'decimal' && b.k === 'w') { const p = b.s.search(/[.,]/); if (p >= 0) { sw += wordW(b.st, b.s.slice(0, p)); break; } }
          sw += b.w || 0;
        }
        tx = val === 'right' ? stop - sw : val === 'center' ? stop - sw / 2 : stop - sw;
        if (tx < cur.x) tx = cur.x;
      }
      if (tx > XR + 0.5 && hasVis(cur)) { push('wrap'); tx = Math.max(cur.x, tx); }
      cur.items.push({ a, x: cur.x, w: tx - cur.x, leader }); if (leader) cur.leaders.push({ x0: cur.x, x1: tx, ch: leader, st: a.st });
      cur.x = tx; continue;
    }
    if (a.k === 'sp') { cur.items.push({ a, x: cur.x, w: a.w }); cur.x += a.w; continue; }
    if (cur.x + a.w > XR + 0.01 && hasVis(cur)) {
      /* buang spasi menggantung di ujung baris */
      while (cur.items.length && cur.items[cur.items.length - 1].a.k === 'sp') { const l = cur.items.pop(); cur.x -= l.w; }
      push('wrap');
    }
    if (a.k === 'w' && cur.x + a.w > XR + 0.01 && a.s.length > 1 && XR - cur.xs > 8) {
      /* kata lebih panjang dari baris: pecah per huruf */
      let s = a.s;
      while (s.length) {
        let n = 1; while (n < s.length && cur.x + wordW(a.st, s.slice(0, n + 1)) <= XR) n++;
        const part = s.slice(0, n), pw = wordW(a.st, part);
        cur.items.push({ a: { k: 'w', s: part, st: a.st, w: pw }, x: cur.x, w: pw }); cur.x += pw; s = s.slice(n);
        if (s.length) push('wrap');
      }
      continue;
    }
    cur.items.push({ a, x: cur.x, w: a.w }); cur.x += a.w;
  }
  if (cur.items.length || !lines.length) { cur.end = 'end'; cur.xr = XR; lines.push(cur); }
  return lines;
};

/* tinggi & garis dasar baris: rule = {mode:'auto'|'exact'|'atLeast'|'pts'..., v}. */
D.lineMetrics = function (line, defSt, rule) {
  let asc = 0, desc = 0, any = false;
  for (const it of line.items) {
    const a = it.a;
    if (a.k === 'w' || a.k === 'sp' || a.k === 'tab') { if (a.k === 'sp' && !line.items.some(x => x.a.k !== 'sp')) continue; const sz = eff(a.st); asc = Math.max(asc, D.ascent(a.st.fn, a.st.b, a.st.i, sz)); desc = Math.max(desc, D.face(a.st.fn, a.st.b, a.st.i).desc * sz); any = true; }
    else if (a.k === 'img') { asc = Math.max(asc, a.h); any = true; }
  }
  if (!any && defSt) { asc = D.ascent(defSt.fn, defSt.b, defSt.i, defSt.size); desc = D.face(defSt.fn, defSt.b, defSt.i).desc * defSt.size; }
  const nat = asc + desc;
  let h = nat, extra = 0;
  if (rule) {
    if (rule.mode === 'auto') { h = nat * rule.v; extra = h - nat; }
    else if (rule.mode === 'exact') { h = rule.v; extra = h - nat; if (extra < 0) extra = h - nat; }
    else if (rule.mode === 'atLeast') { h = Math.max(nat, rule.v); extra = h - nat; }
  }
  const top = asc + (rule && rule.mode === 'exact' ? extra * 0.8 : extra);   /* ruang tambahan di atas */
  return { asc, desc, h, base: top };
};

/* hasil → elemen teks. o: {x0 (kiri bingkai), xs (awal baris), xr, baseY, jc, leaderStyle} */
D.emitLine = function (els, line, o) {
  const items = line.items; let last = items.length; while (last > 0 && items[last - 1].a.k === 'sp') last--;
  const contentEnd = last ? items[last - 1].x + items[last - 1].w : line.xs, avail = (line.xr != null ? line.xr : o.xr) - line.xs, cw = contentEnd - line.xs;
  let shift = 0, sp = 0;
  if (o.jc === 'center') shift = (avail - cw) / 2; else if (o.jc === 'right') shift = avail - cw;
  else if (o.jc === 'both' && line.end === 'wrap') {
    let ns = 0; for (let i = 0; i < last; i++) if (items[i].a.k === 'sp') ns += items[i].a.n;
    if (ns) sp = Math.max(0, (avail - cw) / ns);
  }
  if (shift < 0) shift = 0;
  let acc = 0, cur = null;
  const flush = () => { if (cur) { els.push(cur); cur = null; } };
  const same = (a, b) => a.fn === b.fn && a.size === b.size && !!a.b === !!b.b && !!a.i === !!b.i && !!a.u === !!b.u && !!a.st === !!b.st && a.color === b.color && a.hl === b.hl && !!a.sup === !!b.sup && !!a.sub === !!b.sub && !!a.caps === !!b.caps && (a.cs || 0) === (b.cs || 0);
  for (let i = 0; i < last; i++) {
    const it = items[i], a = it.a, x = o.x0 + it.x + shift + acc;
    if (a.k === 'w' || a.k === 'sp') {
      const st = a.st, sz = eff(st), by = o.baseY + (st.sup ? -st.size * .33 : st.sub ? st.size * .14 : 0);
      const txt = st.caps ? a.s.toUpperCase() : a.s;
      if (cur && same(cur.st0, st) && Math.abs(cur.y - by) < .01) { cur.s += txt; cur.w += a.w + (a.k === 'sp' ? sp * a.n : 0); if (a.k === 'sp') cur.sp = sp; }
      else { flush(); cur = { k: 't', x, y: by, s: txt, fn: st.fn, size: sz, b: st.b, i: st.i, u: st.u, st: st.st, color: st.color || '#000000', hl: st.hl, cs: st.cs, w: a.w + (a.k === 'sp' ? sp * a.n : 0), sp: sp || 0, st0: st }; }
      if (a.k === 'sp') acc += sp * a.n;
    } else if (a.k === 'tab') {
      flush();
      if (it.leader && it.w > 4) {
        const ch = it.leader === 'dot' ? '.' : it.leader === 'hyphen' ? '-' : it.leader === 'middleDot' ? '·' : '_', st = a.st, cwid = D.textW(st.fn, st.b, st.i, ch, eff(st)) + 0.4;
        const n = Math.floor((it.w - 1) / cwid); if (n > 0) { const sx = x + it.w - n * cwid; els.push({ k: 't', x: sx, y: o.baseY, s: ch.repeat(n), fn: st.fn, size: eff(st), b: st.b, i: st.i, color: st.color || '#000000', cs: 0.4, w: n * cwid }); }
      }
    } else if (a.k === 'img') {
      flush();
      els.push({ k: 'i', x, y: o.baseY - a.h, w: a.w, h: a.h, data: a.data, type: a.type, clip: a.clip, rot: a.rot });
    }
  }
  flush();
  for (const e of els) if (e.st0) delete e.st0;
  return shift;
};
})();
