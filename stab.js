/* MultiCompres.Arts — Stabilizer video.
   Semua proses di browser (WebCodecs). Tanpa server.
   Alur: baca MP4 → analisis gerakan (pelacakan fitur) → hitung lintasan halus + anti-kedip
         → render ulang tiap frame (digeser/diputar/di-zoom) → encode → tulis MP4 (audio asli disalin tanpa diubah). */
(() => {
'use strict';

window.makeStabilizer = function (D) {
const { L, tick, Cancel, sleep, clamp } = D;

/* =========================================================
   Util byte / box
   ========================================================= */
const S4 = (u, p) => String.fromCharCode(u[p], u[p + 1], u[p + 2], u[p + 3]);
const u8slice = async (file, a, b) => new Uint8Array(await file.slice(a, b).arrayBuffer());
const u32 = n => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const u16 = n => new Uint8Array([(n >> 8) & 255, n & 255]);
const u64 = n => { const hi = Math.floor(n / 4294967296), lo = n % 4294967296; const o = new Uint8Array(8); o.set(u32(hi), 0); o.set(u32(lo), 4); return o; };
const ascii = s => Uint8Array.from(String(s), c => c.charCodeAt(0));
const zeros = n => new Uint8Array(n);
function cat(...a) {
  const flat = [];
  for (const x of a) { if (Array.isArray(x)) flat.push(Uint8Array.from(x)); else flat.push(x); }
  let n = 0; for (const x of flat) n += x.length;
  const o = new Uint8Array(n); let q = 0; for (const x of flat) { o.set(x, q); q += x.length; }
  return o;
}
function joinU8(arr) {
  let n = 0; for (const x of arr) n += x.length;
  const o = new Uint8Array(n); let q = 0; for (const x of arr) { o.set(x, q); q += x.length; }
  return o;
}
const box = (type, ...p) => { const b = cat(...p); return cat(u32(8 + b.length), ascii(type), b); };
const fbox = (type, ver, flags, ...p) => box(type, [ver, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255], ...p);

function* kids(u, dv, s, e) {
  let p = s;
  while (p + 8 <= e) {
    let sz = dv.getUint32(p), hl = 8; const t = S4(u, p + 4);
    if (sz === 1) { sz = dv.getUint32(p + 8) * 4294967296 + dv.getUint32(p + 12); hl = 16; } else if (sz === 0) sz = e - p;
    if (sz < hl || p + sz > e) return;
    yield { t, s: p + hl, e: p + sz, b: p };
    p += sz;
  }
}
const kid = (u, dv, b, t) => { for (const k of kids(u, dv, b.s, b.e)) if (k.t === t) return k; return null; };
const kpath = (u, dv, b, ...ts) => { let c = b; for (const t of ts) { c = kid(u, dv, c, t); if (!c) return null; } return c; };

/* =========================================================
   Baca MP4 / MOV / M4V / 3GP
   ========================================================= */
function buildTable(u, dv, stbl) {
  const g = n => kid(u, dv, stbl, n);
  const stsz = g('stsz'), stsc = g('stsc'), stco = g('stco') || g('co64'), stts = g('stts');
  if (!stsz || !stsc || !stco || !stts) return null;
  const co64 = !g('stco');
  const n = dv.getUint32(stsz.s + 8), fixed = dv.getUint32(stsz.s + 4);
  const size = new Uint32Array(n);
  for (let i = 0; i < n; i++) size[i] = fixed || dv.getUint32(stsz.s + 12 + i * 4);
  const scN = dv.getUint32(stsc.s + 4), scF = [], scS = [];
  for (let i = 0; i < scN; i++) { scF.push(dv.getUint32(stsc.s + 8 + i * 12)); scS.push(dv.getUint32(stsc.s + 12 + i * 12)); }
  const nCh = dv.getUint32(stco.s + 4);
  const off = new Float64Array(n);
  let si = 0, j = 0;
  for (let c = 0; c < nCh && si < n; c++) {
    while (j + 1 < scN && scF[j + 1] <= c + 1) j++;
    let o = co64 ? dv.getUint32(stco.s + 8 + c * 8) * 4294967296 + dv.getUint32(stco.s + 12 + c * 8) : dv.getUint32(stco.s + 8 + c * 4);
    for (let k = 0; k < scS[j] && si < n; k++) { off[si] = o; o += size[si]; si++; }
  }
  const dts = new Float64Array(n), sttsN = dv.getUint32(stts.s + 4), runs = [];
  let q = 0, d = 0;
  for (let r = 0; r < sttsN; r++) {
    const cnt = dv.getUint32(stts.s + 8 + r * 8), dl = dv.getUint32(stts.s + 12 + r * 8);
    runs.push([cnt, dl]);
    for (let k = 0; k < cnt && q < n; k++) { dts[q++] = d; d += dl; }
  }
  while (q < n) dts[q++] = d;
  const pts = Float64Array.from(dts), ctts = g('ctts');
  if (ctts) {
    const cn = dv.getUint32(ctts.s + 4); let k = 0;
    for (let r = 0; r < cn; r++) {
      const cnt = dv.getUint32(ctts.s + 8 + r * 8), of = dv.getInt32(ctts.s + 12 + r * 8);
      for (let m = 0; m < cnt && k < n; m++) pts[k++] += of;
    }
  }
  let key = null;
  const stss = g('stss');
  if (stss) { key = new Uint8Array(n); const kn = dv.getUint32(stss.s + 4); for (let r = 0; r < kn; r++) { const i = dv.getUint32(stss.s + 8 + r * 4) - 1; if (i >= 0 && i < n) key[i] = 1; } }
  let bytes = 0; for (let i = 0; i < n; i++) bytes += size[i];
  return { n, size, off, dts, pts, key, runs, bytes };
}

function hevcString(tag, c) {
  const sp = c[1] >> 6, tier = (c[1] >> 5) & 1, pidc = c[1] & 31;
  let compat = ((c[2] << 24) | (c[3] << 16) | (c[4] << 8) | c[5]) >>> 0, r = 0;
  for (let i = 0; i < 32; i++) { r = (r << 1) | (compat & 1); compat >>>= 1; }
  r >>>= 0;
  const cons = Array.from(c.slice(6, 12)); while (cons.length && cons[cons.length - 1] === 0) cons.pop();
  return tag + '.' + ['', 'A', 'B', 'C'][sp] + pidc + '.' + r.toString(16) + '.' + (tier ? 'H' : 'L') + c[12] + cons.map(b => '.' + b.toString(16).toUpperCase()).join('');
}

async function readMp4(file) {
  const size = file.size; let pos = 0, moov = null, frag = false;
  while (pos + 8 <= size) {
    const h = await u8slice(file, pos, Math.min(size, pos + 16)), dv = new DataView(h.buffer);
    let bs = dv.getUint32(0), hl = 8; const t = S4(h, 4);
    if (bs === 1) { if (h.length < 16) break; bs = dv.getUint32(8) * 4294967296 + dv.getUint32(12); hl = 16; } else if (bs === 0) bs = size - pos;
    if (bs < hl) break;
    if (t === 'moov') { if (bs > 700 * 1048576) throw new Error(L('Struktur file video terlalu besar.', 'The video structure is too large.')); moov = await u8slice(file, pos + hl, pos + bs); }
    if (t === 'moof') frag = true;
    pos += bs;
  }
  if (!moov) throw new Error(L('File ini bukan MP4/MOV yang valid (data "moov" tidak ditemukan).', 'This is not a valid MP4/MOV file (the "moov" data was not found).'));
  if (frag) throw new Error(L('MP4 jenis fragmen (fMP4) belum didukung stabilizer.', 'Fragmented MP4 (fMP4) is not supported by the stabilizer yet.'));
  const u = moov, dv = new DataView(u.buffer, u.byteOffset, u.byteLength), root = { s: 0, e: u.length };
  const tracks = [];
  for (const tr of kids(u, dv, root.s, root.e)) {
    if (tr.t !== 'trak') continue;
    const mdia = kid(u, dv, tr, 'mdia'), tkhd = kid(u, dv, tr, 'tkhd'); if (!mdia || !tkhd) continue;
    const mdhd = kid(u, dv, mdia, 'mdhd'), hdlr = kid(u, dv, mdia, 'hdlr'), stbl = kpath(u, dv, mdia, 'minf', 'stbl');
    if (!mdhd || !hdlr || !stbl) continue;
    const type = S4(u, hdlr.s + 8), v1 = u[mdhd.s] === 1;
    const ts = v1 ? dv.getUint32(mdhd.s + 20) : dv.getUint32(mdhd.s + 12);
    const stsd = kid(u, dv, stbl, 'stsd'); if (!stsd) continue;
    const entry = { s: stsd.s + 8, e: Math.min(stsd.e, stsd.s + 8 + dv.getUint32(stsd.s + 8)) };
    const fourcc = S4(u, entry.s + 4), table = buildTable(u, dv, stbl); if (!table) continue;
    const t = { type, ts, fourcc, table, entryBytes: u.slice(entry.s, entry.e) };
    if (type === 'vide') {
      const m = tkhd.s + (u[tkhd.s] === 1 ? 52 : 40);
      const a = dv.getInt32(m) / 65536, b = dv.getInt32(m + 4) / 65536;
      t.matrix = u.slice(m, m + 36);
      t.rot = ((Math.round(Math.atan2(b, a) * 180 / Math.PI / 90) * 90) % 360 + 360) % 360;
      t.w = dv.getUint16(entry.s + 8 + 24); t.h = dv.getUint16(entry.s + 8 + 26);
      t.cfg = {};
      const cs = entry.s + 8 + 78;
      for (const k of kids(u, dv, cs, entry.e)) {
        if (k.t === 'avcC' || k.t === 'hvcC' || k.t === 'vpcC' || k.t === 'av1C') t.cfg[k.t] = u.slice(k.s, k.e);
        if (k.t === 'colr' && S4(u, k.s) === 'nclx') t.transfer = dv.getUint16(k.s + 6);
      }
    } else if (type === 'soun') {
      t.sr = dv.getUint32(entry.s + 8 + 24) >>> 16; t.ch = dv.getUint16(entry.s + 8 + 16);
    }
    tracks.push(t);
  }
  const v = tracks.find(t => t.type === 'vide'); if (!v) throw new Error(L('Tidak ada trek video di file ini.', 'No video track in this file.'));
  return { v, a: tracks.find(t => t.type === 'soun') || null };
}

function decoderConfig(v) {
  const f = v.fourcc, c = v.cfg;
  if ((f === 'avc1' || f === 'avc3') && c.avcC) {
    const a = c.avcC, h2 = x => x.toString(16).padStart(2, '0');
    return { codec: 'avc1.' + h2(a[1]) + h2(a[2]) + h2(a[3]), description: c.avcC, name: 'H.264' };
  }
  if ((f === 'hvc1' || f === 'hev1') && c.hvcC) return { codec: hevcString(f, c.hvcC), description: c.hvcC, name: 'H.265' };
  if (f === 'vp09' && c.vpcC) { const p = c.vpcC; return { codec: 'vp09.' + String(p[4]).padStart(2, '0') + '.' + String(p[5]).padStart(2, '0') + '.' + String(p[6] >> 4).padStart(2, '0'), name: 'VP9' }; }
  if (f === 'av01' && c.av1C) {
    const p = c.av1C, prof = p[1] >> 5, lvl = p[1] & 31, tier = p[2] >> 7, hbd = (p[2] >> 6) & 1;
    return { codec: 'av01.' + prof + '.' + String(lvl).padStart(2, '0') + (tier ? 'H' : 'M') + '.' + (hbd ? '10' : '08'), description: p, name: 'AV1' };
  }
  return null;
}

/* =========================================================
   Baca sampel & decode video (WebCodecs)
   ========================================================= */
async function readSamples(file, tb, a, b) {
  let lo = Infinity, hi = 0, tot = 0;
  for (let i = a; i < b; i++) { const o = tb.off[i]; if (o < lo) lo = o; const e = o + tb.size[i]; if (e > hi) hi = e; tot += tb.size[i]; }
  if (hi - lo <= tot * 2 + 262144) {
    const buf = new Uint8Array(await file.slice(lo, hi).arrayBuffer()), out = [];
    for (let i = a; i < b; i++) out.push(buf.subarray(tb.off[i] - lo, tb.off[i] - lo + tb.size[i]));
    return out;
  }
  return Promise.all(Array.from({ length: b - a }, (_, k) => u8slice(file, tb.off[a + k], tb.off[a + k] + tb.size[a + k])));
}
function batchEnd(tb, a, maxN, maxBytes) {
  let b = a, by = 0;
  while (b < tb.n && b - a < maxN && (by < maxBytes || b === a)) { by += tb.size[b]; b++; }
  return b;
}

async function* decodeFrames(file, v, cfg, ctrl) {
  const tb = v.table, out = []; let err = null, wake = null, done = false, flushed = false;
  const notify = () => { if (wake) { const w = wake; wake = null; w(); } };
  const dec = new VideoDecoder({ output: f => { out.push(f); notify(); }, error: e => { try { e.dec = true; } catch (x) { /* abaikan */ } err = e; notify(); } });
  dec.configure(cfg);
  const prep = a => { const b = batchEnd(tb, a, 12, 3 * 1048576); return readSamples(file, tb, a, b).then(data => ({ a, b, data })); };
  let pend = tb.n ? prep(0) : null;
  try {
    for (;;) {
      if (ctrl.cancelled) throw new Cancel();
      if (err) throw err;
      if (out.length) { yield out.shift(); continue; }
      if (pend && dec.decodeQueueSize < 10) {
        const { a, b, data } = await pend;
        pend = b < tb.n ? prep(b) : null;
        for (let i = a; i < b; i++) {
          const nxt = i + 1 < tb.n ? tb.pts[i + 1] - tb.pts[i] : 0;
          dec.decode(new EncodedVideoChunk({ type: !tb.key || tb.key[i] ? 'key' : 'delta', timestamp: Math.round(tb.pts[i] * 1e6 / v.ts), duration: Math.max(0, Math.round(nxt * 1e6 / v.ts)), data: data[i - a] }));
        }
        continue;
      }
      if (!pend && !flushed) { flushed = true; dec.flush().then(() => { done = true; notify(); }, e => { try { e.dec = true; } catch (x) { /* abaikan */ } err = e; notify(); }); continue; }
      if (done && !out.length) break;
      await new Promise(r => { wake = r; setTimeout(r, 40); });
    }
  } finally {
    try { dec.close(); } catch (e) { /* abaikan */ }
    for (const f of out) { try { f.close(); } catch (e) { /* abaikan */ } }
  }
}

/* =========================================================
   Pelacak gerakan: fitur sudut + Lucas-Kanade piramida + RANSAC (similaritas)
   ========================================================= */
const LV = 4, WIN = 4, NW = (2 * WIN + 1) * (2 * WIN + 1), CR = 3;
function makeSet(w, h) {
  const lv = []; let cw = w, ch = h;
  for (let l = 0; l < LV; l++) { lv.push({ w: cw, h: ch, g: new Float32Array(cw * ch), gx: new Float32Array(cw * ch), gy: new Float32Array(cw * ch) }); cw >>= 1; ch >>= 1; }
  return lv;
}
function fillSet(set, gray) {
  set[0].g.set(gray);
  for (let l = 1; l < LV; l++) {
    const p = set[l - 1], c = set[l], w = c.w, h = c.h, pw = p.w;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 2 * y * pw + 2 * x; c.g[y * w + x] = (p.g[i] + p.g[i + 1] + p.g[i + pw] + p.g[i + pw + 1]) * .25; }
  }
  for (let l = 0; l < LV; l++) {
    const c = set[l], w = c.w, h = c.h, g = c.g, gx = c.gx, gy = c.gy;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; gx[i] = (g[i + 1] - g[i - 1]) * .5; gy[i] = (g[i + w] - g[i - w]) * .5; }
  }
}
const bil = (g, w, x, y) => { const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * w + x0; return (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + w] * (1 - fx) + g[i + w + 1] * fx) * fy; };

function Tracker(aw, ah) {
  const sets = [makeSet(aw, ah), makeSet(aw, ah)]; let cur = 0, has = false;
  const T = new Float32Array(NW), IXs = new Float32Array(NW), IYs = new Float32Array(NW);
  const W1 = aw + 1, I_xx = new Float64Array(W1 * (ah + 1)), I_yy = new Float64Array(W1 * (ah + 1)), I_xy = new Float64Array(W1 * (ah + 1));
  const MAXP = 400, px = new Float32Array(MAXP), py = new Float32Array(MAXP), qx = new Float32Array(MAXP), qy = new Float32Array(MAXP);
  let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  function select(set) {
    const L0 = set[0], w = L0.w, h = L0.h, gx = L0.gx, gy = L0.gy;
    for (let y = 0; y < h; y++) {
      let a = 0, b = 0, c = 0;
      for (let x = 0; x < w; x++) {
        const i = y * w + x, ex = gx[i], ey = gy[i]; a += ex * ex; b += ey * ey; c += ex * ey;
        const j = (y + 1) * W1 + x + 1, k = y * W1 + x + 1;
        I_xx[j] = I_xx[k] + a; I_yy[j] = I_yy[k] + b; I_xy[j] = I_xy[k] + c;
      }
    }
    const margin = WIN + CR + 8, cell = 22, cols = Math.max(1, Math.floor((w - 2 * margin) / cell)), rows = Math.max(1, Math.floor((h - 2 * margin) / cell));
    const cw = (w - 2 * margin) / cols, chh = (h - 2 * margin) / rows, cand = [], area = (2 * CR + 1) * (2 * CR + 1);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      let best = -1, bx = 0, by = 0;
      const x0 = Math.floor(margin + c * cw), x1 = Math.floor(margin + (c + 1) * cw), y0 = Math.floor(margin + r * chh), y1 = Math.floor(margin + (r + 1) * chh);
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
        const A = (y + CR + 1) * W1, B = (y - CR) * W1, xa = x + CR + 1, xb = x - CR;
        const sxx = (I_xx[A + xa] - I_xx[B + xa] - I_xx[A + xb] + I_xx[B + xb]) / area, syy = (I_yy[A + xa] - I_yy[B + xa] - I_yy[A + xb] + I_yy[B + xb]) / area, sxy = (I_xy[A + xa] - I_xy[B + xa] - I_xy[A + xb] + I_xy[B + xb]) / area;
        const lam = ((sxx + syy) - Math.sqrt((sxx - syy) * (sxx - syy) + 4 * sxy * sxy)) * .5;
        if (lam > best) { best = lam; bx = x; by = y; }
      }
      if (best > 0) cand.push([best, bx, by]);
    }
    if (!cand.length) return 0;
    const sorted = cand.map(c => c[0]).sort((a, b) => a - b), med = sorted[sorted.length >> 1], thr = Math.max(6, med * .12);
    let n = 0;
    for (const c of cand) if (c[0] >= thr && n < MAXP) { px[n] = c[1]; py[n] = c[2]; n++; }
    return n;
  }

  function track(prev, curr, n) {
    let m = 0;
    for (let p = 0; p < n; p++) {
      let dx = 0, dy = 0, ok = true;
      for (let l = LV - 1; l >= 0 && ok; l--) {
        const sc = 1 << l, P = prev[l], C = curr[l], w = P.w, h = P.h;
        if (l < LV - 1) { dx *= 2; dy *= 2; }
        const cx = px[p] / sc, cy = py[p] / sc;
        if (cx - WIN - 1 < 0 || cy - WIN - 1 < 0 || cx + WIN + 2 >= w || cy + WIN + 2 >= h) { if (l === 0) ok = false; continue; }
        let gxx = 0, gxy = 0, gyy = 0, k = 0;
        for (let j = -WIN; j <= WIN; j++) for (let i = -WIN; i <= WIN; i++, k++) {
          const x = cx + i, y = cy + j; T[k] = bil(P.g, w, x, y); const ix = bil(P.gx, w, x, y), iy = bil(P.gy, w, x, y); IXs[k] = ix; IYs[k] = iy; gxx += ix * ix; gxy += ix * iy; gyy += iy * iy;
        }
        const det = gxx * gyy - gxy * gxy;
        if (det < 1e-2 * NW || gxx + gyy < 1) { if (l === 0) ok = false; continue; }
        const inv = 1 / det;
        for (let it = 0; it < 8; it++) {
          let b1 = 0, b2 = 0; k = 0;
          for (let j = -WIN; j <= WIN && ok; j++) for (let i = -WIN; i <= WIN; i++, k++) {
            const x = cx + dx + i, y = cy + dy + j;
            if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) { ok = false; break; }
            const e = T[k] - bil(C.g, w, x, y); b1 += IXs[k] * e; b2 += IYs[k] * e;
          }
          if (!ok) break;
          const ddx = (gyy * b1 - gxy * b2) * inv, ddy = (gxx * b2 - gxy * b1) * inv;
          dx += ddx; dy += ddy;
          if (ddx * ddx + ddy * ddy < 4e-4) break;
        }
      }
      if (ok && Math.abs(dx) < aw * .4 && Math.abs(dy) < ah * .4) { qx[m] = px[p] - aw / 2 + dx; qy[m] = py[p] - ah / 2 + dy; px[m] = px[p] - aw / 2; py[m] = py[p] - ah / 2; m++; }
    }
    return m;
  }

  /* similaritas kompleks q = a*p + t, RANSAC + kuadrat terkecil */
  function fit(m) {
    if (m < 6) return null;
    let bestN = 0, bar = 1, bai = 0, btx = 0, bty = 0;
    const thr = 1.4, thr2 = thr * thr;
    for (let it = 0; it < 90; it++) {
      const i = (rnd() * m) | 0, j = (rnd() * m) | 0; if (i === j) continue;
      const dpx = px[j] - px[i], dpy = py[j] - py[i], den = dpx * dpx + dpy * dpy; if (den < 400) continue;
      const dqx = qx[j] - qx[i], dqy = qy[j] - qy[i];
      const ar = (dqx * dpx + dqy * dpy) / den, ai = (dqy * dpx - dqx * dpy) / den;
      const tx = qx[i] - (ar * px[i] - ai * py[i]), ty = qy[i] - (ar * py[i] + ai * px[i]);
      let c = 0;
      for (let k = 0; k < m; k++) { const ex = ar * px[k] - ai * py[k] + tx - qx[k], ey = ai * px[k] + ar * py[k] + ty - qy[k]; if (ex * ex + ey * ey < thr2) c++; }
      if (c > bestN) { bestN = c; bar = ar; bai = ai; btx = tx; bty = ty; }
    }
    if (bestN < 5) return null;
    let ar = bar, ai = bai, tx = btx, ty = bty, inl = bestN;
    for (let rep = 0; rep < 2; rep++) {
      let sx = 0, sy = 0, tx2 = 0, ty2 = 0, c = 0;
      const ids = [];
      for (let k = 0; k < m; k++) { const ex = ar * px[k] - ai * py[k] + tx - qx[k], ey = ai * px[k] + ar * py[k] + ty - qy[k]; if (ex * ex + ey * ey < thr2) { ids.push(k); sx += px[k]; sy += py[k]; tx2 += qx[k]; ty2 += qy[k]; c++; } }
      if (c < 5) break;
      sx /= c; sy /= c; tx2 /= c; ty2 /= c;
      let nr = 0, ni = 0, dn = 0;
      for (const k of ids) { const ax = px[k] - sx, ay = py[k] - sy, bx = qx[k] - tx2, by = qy[k] - ty2; nr += ax * bx + ay * by; ni += ax * by - ay * bx; dn += ax * ax + ay * ay; }
      if (dn < 1e-6) break;
      ar = nr / dn; ai = ni / dn; tx = tx2 - (ar * sx - ai * sy); ty = ty2 - (ai * sx + ar * sy); inl = c;
    }
    const s = Math.hypot(ar, ai), th = Math.atan2(ai, ar);
    if (Math.abs(s - 1) > .06 || Math.abs(th) > .14) return null;
    return { ar, ai, tx, ty, inl };
  }

  /* gray: Float32Array (ternormalisasi). Hasil: gerak prev→curr dalam piksel analisis */
  this.push = function (gray) {
    const nxt = cur ^ 1; fillSet(sets[nxt], gray);
    const res = { ar: 1, ai: 0, tx: 0, ty: 0, cut: false, inl: 0, tot: 0, mad: 0 };
    if (has) {
      const A = sets[cur][2].g, B = sets[nxt][2].g; let s = 0; for (let i = 0; i < A.length; i++) s += Math.abs(A[i] - B[i]);
      res.mad = s / A.length;
      const n = select(sets[cur]), m = track(sets[cur], sets[nxt], n), f = fit(m);
      res.tot = m;
      if (f) { res.ar = f.ar; res.ai = f.ai; res.tx = f.tx; res.ty = f.ty; res.inl = f.inl; }
      const ratio = m ? res.inl / m : 0;
      if (res.mad > 42 || (res.mad > 16 && ratio < .35)) res.cut = true;
      if (res.cut) { res.ar = 1; res.ai = 0; res.tx = 0; res.ty = 0; }
    }
    cur = nxt; has = true; return res;
  };
}

/* =========================================================
   Lintasan: pemulusan, zoom, anti-kedip
   ========================================================= */
function gsmooth(a, s, e, sigma) {
  const n = e - s, out = new Float64Array(n);
  if (n < 2 || sigma < 1.2) { for (let i = 0; i < n; i++) out[i] = a[s + i]; return out; }
  let w = Math.round(Math.sqrt(4 * sigma * sigma + 1)); if (!(w & 1)) w++;
  const h = (w - 1) >> 1, pad = 3 * h, N = n + 2 * pad;
  let P = new Float64Array(N), Q = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const j = i - pad; let v;
    if (j < 0) { const m = Math.min(-j, n - 1); v = 2 * a[s] - a[s + m]; }
    else if (j >= n) { const m = Math.min(j - (n - 1), n - 1); v = 2 * a[e - 1] - a[e - 1 - m]; }
    else v = a[s + j];
    P[i] = v;
  }
  for (let pass = 0; pass < 3; pass++) {
    let acc = 0; for (let i = 0; i < w; i++) acc += P[i];
    Q[h] = acc / w;
    for (let i = h + 1; i < N - h; i++) { acc += P[i + h] - P[i - h - 1]; Q[i] = acc / w; }
    const t = P; P = Q; Q = t;
  }
  for (let i = 0; i < n; i++) out[i] = P[pad + i];
  return out;
}

/* zoom minimum agar tidak ada tepi kosong. W: x' = Aw*x + Tw (koordinat berpusat di tengah) */
function zoomNeed(ar, ai, tx, ty, hw, hh) {
  const m2 = ar * ar + ai * ai; if (m2 < 1e-9) return 99;
  const ir = ar / m2, ii = -ai / m2;                       // 1/Aw
  const pxr = -(tx * ir - ty * ii), pyr = -(tx * ii + ty * ir); // -Tw/Aw
  let umax = Infinity;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const cx = sx * hw, cy = sy * hh, rx = cx * ir - cy * ii, ry = cx * ii + cy * ir;
    for (const [p, r, lim] of [[pxr, rx, hw], [pyr, ry, hh]]) {
      if (Math.abs(r) < 1e-12) { if (Math.abs(p) > lim) return 99; continue; }
      const ub = r > 0 ? (lim - p) / r : (-lim - p) / r;
      if (ub < umax) umax = ub;
    }
  }
  if (!(umax > 0)) return 99;
  return Math.max(1, 1 / umax);
}

function buildPlan(M, fps, o, vw, vh) {
  const n = M.n, hw = vw / 2, hh = vh / 2;
  const cut = M.cut, segs = []; let s0 = 0;
  for (let i = 1; i < n; i++) if (cut[i]) { segs.push([s0, i]); s0 = i; }
  if (n) segs.push([s0, n]);
  const TX = new Float64Array(n), TY = new Float64Array(n), TH = new Float64Array(n), LS = new Float64Array(n);
  for (const [s, e] of segs) {
    let Ar = 1, Ai = 0, Tx = 0, Ty = 0, th0 = 0;
    for (let i = s; i < e; i++) {
      if (i > s) {
        const ar = M.ar[i], ai = M.ai[i];
        const nAr = ar * Ar - ai * Ai, nAi = ar * Ai + ai * Ar, nTx = ar * Tx - ai * Ty + M.tx[i], nTy = ar * Ty + ai * Tx + M.ty[i];
        Ar = nAr; Ai = nAi; Tx = nTx; Ty = nTy;
        const nrm = Math.hypot(Ar, Ai); if (nrm > 0) { /* skala dibiarkan; dipulas lewat log */ }
      }
      let th = Math.atan2(Ai, Ar); while (th - th0 > Math.PI) th -= 2 * Math.PI; while (th - th0 < -Math.PI) th += 2 * Math.PI; th0 = th;
      TX[i] = Tx; TY[i] = Ty; TH[i] = th; LS[i] = .5 * Math.log(Ar * Ar + Ai * Ai);
    }
  }
  const sigma = Math.max(0.1, .1 * Math.pow(40, clamp(o.smooth, 0, 100) / 100)) * fps;
  const str = clamp(o.strength, 0, 100) / 100;
  const out = { n, ar: new Float32Array(n), ai: new Float32Array(n), tx: new Float32Array(n), ty: new Float32Array(n), z: new Float32Array(n).fill(1), gain: new Float32Array(n).fill(1) };
  const zmax = o.zoom === 'none' ? 1e9 : Math.max(1.02, o.maxZoom || 1.2);
  const zraw = new Float32Array(n).fill(1);
  const Wf = (i, f, dtx, dty, dth, dls) => {
    const k = Math.exp(dls * f), ar = k * Math.cos(dth * f), ai = k * Math.sin(dth * f);
    return [ar, ai, TX[i] + dtx * f - (ar * TX[i] - ai * TY[i]), TY[i] + dty * f - (ar * TY[i] + ai * TX[i])];
  };
  for (const [s, e] of segs) {
    /* 1) redam getaran: buang komponen cepat (frekuensi tinggi) sebanyak 'vib' */
    const m0 = e - s, vib = clamp(o.vib == null ? 0 : o.vib, 0, 100) / 100, sv = ({ light: .06, mid: .15, heavy: .35 }[o.vibType] || .15) * fps;
    const vb = A => { const g = vib > 0 ? gsmooth(A, s, e, sv) : null, r = new Float64Array(m0); for (let q = 0; q < m0; q++) r[q] = vib > 0 ? A[s + q] + vib * (g[q] - A[s + q]) : A[s + q]; return r; };
    const vx = vb(TX), vy = vb(TY), vth = vb(TH), vls = vb(LS);
    /* 2) haluskan gerakan kamera yang lebih lambat */
    const sx = gsmooth(vx, 0, m0, sigma), sy = gsmooth(vy, 0, m0, sigma), sth = gsmooth(vth, 0, m0, sigma), sls = gsmooth(vls, 0, m0, sigma);
    for (let i = s; i < e; i++) {
      const k = i - s, dtx = vx[k] + str * (sx[k] - vx[k]) - TX[i], dty = vy[k] + str * (sy[k] - vy[k]) - TY[i], dth = o.rot ? vth[k] + str * (sth[k] - vth[k]) - TH[i] : 0, dls = o.rot ? vls[k] + str * (sls[k] - vls[k]) - LS[i] : 0;
      let f = 1, w = Wf(i, 1, dtx, dty, dth, dls), z = zoomNeed(w[0], w[1], w[2], w[3], hw, hh);
      if (o.zoom !== 'none' && z > zmax) {
        let lo = 0, hi = 1;
        for (let it = 0; it < 14; it++) { const mid = (lo + hi) / 2, ww = Wf(i, mid, dtx, dty, dth, dls); if (zoomNeed(ww[0], ww[1], ww[2], ww[3], hw, hh) <= zmax) lo = mid; else hi = mid; }
        f = lo; w = Wf(i, f, dtx, dty, dth, dls); z = Math.min(zmax, zoomNeed(w[0], w[1], w[2], w[3], hw, hh));
      }
      out.ar[i] = w[0]; out.ai[i] = w[1]; out.tx[i] = w[2]; out.ty[i] = w[3]; zraw[i] = z;
    }
    if (o.zoom !== 'none') {
      const R = Math.max(4, Math.round(sigma * 1.2)), m = e - s, mx = new Float32Array(m);
      for (let k = 0; k < m; k++) { let b = 1; for (let j = Math.max(0, k - R); j <= Math.min(m - 1, k + R); j++) if (zraw[s + j] > b) b = zraw[s + j]; mx[k] = b; }
      for (let k = 0; k < m; k++) { let sum = 0, c = 0; for (let j = Math.max(0, k - R); j <= Math.min(m - 1, k + R); j++) { sum += mx[j]; c++; } out.z[s + k] = Math.max(zraw[s + k], sum / c); }
    }
  }
  /* anti-kedip: ratakan kecerahan rata-rata antar-frame */
  const amt = clamp(o.deflick, 0, 100) / 100;
  if (amt > 0) {
    const lg = new Float64Array(n); for (let i = 0; i < n; i++) lg[i] = Math.log(Math.max(2, M.lum[i]));
    const sg = Math.max(1.5, .75 * fps);
    for (const [s, e] of segs) {
      const sm = gsmooth(lg, s, e, sg);
      for (let i = s; i < e; i++) out.gain[i] = Math.exp(clamp(amt * (sm[i - s] - lg[i]), -.45, .45));
    }
  }
  out.segments = segs.length;
  return out;
}

/* =========================================================
   Penulis MP4 (faststart, audio disalin apa adanya)
   ========================================================= */
function buildMp4(V, A) {
  const TSV = 90000;
  const nV = V.sizes.length;
  /* durasi & dts video (skala TSV) */
  const dtsV = new Float64Array(nV), ptsT = V.pts.map(p => Math.round(p * TSV / 1e6));
  let mono = true; for (let i = 1; i < nV; i++) if (ptsT[i] < ptsT[i - 1]) { mono = false; break; }
  let shift = 0;
  if (mono) for (let i = 0; i < nV; i++) dtsV[i] = ptsT[i];
  else {
    let mxT = -Infinity, mnT = Infinity; for (let i = 0; i < nV; i++) { if (ptsT[i] > mxT) mxT = ptsT[i]; if (ptsT[i] < mnT) mnT = ptsT[i]; }
    const dur = Math.max(1, Math.round((mxT - mnT) / Math.max(1, nV - 1)));
    for (let i = 0; i < nV; i++) { dtsV[i] = i * dur; shift = Math.max(shift, dtsV[i] - ptsT[i]); }
  }
  const durV = new Uint32Array(nV);
  for (let i = 0; i < nV; i++) durV[i] = i + 1 < nV ? Math.max(1, dtsV[i + 1] - dtsV[i]) : (nV > 1 ? durV[i - 1] : Math.round(TSV / 30));
  if (nV > 1) durV[nV - 1] = durV[nV - 2];
  let totV = 0; for (let i = 0; i < nV; i++) totV += durV[i];
  const vBytes = V.blob.size, aBytes = A ? A.bytes : 0;
  /* potong menjadi chunk per ±1 detik, interleaved */
  const vCh = [], aCh = [];
  { let st = 0; for (let i = 1; i <= nV; i++) if (i === nV || dtsV[i] - dtsV[st] >= TSV) { vCh.push([st, i - st]); st = i; } }
  if (A) { let st = 0; for (let i = 1; i <= A.n; i++) if (i === A.n || A.dts[i] - A.dts[st] >= A.ts) { aCh.push([st, i - st]); st = i; } }
  const order = [];
  vCh.forEach((c, k) => order.push({ t: V.pts[c[0]] / 1e6 - 0, tr: 0, k }));
  aCh.forEach((c, k) => order.push({ t: A.dts[c[0]] / A.ts, tr: 1, k }));
  order.sort((x, y) => x.t - y.t || x.tr - y.tr);
  const vCum = new Float64Array(nV + 1); for (let i = 0; i < nV; i++) vCum[i + 1] = vCum[i] + V.sizes[i];
  const aCum = A ? new Float64Array(A.n + 1) : null; if (A) for (let i = 0; i < A.n; i++) aCum[i + 1] = aCum[i] + A.sizes[i];

  const ftyp = box('ftyp', ascii('isom'), u32(512), ascii('isom'), ascii('iso2'), ascii(V.brand), ascii('mp41'));
  const mkMoov = (base) => {
    /* offset chunk */
    let pos = base; const vOff = new Array(vCh.length), aOff = new Array(aCh.length);
    for (const o of order) {
      if (o.tr === 0) { const [a, c] = vCh[o.k]; vOff[o.k] = pos; pos += vCum[a + c] - vCum[a]; }
      else { const [a, c] = aCh[o.k]; aOff[o.k] = pos; pos += aCum[a + c] - aCum[a]; }
    }
    const use64 = (base + vBytes + aBytes) > 4e9;
    const co = arr => { const b = new Uint8Array(arr.length * (use64 ? 8 : 4)); arr.forEach((v, i) => b.set(use64 ? u64(v) : u32(v), i * (use64 ? 8 : 4))); return fbox(use64 ? 'co64' : 'stco', 0, 0, u32(arr.length), b); };
    const stscOf = chs => { const ents = []; let last = -1; chs.forEach((c, i) => { if (c[1] !== last) { ents.push([i + 1, c[1]]); last = c[1]; } }); const b = new Uint8Array(ents.length * 12); ents.forEach((e, i) => { b.set(u32(e[0]), i * 12); b.set(u32(e[1]), i * 12 + 4); b.set(u32(1), i * 12 + 8); }); return fbox('stsc', 0, 0, u32(ents.length), b); };
    const szOf = sizes => { const b = new Uint8Array(sizes.length * 4); for (let i = 0; i < sizes.length; i++) b.set(u32(sizes[i]), i * 4); return fbox('stsz', 0, 0, u32(0), u32(sizes.length), b); };
    const dinf = box('dinf', fbox('dref', 0, 0, u32(1), fbox('url ', 0, 1)));
    const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const matrix = cat(u32(0x10000), u32(0), u32(0), u32(0), u32(0x10000), u32(0), u32(0), u32(0), u32(0x40000000));
    void ID;
    const movDurMs = Math.max(Math.round(totV * 1000 / TSV), A ? Math.round(A.total * 1000 / A.ts) : 0);
    /* video trak */
    const sttsV = (() => { const runs = []; for (let i = 0; i < nV; i++) { const l = runs[runs.length - 1]; if (l && l[1] === durV[i]) l[0]++; else runs.push([1, durV[i]]); } const b = new Uint8Array(runs.length * 8); runs.forEach((r, i) => { b.set(u32(r[0]), i * 8); b.set(u32(r[1]), i * 8 + 4); }); return fbox('stts', 0, 0, u32(runs.length), b); })();
    const keys = []; V.keys.forEach((k, i) => { if (k) keys.push(i + 1); });
    const stssV = fbox('stss', 0, 0, u32(keys.length), (() => { const b = new Uint8Array(keys.length * 4); keys.forEach((k, i) => b.set(u32(k), i * 4)); return b; })());
    let cttsV = new Uint8Array(0);
    if (!mono) { const runs = []; for (let i = 0; i < nV; i++) { const c = ptsT[i] - dtsV[i] + shift; const l = runs[runs.length - 1]; if (l && l[1] === c) l[0]++; else runs.push([1, c]); } const b = new Uint8Array(runs.length * 8); runs.forEach((r, i) => { b.set(u32(r[0]), i * 8); b.set(u32(r[1]), i * 8 + 4); }); cttsV = fbox('ctts', 0, 0, u32(runs.length), b); }
    const stblV = box('stbl', fbox('stsd', 0, 0, u32(1), V.entry), sttsV, stssV, cttsV, stscOf(vCh), szOf(V.sizes), co(vOff));
    const hdlrV = fbox('hdlr', 0, 0, u32(0), ascii('vide'), zeros(12), ascii('VideoHandler\0'));
    const mdiaV = box('mdia', fbox('mdhd', 0, 0, u32(0), u32(0), u32(TSV), u32(totV), u16(0x55C4), u16(0)), hdlrV, box('minf', fbox('vmhd', 0, 1, zeros(8)), dinf, stblV));
    const edts = shift ? box('edts', fbox('elst', 0, 0, u32(1), u32(Math.round(totV * 1000 / TSV)), u32(shift), u16(1), u16(0))) : new Uint8Array(0);
    const trakV = box('trak', fbox('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(Math.round(totV * 1000 / TSV)), zeros(8), u16(0), u16(0), u16(0), u16(0), V.matrix || matrix, u32(V.w * 65536), u32(V.h * 65536)), edts, mdiaV);
    let trakA = new Uint8Array(0);
    if (A) {
      const sttsA = (() => { const b = new Uint8Array(A.runs.length * 8); A.runs.forEach((r, i) => { b.set(u32(r[0]), i * 8); b.set(u32(r[1]), i * 8 + 4); }); return fbox('stts', 0, 0, u32(A.runs.length), b); })();
      const stblA = box('stbl', fbox('stsd', 0, 0, u32(1), A.entry), sttsA, stscOf(aCh), szOf(A.sizes), co(aOff));
      const mdiaA = box('mdia', fbox('mdhd', 0, 0, u32(0), u32(0), u32(A.ts), u32(A.total), u16(0x55C4), u16(0)), fbox('hdlr', 0, 0, u32(0), ascii('soun'), zeros(12), ascii('SoundHandler\0')), box('minf', fbox('smhd', 0, 0, zeros(4)), dinf, stblA));
      trakA = box('trak', fbox('tkhd', 0, 3, u32(0), u32(0), u32(2), u32(0), u32(Math.round(A.total * 1000 / A.ts)), zeros(8), u16(0), u16(0), u16(0x0100), u16(0), matrix, u32(0), u32(0)), mdiaA);
    }
    const mvhd = fbox('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(movDurMs), u32(0x10000), u16(0x0100), zeros(10), matrix, zeros(24), u32(A ? 3 : 2));
    return box('moov', mvhd, trakV, trakA);
  };
  const need64 = (vBytes + aBytes) > 4e9;
  const mdatHdrLen = need64 ? 16 : 8;
  const m0 = mkMoov(0), base = ftyp.length + m0.length + mdatHdrLen, moov = mkMoov(base);
  const total = vBytes + aBytes + mdatHdrLen;
  const mdatHdr = need64 ? cat(u32(1), ascii('mdat'), u64(total)) : cat(u32(total), ascii('mdat'));
  const parts = [ftyp, moov, mdatHdr];
  for (const o of order) {
    if (o.tr === 0) { const [a, c] = vCh[o.k]; parts.push(V.blob.slice(vCum[a], vCum[a + c])); }
    else { const [a, c] = aCh[o.k]; parts.push(A.data.subarray(aCum[a], aCum[a + c])); }
  }
  return new Blob(parts, { type: 'video/mp4' });
}

/* =========================================================
   Pemilihan encoder
   ========================================================= */
const AVC_LEVELS = [[0x1f, 108000, 3600, 17.5e6], [0x28, 245760, 8192, 25e6], [0x2a, 522240, 8704, 62.5e6], [0x32, 589824, 22080, 168e6], [0x33, 983040, 36864, 300e6], [0x34, 2073600, 36864, 300e6], [0x3c, 4177920, 139264, 300e6]];
async function encoderCandidates(w, h, fps, bitrate) {
  const mbs = Math.ceil(w / 16) * Math.ceil(h / 16), mbps = mbs * fps;
  let lvl = AVC_LEVELS[AVC_LEVELS.length - 1]; for (const l of AVC_LEVELS) if (mbps <= l[1] && mbs <= l[2] && bitrate <= l[3]) { lvl = l; break; }
  const br = Math.min(bitrate, lvl[3]), hx = lvl[0].toString(16), fr = Math.max(1, Math.round(fps * 100) / 100);
  const bases = [
    { codec: 'avc1.6400' + hx, kind: 'avc', brand: 'avc1' }, { codec: 'avc1.4d00' + hx, kind: 'avc', brand: 'avc1' }, { codec: 'avc1.4200' + hx, kind: 'avc', brand: 'avc1' },
    { codec: 'vp09.00.40.08', kind: 'vp9', brand: 'iso6' }, { codec: 'av01.0.08M.08', kind: 'av1', brand: 'iso6' }
  ];
  const out = [], seen = new Set();
  for (const c of bases) {
    const mk = extra => { const cfg = Object.assign({ codec: c.codec, width: w, height: h, bitrate: Math.round(br), framerate: fr }, extra); if (c.kind === 'avc') cfg.avc = { format: 'avc' }; return cfg; };
    const variants = [mk({ latencyMode: 'quality', bitrateMode: 'variable' }), mk({}), mk({ hardwareAcceleration: 'prefer-software' }), mk({ bitrate: Math.round(br * .6) })];
    for (const cfg of variants) {
      const key = JSON.stringify(cfg); if (seen.has(key)) continue; seen.add(key);
      try { const r = await VideoEncoder.isConfigSupported(cfg); if (r && r.supported) out.push(Object.assign({ cfg: r.config || cfg }, c)); } catch (e) { /* coba berikutnya */ }
    }
  }
  return out;
}
const describe = e => (e && (e.name ? e.name + ': ' : '') + (e.message || e)) || String(e);
function sampleEntry(kind, w, h, desc, codecStr) {
  let cfgBox;
  if (kind === 'avc') cfgBox = box('avcC', desc);
  else if (kind === 'vp9') { const m = /vp09\.(\d+)\.(\d+)\.(\d+)/.exec(codecStr) || [0, 0, 0, 8, 8]; cfgBox = fbox('vpcC', 1, 0, [+m[1], +m[2], (+m[3] << 4) | (1 << 1), 1, 1, 1], u16(0)); }
  else cfgBox = box('av1C', desc && desc.length ? desc : [0x81, 0x08, 0x0C, 0x00]);
  const colr = box('colr', ascii('nclx'), u16(1), u16(1), u16(1), [0]);
  const type = kind === 'avc' ? 'avc1' : kind === 'vp9' ? 'vp09' : 'av01';
  return box(type, zeros(6), u16(1), zeros(16), u16(w), u16(h), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(0x18), [0xFF, 0xFF], cfgBox, colr);
}

/* =========================================================
   Utama
   ========================================================= */
function supported() {
  return !!(window.VideoDecoder && window.VideoEncoder && window.VideoFrame && window.EncodedVideoChunk);
}

function place(ctx, frame, rot, dw, dh) {
  const fw = rot % 180 ? dh : dw, fh = rot % 180 ? dw : dh;
  ctx.save(); ctx.translate(dw / 2, dh / 2); if (rot) ctx.rotate(rot * Math.PI / 180);
  ctx.drawImage(frame, -fw / 2, -fh / 2, fw, fh); ctx.restore();
}
function mkCanvas(w, h, opt) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', opt); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; return [c, x]; }

/* potongan pendek untuk pratinjau: ambil ±secs detik mulai dari keyframe sekitar 30% video */
function clipTable(tb, ts, secs) {
  const n = tb.n; let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { if (tb.pts[i] < lo) lo = tb.pts[i]; if (tb.pts[i] > hi) hi = tb.pts[i]; }
  const fps = clamp((n - 1) / Math.max(.001, (hi - lo) / ts), 1, 240), want = Math.max(8, Math.round(fps * secs));
  if (n <= want + 2) return { tb, start: 0, dur: (hi - lo) / ts * n / Math.max(1, n - 1) };
  let a = Math.min(Math.round(n * .3), n - want);
  if (tb.key) while (a > 0 && !tb.key[a]) a--;
  const b = Math.min(n, a + want);
  const sub = { n: b - a, size: tb.size.subarray(a, b), off: tb.off.subarray(a, b), dts: tb.dts.subarray(a, b), pts: tb.pts.subarray(a, b), key: tb.key ? tb.key.subarray(a, b) : null, runs: [], bytes: 0 };
  let p0 = Infinity, p1 = -Infinity;
  for (let i = 0; i < sub.n; i++) { sub.bytes += sub.size[i]; if (sub.pts[i] < p0) p0 = sub.pts[i]; if (sub.pts[i] > p1) p1 = sub.pts[i]; }
  return { tb: sub, start: (p0 - lo) / ts, dur: (p1 - p0) / ts * sub.n / Math.max(1, sub.n - 1) };
}
async function stabilize(file, o, ctrl, report) {
  if (!supported()) throw new Error(L('Browser ini belum mendukung video WebCodecs (biasanya terjadi di Firefox lama, Safari lama, atau aplikasi WebView/APK). Buka di Chrome atau Edge terbaru.', 'This browser does not support video WebCodecs (common in old Firefox/Safari or WebView/APK apps). Open it in a recent Chrome or Edge.'));
  report(0.005, L('Membaca struktur video…', 'Reading video structure…'));
  const info = await readMp4(file), v = info.v, warns = []; let tb = v.table, clipInfo = null;
  if (o.clip) { const c = clipTable(tb, v.ts, o.clip); tb = v.table = c.tb; clipInfo = { start: c.start, dur: c.dur }; }
  const dc = decoderConfig(v);
  if (!dc) throw new Error(L('Codec video (' + v.fourcc + ') belum didukung stabilizer. Ubah videonya ke H.264 (MP4) dulu.', 'The video codec (' + v.fourcc + ') is not supported by the stabilizer yet. Convert the video to H.264 (MP4) first.'));
  const cfgs = [{ codec: dc.codec }, { codec: dc.codec, hardwareAcceleration: 'prefer-software' }];
  if (dc.description) for (const c of cfgs) c.description = dc.description;
  const okCfgs = [];
  for (const c of cfgs) { const r = await VideoDecoder.isConfigSupported(c).catch(() => ({ supported: false })); if (r.supported) okCfgs.push(c); }
  if (!okCfgs.length) throw new Error(L('Browser/perangkat ini tidak bisa membaca video ' + dc.name + ' (' + dc.codec + '). Video H.265 dari iPhone/HP sering begini di Chrome. Coba Edge atau Safari terbaru, atau ubah videonya ke H.264 (MP4).', 'This browser/device cannot decode this ' + dc.name + ' video (' + dc.codec + '). iPhone/phone H.265 video often fails in Chrome. Try a recent Edge or Safari, or convert it to H.264 (MP4).'));
  if (v.transfer === 16 || v.transfer === 18 || /^hvc1\.2|^hev1\.2/.test(dc.codec)) warns.push(L('Video HDR/10-bit akan dikonversi ke SDR 8-bit.', 'HDR/10-bit video will be converted to 8-bit SDR.'));
  const n = tb.n; if (n < 2) throw new Error(L('Video terlalu pendek.', 'The video is too short.'));
  let t0 = Infinity, tEnd = 0; for (let i = 0; i < n; i++) { if (tb.pts[i] < t0) t0 = tb.pts[i]; if (tb.pts[i] > tEnd) tEnd = tb.pts[i]; }
  const durSec = (tEnd - t0) / v.ts * n / (n - 1), fps = clamp((n - 1) / Math.max(.001, (tEnd - t0) / v.ts), 1, 240);
  const rot = v.rot; const dispW = rot % 180 ? v.h : v.w, dispH = rot % 180 ? v.w : v.h;
  const outW = dispW & ~1, outH = dispH & ~1;
  const k = Math.min(1, 400 / Math.max(dispW, dispH)), aw = Math.max(64, (Math.round(dispW * k) >> 3) << 3), ah = Math.max(64, (Math.round(dispH * k) >> 3) << 3);
  const sx = outW / aw, sy = outH / ah;
  const fail = (e, id, en) => { if (e && e.cancel) throw e; const err = new Error(L(id, en) + ' [' + describe(e) + ']'); err.cause = e; throw err; };

  /* ---------- Tahap 1: analisis gerakan ---------- */
  let M, tAnalysis = 0, cfg = okCfgs[0], idx = 0;
  for (let ci = 0; ci < okCfgs.length; ci++) {
    cfg = okCfgs[ci];
    M = { n: 0, ar: new Float32Array(n + 8), ai: new Float32Array(n + 8), tx: new Float32Array(n + 8), ty: new Float32Array(n + 8), cut: new Uint8Array(n + 8), lum: new Float32Array(n + 8) };
    const [, actx] = mkCanvas(aw, ah, { willReadFrequently: true, alpha: false });
    const tracker = new Tracker(aw, ah), gray = new Float32Array(aw * ah);
    idx = 0; const tA = performance.now();
    try {
      for await (const f of decodeFrames(file, v, cfg, ctrl)) {
        place(actx, f, rot, aw, ah); f.close();
        const px = actx.getImageData(0, 0, aw, ah).data; let sum = 0;
        for (let i = 0, j = 0; j < gray.length; i += 4, j++) { const y = .299 * px[i] + .587 * px[i + 1] + .114 * px[i + 2]; gray[j] = y; sum += y; }
        const mean = sum / gray.length, nf = 110 / Math.max(4, mean); for (let j = 0; j < gray.length; j++) gray[j] *= nf;
        const r = tracker.push(gray);
        if (idx < M.ar.length) { M.ar[idx] = r.ar; M.ai[idx] = r.ai; M.tx[idx] = r.tx * sx; M.ty[idx] = r.ty * sy; M.cut[idx] = r.cut ? 1 : 0; M.lum[idx] = mean; }
        idx++;
        if ((idx & 3) === 0) report(.02 + .38 * Math.min(1, idx / n), L('Menganalisis gerakan… ', 'Analyzing motion… ') + Math.round(100 * Math.min(1, idx / n)) + '%');
        await tick(ctrl);
      }
      tAnalysis = (performance.now() - tA) / 1000; break;
    } catch (e) {
      if (e && e.cancel) throw e;
      if (ci + 1 < okCfgs.length && (e.dec || idx === 0)) { console.warn('Decoder gagal, coba software:', e); continue; }
      fail(e, 'Gagal membaca/men-decode video.', 'Failed to read/decode the video.');
    }
  }
  M.n = Math.min(idx, M.ar.length);
  if (M.n < 2) throw new Error(L('Tidak ada frame yang bisa dibaca dari video ini.', 'No frames could be read from this video.'));

  /* ---------- Hitung rencana ---------- */
  report(.4, L('Menghitung lintasan halus…', 'Computing smooth path…'));
  await sleep(0);
  let plan; try { plan = buildPlan(M, fps, o, outW, outH); } catch (e) { fail(e, 'Gagal menghitung lintasan.', 'Failed to compute the path.'); }

  /* ---------- Tahap 2: render + encode (coba beberapa encoder bila gagal) ---------- */
  let srcBps = tb.bytes * 8 / Math.max(.5, durSec); if (!isFinite(srcBps) || srcBps < 2e5) srcBps = .1 * outW * outH * fps;
  const qf = o.quality === 'max' ? 2.1 : o.quality === 'small' ? .8 : 1.35;
  const bitrate = clamp(srcBps * qf, 6e5, 120e6);
  const cands = await encoderCandidates(outW, outH, fps, bitrate);
  if (!cands.length) throw new Error(L('Browser ini tidak punya encoder video (H.264/VP9/AV1) untuk ukuran ' + outW + '×' + outH + '. Coba Chrome/Edge terbaru di komputer.', 'This browser has no video encoder (H.264/VP9/AV1) for ' + outW + '×' + outH + '. Try a recent Chrome/Edge on desktop.'));
  const [oc, octx] = mkCanvas(outW, outH, { alpha: false });
  const gop = Math.max(1, Math.round(fps * 2)), fillBg = o.zoom === 'none';

  async function renderPass(enc) {
    const sizes = [], keys = [], ptsOut = []; let segBuf = [], segBytes = 0; const segs = []; let desc = null, encErr = null;
    const vEnc = new VideoEncoder({
      output: (chunk, meta) => {
        const d = meta && meta.decoderConfig && meta.decoderConfig.description;
        if (d && !desc) desc = new Uint8Array(d instanceof ArrayBuffer ? d.slice(0) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice());
        const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b);
        sizes.push(b.length); keys.push(chunk.type === 'key' ? 1 : 0); ptsOut.push(chunk.timestamp);
        segBuf.push(b); segBytes += b.length;
        if (segBytes > 24 * 1048576) { segs.push(new Blob(segBuf)); segBuf = []; segBytes = 0; }
      },
      error: e => { encErr = e; }
    });
    vEnc.configure(enc.cfg);
    let i2 = 0, firstTs = null;
    try {
      for await (const f of decodeFrames(file, v, cfg, ctrl)) {
        if (encErr) { f.close(); throw encErr; }
        if (firstTs === null) firstTs = f.timestamp;
        const i = Math.min(i2, plan.n - 1), z = plan.z[i], ar = plan.ar[i], ai = plan.ai[i], tx = plan.tx[i], ty = plan.ty[i];
        const cx = outW / 2, cy = outH / 2;
        const tr = zz => [zz * ar, zz * ai, -zz * ai, zz * ar, cx + zz * tx - zz * (ar * cx - ai * cy), cy + zz * ty - zz * (ai * cx + ar * cy)];
        octx.globalCompositeOperation = 'source-over'; octx.globalAlpha = 1; octx.setTransform(1, 0, 0, 1, 0, 0);
        if (fillBg) { octx.fillStyle = '#000'; octx.fillRect(0, 0, outW, outH); const t = tr(1.4); octx.setTransform(t[0], t[1], t[2], t[3], t[4], t[5]); place(octx, f, rot, outW, outH); octx.setTransform(1, 0, 0, 1, 0, 0); octx.globalAlpha = .55; octx.fillStyle = '#000'; octx.fillRect(0, 0, outW, outH); octx.globalAlpha = 1; }
        const t = tr(z); octx.setTransform(t[0], t[1], t[2], t[3], t[4], t[5]); place(octx, f, rot, outW, outH);
        const g = plan.gain[i];
        if (g < .999) { octx.setTransform(1, 0, 0, 1, 0, 0); octx.globalAlpha = 1 - g; octx.fillStyle = '#000'; octx.fillRect(0, 0, outW, outH); octx.globalAlpha = 1; }
        else if (g > 1.001) { octx.setTransform(t[0], t[1], t[2], t[3], t[4], t[5]); octx.globalCompositeOperation = 'lighter'; octx.globalAlpha = Math.min(1, g - 1); place(octx, f, rot, outW, outH); octx.globalAlpha = 1; octx.globalCompositeOperation = 'source-over'; }
        octx.setTransform(1, 0, 0, 1, 0, 0);
        const ts = f.timestamp - firstTs, dur = f.duration || Math.round(1e6 / fps);
        f.close();
        const vf = new VideoFrame(oc, { timestamp: ts, duration: dur });
        vEnc.encode(vf, { keyFrame: i2 % gop === 0 }); vf.close();
        i2++;
        while (vEnc.encodeQueueSize > 6) { await sleep(2); if (ctrl.cancelled) throw new Cancel(); if (encErr) throw encErr; }
        if ((i2 & 3) === 0) report(.4 + .58 * Math.min(1, i2 / n), L('Menstabilkan & menyimpan… ', 'Stabilizing & saving… ') + Math.round(100 * Math.min(1, i2 / n)) + '%');
        await tick(ctrl);
      }
      await vEnc.flush(); if (encErr) throw encErr;
    } finally { try { vEnc.close(); } catch (e) { /* abaikan */ } }
    if (segBuf.length) segs.push(new Blob(segBuf));
    if (!sizes.length) throw new Error('Encoder tidak menghasilkan data');
    return { sizes, keys, ptsOut, segs, desc, count: i2, enc };
  }

  let R = null, lastErr = null, tries = 0; const tB = performance.now();
  for (const c of cands) {
    if (tries++ >= 6) break;
    try { R = await renderPass(c); break; }
    catch (e) {
      if (e && (e.cancel || ctrl.cancelled)) throw e;
      if (e && e.dec) fail(e, 'Gagal men-decode video saat menulis hasil.', 'Failed to decode the video while writing the result.');
      lastErr = e; console.warn('Encoder gagal, mencoba konfigurasi lain:', c.codec, e);
      report(.4, L('Encoder gagal, mencoba pengaturan lain…', 'Encoder failed, trying another setting…'));
    }
  }
  if (!R) fail(lastErr, 'Encoder video gagal di perangkat ini.', 'The video encoder failed on this device.');
  const enc = R.enc; idx = R.count;
  if (enc.kind !== 'avc') warns.push(L('Encoder H.264 tidak tersedia; hasil memakai ' + (enc.kind === 'vp9' ? 'VP9' : 'AV1') + ' di dalam MP4 (mungkin tidak bisa diputar di semua perangkat).', 'H.264 encoder not available; the result uses ' + (enc.kind === 'vp9' ? 'VP9' : 'AV1') + ' inside MP4 (may not play on every device).'));
  const tRender = (performance.now() - tB) / 1000;

  /* ---------- Audio: salin apa adanya (jika gagal, tetap simpan video) ---------- */
  report(.985, L('Menyalin audio asli…', 'Copying original audio…'));
  let A = null;
  if (o.audio && info.a && info.a.table.n) {
    try {
      const at = info.a.table, chunks = [];
      for (let a = 0; a < at.n;) { const b = batchEnd(at, a, 400, 4 * 1048576); const arr = await readSamples(file, at, a, b); for (const x of arr) chunks.push(x); a = b; await tick(ctrl); }
      const data = joinU8(chunks), total = at.dts[at.n - 1] + (at.runs.length ? at.runs[at.runs.length - 1][1] : 0);
      A = { ts: info.a.ts, n: at.n, sizes: at.size, dts: at.dts, runs: at.runs, entry: info.a.entryBytes, data, bytes: data.length, total };
    } catch (e) { if (e && e.cancel) throw e; A = null; warns.push(L('Audio asli gagal disalin, hasil tanpa suara: ', 'Original audio could not be copied, result has no sound: ') + describe(e)); }
  } else if (o.audio && !info.a) warns.push(L('Video ini tidak punya suara.', 'This video has no audio.'));
  let blob;
  try {
    const V = { w: outW, h: outH, sizes: Uint32Array.from(R.sizes), keys: R.keys, pts: Float64Array.from(R.ptsOut), blob: new Blob(R.segs), entry: sampleEntry(enc.kind, outW, outH, R.desc, enc.codec), brand: enc.brand };
    blob = buildMp4(V, A);
  } catch (e) { fail(e, 'Gagal menyusun file MP4.', 'Failed to build the MP4 file.'); }
  const infoTxt = 'MP4 · ' + (enc.kind === 'avc' ? 'H.264' : enc.kind === 'vp9' ? 'VP9' : 'AV1') + ' · ' + outW + '×' + outH + ' · ' + (Math.round(fps * 100) / 100) + ' fps · ' + (blob.size * 8 / Math.max(.5, durSec) / 1e6).toFixed(1) + ' Mbps' + (A ? ' · ' + L('audio asli', 'original audio') : '');
  return { clip: clipInfo, blob, size: blob.size, dur: durSec, info: infoTxt, warns, dbg: { plan, tAnalysis, tRender, fps, n: idx, segments: plan.segments, enc: enc.codec, bitrate } };
}


/* =========================================================
   Gabung video asli (tanpa encode ulang) + audio baru
   ========================================================= */
function parseAdts(u) {
  const frames = []; let p = 0, aot = 2, sfi = 4, ch = 2;
  while (p + 7 <= u.length) {
    if (u[p] !== 0xFF || (u[p + 1] & 0xF0) !== 0xF0) { p++; continue; }
    const hl = (u[p + 1] & 1) ? 7 : 9, fl = ((u[p + 3] & 3) << 11) | (u[p + 4] << 3) | (u[p + 5] >> 5);
    if (fl <= hl || p + fl > u.length) break;
    aot = (u[p + 2] >> 6) + 1; sfi = (u[p + 2] >> 2) & 15; ch = ((u[p + 2] & 1) << 2) | (u[p + 3] >> 6);
    frames.push(u.slice(p + hl, p + fl)); p += fl;
  }
  return { frames, aot, sfi, ch };
}
const SR_TAB = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
function aacEntry(aot, sfi, ch, sr) {
  const asc = [(aot << 3) | (sfi >> 1), ((sfi & 1) << 7) | (ch << 3)];
  const esds = fbox('esds', 0, 0, [0x03, 0x19, 0, 0, 0], [0x04, 0x11, 0x40, 0x15, 0, 0, 0], u32(0), u32(0), [0x05, 0x02], asc, [0x06, 0x01, 0x02]);
  return box('mp4a', zeros(6), u16(1), zeros(8), u16(ch), u16(16), u16(0), u16(0), u32(sr * 65536), esds);
}
function opusEntry(ch, pre) {
  const dops = box('dOps', [0, ch], u16(pre), u32(48000), u16(0), [0]);
  return box('Opus', zeros(6), u16(1), zeros(8), u16(ch), u16(16), u16(0), u16(0), u32(48000 * 65536), dops);
}
/* au: { kind:'aac'|'opus', frames:[Uint8Array], aot,sfi,ch | pre, durs? } */
async function remuxWithAudio(file, info, au, ctrl, report) {
  const v = info.v, tb = v.table, n = tb.n, segs = []; let buf = [], bytes = 0;
  for (let a = 0; a < n;) {
    const b = batchEnd(tb, a, 200, 6 * 1048576), arr = await readSamples(file, tb, a, b);
    for (const x of arr) { buf.push(x); bytes += x.length; }
    if (bytes > 24 * 1048576) { segs.push(new Blob(buf)); buf = []; bytes = 0; }
    a = b; report(a / n); await tick(ctrl);
  }
  if (buf.length) segs.push(new Blob(buf));
  let t0 = Infinity; for (let i = 0; i < n; i++) if (tb.pts[i] < t0) t0 = tb.pts[i];
  const pts = new Float64Array(n); for (let i = 0; i < n; i++) pts[i] = (tb.pts[i] - t0) * 1e6 / v.ts;
  const keys = new Array(n); for (let i = 0; i < n; i++) keys[i] = !tb.key || tb.key[i] ? 1 : 0;
  const V = { w: v.w, h: v.h, sizes: Uint32Array.from(tb.size), keys, pts, blob: new Blob(segs), entry: v.entryBytes, brand: v.fourcc === 'avc1' || v.fourcc === 'avc3' ? 'avc1' : 'iso6', matrix: v.matrix };
  const nf = au.frames.length, sizes = new Uint32Array(nf), dts = new Float64Array(nf), runs = []; let d = 0;
  const ts = au.kind === 'aac' ? SR_TAB[au.sfi] : 48000;
  for (let i = 0; i < nf; i++) {
    sizes[i] = au.frames[i].length; dts[i] = d;
    const dl = au.kind === 'aac' ? 1024 : (au.durs ? au.durs[i] : 960);
    const l = runs[runs.length - 1]; if (l && l[1] === dl) l[0]++; else runs.push([1, dl]);
    d += dl;
  }
  const data = joinU8(au.frames);
  const entry = au.kind === 'aac' ? aacEntry(au.aot, au.sfi, au.ch, ts) : opusEntry(au.ch, au.pre || 312);
  const A = { ts, n: nf, sizes, dts, runs, entry, data, bytes: data.length, total: d };
  return buildMp4(V, A);
}

/* ---------- Kompres video ke ukuran target ---------- */
async function compress(file, target, side, sharp, ctrl, report) {
  if (!supported()) throw new Error(L('Browser ini belum mendukung kompres video. Pakai Chrome atau Edge terbaru.', 'This browser cannot compress video. Use a recent Chrome or Edge.'));
  if (!(target > 0)) throw new Error(L('Isi ukuran target dulu.', 'Enter a target size first.'));
  report(.01, L('Membaca video…', 'Reading video…'));
  const info = await readMp4(file), v = info.v, tb = v.table, n = tb.n, warns = [];
  const dc = decoderConfig(v);
  if (!dc || n < 2) throw new Error(L('Codec video ini belum didukung.', 'This video codec is not supported.'));
  const cfg = { codec: dc.codec }; if (dc.description) cfg.description = dc.description;
  if (!(await VideoDecoder.isConfigSupported(cfg)).supported) throw new Error(L('Perangkat ini tidak bisa membaca video ' + dc.name + '.', 'This device cannot decode ' + dc.name + ' video.'));
  let lo = Infinity, hi = 0; for (let i = 0; i < n; i++) { lo = Math.min(lo, tb.pts[i]); hi = Math.max(hi, tb.pts[i]); }
  const dur = (hi - lo) / v.ts * n / (n - 1), fps = clamp(n / dur, 1, 240);

  const small = Math.min(v.w, v.h);
  const grow = target > file.size;
  if (grow) warns.push(L('File diperbesar. Detail gambar tidak bertambah dari aslinya.', 'The file was enlarged. No detail is added beyond the original.'));
  if (side > small) warns.push(L('Resolusi diperbesar dari video asli (upscale).', 'Resolution was upscaled from the source.'));

  let A = null;
  if (info.a && info.a.table.n) {
    const at = info.a.table, chunks = [];
    for (let a = 0; a < at.n;) { const b = batchEnd(at, a, 400, 4 * 1048576); for (const x of await readSamples(file, at, a, b)) chunks.push(x); a = b; await tick(ctrl); }
    const data = joinU8(chunks), total = at.dts[at.n - 1] + (at.runs.length ? at.runs[at.runs.length - 1][1] : 0);
    A = { ts: info.a.ts, n: at.n, sizes: at.size, dts: at.dts, runs: at.runs, entry: info.a.entryBytes, data, bytes: data.length, total };
  }
  const overhead = n * 16 + (A ? A.n * 12 : 0) + 4096;
  const room = target * .96 - (A ? A.bytes : 0) - overhead;
  let br = room * 8 / dur;
  if (br < 80000) {
    const min = ((A ? A.bytes : 0) + overhead + 10000 * dur) / .96 / 1048576;
    throw new Error(L('Target terlalu kecil untuk durasi ini. Minimal sekitar ', 'Target too small for this length. Minimum about ') + min.toFixed(1) + ' MB.');
  }
  const rot = v.rot, dw = rot % 180 ? v.h : v.w, dh = rot % 180 ? v.w : v.h;
  let R, W, H;
  for (let pass = 0; pass < 3; pass++) {
    const k = side ? side / small : 1;
    W = Math.round(dw * k) & ~1; H = Math.round(dh * k) & ~1;
    const enc = (await encoderCandidates(W, H, fps, br))[0];
    if (!enc) throw new Error(L('Encoder video tidak tersedia di perangkat ini.', 'No video encoder on this device.'));
    const [canvas, ctx] = mkCanvas(W, H, { alpha: false });
    const sizes = [], keys = [], pts = [], parts = []; let desc = null, err = null, i = 0, first = null;
    if (sharp) {
      if (!document.getElementById('vcSharp')) document.body.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="vcSharp" color-interpolation-filters="sRGB"><feConvolveMatrix order="3" preserveAlpha="true" kernelMatrix="0 -.35 0 -.35 2.4 -.35 0 -.35 0"/></filter></svg>');
      if ('filter' in ctx) ctx.filter = 'url(#vcSharp)';
      else if (!pass) warns.push(L('Browser ini tidak mendukung penajaman.', 'This browser does not support sharpening.'));
    }
    const ve = new VideoEncoder({
      output: (c, meta) => {
        const d = meta && meta.decoderConfig && meta.decoderConfig.description;
        if (d && !desc) desc = new Uint8Array(d.buffer ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0));
        const u = new Uint8Array(c.byteLength); c.copyTo(u);
        parts.push(new Blob([u])); sizes.push(u.length); keys.push(c.type === 'key' ? 1 : 0); pts.push(c.timestamp);
      },
      error: e => { err = e; }
    });
    let ec = enc.cfg;
    if (grow) { const c = Object.assign({}, ec, { bitrateMode: 'constant' }); if ((await VideoEncoder.isConfigSupported(c).catch(() => ({}))).supported) ec = c; }
    ve.configure(ec);
    try {
      for await (const f of decodeFrames(file, v, cfg, ctrl)) {
        if (first === null) first = f.timestamp;
        const ts = f.timestamp - first, fd = f.duration || Math.round(1e6 / fps);
        place(ctx, f, rot, W, H); f.close();
        if (err) throw err;
        const vf = new VideoFrame(canvas, { timestamp: ts, duration: fd });
        ve.encode(vf, { keyFrame: i % Math.round(fps * 4) === 0 }); vf.close(); i++;
        while (ve.encodeQueueSize > 8) { await sleep(2); if (ctrl.cancelled) throw new Cancel(); if (err) throw err; }
        if ((i & 7) === 0) report(Math.min(.98, i / n), L('Mengompres… ', 'Compressing… ') + Math.round(100 * Math.min(1, i / n)) + '%' + (pass ? L(' (penyesuaian)', ' (adjusting)') : ''));
        await tick(ctrl);
      }
      await ve.flush(); if (err) throw err;
    } finally { try { ve.close(); } catch (e) { /* abaikan */ } }
    const V = { w: W, h: H, sizes: Uint32Array.from(sizes), keys, pts: Float64Array.from(pts), blob: new Blob(parts), entry: sampleEntry(enc.kind, W, H, desc, enc.codec), brand: enc.brand };
    R = buildMp4(V, A);
    if (R.size <= target) break;
    br *= Math.max(.3, (target * .93 - (A ? A.bytes : 0) - overhead) / Math.max(1, V.blob.size));
  }
  if (br / (W * H * fps) < .05) warns.push(L('Target kecil untuk resolusi ini, gambar bisa terlihat pecah. Naikkan target atau pilih kualitas lebih rendah.', 'The target is low for this resolution, so the picture may look blocky. Raise the target or pick a lower quality.'));
  if (R.size < target * .85) warns.push(L('Ukuran hasil di bawah target karena batas encoder perangkat.', 'The result is below the target because of the device encoder limit.'));
  if (R.size > target) warns.push(L('Hasil masih sedikit di atas target (batas encoder perangkat).', 'Result is still slightly above the target (device encoder limit).'));
  return { blob: R, size: R.size, dur, info: 'MP4 · ' + W + '×' + H + ' · ' + Math.round(fps) + ' fps', warns };
}

return { compress, stabilize, supported, remuxWithAudio, parseAdts, readMp4, decoderConfig, buildPlan, gsmooth };
};
})();
