/* MultiCompres.Arts — inti mesin dokumen (PDF · DOCX · PPTX · XLSX).
   Semua berjalan di browser. Model tengah = "halaman berposisi" (PPM):
   { pages:[{ w,h (pt), bg, els:[ {k:'t'|'r'|'l'|'i', ...} ] }] }  — titik asal kiri-atas, y ke bawah. */
(function () {
'use strict';
const D = window.__docs = window.__docs || {};
const enc = new TextEncoder(), dec = new TextDecoder('utf-8');
D.enc = enc; D.dec = dec;
const err = m => { throw new Error(m); };
D.fail = err;
D.compat = () => { const m = []; if (typeof createImageBitmap === 'undefined') m.push('createImageBitmap'); if (typeof Response === 'undefined') m.push('Response'); try { document.createElement('canvas').getContext('2d'); } catch (e) { m.push('canvas'); } return m; };

/* ---------- polyfill untuk browser lama (HP/WebView lama) ---------- */
(function () {
  const g = window;
  if (!Promise.withResolvers) Promise.withResolvers = function () { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
  if (!Object.hasOwn) Object.hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const at = function (n) { n = Math.trunc(n) || 0; if (n < 0) n += this.length; return n < 0 || n >= this.length ? undefined : this[n]; };
  for (const C of [Array, String, Uint8Array, Uint8ClampedArray, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array]) if (!C.prototype.at) Object.defineProperty(C.prototype, 'at', { value: at, writable: true, configurable: true });
  if (!URL.parse) URL.parse = (u, b) => { try { return new URL(u, b); } catch (e) { return null; } };
  if (!g.structuredClone) g.structuredClone = function cl(v) { if (v === null || typeof v !== 'object') return v; if (ArrayBuffer.isView(v)) return v.slice ? v.slice() : new v.constructor(v); if (v instanceof ArrayBuffer) return v.slice(0); if (v instanceof Map) return new Map(Array.from(v, ([k, x]) => [cl(k), cl(x)])); if (v instanceof Set) return new Set(Array.from(v, cl)); if (Array.isArray(v)) return v.map(cl); const o = {}; for (const k of Object.keys(v)) o[k] = cl(v[k]); return o; };
  if (!Object.groupBy) Object.groupBy = (it, f) => { const o = Object.create(null); let i = 0; for (const x of it) { const k = f(x, i++); (o[k] = o[k] || []).push(x); } return o; };
  if (!Map.groupBy) Map.groupBy = (it, f) => { const m = new Map(); let i = 0; for (const x of it) { const k = f(x, i++); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; };
  if (!Array.prototype.toSorted) Object.defineProperty(Array.prototype, 'toSorted', { value: function (f) { return this.slice().sort(f); }, configurable: true, writable: true });
  if (!Array.prototype.findLast) Object.defineProperty(Array.prototype, 'findLast', { value: function (f) { for (let i = this.length - 1; i >= 0; i--) if (f(this[i], i, this)) return this[i]; }, configurable: true, writable: true });
  if (!Array.prototype.flat) Object.defineProperty(Array.prototype, 'flat', { value: function f(d) { d = d === undefined ? 1 : d; return d > 0 ? this.reduce((a, x) => a.concat(Array.isArray(x) ? f.call(x, d - 1) : x), []) : this.slice(); }, configurable: true, writable: true });
  if (!Array.prototype.flatMap) Object.defineProperty(Array.prototype, 'flatMap', { value: function (fn, th) { return this.map(fn, th).flat(1); }, configurable: true, writable: true });
  if (!g.requestIdleCallback) g.requestIdleCallback = f => setTimeout(() => f({ timeRemaining: () => 8 }), 1);
})();

/* ---------- inflate/deflate: pakai bawaan browser, cadangan JS bila tidak ada ---------- */
const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
function huff(len, n) { const count = new Uint16Array(16), offs = new Uint16Array(16), sym = new Uint16Array(n); for (let i = 0; i < n; i++) count[len[i]]++; for (let l = 1; l < 15; l++) offs[l + 1] = offs[l] + count[l]; for (let i = 0; i < n; i++) if (len[i]) sym[offs[len[i]]++] = i; return { count, sym }; }
function inflateJS(src, zlib) {
  let p = zlib ? 2 : 0, bb = 0, bc = 0, out = new Uint8Array(Math.max(1024, src.length * 4)), o = 0;
  const bits = n => { let v = bb; while (bc < n) { if (p >= src.length) throw new Error('Data terkompresi terpotong'); v |= src[p++] << bc; bc += 8; } bb = v >>> n; bc -= n; return v & ((1 << n) - 1); };
  const dec = h => { let code = 0, first = 0, index = 0; for (let l = 1; l <= 15; l++) { code |= bits(1); const c = h.count[l]; if (code - c < first) return h.sym[index + (code - first)]; index += c; first += c; first <<= 1; code <<= 1; } throw new Error('Data terkompresi rusak'); };
  const need = n => { if (o + n > out.length) { const b = new Uint8Array(Math.max(out.length * 2, o + n)); b.set(out); out = b; } };
  let fixL = null, fixD = null;
  for (let last = 0; !last;) {
    last = bits(1); const type = bits(2);
    if (type === 0) { bb = 0; bc = 0; const len = src[p] | (src[p + 1] << 8); p += 4; need(len); out.set(src.subarray(p, p + len), o); o += len; p += len; continue; }
    let hl, hd;
    if (type === 1) { if (!fixL) { const l = new Uint8Array(288); for (let i = 0; i < 144; i++) l[i] = 8; for (let i = 144; i < 256; i++) l[i] = 9; for (let i = 256; i < 280; i++) l[i] = 7; for (let i = 280; i < 288; i++) l[i] = 8; fixL = huff(l, 288); const d = new Uint8Array(30).fill(5); fixD = huff(d, 30); } hl = fixL; hd = fixD; }
    else if (type === 2) {
      const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, ord = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15], ll = new Uint8Array(320);
      for (let i = 0; i < nc; i++) ll[ord[i]] = bits(3);
      const hc = huff(ll.subarray(0, 19), 19); const lens = new Uint8Array(nl + nd); let i = 0;
      while (i < nl + nd) { const s = dec(hc); if (s < 16) lens[i++] = s; else { let prev = 0, rep; if (s === 16) { prev = lens[i - 1]; rep = 3 + bits(2); } else if (s === 17) rep = 3 + bits(3); else rep = 11 + bits(7); while (rep--) lens[i++] = prev; } }
      hl = huff(lens.subarray(0, nl), nl); hd = huff(lens.subarray(nl), nd);
    } else throw new Error('Data terkompresi rusak');
    for (;;) {
      const s = dec(hl); if (s < 256) { need(1); out[o++] = s; } else if (s === 256) break;
      else { const k = s - 257; const len = LB[k] + bits(LE[k]), ds = dec(hd), dist = DB[ds] + bits(DE[ds]); need(len); for (let j = 0; j < len; j++) { out[o] = out[o - dist]; o++; } }
    }
  }
  return out.slice(0, o);
}
function storedDeflate(u8, zlib) {
  const parts = []; if (zlib) parts.push(new Uint8Array([0x78, 0x01]));
  for (let i = 0; i < u8.length || i === 0; i += 65535) { const n = Math.min(65535, u8.length - i), last = i + n >= u8.length ? 1 : 0, h = new Uint8Array(5); h[0] = last; h[1] = n & 255; h[2] = n >> 8; h[3] = ~n & 255; h[4] = (~n >> 8) & 255; parts.push(h, u8.subarray(i, i + n)); if (last) break; }
  if (zlib) { let a = 1, b = 0; for (let i = 0; i < u8.length; i++) { a = (a + u8[i]) % 65521; b = (b + a) % 65521; } parts.push(new Uint8Array([(b >> 8) & 255, b & 255, (a >> 8) & 255, a & 255])); }
  let n = 0; for (const x of parts) n += x.length; const r = new Uint8Array(n); let k = 0; for (const x of parts) { r.set(x, k); k += x.length; } return r;
}
const hasStream = (() => { try { new DecompressionStream('deflate-raw'); new CompressionStream('deflate-raw'); new DecompressionStream('deflate'); return typeof Response !== 'undefined' && typeof Blob !== 'undefined'; } catch (e) { return false; } })();
D.hasStreams = hasStream;
const pipe = async (u8, S) => new Uint8Array(await new Response(new Response(new Blob([u8])).body.pipeThrough(S)).arrayBuffer());
D.inflateRaw = async u8 => { if (hasStream) { try { return await pipe(u8, new DecompressionStream('deflate-raw')); } catch (e) { /* coba JS */ } } return inflateJS(u8, false); };
D.deflateRaw = async u8 => hasStream ? pipe(u8, new CompressionStream('deflate-raw')) : storedDeflate(u8, false);
D.inflate = async u8 => { if (hasStream) { try { return await pipe(u8, new DecompressionStream('deflate')); } catch (e) { /* coba JS */ } } return inflateJS(u8, true); };
D.deflate = async u8 => hasStream ? pipe(u8, new CompressionStream('deflate')) : storedDeflate(u8, true);
const CT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
D.crc32 = u8 => { let c = ~0 >>> 0; for (let i = 0; i < u8.length; i++) c = CT[(c ^ u8[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
D.bytes = async f => new Uint8Array(await f.arrayBuffer());

/* ---------- ZIP (baca & tulis, tanpa pustaka) ---------- */
D.unzip = async function (buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let e = buf.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) err('Berkas bukan ZIP/Office yang valid (rusak atau format lama .doc/.xls/.ppt).');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
  const files = new Map();
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), cs = dv.getUint32(p + 20, true), us = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nl));
    files.set(name, { name, method, crc, cs, us, off }); p += 46 + nl + el + cl;
  }
  const z = {
    files, names: Array.from(files.keys()), has: n => files.has(n),
    async read(name) {
      const f = files.get(name); if (!f) return null;
      const nl = dv.getUint16(f.off + 26, true), el = dv.getUint16(f.off + 28, true), s = f.off + 30 + nl + el;
      const data = buf.subarray(s, s + f.cs);
      if (f.method === 0) return data.slice();
      if (f.method === 8) return D.inflateRaw(data);
      err('Metode kompresi ZIP tidak didukung (' + f.method + ')');
    },
    async text(name) { const u = await z.read(name); return u ? dec.decode(u) : null; }
  };
  return z;
};
D.zip = async function (entries, mime) {
  const parts = [], central = []; let off = 0;
  const now = new Date(), time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const e of entries) {
    const nm = enc.encode(e.name), data = e.data, crc = D.crc32(data);
    let method = 0, comp = data;
    if (!e.store && data.length > 48) { const c = await D.deflateRaw(data); if (c.length < data.length * 0.97) { method = 8; comp = c; } }
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, method, true); lh.setUint16(10, time, true); lh.setUint16(12, date, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, comp.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(lh.buffer), nm, comp);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, method, true); ch.setUint16(12, time, true); ch.setUint16(14, date, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, comp.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), nm);
    off += 30 + nm.length + comp.length;
  }
  let cl = 0; for (const c of central) cl += c.length;
  const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true); end.setUint32(12, cl, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: mime || 'application/zip' });
};
D.MIME = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

/* ---------- XML ---------- */
D.xml = s => { const d = new DOMParser().parseFromString(s, 'application/xml'); if (d.getElementsByTagName('parsererror').length) err('Isi XML dokumen rusak.'); return d.documentElement; };
D.kids = (e, n) => { const r = []; if (!e) return r; for (let c = e.firstElementChild; c; c = c.nextElementSibling) if (!n || c.localName === n) r.push(c); return r; };
D.kid = (e, n) => { if (!e) return null; for (let c = e.firstElementChild; c; c = c.nextElementSibling) if (c.localName === n) return c; return null; };
D.at = (e, ...p) => { for (const n of p) { e = D.kid(e, n); if (!e) return null; } return e; };
D.attr = (e, n) => { if (!e) return null; const a = e.attributes; for (let i = 0; i < a.length; i++) if (a[i].localName === n) return a[i].value; return null; };
D.num = (e, n, d) => { const v = D.attr(e, n); if (v == null || v === '') return d; const x = parseFloat(v); return isFinite(x) ? x : d; };
D.desc = (e, n) => e ? Array.from(e.getElementsByTagNameNS('*', n)) : [];
D.esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
D.relsOf = async (z, part) => {           /* peta rId → {target (path penuh), type, ext} */
  const i = part.lastIndexOf('/'), dir = part.slice(0, i + 1), rp = dir + '_rels/' + part.slice(i + 1) + '.rels';
  const t = await z.text(rp), m = {}; if (!t) return m;
  for (const r of D.kids(D.xml(t), 'Relationship')) {
    let tg = r.getAttribute('Target') || '', ext = r.getAttribute('TargetMode') === 'External';
    if (!ext) tg = D.resolve(dir, tg);
    m[r.getAttribute('Id')] = { target: tg, type: (r.getAttribute('Type') || '').split('/').pop(), ext };
  }
  return m;
};
D.resolve = (dir, tg) => {
  if (tg.startsWith('/')) return tg.slice(1);
  const out = dir.split('/').filter(Boolean);
  for (const s of tg.split('/')) { if (s === '..') out.pop(); else if (s !== '.' && s) out.push(s); }
  return out.join('/');
};

/* ---------- pemuat pustaka (skrip klasik: jalan juga dari file://) ---------- */
const loaded = {};
D.script = src => loaded[src] || (loaded[src] = new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = src; s.onload = () => res(); s.onerror = () => { delete loaded[src]; rej(new Error('Gagal memuat ' + src + '. Pastikan semua file ikut terekstrak.')); }; document.head.appendChild(s);
}));
D.need = async n => {
  if (n === 'pdflib') { if (!window.PDFLib) await D.script('pdf-lib.min.js'); return window.PDFLib; }
  if (n === 'pdfjs') {
    if (!window.pdfjsLib) { await D.script('pdfjs.worker.js'); await D.script('pdfjs.js'); window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdfjs.worker.js'; }
    return window.pdfjsLib;
  }
  if (n === 'fonts') { if (!window.__DOCFONTS) await D.script('fonts.js'); await D.initFonts(); return true; }
};

/* ---------- warna & gambar ---------- */
D.hex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
D.rgb = h => { h = String(h || '#000000').replace('#', ''); if (h.length === 3) h = h.replace(/./g, c => c + c); const n = parseInt(h, 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
D.imgKind = u => {
  if (u[0] === 0x89 && u[1] === 0x50) return 'png';
  if (u[0] === 0xFF && u[1] === 0xD8) return 'jpeg';
  if (u[0] === 0x47 && u[1] === 0x49) return 'gif';
  if (u[0] === 0x42 && u[1] === 0x4D) return 'bmp';
  if (u[0] === 0x52 && u[1] === 0x49 && u[8] === 0x57) return 'webp';
  if ((u[0] === 0x49 && u[1] === 0x49) || (u[0] === 0x4D && u[1] === 0x4D)) return 'tiff';
  return 'other';
};
const canvas = (w, h) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));
D.canvas = canvas;
D.canvasBlob = (c, type, q) => c.convertToBlob ? c.convertToBlob({ type, quality: q }) : new Promise(r => c.toBlob(r, type, q));
D.toPng = async (u, mime) => {          /* gambar apa pun yang bisa dibaca browser → PNG */
  const bmp = await createImageBitmap(new Blob([u], mime ? { type: mime } : {}));
  const c = canvas(bmp.width, bmp.height), x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
  const b = await D.canvasBlob(c, 'image/png'); return { data: new Uint8Array(await b.arrayBuffer()), w: bmp.width, h: bmp.height };
};
D.imgSize = u => {                       /* ukuran piksel tanpa mendekode */
  try {
    const k = D.imgKind(u), dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    if (k === 'png') return [dv.getUint32(16), dv.getUint32(20)];
    if (k === 'jpeg') { let p = 2; while (p < u.length - 9) { if (u[p] !== 0xFF) { p++; continue; } const m = u[p + 1]; if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return [dv.getUint16(p + 7), dv.getUint16(p + 5)]; p += 2 + dv.getUint16(p + 2); } }
    if (k === 'gif') return [dv.getUint16(6, true), dv.getUint16(8, true)];
  } catch (e) { /* abaikan */ }
  return null;
};
/* normalisasi: hanya PNG/JPEG yang boleh masuk model halaman */
D.normImage = async u => {
  const k = D.imgKind(u);
  if (k === 'png' || k === 'jpeg') return { data: u, type: k };
  if (k === 'other') return null;
  try { const r = await D.toPng(u); return { data: r.data, type: 'png' }; } catch (e) { return null; }
};

/* =========================================================
   Font: baca TTF (cmap, hmtx, metrik baris) untuk ukur teks & sisip ke PDF
   ========================================================= */
const FAMS = { sans: 'LiberationSans', serif: 'LiberationSerif', mono: 'LiberationMono', carlito: 'Carlito', caladea: 'Caladea' };
const STY = { '': 'Regular', b: 'Bold', i: 'Italic', bi: 'BoldItalic' };
const faces = {};
function parseTTF(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), nt = dv.getUint16(4), T = {};
  for (let i = 0; i < nt; i++) { const o = 12 + i * 16; T[String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3))] = { off: dv.getUint32(o + 8), len: dv.getUint32(o + 12) }; }
  const upm = dv.getUint16(T.head.off + 18), bbox = [dv.getInt16(T.head.off + 36), dv.getInt16(T.head.off + 38), dv.getInt16(T.head.off + 40), dv.getInt16(T.head.off + 42)];
  const hh = T.hhea.off, nH = dv.getUint16(hh + 34); let asc = dv.getInt16(hh + 4), desc = -dv.getInt16(hh + 6), capH = 0;
  if (T['OS/2']) { const o = T['OS/2'].off, wa = dv.getUint16(o + 74), wd = dv.getUint16(o + 76); if (wa + wd > 0) { asc = wa; desc = wd; } if (dv.getUint16(o) >= 2) capH = dv.getInt16(o + 88); }
  const ng = dv.getUint16(T.maxp.off + 4), adv = new Uint16Array(ng);
  for (let i = 0; i < ng; i++) adv[i] = dv.getUint16(T.hmtx.off + Math.min(i, nH - 1) * 4);
  const cm = new Map(), co = T.cmap.off, n = dv.getUint16(co + 2); let best = -1, bs = 0;
  for (let i = 0; i < n; i++) { const pid = dv.getUint16(co + 4 + i * 8), eid = dv.getUint16(co + 6 + i * 8), so = dv.getUint32(co + 8 + i * 8), fmt = dv.getUint16(co + so); const sc = pid === 3 && eid === 10 && fmt === 12 ? 4 : pid === 3 && eid === 1 && fmt === 4 ? 3 : pid === 0 && (fmt === 4 || fmt === 12) ? 2 : 0; if (sc > bs) { bs = sc; best = co + so; } }
  if (best < 0) err('Font tidak punya tabel cmap yang bisa dibaca.');
  if (dv.getUint16(best) === 4) {
    const sx = dv.getUint16(best + 6), sg = sx / 2, eo = best + 14, so2 = eo + sx + 2, d0 = so2 + sx, r0 = d0 + sx;
    for (let s = 0; s < sg; s++) {
      const end = dv.getUint16(eo + s * 2), st = dv.getUint16(so2 + s * 2), dl = dv.getInt16(d0 + s * 2), ro = dv.getUint16(r0 + s * 2);
      for (let c = st; c <= end && c < 0xFFFF; c++) { let g; if (ro === 0) g = (c + dl) & 0xFFFF; else { g = dv.getUint16(r0 + s * 2 + ro + (c - st) * 2); if (g) g = (g + dl) & 0xFFFF; } if (g) cm.set(c, g); }
    }
  } else {
    const ngp = dv.getUint32(best + 12);
    for (let i = 0; i < ngp; i++) { const o = best + 16 + i * 12, a = dv.getUint32(o), b = dv.getUint32(o + 4), g = dv.getUint32(o + 8); for (let c = a; c <= b; c++) cm.set(c, g + c - a); }
  }
  let ital = 0; if (T.post) ital = dv.getInt32(T.post.off + 4) / 65536;
  return { bytes, upm, bbox, asc: asc / upm, desc: desc / upm, capH: capH / upm || 0.7, adv, cm, ital };
}
D.initFonts = async () => {
  if (D.fontsReady) return;
  const F = window.__DOCFONTS; if (!F) err('Font dokumen (fonts.js) tidak ditemukan.');
  for (const k of Object.keys(F)) {
    const bin = atob(F[k]), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    faces[k] = parseTTF(u); faces[k].key = k; faces[k].use = new Set();
  }
  D.fontsReady = true;
};
const SERIF = /times|georgia|garamond|palatino|book ?antiqua|bookman|century|minion|baskerville|didot|serif(?!.*sans)|cambria|constantia|caladea|liberation serif|noto serif|dejavu serif|tinos|merriweather|playfair|lora/i;
D.famFor = name => {
  const n = String(name || '').toLowerCase();
  if (/cambria|caladea/.test(n)) return 'caladea';
  if (/calibri|carlito|aptos|candara|corbel|segoe ui light|gill sans|open sans|lato|source sans/.test(n)) return 'carlito';
  if (/courier|consolas|monaco|menlo|lucida console|mono|typewriter|cousine/.test(n)) return 'mono';
  if (SERIF.test(n)) return 'serif';
  return 'sans';
};
D.face = (name, b, i) => {
  const fam = D.famFor(name), k = FAMS[fam] + '-' + STY[(b ? 'b' : '') + (i ? 'i' : '')];
  return faces[k] || faces[FAMS[fam] + '-Regular'];
};
const clean = s => String(s).replace(/\u00AD|[\u200B-\u200D\u2060\uFEFF]/g, '').replace(/\u2011/g, '-').replace(/[\u2028\u2029]/g, ' ');
D.clean = clean;
/* glyph untuk satu karakter: font utama, lalu DejaVu, lalu '?' */
D.glyphOf = (face, cp) => {
  let g = face.cm.get(cp); if (g) return { f: face, g };
  const fb = faces.DejaVuSans; g = fb && fb.cm.get(cp); if (g) return { f: fb, g };
  g = face.cm.get(63); return { f: face, g: g || 0 };
};
D.textW = (name, b, i, s, size) => {      /* lebar teks dalam pt (tanpa kerning, sama dengan hasil PDF) */
  const face = D.face(name, b, i); let w = 0;
  for (const ch of clean(s)) { const cp = ch.codePointAt(0), r = D.glyphOf(face, cp); w += r.f.adv[r.g] / r.f.upm; }
  return w * size;
};
D.lineH = (name, b, i, size) => { const f = D.face(name, b, i); return (f.asc + f.desc) * size; };
D.ascent = (name, b, i, size) => D.face(name, b, i).asc * size;

/* =========================================================
   Penulis PDF dari model halaman
   ========================================================= */
D.makePdf = async function (doc, opt) {
  opt = opt || {};
  const P = await D.need('pdflib'); await D.need('fonts');
  const { PDFDocument, PDFName, PDFString, PDFHexString } = P;
  const pdf = await PDFDocument.create(), ctx = pdf.context;
  const fnt = {};                        /* kunci font → {ref, face, used:Map(gid→cp)} */
  let fseq = 0;
  const embedFace = face => {
    if (fnt[face.key]) return fnt[face.key];
    const ff = ctx.register(ctx.flateStream(face.bytes, { Length1: face.bytes.length }));
    const sc = 1000 / face.upm, bb = face.bbox.map(v => Math.round(v * sc));
    const name = face.key.replace(/[^A-Za-z0-9-]/g, '');
    const desc = ctx.register(ctx.obj({ Type: 'FontDescriptor', FontName: name, Flags: 32 + (face.ital ? 64 : 0), FontBBox: bb, ItalicAngle: face.ital || 0, Ascent: Math.round(face.asc * 1000), Descent: -Math.round(face.desc * 1000), CapHeight: Math.round(face.capH * 1000), StemV: 80, FontFile2: ff }));
    const o = { face, used: new Map(), tag: 'F' + (++fseq), name, desc }; fnt[face.key] = o; return o;
  };
  const finishFonts = () => {
    for (const o of Object.values(fnt)) {
      const face = o.face, gids = Array.from(o.used.keys()).sort((a, b) => a - b), W = [];
      for (const g of gids) W.push(g, [Math.round(face.adv[g] * 1000 / face.upm)]);
      const cid = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: o.name, CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 }, FontDescriptor: o.desc, W, CIDToGIDMap: 'Identity', DW: 1000 }));
      let cm = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n';
      for (let i = 0; i < gids.length; i += 100) {
        const ch = gids.slice(i, i + 100); cm += ch.length + ' beginbfchar\n';
        for (const g of ch) { const cp = o.used.get(g); let u = cp > 0xFFFF ? (0xD800 + ((cp - 0x10000) >> 10)).toString(16).padStart(4, '0') + (0xDC00 + ((cp - 0x10000) & 0x3FF)).toString(16).padStart(4, '0') : cp.toString(16).padStart(4, '0'); cm += '<' + g.toString(16).padStart(4, '0') + '> <' + u + '>\n'; }
        cm += 'endbfchar\n';
      }
      cm += 'endcmap CMapName currentdict /CMap defineresource pop end end';
      const tu = ctx.register(ctx.flateStream(enc.encode(cm)));
      o.ref = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: o.name, Encoding: 'Identity-H', DescendantFonts: [cid], ToUnicode: tu }));
      for (const pg of o.pages) {
        pg.node.normalizedEntries(); const R = pg.node.Resources(); let F = R.lookup(PDFName.of('Font'));
        if (!F) { F = ctx.obj({}); R.set(PDFName.of('Font'), F); }
        F.set(PDFName.of(o.tag), o.ref);
      }
    }
  };
  const imgCache = new Map();
  const n2 = v => (Math.round(v * 100) / 100).toString();
  const col = (h, op) => { const c = D.rgb(h); return n2(c[0] / 255) + ' ' + n2(c[1] / 255) + ' ' + n2(c[2] / 255) + ' ' + op; };
  const hexOf = n => n.toString(16).padStart(4, '0');
  for (const pg of doc.pages) {
    const page = pdf.addPage([pg.w, pg.h]), H = pg.h, ops = [];
    const Y = y => n2(H - y);
    if (pg.bg) ops.push('q ' + col(pg.bg, 'rg') + ' 0 0 ' + n2(pg.w) + ' ' + n2(pg.h) + ' re f Q');
    for (const e of pg.els) {
      if (e.k === 'r') {
        let s = 'q ';
        if (e.fill) s += col(e.fill, 'rg') + ' ';
        if (e.stroke) { s += col(e.stroke, 'RG') + ' ' + n2(e.sw || .75) + ' w '; if (e.dash) s += '[' + e.dash.map(n2).join(' ') + '] 0 d '; }
        const op = e.fill && e.stroke ? 'B' : e.fill ? 'f' : e.stroke ? 'S' : 'n';
        if (e.rot) { const a = e.rot * Math.PI / 180, cx = e.x + e.w / 2, cy = e.y + e.h / 2; s += n2(Math.cos(a)) + ' ' + n2(-Math.sin(a)) + ' ' + n2(Math.sin(a)) + ' ' + n2(Math.cos(a)) + ' ' + n2(cx) + ' ' + Y(cy) + ' cm ' + n2(-e.w / 2) + ' ' + n2(-e.h / 2) + ' ' + n2(e.w) + ' ' + n2(e.h) + ' re ' + op; }
        else if (e.r) { const r = Math.min(e.r, e.w / 2, e.h / 2), k = .5523 * r, x0 = e.x, x1 = e.x + e.w, y0 = H - e.y - e.h, y1 = H - e.y;
          s += n2(x0 + r) + ' ' + n2(y0) + ' m ' + n2(x1 - r) + ' ' + n2(y0) + ' l ' + n2(x1 - r + k) + ' ' + n2(y0) + ' ' + n2(x1) + ' ' + n2(y0 + r - k) + ' ' + n2(x1) + ' ' + n2(y0 + r) + ' c ' + n2(x1) + ' ' + n2(y1 - r) + ' l ' + n2(x1) + ' ' + n2(y1 - r + k) + ' ' + n2(x1 - r + k) + ' ' + n2(y1) + ' ' + n2(x1 - r) + ' ' + n2(y1) + ' c ' + n2(x0 + r) + ' ' + n2(y1) + ' l ' + n2(x0 + r - k) + ' ' + n2(y1) + ' ' + n2(x0) + ' ' + n2(y1 - r + k) + ' ' + n2(x0) + ' ' + n2(y1 - r) + ' c ' + n2(x0) + ' ' + n2(y0 + r) + ' l ' + n2(x0) + ' ' + n2(y0 + r - k) + ' ' + n2(x0 + r - k) + ' ' + n2(y0) + ' ' + n2(x0 + r) + ' ' + n2(y0) + ' c h ' + op; }
        else if (e.ell) { const rx = e.w / 2, ry = e.h / 2, cx = e.x + rx, cy = H - e.y - ry, kx = .5523 * rx, ky = .5523 * ry;
          s += n2(cx + rx) + ' ' + n2(cy) + ' m ' + n2(cx + rx) + ' ' + n2(cy + ky) + ' ' + n2(cx + kx) + ' ' + n2(cy + ry) + ' ' + n2(cx) + ' ' + n2(cy + ry) + ' c ' + n2(cx - kx) + ' ' + n2(cy + ry) + ' ' + n2(cx - rx) + ' ' + n2(cy + ky) + ' ' + n2(cx - rx) + ' ' + n2(cy) + ' c ' + n2(cx - rx) + ' ' + n2(cy - ky) + ' ' + n2(cx - kx) + ' ' + n2(cy - ry) + ' ' + n2(cx) + ' ' + n2(cy - ry) + ' c ' + n2(cx + kx) + ' ' + n2(cy - ry) + ' ' + n2(cx + rx) + ' ' + n2(cy - ky) + ' ' + n2(cx + rx) + ' ' + n2(cy) + ' c h ' + op; }
        else if (e.poly) { s += e.poly.map((p, i) => n2(p[0]) + ' ' + Y(p[1]) + (i ? ' l' : ' m')).join(' ') + ' h ' + op; }
        else s += n2(e.x) + ' ' + Y(e.y + e.h) + ' ' + n2(e.w) + ' ' + n2(e.h) + ' re ' + op;
        ops.push(s + ' Q');
      } else if (e.k === 'l') {
        let s = 'q ' + col(e.color || '#000000', 'RG') + ' ' + n2(Math.max(.1, e.sw || .75)) + ' w ';
        if (e.dash) s += '[' + e.dash.map(n2).join(' ') + '] 0 d ';
        ops.push(s + n2(e.x1) + ' ' + Y(e.y1) + ' m ' + n2(e.x2) + ' ' + Y(e.y2) + ' l S Q');
      } else if (e.k === 'i') {
        let im = imgCache.get(e.data);
        if (!im) { try { im = e.type === 'jpeg' ? await pdf.embedJpg(e.data) : await pdf.embedPng(e.data); } catch (x) { im = { fail: true }; } imgCache.set(e.data, im); }
        if (im.fail) { ops.push('q 0.9 g ' + n2(e.x) + ' ' + Y(e.y + e.h) + ' ' + n2(e.w) + ' ' + n2(e.h) + ' re f Q'); continue; }
        const key = page.node.newXObject('Im' + imgCache.size + '_' + (e.data.length % 997), im.ref);
        let cm;
        if (e.rot || e.flipH || e.flipV) { const a = (e.rot || 0) * Math.PI / 180, cx = e.x + e.w / 2, cy = e.y + e.h / 2, fx = e.flipH ? -1 : 1, fy = e.flipV ? -1 : 1; cm = n2(Math.cos(a) * e.w * fx) + ' ' + n2(-Math.sin(a) * e.w * fx) + ' ' + n2(Math.sin(a) * e.h * fy) + ' ' + n2(Math.cos(a) * e.h * fy) + ' ' + n2(cx - (Math.cos(a) * e.w * fx + Math.sin(a) * e.h * fy) / 2) + ' ' + n2(H - cy - (-Math.sin(a) * e.w * fx + Math.cos(a) * e.h * fy) / 2); }
        else cm = n2(e.w) + ' 0 0 ' + n2(e.h) + ' ' + n2(e.x) + ' ' + Y(e.y + e.h);
        let clip = '';
        if (e.clip) clip = n2(e.clip[0]) + ' ' + Y(e.clip[1] + e.clip[3]) + ' ' + n2(e.clip[2]) + ' ' + n2(e.clip[3]) + ' re W n ';
        ops.push('q ' + clip + cm + ' cm ' + String(key) + ' Do Q');
      } else if (e.k === 't') {
        const s0 = clean(e.s); if (!s0.trim() && !e.hl) continue;
        const face = D.face(e.fn, e.b, e.i), sz = e.size, w = e.w != null ? e.w : D.textW(e.fn, e.b, e.i, s0, sz) + (e.cs || 0) * s0.length;
        if (e.hl) ops.push('q ' + col(e.hl, 'rg') + ' ' + n2(e.x) + ' ' + Y(e.y + face.desc * sz) + ' ' + n2(w) + ' ' + n2((face.asc + face.desc) * sz) + ' re f Q');
        if (!s0.trim()) continue;
        /* pecah per font (glyph cadangan) */
        const segs = []; let cur = null;
        for (const ch of s0) { const cp = ch.codePointAt(0), r = D.glyphOf(face, cp); if (!cur || cur.f !== r.f) { cur = { f: r.f, a: [] }; segs.push(cur); } cur.a.push({ g: r.g, cp, sp: cp === 32 }); }
        let x = e.x; const rad = e.rot ? e.rot * Math.PI / 180 : 0, cs = Math.cos(rad), sn = Math.sin(rad);
        let s = 'q ' + col(e.color || '#000000', 'rg') + ' ';
        const sky = e.sup ? 0 : 0;
        s += 'BT\n' + (e.inv ? '3 Tr\n' : '');
        let dx = 0;
        for (const sg of segs) {
          const o = embedFace(sg.f); (o.pages = o.pages || new Set()).add(page);
          let arr = [], run = '';
          const flush = () => { if (run) { arr.push('<' + run + '>'); run = ''; } };
          let wseg = 0;
          for (const c of sg.a) {
            o.used.set(c.g, c.cp); run += hexOf(c.g); wseg += sg.f.adv[c.g] / sg.f.upm * sz + (e.cs || 0);
            const adj = (c.sp && e.sp ? e.sp : 0) - (e.cs || 0);
            if (adj) { flush(); arr.push(n2(-adj * 1000 / sz)); }
            if (c.sp && e.sp) wseg += e.sp;
          }
          flush();
          const px = e.x + dx * cs, py = e.y + dx * sn;
          s += n2(cs) + ' ' + n2(sn) + ' ' + n2(-sn) + ' ' + n2(cs) + ' ' + n2(px) + ' ' + Y(py) + ' Tm /' + o.tag + ' ' + n2(sz) + ' Tf ' + (e.cs ? n2(e.cs) + ' Tc ' : '') + '[' + arr.join(' ') + '] TJ\n';
          dx += wseg;
        }
        s += 'ET Q'; ops.push(s);
        const lw = Math.max(.5, sz / 18);
        if (e.u) ops.push('q ' + col(e.color || '#000000', 'RG') + ' ' + n2(lw) + ' w ' + n2(e.x) + ' ' + Y(e.y + sz * .12) + ' m ' + n2(e.x + w) + ' ' + Y(e.y + sz * .12) + ' l S Q');
        if (e.st) ops.push('q ' + col(e.color || '#000000', 'RG') + ' ' + n2(lw) + ' w ' + n2(e.x) + ' ' + Y(e.y - sz * .27) + ' m ' + n2(e.x + w) + ' ' + Y(e.y - sz * .27) + ' l S Q');
      }
    }
    page.node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream(enc.encode(ops.join('\n')))));
  }
  finishFonts();
  if (opt.title) pdf.setTitle(opt.title);
  pdf.setProducer('MultiCompres.Arts'); pdf.setCreator('MultiCompres.Arts');
  return await pdf.save({ useObjectStreams: true });
};
})();
