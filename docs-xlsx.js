/* MultiCompres.Arts — pembaca XLSX → model halaman berposisi (tampilan cetak) */
(function () {
'use strict';
const D = window.__docs, { kids, kid, at, attr, num, desc } = D;
const PAL = '000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF 000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333'.split(' ');
const THEME_ORDER = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
const PAPER = { 1: [612, 792], 5: [612, 1008], 7: [522, 756], 8: [842, 1191], 9: [595.3, 841.9], 11: [419.5, 595.3], 13: [498.9, 708.7], 70: [419.5, 595.3] };
const colName = n => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const colIdx = s => { let n = 0; for (const c of s) n = n * 26 + (c.charCodeAt(0) - 64); return n - 1; };
const parseRef = r => { const m = /^([A-Z]+)(\d+)$/.exec(r); return m ? { c: colIdx(m[1]), r: +m[2] - 1 } : null; };
D.colName = colName;

/* ---------- format angka ---------- */
const BUILTIN = { 0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??', 14: 'dd/mm/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'dd/mm/yyyy h:mm', 37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)', 41: '_(* #,##0_);_(* (#,##0);_(* "-"_);_(@_)', 42: '_("$"* #,##0_);_("$"* (#,##0);_("$"* "-"_);_(@_)', 43: '_(* #,##0.00_);_(* (#,##0.00);_(* "-"??_);_(@_)', 44: '_("$"* #,##0.00_);_("$"* (#,##0.00);_("$"* "-"??_);_(@_)', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 48: '##0.0E+0', 49: '@' };
const MON = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const MONE = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'], DAYE = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function splitSections(code) { const out = []; let cur = '', q = false; for (let i = 0; i < code.length; i++) { const c = code[i]; if (c === '"') q = !q; if (c === ';' && !q) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; }
function tokens(sec) {
  const t = []; let i = 0;
  while (i < sec.length) {
    const c = sec[i];
    if (c === '"') { let j = sec.indexOf('"', i + 1); if (j < 0) j = sec.length; t.push({ lit: sec.slice(i + 1, j) }); i = j + 1; }
    else if (c === '\\') { t.push({ lit: sec[i + 1] || '' }); i += 2; }
    else if (c === '_') { t.push({ lit: ' ' }); i += 2; }
    else if (c === '*') { i += 2; }
    else if (c === '[') { const j = sec.indexOf(']', i); const body = sec.slice(i + 1, j < 0 ? sec.length : j); i = (j < 0 ? sec.length : j) + 1; const m = /^\$([^-\]]*)/.exec(body); if (m) t.push({ lit: m[1] }); else if (/^(h+|m+|s+)$/i.test(body)) t.push({ el: body.toLowerCase() }); }
    else if (/[0#?]/.test(c)) { let j = i; while (j < sec.length && /[0#?,.]/.test(sec[j])) j++; t.push({ num: sec.slice(i, j) }); i = j; }
    else if (c === '%') { t.push({ pct: 1 }); i++; }
    else if (/[eE]/.test(c) && /[+-]/.test(sec[i + 1] || '')) { t.push({ exp: sec.slice(i, i + 2) }); i += 2; }
    else if (/[yYmMdDhHsS]/.test(c)) { let j = i; while (j < sec.length && sec[j].toLowerCase() === c.toLowerCase()) j++; t.push({ dt: sec.slice(i, j).toLowerCase() }); i = j; }
    else if (/[aA]/.test(c) && /^(am\/pm|a\/p)/i.test(sec.slice(i))) { const m = /^(am\/pm|a\/p)/i.exec(sec.slice(i)); t.push({ ap: m[1] }); i += m[1].length; }
    else if (c === '@') { t.push({ txt: 1 }); i++; }
    else if (c === 'G' && /^General/i.test(sec.slice(i))) { t.push({ gen: 1 }); i += 7; }
    else { t.push({ lit: c }); i++; }
  }
  return t;
}
const addSep = (s, th) => s.replace(/\B(?=(\d{3})+(?!\d))/g, th);
function fmtNumTok(v, tk, loc) {
  const th = loc === 'en' ? ',' : '.', dc = loc === 'en' ? '.' : ',';
  let pct = tk.filter(x => x.pct).length; v = v * Math.pow(100, pct);
  const nt = tk.filter(x => x.num); const hasExp = tk.some(x => x.exp);
  let out = '';
  const nm = nt.map(x => x.num);
  /* hanya blok angka pertama & kedua (pecahan jarang) */
  const spec = nm[0] || '', dot = spec.indexOf('.'), ip = dot < 0 ? spec : spec.slice(0, dot), fp = dot < 0 ? '' : spec.slice(dot + 1);
  const thousands = /,/.test(ip) && /[0#?]/.test(ip), dec = (fp.match(/[0#?]/g) || []).length, minDec = (fp.match(/0/g) || []).length, minInt = (ip.match(/0/g) || []).length;
  const trailingCommas = (spec.match(/,+$/) || [''])[0].length; if (trailingCommas && dot < 0) v = v / Math.pow(1000, trailingCommas);
  let body;
  if (hasExp) { const ex = v === 0 ? 0 : Math.floor(Math.log10(Math.abs(v))); const m = v / Math.pow(10, ex); body = m.toFixed(dec).replace('.', dc) + 'E' + (ex < 0 ? '-' : '+') + String(Math.abs(ex)).padStart(2, '0'); }
  else {
    let s = Math.abs(v).toFixed(dec), [a, b = ''] = s.split('.');
    while (b.length > minDec && b.endsWith('0')) b = b.slice(0, -1);
    if (a === '0' && minInt === 0 && dec > 0 && v !== 0) a = '';
    a = a.padStart(minInt, '0'); if (thousands) a = addSep(a, th);
    body = a + (b.length || /\.$/.test(fp) ? dc + b : '');
    if (a === '' && b === '') body = '0';
  }
  let done = false;
  for (const x of tk) { if (x.num != null) { if (!done) { out += body; done = true; } } else if (x.lit != null) out += x.lit; else if (x.pct) out += '%'; else if (x.exp) { /* sudah */ } }
  return out;
}
function serialToDate(v, d1904) { const base = d1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30); let n = v; if (!d1904 && v < 61) n = v + (v >= 0 ? 1 : 0) * 0; return new Date(base + Math.round(n * 86400000)); }
function fmtDate(v, tk, loc, d1904) {
  const dt = serialToDate(v, d1904), Y = dt.getUTCFullYear(), M = dt.getUTCMonth(), Dd = dt.getUTCDate(), wd = dt.getUTCDay();
  let secs = Math.round((v % 1) * 86400); if (secs < 0) secs += 86400; let H = Math.floor(secs / 3600), Mi = Math.floor(secs % 3600 / 60), S = secs % 60;
  const ap = tk.find(x => x.ap), h12 = !!ap; let hh = H; if (h12) { hh = H % 12 || 12; }
  const out = []; const months = loc === 'en' ? MONE : MON, days = loc === 'en' ? DAYE : DAY;
  for (let i = 0; i < tk.length; i++) {
    const x = tk[i];
    if (x.dt) {
      const s = x.dt;
      if (s[0] === 'y') out.push(s.length <= 2 ? String(Y % 100).padStart(2, '0') : String(Y));
      else if (s[0] === 'd') out.push(s.length === 1 ? String(Dd) : s.length === 2 ? String(Dd).padStart(2, '0') : s.length === 3 ? days[wd].slice(0, 3) : days[wd]);
      else if (s[0] === 'h') out.push(s.length === 1 ? String(hh) : String(hh).padStart(2, '0'));
      else if (s[0] === 's') out.push(s.length === 1 ? String(S) : String(S).padStart(2, '0'));
      else if (s[0] === 'm') {
        let isMin = false; for (let j = i - 1; j >= 0; j--) { if (tk[j].dt) { isMin = tk[j].dt[0] === 'h'; break; } if (tk[j].el) { isMin = /h/.test(tk[j].el); break; } }
        if (!isMin) for (let j = i + 1; j < tk.length; j++) { if (tk[j].dt) { isMin = tk[j].dt[0] === 's'; break; } }
        if (isMin) out.push(s.length === 1 ? String(Mi) : String(Mi).padStart(2, '0'));
        else out.push(s.length === 1 ? String(M + 1) : s.length === 2 ? String(M + 1).padStart(2, '0') : s.length === 3 ? months[M].slice(0, 3) : s.length === 4 ? months[M] : months[M][0]);
      }
    } else if (x.ap) out.push(H < 12 ? (x.ap.toLowerCase() === 'a/p' ? 'A' : 'AM') : (x.ap.toLowerCase() === 'a/p' ? 'P' : 'PM'));
    else if (x.el) { const tot = Math.floor(v * 24); out.push(/h/.test(x.el) ? String(tot) : /m/.test(x.el) ? String(Math.floor(v * 1440)) : String(Math.floor(v * 86400))); }
    else if (x.lit != null) out.push(x.lit);
  }
  return out.join('');
}
D.formatCell = function (v, code, loc, d1904, isText) {
  if (code == null || code === '' || /^general$/i.test(code)) {
    if (typeof v === 'number') return genNum(v, loc);
    return String(v);
  }
  const secs = splitSections(code);
  if (typeof v !== 'number') { const tsec = secs[3] || secs[0]; const tk = tokens(tsec); if (tk.some(x => x.txt)) return tk.map(x => x.txt ? String(v) : x.lit != null ? x.lit : '').join(''); return String(v); }
  let sec, neg = v < 0, val = v;
  if (secs.length >= 3 && v === 0) sec = secs[2]; else if (secs.length >= 2 && neg) { sec = secs[1]; val = -v; } else sec = secs[0];
  if (secs.length < 2 && neg) { val = -v; }
  const tk = tokens(sec);
  if (tk.some(x => x.gen)) return genNum(val, loc);
  const isDate = tk.some(x => x.dt || x.ap || x.el);
  let s;
  if (isDate) { if (v < 0) return '########'; s = fmtDate(val, tk, loc, d1904); }
  else { s = fmtNumTok(val, tk, loc); if (neg && secs.length < 2) s = '-' + s; }
  return s;
};
function genNum(v, loc) {
  if (v === 0) return '0'; let s;
  if (Number.isInteger(v) && Math.abs(v) < 1e11) s = String(v);
  else { const a = Math.abs(v); if (a >= 1e11 || a < 1e-9) { s = v.toExponential(5).replace(/\.?0+e/, 'E').replace('e', 'E'); s = s.replace(/E([+-])(\d)$/, 'E$10$2'); } else s = String(parseFloat(v.toPrecision(10))); }
  return loc === 'en' ? s : s.replace('.', ',');
}

/* =========================================================
   Pembaca
   ========================================================= */
D.readXlsx = async function (z, onProg) {
  await D.need('fonts');
  const loc = D.lang === 'en' ? 'en' : 'id';
  const wb = D.xml(await z.text('xl/workbook.xml')), wrels = await D.relsOf(z, 'xl/workbook.xml');
  const d1904 = !!(at(wb, 'workbookPr') && attr(at(wb, 'workbookPr'), 'date1904') === '1');
  /* tema */
  const theme = {}; { const tp = Object.values(wrels).find(r => r.type === 'theme'); if (tp) { const tx = await z.text(tp.target); if (tx) { const cs = desc(D.xml(tx), 'clrScheme')[0]; if (cs) for (const c of kids(cs)) { const v = kid(c, 'srgbClr') ? attr(kid(c, 'srgbClr'), 'val') : kid(c, 'sysClr') ? attr(kid(c, 'sysClr'), 'lastClr') : null; if (v) theme[c.localName] = v; } } } }
  const rgbOf = c => {
    if (!c) return null;
    let hex = null;
    if (attr(c, 'rgb')) hex = attr(c, 'rgb').slice(-6);
    else if (attr(c, 'theme') != null) hex = theme[THEME_ORDER[num(c, 'theme', 0)]] || '000000';
    else if (attr(c, 'indexed') != null) hex = PAL[num(c, 'indexed', 0)] || (num(c, 'indexed', 0) === 64 ? '000000' : '000000');
    else if (attr(c, 'auto') === '1') return null;
    if (!hex) return null;
    const tint = num(c, 'tint', 0);
    if (tint) { let [r, g, b] = D.rgb(hex); const f = (x) => tint < 0 ? x * (1 + tint) : x + (255 - x) * tint; r = f(r); g = f(g); b = f(b); return D.hex(r, g, b); }
    return '#' + hex;
  };
  /* sharedStrings */
  const sst = []; { const t = await z.text('xl/sharedStrings.xml'); if (t) for (const si of kids(D.xml(t), 'si')) { let s = ''; const t0 = kid(si, 't'); if (t0) s = t0.textContent; else for (const r of kids(si, 'r')) { const tt = kid(r, 't'); if (tt) s += tt.textContent; } sst.push(s); } }
  /* styles */
  const st = { fmts: {}, fonts: [], fills: [], borders: [], xfs: [] };
  { const t = await z.text('xl/styles.xml'); if (t) { const sx = D.xml(t);
    const nf = kid(sx, 'numFmts'); if (nf) for (const n of kids(nf, 'numFmt')) st.fmts[num(n, 'numFmtId', 0)] = attr(n, 'formatCode');
    const fo = kid(sx, 'fonts'); if (fo) for (const f of kids(fo, 'font')) st.fonts.push({ name: attr(kid(f, 'name'), 'val') || 'Calibri', size: num(kid(f, 'sz'), 'val', 11), b: !!kid(f, 'b') && attr(kid(f, 'b'), 'val') !== '0', i: !!kid(f, 'i') && attr(kid(f, 'i'), 'val') !== '0', u: !!kid(f, 'u') && attr(kid(f, 'u'), 'val') !== 'none', st: !!kid(f, 'strike') && attr(kid(f, 'strike'), 'val') !== '0', color: rgbOf(kid(f, 'color')) || '#000000' });
    const fl = kid(sx, 'fills'); if (fl) for (const f of kids(fl, 'fill')) { const pf = kid(f, 'patternFill'); let c = null; if (pf && attr(pf, 'patternType') && attr(pf, 'patternType') !== 'none') { c = rgbOf(kid(pf, 'fgColor')) || (attr(pf, 'patternType') === 'solid' ? '#000000' : null); if (attr(pf, 'patternType') === 'gray125' || attr(pf, 'patternType') === 'gray0625') c = null; } const gf = kid(f, 'gradientFill'); if (gf) { const s0 = kid(gf, 'stop'); c = s0 ? rgbOf(kid(s0, 'color')) : null; } st.fills.push(c); }
    const bo = kid(sx, 'borders'); if (bo) for (const b of kids(bo, 'border')) { const o = {}; for (const s of ['left', 'right', 'top', 'bottom']) { const e = kid(b, s); if (e && attr(e, 'style')) o[s] = { style: attr(e, 'style'), color: rgbOf(kid(e, 'color')) || '#000000' }; } st.borders.push(o); }
    const cx = kid(sx, 'cellXfs'); if (cx) for (const x of kids(cx, 'xf')) { const al = kid(x, 'alignment'); st.xfs.push({ fmt: num(x, 'numFmtId', 0), font: num(x, 'fontId', 0), fill: num(x, 'fillId', 0), border: num(x, 'borderId', 0), h: al && attr(al, 'horizontal'), v: al && attr(al, 'vertical'), wrap: al && (attr(al, 'wrapText') === '1' || attr(al, 'wrapText') === 'true'), indent: al ? num(al, 'indent', 0) : 0, shrink: al && attr(al, 'shrinkToFit') === '1' }); }
  } }
  if (!st.fonts.length) st.fonts.push({ name: 'Calibri', size: 11, b: false, i: false, u: false, st: false, color: '#000000' });
  if (!st.xfs.length) st.xfs.push({ fmt: 0, font: 0, fill: 0, border: 0 });
  const defFont = st.fonts[0];
  const doc = { pages: [], kind: 'xlsx', sheets: [] };
  const sheets = kids(kid(wb, 'sheets'), 'sheet').map(s => { const a = s.attributes; let rid = null; for (let i = 0; i < a.length; i++) if (a[i].localName === 'id' && a[i].prefix === 'r') rid = a[i].value; return { name: attr(s, 'name'), path: wrels[rid] && wrels[rid].target, state: attr(s, 'state') }; }).filter(s => s.path && s.state !== 'hidden' && s.state !== 'veryHidden');
  if (!sheets.length) D.fail('Tidak ada lembar kerja yang terlihat di berkas XLSX ini.');
  const MDW = 7;

  for (let sIdx = 0; sIdx < sheets.length; sIdx++) {
    if (onProg) await onProg(sIdx / sheets.length);
    const sh = sheets[sIdx], sx = D.xml(await z.text(sh.path)), srels = await D.relsOf(z, sh.path);
    const fmtPr = kid(sx, 'sheetFormatPr'); const dRow = num(fmtPr, 'defaultRowHeight', 15), dCol = attr(fmtPr, 'defaultColWidth') != null ? num(fmtPr, 'defaultColWidth', 8.43) : (num(fmtPr, 'baseColWidth', 8) + 1.140625);
    const colW = {}, colHidden = {};
    const cols = kid(sx, 'cols'); if (cols) for (const c of kids(cols, 'col')) { const mn = num(c, 'min', 1) - 1, mx = Math.min(num(c, 'max', 1) - 1, 700); for (let i = mn; i <= mx; i++) { colW[i] = (attr(c, 'width') != null ? num(c, 'width', dCol) : dCol) * MDW * .75; if (attr(c, 'hidden') === '1') colHidden[i] = true; } }
    const cw = c => colHidden[c] ? 0 : (colW[c] != null ? colW[c] : dCol * MDW * .75);
    const cells = {}; const rowH = {}, rowHidden = {}; let maxR = -1, maxC = -1;
    const sd = kid(sx, 'sheetData');
    for (const row of kids(sd, 'row')) {
      const ri = num(row, 'r', 0) - 1; if (ri < 0) continue;
      if (attr(row, 'ht') != null && attr(row, 'customHeight') !== '0') rowH[ri] = num(row, 'ht', dRow); else if (attr(row, 'ht') != null) rowH[ri] = num(row, 'ht', dRow);
      if (attr(row, 'hidden') === '1') rowHidden[ri] = true;
      const rowS = attr(row, 's') != null && attr(row, 'customFormat') === '1' ? num(row, 's', 0) : null;
      let ci = 0;
      for (const c of kids(row, 'c')) {
        let ref = attr(c, 'r'), p = ref ? parseRef(ref) : null; if (!p) p = { c: ci, r: ri }; ci = p.c + 1;
        const s = num(c, 's', rowS != null ? rowS : 0), t = attr(c, 't') || 'n', vEl = kid(c, 'v'); let val = null;
        if (t === 's') val = vEl ? sst[parseInt(vEl.textContent, 10)] : null;
        else if (t === 'inlineStr') { const is = kid(c, 'is'); val = is ? desc(is, 't').map(x => x.textContent).join('') : ''; }
        else if (t === 'str') val = vEl ? vEl.textContent : null;
        else if (t === 'b') val = vEl ? (vEl.textContent === '1' ? 'TRUE' : 'FALSE') : null;
        else if (t === 'e') val = vEl ? vEl.textContent : null;
        else if (t === 'd') { val = vEl ? vEl.textContent : null; }
        else if (vEl && vEl.textContent !== '') val = parseFloat(vEl.textContent);
        if (typeof val === 'number' && !isFinite(val)) val = null;
        cells[p.r + ',' + p.c] = { v: val, s, t, r: p.r, c: p.c, f: !!kid(c, 'f') };
        if (val !== null || (st.xfs[s] && (st.fills[st.xfs[s].fill] || Object.keys(st.borders[st.xfs[s].border] || {}).length))) { if (p.r > maxR) maxR = p.r; if (p.c > maxC) maxC = p.c; }
      }
    }
    const rh = r => rowHidden[r] ? 0 : (rowH[r] != null ? rowH[r] : dRow);
    /* sel gabungan */
    const merges = []; const mc = kid(sx, 'mergeCells'); if (mc) for (const m of kids(mc, 'mergeCell')) { const [a, b] = (attr(m, 'ref') || '').split(':'), pa = parseRef(a), pb = parseRef(b || a); if (pa && pb) { merges.push({ r1: pa.r, c1: pa.c, r2: pb.r, c2: pb.c }); } }
    const mergeAt = {}; for (const m of merges) { for (let r = m.r1; r <= m.r2; r++) for (let c = m.c1; c <= m.c2; c++) mergeAt[r + ',' + c] = (r === m.r1 && c === m.c1) ? m : 'skip'; if (m.r2 > maxR) maxR = m.r2; if (m.c2 > maxC) maxC = m.c2; }
    /* gambar */
    const imgs = [];
    const dp = Object.values(srels).find(r => r.type === 'drawing');
    if (dp) { try {
      const dx = D.xml(await z.text(dp.target)), drel = await D.relsOf(z, dp.target);
      const colX = c => { let x = 0; for (let i = 0; i < c; i++) x += cw(i); return x; }, rowY = r => { let y = 0; for (let i = 0; i < r; i++) y += rh(i); return y; };
      for (const an of kids(dx)) {
        const pic = kid(an, 'pic'); if (!pic) continue;
        const bl = at(pic, 'blipFill', 'blip'), rid = bl && D.attr(bl, 'embed'), tg = rid && drel[rid]; if (!tg) continue;
        const u = await z.read(tg.target); if (!u) continue; const im = await D.normImage(u); if (!im) continue;
        let x, y, w, h;
        const fr = kid(an, 'from'), to = kid(an, 'to');
        if (fr) { x = colX(num(kid(fr, 'col'), 'x', 0) || parseInt(kid(fr, 'col').textContent, 10)) + (parseInt(kid(fr, 'colOff').textContent, 10) || 0) / 12700; y = rowY(parseInt(kid(fr, 'row').textContent, 10)) + (parseInt(kid(fr, 'rowOff').textContent, 10) || 0) / 12700;
          if (to) { w = colX(parseInt(kid(to, 'col').textContent, 10)) + (parseInt(kid(to, 'colOff').textContent, 10) || 0) / 12700 - x; h = rowY(parseInt(kid(to, 'row').textContent, 10)) + (parseInt(kid(to, 'rowOff').textContent, 10) || 0) / 12700 - y; }
          else { const ex = kid(an, 'ext'); w = num(ex, 'cx', 0) / 12700; h = num(ex, 'cy', 0) / 12700; } }
        if (x != null && w > 0 && h > 0) imgs.push({ x, y, w, h, im });
      }
    } catch (e) { /* abaikan gambar rusak */ } }
    /* ---- halaman ---- */
    const ps = kid(sx, 'pageSetup'), pm = kid(sx, 'pageMargins'), po = kid(sx, 'printOptions'), sp = kid(sx, 'sheetPr');
    let [PW, PH] = PAPER[num(ps, 'paperSize', 9)] || PAPER[9]; if (attr(ps, 'orientation') === 'landscape') [PW, PH] = [PH, PW];
    const ML = num(pm, 'left', .7) * 72, MR = num(pm, 'right', .7) * 72, MT = num(pm, 'top', .75) * 72, MB = num(pm, 'bottom', .75) * 72;
    const avW = PW - ML - MR, avH = PH - MT - MB;
    const fitPage = !!(sp && at(sp, 'pageSetUpPr') && attr(at(sp, 'pageSetUpPr'), 'fitToPage') === '1');
    const grid = po && (attr(po, 'gridLines') === '1');
    if (maxR < 0 && !imgs.length) { doc.sheets.push({ name: sh.name, empty: true }); continue; }
    maxR = Math.max(maxR, 0); maxC = Math.max(maxC, 0);
    /* auto tinggi baris tanpa ht tersimpan */
    const lineHOf = (xf) => { const f = st.fonts[xf.font] || defFont; return D.lineH(f.name, f.b, f.i, f.size); };
    const textOf = (cell) => {
      if (cell.v == null) return '';
      const xf = st.xfs[cell.s] || st.xfs[0]; let code = st.fmts[xf.fmt] != null ? st.fmts[xf.fmt] : BUILTIN[xf.fmt];
      if (cell.t === 'd') { const dt = Date.parse(cell.v); if (isFinite(dt)) return D.formatCell((dt - Date.UTC(1899, 11, 30)) / 86400000, code && code !== 'General' ? code : 'dd/mm/yyyy', loc, d1904); }
      if (typeof cell.v === 'number') return D.formatCell(cell.v, code, loc, d1904);
      return String(cell.v);
    };
    const wrapLines = (txt, xf, w) => {
      const f = st.fonts[xf.font] || defFont, stl = { fn: f.name, size: f.size, b: f.b, i: f.i, color: f.color, u: f.u, st: f.st };
      const out = []; for (const para of String(txt).split(/\r?\n/)) { const at2 = D.atomize([{ s: para, st: stl }]); out.push(...D.breakLines(at2, { x1: 0, x2: 0, xr: Math.max(w, 4), defTab: 36 })); }
      return { lines: out, st: stl };
    };
    for (let r = 0; r <= maxR; r++) {
      if (rowH[r] != null || rowHidden[r]) continue;
      let h = dRow;
      for (let c = 0; c <= maxC; c++) { const cell = cells[r + ',' + c]; if (!cell) continue; const xf = st.xfs[cell.s] || st.xfs[0]; const f = st.fonts[xf.font] || defFont; h = Math.max(h, lineHOf(xf) * 1.12 + 2.2);
        if (xf.wrap && cell.v != null && !mergeAt[r + ',' + c]) { const { lines } = wrapLines(textOf(cell), xf, cw(c) - 4); h = Math.max(h, lines.length * D.lineH(f.name, f.b, f.i, f.size) + 3); } }
      rowH[r] = h;
    }
    /* ukuran total & skala */
    let totW = 0; for (let c = 0; c <= maxC; c++) totW += cw(c); let totH = 0; for (let r = 0; r <= maxR; r++) totH += rh(r);
    for (const im of imgs) { totW = Math.max(totW, im.x + im.w); }
    let scale = 1;
    if (fitPage) { const fw = ps && attr(ps, 'fitToWidth') != null ? num(ps, 'fitToWidth', 1) : 1, fh = ps && attr(ps, 'fitToHeight') != null ? num(ps, 'fitToHeight', 1) : 1; const sw = fw > 0 ? avW * 1 / totW : 9, shh = fh > 0 ? avH / totH : 9; scale = Math.min(1, fw > 0 ? sw : 9, fh > 0 ? shh : 9); if (fw > 1 || fh > 1) scale = Math.min(1, fw > 0 ? (avW * fw) / totW : 9, fh > 0 ? (avH * fh) / totH : 9); }
    else if (ps && attr(ps, 'scale')) scale = num(ps, 'scale', 100) / 100;
    scale = Math.max(.1, scale);
    const pageW = avW / scale, pageH = avH / scale;
    /* potong kolom & baris */
    const cuts = (n, size, lim, breaks) => { const out = [[0, 0]]; let acc = 0, st0 = 0; for (let i = 0; i < n; i++) { const s = size(i); if (acc + s > lim + .01 && i > st0) { out[out.length - 1][1] = i - 1; out.push([i, i]); st0 = i; acc = 0; } else if (breaks && breaks.has(i) && i > st0) { out[out.length - 1][1] = i - 1; out.push([i, i]); st0 = i; acc = 0; } acc += s; out[out.length - 1][1] = i; } return out; };
    const rb = new Set(), cb = new Set(); { const rbe = kid(sx, 'rowBreaks'); if (rbe) for (const b of kids(rbe, 'brk')) rb.add(num(b, 'id', 0)); const cbe = kid(sx, 'colBreaks'); if (cbe) for (const b of kids(cbe, 'brk')) cb.add(num(b, 'id', 0)); }
    const colCuts = cuts(maxC + 1, cw, pageW, cb), rowCuts = cuts(maxR + 1, rh, pageH, rb);
    const cellFont = xf => st.fonts[xf.font] || defFont;
    const isEmpty = (r, c) => { const cell = cells[r + ',' + c]; return !cell || cell.v == null || cell.v === ''; };
    sh.pages = [];
    for (const [c1, c2] of colCuts) for (const [r1, r2] of rowCuts) {
      const page = { w: PW, h: PH, bg: null, els: [], sheet: sIdx }; const els = [];
      let x0 = 0; for (let c = 0; c < c1; c++) x0 += cw(c); let y0 = 0; for (let r = 0; r < r1; r++) y0 += rh(r);
      const xs = [], ys = []; { let a = 0; for (let c = c1; c <= c2; c++) { xs[c] = a; a += cw(c); } xs[c2 + 1] = a; a = 0; for (let r = r1; r <= r2; r++) { ys[r] = a; a += rh(r); } ys[r2 + 1] = a; }
      const regW = xs[c2 + 1], regH = ys[r2 + 1];
      /* isi & garis */
      const bords = [];
      for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
        const key = r + ',' + c, m = mergeAt[key]; if (m === 'skip' && !(m && m.r1 >= r1)) { /* sel anak gabungan: tetap gambar border tepi */ }
        const cell = cells[key]; const xf = cell ? (st.xfs[cell.s] || st.xfs[0]) : null;
        let X = xs[c], Y = ys[r], W = cw(c), Hh = rh(r);
        let span = null;
        if (m && m !== 'skip') { span = m; W = 0; for (let k = m.c1; k <= Math.min(m.c2, c2); k++) W += cw(k); Hh = 0; for (let k = m.r1; k <= Math.min(m.r2, r2); k++) Hh += rh(k); }
        if (m === 'skip') {
          /* border sel anak mengikuti gaya masing-masing */
          if (xf) { const bd = st.borders[xf.border] || {}; const mk = (s, x1, y1, x2, y2) => { if (bd[s]) bords.push({ x1, y1, x2, y2, b: bd[s] }); }; mk('left', X, Y, X, Y + Hh); mk('right', X + W, Y, X + W, Y + Hh); mk('top', X, Y, X + W, Y); mk('bottom', X, Y + Hh, X + W, Y + Hh); }
          continue;
        }
        if (!xf) continue;
        const fill = st.fills[xf.fill];
        if (fill && W > 0 && Hh > 0) els.push({ k: 'r', x: X, y: Y, w: W, h: Hh, fill, cell: { sh: sIdx, r, c, rs: span ? span.r2 - span.r1 + 1 : 1, cs: span ? span.c2 - span.c1 + 1 : 1 } });
        const bd = st.borders[xf.border] || {}; const mk = (s, x1, y1, x2, y2) => { if (bd[s]) bords.push({ x1, y1, x2, y2, b: bd[s] }); };
        mk('left', X, Y, X, Y + Hh); mk('right', X + W, Y, X + W, Y + Hh); mk('top', X, Y, X + W, Y); mk('bottom', X, Y + Hh, X + W, Y + Hh);
        if (cell.v == null || cell.v === '') continue;
        let txt = textOf(cell); if (!txt) continue;
        const f = cellFont(xf); const isNum = typeof cell.v === 'number' || (cell.t === 'd');
        let hz = xf.h || 'general'; if (hz === 'general') hz = isNum ? 'right' : (cell.t === 'b' || cell.t === 'e') ? 'center' : 'left';
        const pad = 2, ind = (xf.indent || 0) * 9;
        const stl = { fn: f.name, size: f.size, b: f.b, i: f.i, u: f.u, st: f.st, color: f.color };
        const lineH = D.lineH(f.name, f.b, f.i, f.size), asc = D.ascent(f.name, f.b, f.i, f.size);
        let availW = W - pad * 2 - (hz === 'left' ? ind : 0) - (hz === 'right' ? ind : 0);
        if (xf.wrap || (/\n/.test(txt))) {
          const { lines } = wrapLines(txt, xf, availW); const totalH = lines.length * lineH; const vv = xf.v || 'bottom';
          let ty = vv === 'top' ? Y + 1 : vv === 'center' ? Y + (Hh - totalH) / 2 : Y + Hh - totalH - 1; if (ty < Y) ty = Y;
          lines.forEach((l, li) => { const tmp = []; D.emitLine(tmp, l, { x0: X + pad + (hz === 'left' ? ind : 0), xs: 0, xr: availW, baseY: ty + li * lineH + asc, jc: hz === 'center' || hz === 'centerContinuous' ? 'center' : hz === 'right' ? 'right' : hz === 'justify' ? 'both' : 'left' }); tmp.forEach(e => { e.cell = { sh: sIdx, r, c, rs: span ? span.r2 - span.r1 + 1 : 1, cs: span ? span.c2 - span.c1 + 1 : 1, al: hz, num: false }; els.push(e); }); });
          continue;
        }
        let tw = D.textW(f.name, f.b, f.i, txt, f.size);
        if (isNum && tw > availW + .5) {              /* angka tidak muat → ####  */
          if (xf.fmt === 0 || /^general$/i.test(st.fmts[xf.fmt] || 'General')) { let s2 = txt; for (let d = 9; d >= 0 && D.textW(f.name, f.b, f.i, s2, f.size) > availW; d--) { s2 = loc === 'en' ? String(parseFloat(cell.v.toPrecision(Math.max(1, d)))) : String(parseFloat(cell.v.toPrecision(Math.max(1, d)))).replace('.', ','); } txt = s2; tw = D.textW(f.name, f.b, f.i, txt, f.size); }
          if (tw > availW + .5) { const hw = D.textW(f.name, f.b, f.i, '#', f.size); txt = '#'.repeat(Math.max(1, Math.floor(availW / hw))); tw = hw * txt.length; }
        }
        if (xf.shrink && tw > availW) { const k = availW / tw; stl.size *= k; tw = availW; }
        const vv = xf.v || 'bottom'; const by = vv === 'top' ? Y + 1 + asc : vv === 'center' ? Y + (Hh - lineH) / 2 + asc : Y + Hh - lineH - 1 + asc;
        let tx, avail0 = W - pad * 2;
        /* luapan ke sel kosong tetangga */
        let spaceL = 0, spaceR = 0;
        if (!span && !isNum && tw > availW && !xf.wrap) {
          if (hz === 'left' || hz === 'center') { let k = c + 1, extra = 0; while (k <= c2 && isEmpty(r, k) && !mergeAt[r + ',' + k] && extra < tw) { extra += cw(k); k++; } spaceR = extra; }
          if (hz === 'right' || hz === 'center') { let k = c - 1, extra = 0; while (k >= c1 && isEmpty(r, k) && !mergeAt[r + ',' + k] && extra < tw) { extra += cw(k); k--; } spaceL = extra; }
        }
        let boxX = X + pad + (hz === 'left' ? ind : 0), boxW = availW + spaceR + spaceL; if (hz === 'right' || hz === 'center') boxX -= spaceL; if (hz === 'right') boxX = X + W - pad - ind - boxW + spaceR * 0;
        if (hz === 'right') { tx = X + W - pad - ind - tw; } else if (hz === 'center' || hz === 'centerContinuous') { tx = X + (W - tw) / 2; } else tx = X + pad + ind;
        const maxW = hz === 'left' ? availW + spaceR : hz === 'right' ? availW + spaceL : availW + Math.min(spaceL, spaceR) * 2;
        if (tw > maxW + .5 && !isNum) { /* potong di tepi */ let s2 = txt; while (s2.length > 1 && D.textW(f.name, f.b, f.i, s2, f.size) > maxW) s2 = s2.slice(0, -1); txt = s2; tw = D.textW(f.name, f.b, f.i, txt, f.size); if (hz === 'right') tx = X + W - pad - ind - tw; }
        els.push({ k: 't', x: tx, y: by, s: txt, fn: f.name, size: stl.size, b: f.b, i: f.i, u: f.u, st: f.st, color: f.color, w: tw, cell: { sh: sIdx, r, c, rs: span ? span.r2 - span.r1 + 1 : 1, cs: span ? span.c2 - span.c1 + 1 : 1, al: hz, num: isNum, raw: cell.v } });
      }
      /* garis kisi (opsional) */
      if (grid) { for (let c = c1; c <= c2 + 1; c++) els.push({ k: 'l', x1: xs[c], y1: 0, x2: xs[c], y2: regH, color: '#BFBFBF', sw: .5 }); for (let r = r1; r <= r2 + 1; r++) els.push({ k: 'l', x1: 0, y1: ys[r], x2: regW, y2: ys[r], color: '#BFBFBF', sw: .5 }); }
      const BW = { thin: .75, medium: 1.5, thick: 2.25, hair: .35, dotted: .75, dashed: .75, double: 1.5, mediumDashed: 1.5, dashDot: .75, mediumDashDot: 1.5, dashDotDot: .75, slantDashDot: .75, mediumDashDotDot: 1.5 };
      const seen = new Set();
      for (const b of bords) { const key = [b.x1, b.y1, b.x2, b.y2].map(v => Math.round(v * 10)).join(','); if (seen.has(key)) continue; seen.add(key); els.push({ k: 'l', x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2, color: b.b.color, sw: BW[b.b.style] || .75, dash: /dott/i.test(b.b.style) ? [1, 1.5] : /dash/i.test(b.b.style) ? [3, 2] : null }); }
      for (const im of imgs) { const ix = im.x - x0, iy = im.y - y0; if (ix + im.w < 0 || iy + im.h < 0 || ix > regW || iy > regH) continue; els.push({ k: 'i', x: ix, y: iy, w: im.w, h: im.h, data: im.im.data, type: im.im.type, clip: [0, 0, regW, regH] }); }
      /* skala + geser ke area halaman */
      const T = e => {
        if (e.k === 't') { e.x = ML + e.x * scale; e.y = MT + e.y * scale; e.size *= scale; if (e.w != null) e.w *= scale; if (e.cs) e.cs *= scale; }
        else if (e.k === 'r') { e.x = ML + e.x * scale; e.y = MT + e.y * scale; e.w *= scale; e.h *= scale; if (e.sw) e.sw *= scale; }
        else if (e.k === 'l') { e.x1 = ML + e.x1 * scale; e.x2 = ML + e.x2 * scale; e.y1 = MT + e.y1 * scale; e.y2 = MT + e.y2 * scale; e.sw = (e.sw || .75) * scale; if (e.dash) e.dash = e.dash.map(v => v * scale); }
        else if (e.k === 'i') { e.x = ML + e.x * scale; e.y = MT + e.y * scale; e.w *= scale; e.h *= scale; if (e.clip) e.clip = [ML + e.clip[0] * scale, MT + e.clip[1] * scale, e.clip[2] * scale, e.clip[3] * scale]; }
        return e;
      };
      /* urutan gambar: isi → garis → teks → gambar */
      const order = { r: 0, l: 1, t: 2, i: 3 }; els.sort((a, b) => order[a.k] - order[b.k]);
      page.els = els.map(T); page.sheetName = sh.name; page.region = { r1, r2, c1, c2 }; page.scale = scale;
      doc.pages.push(page);
    }
    doc.sheets.push({ name: sh.name, maxR, maxC });
  }
  if (!doc.pages.length) D.fail('Lembar kerja kosong, tidak ada yang bisa dikonversi.');
  return doc;
};
})();
