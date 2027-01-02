/* MultiCompres.Arts — alat audio & video: konverter, kompresor, penghilang noise, stabilizer video.
   Semua proses di browser. Tanpa server, tanpa batas jumlah file. */
(() => {
'use strict';

/* =========================================================
   Util
   ========================================================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const UNIT = { KB: 1024, MB: 1048576, GB: 1073741824 };
const fmtB = b => {
  if (b < 1024) return b + ' B';
  if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
  if (b < 1073741824) return (b / 1048576).toFixed(b < 10485760 ? 2 : 1) + ' MB';
  return (b / 1073741824).toFixed(2) + ' GB';
};
const fmtT = s => { s = Math.max(0, Math.round(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const fmtHz = r => (r / 1000).toString().replace('.', ',') + ' kHz';
const baseName = n => n.replace(/\.[^.]+$/, '');
const safeName = s => String(s).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').trim() || 'audio';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let toastT = 0;
function toast(m) { const e = $('#toast'); e.textContent = m; e.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('show'), 2800); }
class Cancel extends Error { constructor() { super('Dibatalkan'); this.cancel = true; } }

let yieldAt = 0;
async function tick(ctrl) {
  if (ctrl && ctrl.cancelled) throw new Cancel();
  const n = performance.now();
  if (n - yieldAt > 28) { await sleep(0); yieldAt = performance.now(); if (ctrl && ctrl.cancelled) throw new Cancel(); }
}

/* ---- CRC ---- */
const CRC32T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8, c = 0) { c = ~c >>> 0; for (let i = 0; i < u8.length; i++) c = CRC32T[(c ^ u8[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
const OGGT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n << 24; for (let k = 0; k < 8; k++) c = c & 0x80000000 ? ((c << 1) ^ 0x04C11DB7) : (c << 1); t[n] = c >>> 0; } return t; })();
function crcOgg(u8) { let c = 0; for (let i = 0; i < u8.length; i++) c = ((c << 8) ^ OGGT[((c >>> 24) ^ u8[i]) & 255]) >>> 0; return c >>> 0; }

/* =========================================================
   Pengaturan
   ========================================================= */
const FORMATS = {
  wav: { l: 'WAV', ext: 'wav', lossy: false, note: ['Tanpa kompres. Kualitas asli, ukuran besar. Cocok untuk editing.', 'Uncompressed. Original quality, large size. Great for editing.'] },
  mp3: { l: 'MP3', ext: 'mp3', lossy: true, note: ['Paling kompatibel di semua pemutar. Encoder diunduh sekali lalu tersimpan untuk offline.', 'Most compatible with every player. The encoder downloads once, then is stored for offline use.'] },
  flac: { l: 'FLAC', ext: 'flac', lossy: false, note: ['Lossless: kualitas sama dengan WAV tetapi sekitar 40–60% lebih kecil.', 'Lossless: same quality as WAV but roughly 40–60% smaller.'] },
  aac: { l: 'AAC', ext: 'aac', lossy: true, note: ['Efisien dan jernih (ADTS .aac). Butuh encoder bawaan browser (Chrome/Edge/Android/Safari).', 'Efficient and clear (ADTS .aac). Needs the browser built-in encoder (Chrome/Edge/Android/Safari).'] },
  opus: { l: 'OPUS', ext: 'opus', lossy: true, note: ['Codec modern terbaik untuk ukuran kecil. Dibungkus Ogg (.opus).', 'Best modern codec for small files. Wrapped in Ogg (.opus).'] },
  ogg: { l: 'OGG', ext: 'ogg', lossy: true, note: ['Berkas .ogg berisi Opus (kualitas tinggi, ukuran kecil). Didukung VLC, Chrome, Firefox, Android.', '.ogg file containing Opus (high quality, small size). Supported by VLC, Chrome, Firefox, Android.'] }
};
const KBPS = [32, 64, 96, 128, 160, 192, 256, 320];
const DEF = { fmt: 'mp3', mode: 'quality', kbps: 192, bits: 16, sizeVal: 5, sizeUnit: 'MB', pct: 20, rate: 'auto', ch: 'auto', gain: 0, norm: false, conc: 1, zip: 1024, suffix: '', lang: 'id', accent: '#ffd25a', theme: 'dark', noiseType: 'auto', noiseAmt: 60, noiseKeepVideo: true,
  docLevel: 'medium', docKB: 0, docRaster: false, docTo: 'pdf', docMode: 'flow',
  stabSmooth: 55, stabStrength: 100, stabVib: 60, stabVibType: 'mid', stabRot: true, stabZoom: 'auto', stabMaxZoom: 1.2, stabDeflick: 70, stabQuality: 'orig', stabAudio: true,
  eqProfile: 'universal', eqStyle: 'balanced', eqAmt: 100, eqBands: [0, 0, 0.5, 1, 0.5, 0, -0.5, -1, 0.5, 0.5], eqHpf: 30, eqVbass: 15, eqDeess: 20, eqWidth: 100, eqLufs: 0, eqSpeed: 100, eqPitch: 'tape', eqReverb: 0 };
let S = Object.assign({}, DEF);
try { const j = JSON.parse(localStorage.getItem('audiopress.v1') || 'null'); if (j && typeof j === 'object') for (const k of Object.keys(DEF)) if (typeof j[k] === typeof DEF[k]) S[k] = j[k]; } catch (e) { /* abaikan */ }
if (!FORMATS[S.fmt]) S.fmt = DEF.fmt;
if (!Array.isArray(S.eqBands) || S.eqBands.length !== 10 || S.eqBands.some(v => typeof v !== 'number' || !isFinite(v))) S.eqBands = DEF.eqBands.slice();
if (![0, -16, -14, -12].includes(S.eqLufs)) S.eqLufs = 0;
if (S.eqPitch !== 'keep') S.eqPitch = 'tape';
S.eqSpeed = Math.min(150, Math.max(50, Math.round(S.eqSpeed) || 100)); S.eqReverb = Math.min(100, Math.max(0, Math.round(S.eqReverb) || 0));
if (S.lang !== 'id' && S.lang !== 'en') S.lang = 'id';
const L = (a, b) => (S.lang === 'en' ? b : a);
const saveS = () => { try { localStorage.setItem('audiopress.v1', JSON.stringify(S)); } catch (e) { /* abaikan */ } };

/* =========================================================
   Demuxer: MP4/MOV/M4V (streaming, hemat memori), FLV, AVI
   ========================================================= */
const SRI = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
const str4 = (u, p) => String.fromCharCode(u[p], u[p + 1], u[p + 2], u[p + 3]);
const u8slice = async (file, a, b) => new Uint8Array(await file.slice(a, b).arrayBuffer());

function adtsHeader(payload, aot, sfi, ch) {
  const fl = payload + 7, h = new Uint8Array(7);
  h[0] = 0xFF; h[1] = 0xF1; h[2] = ((aot - 1) << 6) | (sfi << 2) | ((ch >> 2) & 1);
  h[3] = ((ch & 3) << 6) | ((fl >> 11) & 3); h[4] = (fl >> 3) & 255; h[5] = ((fl & 7) << 5) | 0x1F; h[6] = 0xFC;
  return h;
}
function parseASC(a) {
  if (!a || a.length < 2) return null;
  let bit = 0;
  const rd = n => { let v = 0; for (let i = 0; i < n; i++, bit++) v = (v << 1) | ((a[bit >> 3] >> (7 - (bit & 7))) & 1); return v; };
  let aot = rd(5); if (aot === 31) aot = 32 + rd(6);
  let sfi = rd(4), rate; if (sfi === 15) { rate = rd(24); sfi = SRI.indexOf(rate); } else rate = SRI[sfi];
  const ch = rd(4);
  if (aot === 5 || aot === 29) { const e = rd(4); if (e === 15) rd(24); aot = rd(5); }
  if (sfi < 0 || sfi > 12 || aot < 1 || aot > 4 || ch < 1 || ch > 7) return null;
  return { aot, sfi, ch, rate };
}
function joinParts(parts) {
  let n = 0; for (const p of parts) n += p.length;
  const o = new Uint8Array(n); let q = 0; for (const p of parts) { o.set(p, q); q += p.length; } return o;
}
function wavWrap(pcm, sr, ch, bits) {
  const h = new DataView(new ArrayBuffer(44));
  const w = (o, s) => { for (let i = 0; i < 4; i++) h.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); h.setUint32(4, 36 + pcm.length, true); w(8, 'WAVE'); w(12, 'fmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, ch, true);
  h.setUint32(24, sr, true); h.setUint32(28, sr * ch * bits / 8, true); h.setUint16(32, ch * bits / 8, true); h.setUint16(34, bits, true); w(36, 'data'); h.setUint32(40, pcm.length, true);
  return joinParts([new Uint8Array(h.buffer), pcm]);
}

/* ---- MP4 / MOV / M4V / 3GP : baca hanya trek audio lewat Blob.slice ---- */
function* boxes(u, dv, s, e) {
  let p = s;
  while (p + 8 <= e) {
    let bs = dv.getUint32(p), hl = 8; const t = str4(u, p + 4);
    if (bs === 1) { bs = dv.getUint32(p + 8) * 4294967296 + dv.getUint32(p + 12); hl = 16; } else if (bs === 0) bs = e - p;
    if (bs < hl || p + bs > e) return;
    yield { t, s: p + hl, e: p + bs };
    p += bs;
  }
}
function findStr(u, s, e, tag) {
  const a = tag.charCodeAt(0), b = tag.charCodeAt(1), c = tag.charCodeAt(2), d = tag.charCodeAt(3);
  for (let i = s; i + 4 <= e; i++) if (u[i] === a && u[i + 1] === b && u[i + 2] === c && u[i + 3] === d) return i;
  return -1;
}
async function demuxMp4(file, ctrl, onProg) {
  const size = file.size; let pos = 0, moov = null;
  while (pos + 8 <= size) {
    const h = await u8slice(file, pos, Math.min(size, pos + 16)), dv = new DataView(h.buffer);
    let bs = dv.getUint32(0), hl = 8; const t = str4(h, 4);
    if (bs === 1) { if (h.length < 16) break; bs = dv.getUint32(8) * 4294967296 + dv.getUint32(12); hl = 16; } else if (bs === 0) bs = size - pos;
    if (bs < hl) break;
    if (t === 'moov') { if (bs > 400 * 1048576) return null; moov = await u8slice(file, pos + hl, pos + bs); break; }
    pos += bs;
  }
  if (!moov) return null;
  const dv = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
  let trk = null;
  for (const tr of boxes(moov, dv, 0, moov.length)) {
    if (tr.t !== 'moov' && tr.t !== 'trak') continue;
    const walk = (s, e, cb) => { for (const b of boxes(moov, dv, s, e)) cb(b); };
    const find = (s, e, ...path) => { let cur = [s, e]; for (const t of path) { let f = null; for (const b of boxes(moov, dv, cur[0], cur[1])) if (b.t === t) { f = b; break; } if (!f) return null; cur = [f.s, f.e]; } return { s: cur[0], e: cur[1] }; };
    const traks = [];
    if (tr.t === 'moov') walk(tr.s, tr.e, b => { if (b.t === 'trak') traks.push(b); }); else traks.push(tr);
    for (const t of traks) {
      const hd = find(t.s, t.e, 'mdia', 'hdlr'); if (!hd) continue;
      if (str4(moov, hd.s + 8) !== 'soun') continue;
      const stbl = find(t.s, t.e, 'mdia', 'minf', 'stbl'); if (!stbl) continue;
      const g = n => find(stbl.s, stbl.e, n);
      const stsd = g('stsd'), stsc = g('stsc'), stsz = g('stsz'), stco = g('stco') || g('co64');
      if (!stsd || !stsc || !stsz || !stco) continue;
      const co64 = !g('stco');
      const entEnd = Math.min(stsd.e, stsd.s + 8 + dv.getUint32(stsd.s + 8));
      if (str4(moov, stsd.s + 12) !== 'mp4a') continue;
      const ei = findStr(moov, stsd.s + 16, entEnd, 'esds'); if (ei < 0) continue;
      let p = ei + 8;
      const tagLen = () => { const tag = moov[p++]; let len = 0; for (let k = 0; k < 4; k++) { const b = moov[p++]; len = (len << 7) | (b & 127); if (!(b & 128)) break; } return [tag, len]; };
      let [tag, len] = tagLen();
      if (tag === 3) { p += 2; const fl = moov[p++]; if (fl & 0x80) p += 2; if (fl & 0x40) { const ul = moov[p]; p += 1 + ul; } if (fl & 0x20) p += 2; [tag, len] = tagLen(); }
      let oti = 0, asc = null;
      if (tag === 4) { oti = moov[p]; p += 13; [tag, len] = tagLen(); if (tag === 5) asc = moov.slice(p, p + len); }
      trk = { stsc, stsz, stco, co64, oti, asc };
      break;
    }
    if (trk) break;
  }
  if (!trk) return null;
  const isAac = trk.oti === 0x40 || trk.oti === 0x66 || trk.oti === 0x67 || trk.oti === 0x68;
  const isMp3 = trk.oti === 0x6B || trk.oti === 0x69;
  if (!isAac && !isMp3) return null;
  const A = isAac ? parseASC(trk.asc) : null;
  if (isAac && !A) return null;

  const sc = trk.stsc, scN = dv.getUint32(sc.s + 4), scF = [], scS = [];
  for (let i = 0; i < scN; i++) { scF.push(dv.getUint32(sc.s + 8 + i * 12)); scS.push(dv.getUint32(sc.s + 12 + i * 12)); }
  const sz = trk.stsz, fixed = dv.getUint32(sz.s + 4), nSamp = dv.getUint32(sz.s + 8);
  if (!nSamp || !scN) return null;
  const sizeOf = i => fixed ? fixed : dv.getUint32(sz.s + 12 + i * 4);
  const co = trk.stco, nCh = dv.getUint32(co.s + 4);
  const offOf = i => trk.co64 ? dv.getUint32(co.s + 8 + i * 8) * 4294967296 + dv.getUint32(co.s + 12 + i * 8) : dv.getUint32(co.s + 8 + i * 4);

  const chunks = []; let si = 0, j = 0, total = 0;
  for (let c = 0; c < nCh && si < nSamp; c++) {
    while (j + 1 < scN && scF[j + 1] <= c + 1) j++;
    const cnt = Math.min(scS[j], nSamp - si); let bytes = 0;
    for (let k = 0; k < cnt; k++) bytes += sizeOf(si + k);
    chunks.push({ off: offOf(c), si, cnt, bytes }); si += cnt; total += bytes;
  }
  const outLen = total + (isAac ? 7 * nSamp : 0), out = new Uint8Array(outLen); let q = 0;
  const B = 48;
  for (let c0 = 0; c0 < chunks.length; c0 += B) {
    await tick(ctrl);
    const grp = chunks.slice(c0, c0 + B);
    const data = await Promise.all(grp.map(ch => u8slice(file, ch.off, ch.off + ch.bytes)));
    grp.forEach((ch, gi) => {
      let r = 0;
      for (let k = 0; k < ch.cnt; k++) {
        const n = sizeOf(ch.si + k);
        if (isAac) { out.set(adtsHeader(n, A.aot, A.sfi, A.ch), q); q += 7; }
        out.set(data[gi].subarray(r, r + n), q); q += n; r += n;
      }
    });
    onProg && onProg(Math.min(1, (c0 + B) / chunks.length));
  }
  return out.subarray(0, q);
}

/* ---- FLV ---- */
function demuxFlv(ab) {
  const u = new Uint8Array(ab), dv = new DataView(ab);
  if (u.length < 13 || str4(u, 0).slice(0, 3) !== 'FLV') return null;
  let p = dv.getUint32(5); const aac = [], raw = []; let asc = null, fmt = -1, flags0 = 0;
  while (p + 15 <= u.length) {
    p += 4;
    const type = u[p], len = (u[p + 1] << 16) | (u[p + 2] << 8) | u[p + 3], d = p + 11;
    if (d + len > u.length) break;
    if (type === 8 && len > 1) {
      const f = u[d], sf = f >> 4; if (fmt < 0) { fmt = sf; flags0 = f; }
      if (sf === 10) { if (u[d + 1] === 0) asc = u.slice(d + 2, d + len); else aac.push(u.subarray(d + 2, d + len)); }
      else if (sf === fmt) raw.push(u.subarray(d + 1, d + len));
    }
    p = d + len;
  }
  if (fmt === 10 && asc) {
    const A = parseASC(asc); if (!A) return null;
    return joinParts(aac.flatMap(fr => [adtsHeader(fr.length, A.aot, A.sfi, A.ch), fr]));
  }
  if (fmt === 2) return joinParts(raw);
  if (fmt === 0 || fmt === 3) {
    const sr = [5512, 11025, 22050, 44100][(flags0 >> 2) & 3], bits = (flags0 & 2) ? 16 : 8, ch = (flags0 & 1) ? 2 : 1;
    let pcm = joinParts(raw);
    if (bits === 16 && fmt === 0) { for (let i = 0; i + 1 < pcm.length; i += 2) { const t = pcm[i]; pcm[i] = pcm[i + 1]; pcm[i + 1] = t; } }
    return wavWrap(pcm, sr, ch, bits);
  }
  return null;
}

/* ---- AVI ---- */
function demuxAvi(ab) {
  const u = new Uint8Array(ab), dv = new DataView(ab);
  if (u.length < 12 || str4(u, 0) !== 'RIFF' || str4(u, 8) !== 'AVI ') return null;
  let streamNo = -1, wf = null, moviS = -1, moviE = -1;
  const walk = (s, e) => {
    let p = s;
    while (p + 8 <= e) {
      const id = str4(u, p); let sz = dv.getUint32(p + 4, true);
      if (id === 'LIST') {
        const lt = str4(u, p + 8);
        if (lt === 'movi') { moviS = p + 12; moviE = Math.min(e, p + 8 + sz); }
        else if (lt === 'hdrl' || lt === 'strl') walk(p + 12, Math.min(e, p + 8 + sz));
      } else if (id === 'strh') {
        const type = str4(u, p + 8);
        if (type === 'auds' && streamNo < 0) streamNo = 1;
        lastType = type;
      } else if (id === 'strf' && lastType === 'auds' && !wf) {
        wf = { tag: dv.getUint16(p + 8, true), ch: dv.getUint16(p + 10, true), sr: dv.getUint32(p + 12, true, true), bits: dv.getUint16(p + 22, true),
          extra: dv.getUint16(p + 24, true) ? u.slice(p + 26, p + 26 + dv.getUint16(p + 24, true)) : null };
      }
      p += 8 + sz + (sz & 1);
    }
  };
  let lastType = '';
  /* hitung urutan stream secara terpisah */
  const strlOrder = [];
  (function scan(s, e) {
    let p = s;
    while (p + 12 <= e) {
      const id = str4(u, p), sz = dv.getUint32(p + 4, true);
      if (id === 'LIST') {
        const lt = str4(u, p + 8);
        if (lt === 'strl') {
          let q = p + 12, t = '';
          while (q + 8 <= p + 8 + sz) { if (str4(u, q) === 'strh') { t = str4(u, q + 8); break; } q += 8 + dv.getUint32(q + 4, true) + (dv.getUint32(q + 4, true) & 1); }
          strlOrder.push(t);
        } else if (lt === 'hdrl') scan(p + 12, Math.min(e, p + 8 + sz));
      }
      p += 8 + sz + (sz & 1);
    }
  })(12, u.length);
  walk(12, u.length);
  const sn = strlOrder.indexOf('auds'); if (sn < 0 || !wf || moviS < 0) return null;
  const want = String(sn).padStart(2, '0') + 'wb', chunks = [];
  (function mv(s, e) {
    let p = s;
    while (p + 8 <= e) {
      const id = str4(u, p), sz = dv.getUint32(p + 4, true);
      if (id === 'LIST') mv(p + 12, Math.min(e, p + 8 + sz));
      else if (id === want && p + 8 + sz <= u.length) chunks.push(u.subarray(p + 8, p + 8 + sz));
      p += 8 + sz + (sz & 1);
    }
  })(moviS, moviE);
  if (!chunks.length) return null;
  if (wf.tag === 1) return wavWrap(joinParts(chunks), wf.sr, wf.ch, wf.bits);
  if (wf.tag === 0x55) return joinParts(chunks);
  if (wf.tag === 0xFF || wf.tag === 0x706D || wf.tag === 0x1601 || wf.tag === 0x00FF) {
    const first = chunks[0];
    if (first[0] === 0xFF && (first[1] & 0xF0) === 0xF0) return joinParts(chunks);
    const A = parseASC(wf.extra) || (() => { const i = SRI.indexOf(wf.sr); return i >= 0 ? { aot: 2, sfi: i, ch: wf.ch } : null; })();
    if (!A) return null;
    return joinParts(chunks.flatMap(fr => [adtsHeader(fr.length, A.aot, A.sfi, A.ch), fr]));
  }
  return null;
}

/* =========================================================
   Decode → AudioBuffer
   ========================================================= */
const MP4EXT = /\.(mp4|m4v|mov|m4a|3gp|3g2|qt)$/i;
async function decodeBytes(ab, rate) {
  const C = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const c = new C(1, 1, rate);
  return await c.decodeAudioData(ab);
}
async function decodeFile(file, rate, ctrl, onProg) {
  let lastErr = null;
  if (MP4EXT.test(file.name) || file.type === 'video/mp4' || file.type === 'video/quicktime') {
    try {
      const a = await demuxMp4(file, ctrl, onProg);
      if (a && a.length) { const ab = a.buffer.slice(a.byteOffset, a.byteOffset + a.byteLength); onProg && onProg(1); return await decodeBytes(ab, rate); }
    } catch (e) { if (e.cancel) throw e; lastErr = e; }
  }
  let ab;
  try { ab = await file.arrayBuffer(); }
  catch (e) { throw new Error(L('File terlalu besar untuk dimuat browser (sekitar > 2 GB). Potong videonya atau pakai format MP4/MOV yang bisa dibaca bertahap.','File is too large for the browser to load (over ~2 GB). Trim the video or use MP4/MOV, which can be read in chunks.')); }
  const head = new Uint8Array(ab, 0, Math.min(12, ab.byteLength));
  const isFlv = str4(head, 0).slice(0, 3) === 'FLV', isAvi = str4(head, 0) === 'RIFF' && head.length >= 12 && str4(head, 8) === 'AVI ';
  if (isFlv || isAvi) {
    try {
      const a = isFlv ? demuxFlv(ab) : demuxAvi(ab);
      if (a && a.length) { await tick(ctrl); return await decodeBytes(a.buffer.slice(a.byteOffset, a.byteOffset + a.byteLength), rate); }
    } catch (e) { if (e.cancel) throw e; lastErr = e; }
    throw new Error(L('Codec audio di ' + (isFlv ? 'FLV' : 'AVI') + ' ini tidak didukung browser (hanya AAC, MP3, PCM).', 'The audio codec in this ' + (isFlv ? 'FLV' : 'AVI') + ' file is not supported by the browser (only AAC, MP3, PCM).'));
  }
  try { return await decodeBytes(ab, rate); }
  catch (e) {
    const ext = (file.name.match(/\.([^.]+)$/) || [, ''])[1].toUpperCase();
    throw new Error(L('Browser tidak bisa membaca audio ' + (ext || 'file') + ' ini' + (lastErr ? '' : ' (codec tidak didukung atau tidak ada trek audio)') + '.', 'The browser cannot read the audio of this ' + (ext || 'file') + (lastErr ? '' : ' (unsupported codec or no audio track)') + '.'));
  }
}

/* ---- Pemrosesan sinyal ---- */
function mixdown(buf, wantCh) {
  const n = buf.length, nc = buf.numberOfChannels, g = i => buf.getChannelData(i);
  let L, R;
  if (nc === 1) { L = new Float32Array(g(0)); R = null; }
  else if (nc === 2) { L = new Float32Array(g(0)); R = new Float32Array(g(1)); }
  else if (nc >= 6) {
    L = new Float32Array(n); R = new Float32Array(n);
    const a = g(0), b = g(1), c = g(2), ls = g(4), rs = g(5);
    for (let i = 0; i < n; i++) { L[i] = (a[i] + .707 * c[i] + .707 * ls[i]) * .55; R[i] = (b[i] + .707 * c[i] + .707 * rs[i]) * .55; }
  } else { L = new Float32Array(g(0)); R = new Float32Array(g(1)); }
  if (wantCh === 1) {
    if (R) { for (let i = 0; i < n; i++) L[i] = (L[i] + R[i]) * .5; }
    return [L];
  }
  if (wantCh === 2 && !R) return [L, new Float32Array(L)];
  return R ? [L, R] : [L];
}
async function resample(chs, srcRate, dstRate) {
  if (srcRate === dstRate) return chs;
  const C = window.OfflineAudioContext || window.webkitOfflineAudioContext, n = chs[0].length;
  const ab = new AudioBuffer({ length: n, numberOfChannels: chs.length, sampleRate: srcRate });
  chs.forEach((c, i) => ab.copyToChannel(c, i));
  const oc = new C(chs.length, Math.max(1, Math.ceil(n * dstRate / srcRate)), dstRate), s = oc.createBufferSource();
  s.buffer = ab; s.connect(oc.destination); s.start();
  const r = await oc.startRendering();
  return chs.map((_, i) => r.getChannelData(i));
}
function applyGain(chs) {
  let k = Math.pow(10, S.gain / 20);
  if (S.norm) { let pk = 0; for (const c of chs) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > pk) pk = v; } if (pk > 0) k *= .891 / pk; }
  if (k !== 1) for (const c of chs) for (let i = 0; i < c.length; i++) c[i] *= k;
}

/* =========================================================
   Encoder
   ========================================================= */
const part = u => u; // alias keterbacaan
class BW {
  constructor() { this.b = new Uint8Array(1 << 16); this.p = 0; this.cur = 0; this.n = 0; }
  push(x) { if (this.p >= this.b.length) { const nb = new Uint8Array(this.b.length * 2); nb.set(this.b); this.b = nb; } this.b[this.p++] = x; }
  w(v, nb) {
    if (nb > 16) { this.w(Math.floor(v / 65536), nb - 16); this.w(v % 65536, 16); return; }
    while (nb > 0) {
      const free = 8 - this.n, take = nb < free ? nb : free, sh = nb - take;
      this.cur = (this.cur << take) | ((v >> sh) & ((1 << take) - 1)); this.n += take; nb -= take;
      if (this.n === 8) { this.push(this.cur); this.cur = 0; this.n = 0; }
    }
  }
  ws(v, nb) { this.w(v < 0 ? v + Math.pow(2, nb) : v, nb); }
  unary(q) { while (q >= 16) { this.w(0, 16); q -= 16; } if (q > 0) this.w(0, q); this.w(1, 1); }
  align() { if (this.n) this.w(0, 8 - this.n); }
  bytes() { return this.b.subarray(0, this.p); }
}
function crc8(u) { let c = 0; for (let i = 0; i < u.length; i++) { c ^= u[i]; for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 255 : (c << 1) & 255; } return c; }
const C16 = (() => { const t = new Uint16Array(256); for (let n = 0; n < 256; n++) { let c = n << 8; for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x8005) & 0xFFFF : (c << 1) & 0xFFFF; t[n] = c; } return t; })();
function crc16(u) { let c = 0; for (let i = 0; i < u.length; i++) c = ((c << 8) & 0xFFFF) ^ C16[((c >> 8) ^ u[i]) & 255]; return c; }

/* ---- WAV ---- */
async function encWav(chs, sr, bits, ctrl, onProg) {
  const nch = chs.length, n = chs[0].length, bps = bits === 32 ? 4 : bits / 8, dl = n * nch * bps;
  if (dl > 4294000000) throw new Error(L('WAV melebihi 4 GB. Pilih FLAC atau turunkan sample rate/kanal.','WAV exceeds 4 GB. Choose FLAC or lower the sample rate/channels.'));
  const h = new DataView(new ArrayBuffer(44)), w = (o, s) => { for (let i = 0; i < 4; i++) h.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); h.setUint32(4, 36 + dl, true); w(8, 'WAVE'); w(12, 'fmt '); h.setUint32(16, 16, true); h.setUint16(20, bits === 32 ? 3 : 1, true); h.setUint16(22, nch, true);
  h.setUint32(24, sr, true); h.setUint32(28, sr * nch * bps, true); h.setUint16(32, nch * bps, true); h.setUint16(34, bits, true); w(36, 'data'); h.setUint32(40, dl, true);
  const parts = [new Uint8Array(h.buffer)], B = 1 << 18;
  for (let s0 = 0; s0 < n; s0 += B) {
    const m = Math.min(B, n - s0), o = new Uint8Array(m * nch * bps), dv = new DataView(o.buffer); let q = 0;
    for (let i = 0; i < m; i++) for (let c = 0; c < nch; c++) {
      const x = clamp(chs[c][s0 + i], -1, 1);
      if (bits === 16) { dv.setInt16(q, Math.round(x < 0 ? x * 32768 : x * 32767), true); q += 2; }
      else if (bits === 8) { o[q++] = Math.round(x * 127) + 128; }
      else if (bits === 24) { const v = Math.round(x < 0 ? x * 8388608 : x * 8388607); o[q++] = v & 255; o[q++] = (v >> 8) & 255; o[q++] = (v >> 16) & 255; }
      else { dv.setFloat32(q, x, true); q += 4; }
    }
    parts.push(o); onProg(s0 / n); await tick(ctrl);
  }
  return { parts, mime: 'audio/wav' };
}

/* ---- FLAC (encoder sendiri: fixed predictor + Rice) ---- */
function flacBest(x, n) {
  /* kembalikan {order, res, cost} terbaik untuk orde 0..4 */
  let d = Int32Array.from(x.subarray(0, n)); const outs = [{ order: 0, res: d, cost: 0 }];
  let prev = d;
  for (let o = 1; o <= 4; o++) { const r = new Int32Array(n); for (let i = o; i < n; i++) r[i] = prev[i] - prev[i - 1]; outs.push({ order: o, res: r, cost: 0 }); prev = r; }
  let best = null;
  for (const e of outs) { let c = 0; for (let i = e.order; i < n; i++) { const v = e.res[i]; c += v < 0 ? -v : v; } e.cost = c; if (!best || c < best.cost) best = e; }
  return best;
}
function flacSub(bw, x, n, bps, pre) {
  let same = true; for (let i = 1; i < n; i++) if (x[i] !== x[0]) { same = false; break; }
  if (same) { bw.w(0, 1); bw.w(0, 6); bw.w(0, 1); bw.ws(x[0], bps); return; }
  const b = pre || flacBest(x, n), ord = b.order, res = b.res;
  bw.w(0, 1); bw.w(8 + ord, 6); bw.w(0, 1);
  for (let i = 0; i < ord; i++) bw.ws(x[i], bps);
  let bestP = 0, bestBits = Infinity, bestK = null;
  for (let p = 0; p <= 6; p++) {
    const np = 1 << p; if (n % np) break; const per = n / np; if (per <= ord) break;
    let bits = 0; const ks = [];
    for (let k = 0; k < np; k++) {
      const s0 = k * per + (k === 0 ? ord : 0), s1 = (k + 1) * per; let sum = 0;
      for (let i = s0; i < s1; i++) { const v = res[i]; sum += v < 0 ? -2 * v - 1 : 2 * v; }
      const cnt = s1 - s0; let bk = 0, bb = Infinity;
      for (let kk = 0; kk <= 14; kk++) { const bb2 = cnt * (kk + 1) + sum / Math.pow(2, kk); if (bb2 < bb) { bb = bb2; bk = kk; } else if (kk > bk + 2) break; }
      ks.push(bk); bits += bb + 4;
    }
    if (bits < bestBits) { bestBits = bits; bestP = p; bestK = ks; }
  }
  bw.w(0, 2); bw.w(bestP, 4);
  const np = 1 << bestP, per = n / np;
  for (let k = 0; k < np; k++) {
    const kk = bestK[k]; bw.w(kk, 4);
    const s0 = k * per + (k === 0 ? ord : 0), s1 = (k + 1) * per;
    for (let i = s0; i < s1; i++) { const v = res[i], u = v < 0 ? -2 * v - 1 : 2 * v; bw.unary(Math.floor(u / Math.pow(2, kk))); if (kk) bw.w(u % Math.pow(2, kk), kk); }
  }
}
async function encFlac(chs, sr, bits, ctrl, onProg) {
  const nch = chs.length, N = chs[0].length, BS = sr > 48000 ? 8192 : 4096, mx = Math.pow(2, bits - 1) - 1;
  const q = chs.map(c => { const o = new Int32Array(N); for (let i = 0; i < N; i++) { const x = clamp(c[i], -1, 1); o[i] = Math.round(x < 0 ? x * (mx + 1) : x * mx); } return o; });
  const srCode = { 88200: 1, 176400: 2, 192000: 3, 8000: 4, 16000: 5, 22050: 6, 24000: 7, 32000: 8, 44100: 9, 48000: 10, 96000: 11 }[sr] || 0;
  const szCode = { 8: 1, 16: 4, 20: 5, 24: 6 }[bits];
  const frames = []; let minF = 1e9, maxF = 0, fn = 0;
  for (let s0 = 0; s0 < N; s0 += BS, fn++) {
    const n = Math.min(BS, N - s0), blk = q.map(c => c.subarray(s0, s0 + n));
    let mode = nch - 1, subs;
    if (nch === 2) {
      const Lb = blk[0], Rb = blk[1], M = new Int32Array(n), Sd = new Int32Array(n);
      for (let i = 0; i < n; i++) { M[i] = (Lb[i] + Rb[i]) >> 1; Sd[i] = Lb[i] - Rb[i]; }
      const bL = flacBest(Lb, n), bR = flacBest(Rb, n), bM = flacBest(M, n), bS = flacBest(Sd, n);
      const opts = [[bL.cost + bR.cost, 1], [bL.cost + bS.cost, 8], [bR.cost + bS.cost, 9], [bM.cost + bS.cost, 10]];
      opts.sort((a, b) => a[0] - b[0]); mode = opts[0][1] === 1 ? 1 : opts[0][1];
      if (mode === 1) { mode = 1; subs = [[Lb, bits, bL], [Rb, bits, bR]]; }
      else if (mode === 8) subs = [[Lb, bits, bL], [Sd, bits + 1, bS]];
      else if (mode === 9) subs = [[Sd, bits + 1, bS], [Rb, bits, bR]];
      else subs = [[M, bits, bM], [Sd, bits + 1, bS]];
    } else subs = blk.map(b => [b, bits, null]);
    const bw = new BW();
    bw.w(0xFFF8, 16);
    const bsCode = n === 4096 ? 12 : n === 8192 ? 13 : n <= 256 ? 6 : 7;
    bw.w(bsCode, 4); bw.w(srCode, 4);
    bw.w(nch === 2 ? mode : nch - 1, 4);
    /* mode 1 untuk stereo = independen (kode 1 = 2 kanal) */
    bw.w(szCode, 3); bw.w(0, 1);
    /* nomor frame UTF-8 */
    if (fn < 128) bw.w(fn, 8);
    else { const bytes = []; let v = fn, nb = 0; const lim = [0x7FF, 0xFFFF, 0x1FFFFF, 0x3FFFFFF, 0x7FFFFFFF]; let len = 2; while (len < 6 && v > lim[len - 2]) len++;
      for (let i = 1; i < len; i++) { bytes.unshift(0x80 | (v & 63)); v = Math.floor(v / 64); }
      bytes.unshift(((0xFF << (8 - len)) & 0xFF) | v); for (const b of bytes) bw.w(b, 8); }
    if (bsCode === 6) bw.w(n - 1, 8); else if (bsCode === 7) bw.w(n - 1, 16);
    bw.w(crc8(bw.bytes()), 8);
    for (const [x, bp, pre] of subs) flacSub(bw, x, n, bp, pre);
    bw.align(); bw.w(crc16(bw.bytes()), 16);
    const fb = bw.bytes().slice(); frames.push(fb); minF = Math.min(minF, fb.length); maxF = Math.max(maxF, fb.length);
    if (fn % 8 === 0) { onProg(s0 / N); await tick(ctrl); }
  }
  const hb = new BW();
  for (const c of 'fLaC') hb.w(c.charCodeAt(0), 8);
  hb.w(0x80, 8); hb.w(34, 24); hb.w(BS, 16); hb.w(BS, 16); hb.w(minF === 1e9 ? 0 : minF, 24); hb.w(maxF, 24);
  hb.w(sr, 20); hb.w(nch - 1, 3); hb.w(bits - 1, 5); hb.w(Math.floor(N / 4294967296), 4); hb.w(N % 4294967296, 32);
  for (let i = 0; i < 16; i++) hb.w(0, 8);
  return { parts: [hb.bytes().slice(), ...frames], mime: 'audio/flac' };
}

/* ---- Ogg Opus + AAC lewat WebCodecs ---- */
function oggPage(serial, seq, gran, type, packets) {
  const segs = [];
  for (const p of packets) { let l = p.length; while (l >= 255) { segs.push(255); l -= 255; } segs.push(l); }
  let dl = 0; for (const p of packets) dl += p.length;
  const o = new Uint8Array(27 + segs.length + dl), dv = new DataView(o.buffer);
  o.set([0x4F, 0x67, 0x67, 0x53, 0, type]); dv.setUint32(6, gran % 4294967296, true); dv.setUint32(10, Math.floor(gran / 4294967296), true);
  dv.setUint32(14, serial, true); dv.setUint32(18, seq, true); o[26] = segs.length; o.set(segs, 27);
  let q = 27 + segs.length; for (const p of packets) { o.set(p, q); q += p.length; }
  dv.setUint32(22, crcOgg(o), true);
  return o;
}
async function webCodecsEncode(cfg, chs, sr, ctrl, onProg, frameStep) {
  if (!window.AudioEncoder || !window.AudioData) throw new Error(L('Browser ini tidak punya encoder audio bawaan (WebCodecs). Pakai Chrome, Edge, atau Safari terbaru.','This browser has no built-in audio encoder (WebCodecs). Use a recent Chrome, Edge or Safari.'));
  const sup = await AudioEncoder.isConfigSupported(cfg).catch(() => ({ supported: false }));
  if (!sup.supported) throw new Error('NOSUP');
  const out = [], metas = []; let err = null;
  const enc = new AudioEncoder({ output: (ch, meta) => { const b = new Uint8Array(ch.byteLength); ch.copyTo(b); out.push({ b, dur: ch.duration }); if (meta && meta.decoderConfig && !metas.length) metas.push(meta.decoderConfig); }, error: e => { err = e; } });
  enc.configure(cfg);
  const N = chs[0].length, nch = chs.length;
  for (let s0 = 0; s0 < N; s0 += frameStep) {
    if (err) throw err;
    const m = Math.min(frameStep, N - s0), d = new Float32Array(m * nch);
    for (let c = 0; c < nch; c++) d.set(chs[c].subarray(s0, s0 + m), c * m);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: m, numberOfChannels: nch, timestamp: Math.round(s0 / sr * 1e6), data: d });
    enc.encode(ad); ad.close();
    while (enc.encodeQueueSize > 6) { await sleep(2); if (ctrl.cancelled) { try { enc.close(); } catch (e) { /* abaikan */ } throw new Cancel(); } }
    onProg(s0 / N); await tick(ctrl);
  }
  await enc.flush(); if (err) throw err; try { enc.close(); } catch (e) { /* abaikan */ }
  return { out, meta: metas[0] || null };
}
async function encOpus(chs, sr, kbps, ctrl, onProg, isOgg) {
  let rate = sr; if (![8000, 12000, 16000, 24000, 48000].includes(rate)) { chs = await resample(chs, rate, 48000); rate = 48000; }
  const nch = chs.length, N = chs[0].length, step = Math.round(rate * .02) * 25;
  let r;
  const bitrate = clamp(Math.round(kbps * 1000), 6000, 510000);
  try { r = await webCodecsEncode({ codec: 'opus', sampleRate: rate, numberOfChannels: nch, bitrate, opus: { application: 'audio', complexity: 10 } }, chs, rate, ctrl, onProg, step); }
  catch (e) { if (e.message === 'NOSUP') throw new Error(L('Encoder Opus tidak didukung browser ini.','The Opus encoder is not supported by this browser.')); throw e; }
  let pre = 312; if (r.meta && r.meta.description) { const d = new Uint8Array(r.meta.description.buffer || r.meta.description); if (d.length >= 12 && str4(d, 0) === 'Open') pre = d[10] | (d[11] << 8); }
  const head = new Uint8Array(19), hv = new DataView(head.buffer);
  head.set([0x4F, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64, 1, nch]); hv.setUint16(10, pre, true); hv.setUint32(12, rate, true); hv.setUint16(16, 0, true); head[18] = 0;
  const vendor = new TextEncoder().encode('MultiCompres.Arts'), tags = new Uint8Array(8 + 4 + vendor.length + 4), tv = new DataView(tags.buffer);
  tags.set([0x4F, 0x70, 0x75, 0x73, 0x54, 0x61, 0x67, 0x73]); tv.setUint32(8, vendor.length, true); tags.set(vendor, 12); tv.setUint32(12 + vendor.length, 0, true);
  const serial = (Math.random() * 4294967295) >>> 0, parts = []; let seq = 0;
  parts.push(oggPage(serial, seq++, 0, 2, [head])); parts.push(oggPage(serial, seq++, 0, 0, [tags]));
  const total48 = pre + Math.round(N * 48000 / rate);
  let acc = 0, pk = [], segc = 0;
  for (let i = 0; i < r.out.length; i++) {
    const p = r.out[i]; acc += Math.round((p.dur || 20000) * 0.048); pk.push(p.b); segc += Math.floor(p.b.length / 255) + 1;
    const last = i === r.out.length - 1;
    if (last || segc > 200 || pk.length >= 50) { parts.push(oggPage(serial, seq++, last ? Math.min(acc, total48) : Math.min(acc, total48), last ? 4 : 0, pk)); pk = []; segc = 0; }
  }
  return { parts, mime: isOgg ? 'audio/ogg' : 'audio/opus' };
}
async function encAac(chs, sr, kbps, ctrl, onProg) {
  const nch = chs.length, N = chs[0].length;
  const cands = [kbps, ...[320, 256, 192, 160, 128, 96, 64, 48, 32, 24, 16].sort((a, b) => Math.abs(a - kbps) - Math.abs(b - kbps))];
  let r = null, usedAdts = true, last = null;
  for (const kb of cands) {
    for (const fmt of ['adts', 'aac']) {
      try { r = await webCodecsEncode({ codec: 'mp4a.40.2', sampleRate: sr, numberOfChannels: nch, bitrate: kb * 1000, aac: { format: fmt } }, chs, sr, ctrl, onProg, 1024 * 24); usedAdts = fmt === 'adts'; break; }
      catch (e) { if (e.cancel) throw e; last = e; if (e.message !== 'NOSUP') throw e; }
    }
    if (r) break;
  }
  if (!r) throw new Error(L('Encoder AAC tidak tersedia di browser ini (Chrome Linux & Firefox belum mendukung). Coba Chrome/Edge di Windows, Mac, atau Android, atau pilih Opus/MP3.','The AAC encoder is not available in this browser (Chrome on Linux and Firefox do not support it yet). Try Chrome/Edge on Windows, Mac or Android, or choose Opus/MP3.'));
  let parts = r.out.map(o => o.b);
  if (!usedAdts || !(parts[0] && parts[0][0] === 0xFF && (parts[0][1] & 0xF0) === 0xF0)) {
    let A = r.meta && r.meta.description ? parseASC(new Uint8Array(r.meta.description.buffer || r.meta.description)) : null;
    if (!A) { const i = SRI.indexOf(sr); A = { aot: 2, sfi: i < 0 ? 4 : i, ch: nch }; }
    parts = parts.flatMap(b => [adtsHeader(b.length, A.aot, A.sfi, A.ch), b]);
  }
  return { parts, mime: 'audio/aac' };
}

/* ---- MP3 (lamejs: dimuat dari folder aplikasi, cache browser, atau CDN) ---- */
const LAME_URLS = ['lame.min.js', 'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js', 'https://unpkg.com/lamejs@1.2.1/lame.min.js'];
const LAME_KEY = 'audiopress.lame.v1';
let lamePromise = null;
const lameCached = () => { try { return !!localStorage.getItem(LAME_KEY); } catch (e) { return false; } };
function runLame(text) {
  if (window.lamejs && window.lamejs.Mp3Encoder) return true;
  const s = document.createElement('script'); s.textContent = text + '\n;window.lamejs=window.lamejs||(typeof lamejs!=="undefined"?lamejs:undefined);'; document.head.appendChild(s); s.remove();
  return !!(window.lamejs && window.lamejs.Mp3Encoder);
}
function loadLame() {
  if (window.lamejs && window.lamejs.Mp3Encoder) return Promise.resolve();
  if (lamePromise) return lamePromise;
  lamePromise = (async () => {
    try { const t = localStorage.getItem(LAME_KEY); if (t && runLame(t)) return; } catch (e) { /* abaikan */ }
    for (const u of LAME_URLS) {
      try {
        const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) continue;
        const t = await r.text(); if (t.length < 5000 || /^\s*</.test(t)) continue;
        if (runLame(t)) { try { localStorage.setItem(LAME_KEY, t); } catch (e) { /* abaikan */ } return; }
      } catch (e) { /* coba sumber berikutnya */ }
    }
    throw new Error(L('Encoder MP3 belum tersedia. Hubungkan internet sekali untuk mengunduhnya (otomatis tersimpan untuk offline), atau letakkan lame.min.js di folder aplikasi.','The MP3 encoder is not available yet. Connect to the internet once to download it (stored automatically for offline use), or place lame.min.js in the app folder.'));
  })();
  lamePromise.catch(() => { lamePromise = null; });
  return lamePromise;
}
async function encMp3(chs, sr, kbps, ctrl, onProg) {
  await loadLame();
  const nch = chs.length, N = chs[0].length, enc = new window.lamejs.Mp3Encoder(nch, sr, kbps), parts = [], B = 1152 * 20;
  const toI16 = (a, s, m) => { const o = new Int16Array(m); for (let i = 0; i < m; i++) { const x = clamp(a[s + i], -1, 1); o[i] = x < 0 ? x * 32768 : x * 32767; } return o; };
  for (let s0 = 0; s0 < N; s0 += B) {
    const m = Math.min(B, N - s0), l = toI16(chs[0], s0, m);
    const o = nch === 2 ? enc.encodeBuffer(l, toI16(chs[1], s0, m)) : enc.encodeBuffer(l);
    if (o && o.length) parts.push(new Uint8Array(o.buffer.slice(o.byteOffset, o.byteOffset + o.length)));
    if (((s0 / B) & 7) === 0) { onProg(s0 / N); await tick(ctrl); }
  }
  const f = enc.flush(); if (f && f.length) parts.push(new Uint8Array(f.buffer.slice(f.byteOffset, f.byteOffset + f.length)));
  return { parts, mime: 'audio/mpeg' };
}

/* =========================================================
   Penghilang noise: pengurangan spektral di perangkat (tanpa server)
   ========================================================= */
function makeFFT(N) {
  const lv = Math.round(Math.log2(N)), rev = new Uint32Array(N), cs = new Float64Array(N / 2), sn = new Float64Array(N / 2);
  for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < lv; b++) r |= ((i >> b) & 1) << (lv - 1 - b); rev[i] = r; }
  for (let i = 0; i < N / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / N); sn[i] = Math.sin(2 * Math.PI * i / N); }
  return (re, im, inv) => {
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1, step = N / size;
      for (let st = 0; st < N; st += size) {
        for (let k = 0, t = 0; k < half; k++, t += step) {
          const wr = cs[t], wi = inv ? sn[t] : -sn[t], a = st + k, b = a + half;
          const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
    }
    if (inv) for (let i = 0; i < N; i++) { re[i] /= N; im[i] /= N; }
  };
}
/* rise: kenaikan perkiraan noise (dB/detik); bias: kompensasi estimasi minimum; gw: bobot lantai global;
   a: [kekuatan-min, kekuatan-maks] pengali pengurangan; fl: lantai gain (dB) [lemah, kuat]; hp: high-pass (Hz) */
const NOISE = {
  auto:      { rise: 1.5, bias: 1.5, gw: 1.0, a: [1.0, 2.6], fl: [-14, -34], hp: 60 },
  vehicle:   { rise: 1.0, bias: 1.5, gw: 1.0, a: [1.1, 2.6], fl: [-14, -32], hp: 90, low: 400 },
  crowd:     { rise: 6.0, bias: 1.3, gw: 0.6, a: [0.8, 2.2], fl: [-8, -22], hp: 100, speech: [300, 3800] },
  equipment: { rise: 0.6, bias: 1.7, gw: 1.0, a: [1.3, 3.6], fl: [-16, -40], hp: 50 }
};
async function denoise(chs, sr, opt, ctrl, onProg) {
  const P = NOISE[opt.type] || NOISE.auto, amt = clamp(opt.amt, 0, 1);
  const N = sr >= 32000 ? 2048 : 1024, n = chs[0].length, long = n / sr * chs.length > 1800;
  const H = long ? N / 2 : N / 4, norm = 2 * H / N, bins = N / 2 + 1, fft = makeFFT(N);
  const win = new Float64Array(N); for (let i = 0; i < N; i++) win[i] = Math.sin(Math.PI * (i + .5) / N);
  const alpha = P.a[0] + (P.a[1] - P.a[0]) * amt, beta = Math.pow(10, (P.fl[0] + (P.fl[1] - P.fl[0]) * amt) / 20);
  const rise = Math.pow(10, P.rise * H / sr / 20), hz = N > 0 ? sr / N : 1;
  const wA = new Float64Array(bins), hpG = new Float64Array(bins), hpF = P.hp * (.6 + .4 * amt);
  for (let k = 0; k < bins; k++) {
    const f = k * hz; let w = 1;
    if (P.low && f < P.low) w = 1.2;
    if (P.speech) w = (f >= P.speech[0] && f <= P.speech[1]) ? .75 : 1.25;
    wA[k] = alpha * w;
    hpG[k] = k === 0 ? 0 : f >= hpF ? 1 : Math.pow(f / hpF, 2);
  }
  const nF = Math.max(1, Math.ceil((n + N - H) / H));
  const re = new Float64Array(N), im = new Float64Array(N);
  const analyze = (x, f) => {
    const st = f * H - (N - H);
    for (let j = 0; j < N; j++) { const i = st + j; re[j] = i >= 0 && i < n ? x[i] * win[j] : 0; im[j] = 0; }
    fft(re, im, false);
  };
  const outs = [];
  for (let c = 0; c < chs.length; c++) {
    const x = chs[c], out = new Float32Array(n);
    /* 1) lantai noise global: persentil rendah dari cuplikan frame */
    const M = Math.min(nF, 320), cols = Array.from({ length: bins }, () => new Float32Array(M)), G = new Float64Array(bins);
    for (let m = 0; m < M; m++) {
      analyze(x, M === 1 ? 0 : Math.floor(m * (nF - 1) / (M - 1)));
      for (let k = 0; k < bins; k++) cols[k][m] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
      if ((m & 31) === 0) await tick(ctrl);
    }
    for (let k = 0; k < bins; k++) { cols[k].sort(); G[k] = cols[k][Math.floor(.12 * (M - 1))]; }
    /* 2) pelacakan noise + penapisan */
    const Ps = new Float64Array(bins), Nz = Float64Array.from(G), gs = new Float64Array(bins).fill(1), tg = new Float64Array(bins), mag = new Float64Array(bins);
    let primed = false;
    for (let f = 0; f < nF; f++) {
      analyze(x, f);
      for (let k = 0; k < bins; k++) {
        const m = Math.sqrt(re[k] * re[k] + im[k] * im[k]); mag[k] = m;
        Ps[k] = primed ? .6 * Ps[k] + .4 * m : m;
        if (Ps[k] < Nz[k]) Nz[k] += (Ps[k] - Nz[k]) * .6; else Nz[k] = Nz[k] * rise + 1e-7;
        const ne = Math.max(Nz[k], G[k] * P.gw) * P.bias;
        let y = m - wA[k] * ne; const fl = beta * m; if (y < fl) y = fl;
        tg[k] = (y / (m + 1e-12)) * hpG[k];
      }
      primed = true;
      for (let k = 0; k < bins; k++) { const t = tg[k]; gs[k] += (t - gs[k]) * (t > gs[k] ? .85 : .3); }
      for (let k = 0; k < bins; k++) {
        const g = (k > 0 && k < bins - 1) ? (gs[k - 1] + 2 * gs[k] + gs[k + 1]) * .25 : gs[k];
        re[k] *= g; im[k] *= g;
        if (k > 0 && k < N / 2) { re[N - k] *= g; im[N - k] *= g; }
      }
      fft(re, im, true);
      const st = f * H - (N - H);
      for (let j = 0; j < N; j++) { const i = st + j; if (i >= 0 && i < n) out[i] += re[j] * win[j] * norm; }
      if ((f & 3) === 0) { onProg((c + f / nF) / chs.length); await tick(ctrl); }
    }
    outs.push(out);
  }
  onProg(1);
  return outs;
}

/* =========================================================
   Perencana: bitrate / ukuran target
   ========================================================= */
const MP3_V1 = [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const MP3_V2 = [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
function snapDown(list, v) { let r = list[0]; for (const x of list) if (x <= v) r = x; return r; }
function targetBytes(item) {
  if (S.mode === 'size') return Math.max(1, S.sizeVal * UNIT[S.sizeUnit]);
  if (S.mode === 'percent') return Math.max(1, item.file.size * S.pct / 100);
  return 0;
}
function makePlan(item, dur, srcCh, decRate) {
  const f = S.fmt, lossy = FORMATS[f].lossy, target = targetBytes(item), warns = [];
  let ch = S.ch === 'auto' ? Math.min(2, srcCh) : +S.ch;
  let sr = S.rate === 'auto' ? decRate : +S.rate, kbps = S.kbps, bits = S.bits;
  if (lossy) {
    if (target) {
      kbps = target * .965 * 8 / Math.max(.5, dur) / 1000;
      if (S.ch === 'auto' && ch === 2 && kbps < ({ mp3: 48, aac: 40, opus: 24, ogg: 24 }[f])) ch = 1;
      if (S.rate === 'auto' && f === 'mp3') sr = kbps < 12 ? 11025 : kbps < 24 ? 16000 : kbps < 64 ? 24000 : (decRate > 48000 ? 48000 : decRate);
      if (S.rate === 'auto' && f === 'aac' && kbps < 24) sr = 24000;
      if (S.ch === 'auto' && ch === 1 && kbps > 0) { /* mono sudah */ }
    } else if (S.ch === 'auto' && ch === 2 && S.kbps < ({ mp3: 48, aac: 40, opus: 24, ogg: 24 }[f])) ch = 1;
    let lo, hi, snapped = kbps;
    if (f === 'mp3') { const L = sr >= 32000 ? MP3_V1 : MP3_V2; lo = L[0]; hi = L[L.length - 1]; snapped = snapDown(L, kbps); }
    else if (f === 'aac') { lo = 16; hi = 320; snapped = clamp(Math.floor(kbps), lo, hi); }
    else { lo = 6; hi = 320; snapped = clamp(Math.floor(kbps), lo, hi); }
    if (target && kbps < lo) warns.push(L('Target terlalu kecil; bitrate minimum ' + lo + ' kbps dipakai', 'Target too small; minimum bitrate of ' + lo + ' kbps used'));
    kbps = snapped;
    if (f === 'opus' || f === 'ogg') { /* rate dipetakan ke 48k bila tidak didukung */ }
    return { f, ch, sr, kbps, bits, target, warns, ladder: null };
  }
  /* WAV / FLAC: tangga penurunan kualitas */
  const cand = [], rates = [sr, ...[48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000].filter(r => r < sr)];
  const b0 = f === 'flac' ? (bits > 16 ? 24 : 16) : bits;
  const addC = (c, r, b) => cand.push({ ch: c, sr: r, bits: b });
  addC(ch, sr, b0);
  if (target) {
    if (b0 > 16) addC(ch, sr, 16);
    if (ch === 2) addC(1, sr, Math.min(b0, 16));
    for (const r of rates.slice(1)) { addC(ch === 2 ? 1 : ch, r, Math.min(b0, 16)); }
    if (f === 'wav') addC(1, 8000, 8);
  }
  const est = c => { const raw = dur * c.sr * c.ch * c.bits / 8 + 44; return f === 'flac' ? raw * (c.bits > 16 ? .62 : .58) : raw; };
  let pick = 0;
  if (target) { pick = cand.findIndex(c => est(c) <= target * .96); if (pick < 0) { pick = cand.length - 1; warns.push(L('Target terlalu kecil untuk ' + f.toUpperCase() + '; kualitas diturunkan semaksimal mungkin', 'Target too small for ' + f.toUpperCase() + '; quality lowered as far as possible')); } }
  return { f, ch: cand[pick].ch, sr: cand[pick].sr, kbps: 0, bits: cand[pick].bits, target, warns, ladder: cand, pick };
}

/* =========================================================
   Konversi satu file
   ========================================================= */
let items = [], nextId = 1, running = false, ctrl = { cancelled: false }, dirHandle = null;
let usedNames = new Set();
let tool = null, viewIsTool = false;

function uniqueName(n) {
  if (!usedNames.has(n.toLowerCase())) { usedNames.add(n.toLowerCase()); return n; }
  const m = n.match(/^(.*?)(\.[^.]+)$/), b = m ? m[1] : n, e = m ? m[2] : '';
  for (let i = 2; ; i++) { const c = b + ' (' + i + ')' + e; if (!usedNames.has(c.toLowerCase())) { usedNames.add(c.toLowerCase()); return c; } }
}
async function encodeWith(plan, chs, ctrl2, onProg) {
  const { f, sr, kbps, bits } = plan;
  if (f === 'wav') return encWav(chs, sr, bits, ctrl2, onProg);
  if (f === 'flac') return encFlac(chs, sr, bits, ctrl2, onProg);
  if (f === 'mp3') return encMp3(chs, sr, kbps, ctrl2, onProg);
  if (f === 'aac') return encAac(chs, sr, kbps, ctrl2, onProg);
  return encOpus(chs, sr, kbps, ctrl2, onProg, f === 'ogg');
}
/* ---- Stabilizer video: satu file ---- */
async function stabilizeItem(it) {
  const t0 = performance.now();
  it.status = 'run'; it.prog = 0; it.msg = L('Membaca…', 'Reading…'); it.out = null; paintItem(it);
  try {
    const o = { smooth: S.stabSmooth, strength: S.stabStrength, vib: S.stabVib, vibType: S.stabVibType, rot: S.stabRot, zoom: S.stabZoom, maxZoom: S.stabMaxZoom, deflick: S.stabDeflick, quality: S.stabQuality, audio: S.stabAudio };
    let last = 0;
    const vc = it.tool === 'vcompress';
    const onP = (p, m) => { it.prog = p; if (m) it.msg = m; const now = performance.now(); if (now - last > 120) { last = now; paintItem(it); } };
    const res = vc ? await STAB.compress(it.file, (+S.vcVal || 10) * UNIT[S.vcUnit || 'MB'], +S.vcRes || 0, !!S.vcSharp, ctrl, onP) : await STAB.stabilize(it.file, o, ctrl, onP);
    const name = uniqueName(safeName(baseName(it.file.name)) + (vc ? '-compress' : '-stabil') + (res.blob === it.file ? (it.file.name.match(/\.[^.]+$/) || ['.mp4'])[0] : '.mp4'));
    it.dur = res.dur;
    it.out = { name, size: res.size, crc: null, blob: res.blob, kind: 'video', info: res.info, warns: res.warns, saved: false, date: new Date(), dbg: res.dbg };
    if (dirHandle) {
      try { const fh = await dirHandle.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(res.blob); await w.close(); it.out.saved = true; it.out.blob = null; }
      catch (e) { it.out.warns.push(L('Gagal simpan ke folder: ', 'Could not save to folder: ') + e.message); }
    }
    it.status = 'done'; it.prog = 1; it.msg = ''; it.secs = (performance.now() - t0) / 1000;
  } catch (e) {
    if (e.cancel) { it.status = 'wait'; it.prog = 0; it.msg = L('Dibatalkan', 'Cancelled'); }
    else { console.error(e); it.status = 'err'; it.msg = e && e.message ? e.message : String(e); }
  }
  paintItem(it); paintSummary();
}
/* ---- Dokumen: kompres / konversi satu file ---- */
async function docItem(it) {
  const t0 = performance.now();
  it.status = 'run'; it.prog = 0; it.msg = L('Membaca…', 'Reading…'); it.out = null; paintItem(it);
  try {
    if (!DOCS) throw new Error(L('File docs.js tidak termuat. Ekstrak seluruh ZIP ke satu folder lalu buka index.html dari sana.', 'docs.js did not load. Extract the whole ZIP into one folder and open index.html from there.'));
    let last = 0; const prog = async p => { it.prog = Math.max(0, Math.min(1, p)); it.msg = it.tool === 'doccompress' ? L('Mengecilkan…', 'Shrinking…') : L('Mengonversi…', 'Converting…'); const n = performance.now(); if (n - last > 100) { last = n; paintItem(it); await new Promise(r => setTimeout(r, 0)); } };
    let res;
    if (it.tool === 'imgcompress') res = await IMG.compress(it.file, IMG.opts(), prog);
    else if (it.tool === 'doccompress') res = await DOCS.compress(it.file, { level: S.docLevel, targetBytes: S.docKB > 0 ? S.docKB * 1024 : 0, raster: S.docRaster }, prog, ctrl);
    else res = await DOCS.convert(it.file, { to: S.docTo, mode: S.docMode }, prog, ctrl);
    const base = safeName(baseName(it.file.name));
    const name = uniqueName(it.tool !== 'docconvert' ? base + '-kecil.' + res.ext : base + '.' + res.ext);
    it.dur = (performance.now() - t0) / 1000;
    it.out = { name, size: res.blob.size, crc: null, blob: res.blob, info: res.info, warns: res.warns || [], saved: false, date: new Date() };
    if (dirHandle) {
      try { const fh = await dirHandle.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(res.blob); await w.close(); it.out.saved = true; it.out.blob = null; }
      catch (e) { it.out.warns.push(L('Gagal simpan ke folder: ', 'Could not save to folder: ') + e.message); }
    }
    it.status = 'done'; it.prog = 1; it.msg = '';
  } catch (e) {
    if (e && e.cancel) { it.status = 'wait'; it.prog = 0; it.msg = L('Dibatalkan', 'Cancelled'); }
    else { console.error(e); it.status = 'err'; const raw = e && e.message ? e.message : String(e); it.msg = raw + (/is not a function|is not defined|undefined/i.test(raw) ? L(' — kemungkinan browser terlalu lama; perbarui Chrome/Edge/Safari.', ' — your browser may be too old; update Chrome/Edge/Safari.') : '') + (e && e.name && e.name !== 'Error' ? ' [' + e.name + ']' : ''); }
  }
  paintItem(it); paintSummary();
}
async function encAudioForMp4(chs, sr, ctrl, onProg) {
  const kb = chs.length > 1 ? 160 : 96;
  try {
    const r = await encAac(chs, sr, kb, ctrl, onProg);
    let n = 0; for (const p of r.parts) n += p.length;
    const all = new Uint8Array(n); let q = 0; for (const p of r.parts) { all.set(p, q); q += p.length; }
    const a = STAB.parseAdts(all);
    if (a.frames.length) return { kind: 'aac', frames: a.frames, aot: a.aot, sfi: a.sfi, ch: a.ch, label: 'AAC ' + kb + ' kbps' };
  } catch (e) { if (e && e.cancel) throw e; console.warn('AAC tidak tersedia, pakai Opus:', e); }
  let c2 = chs, rate = sr; if (rate !== 48000) { c2 = await resample(chs, rate, 48000); rate = 48000; }
  let r;
  try { r = await webCodecsEncode({ codec: 'opus', sampleRate: 48000, numberOfChannels: c2.length, bitrate: kb * 1000, opus: { application: 'audio', complexity: 10 } }, c2, 48000, ctrl, onProg, 960 * 25); }
  catch (e) { if (e && e.cancel) throw e; throw new Error(L('Browser ini tidak punya encoder audio (AAC/Opus) untuk menyusun video.', 'This browser has no audio encoder (AAC/Opus) to build the video.')); }
  let pre = 312; const d = r.meta && r.meta.description; if (d) { const u = new Uint8Array(d.buffer ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d); if (u.length >= 12 && str4(u, 0) === 'Open') pre = u[10] | (u[11] << 8); }
  return { kind: 'opus', frames: r.out.map(o => o.b), durs: r.out.map(o => Math.round((o.dur || 20000) * .048)), ch: c2.length, pre, label: 'Opus ' + kb + ' kbps' };
}
async function blobCrc(blob) {
  let c = 0; const step = 16 << 20;
  for (let o = 0; o < blob.size; o += step) c = crc32(new Uint8Array(await blob.slice(o, o + step).arrayBuffer()), c);
  return c;
}
async function convertItem(it) {
  if (it.tool === 'stabilize' || it.tool === 'vcompress') return stabilizeItem(it);
  if (TOOLS[it.tool].docs) return docItem(it);
  const t0 = performance.now();
  it.status = 'run'; it.prog = 0; it.msg = L('Membaca…','Reading…'); it.out = null; paintItem(it);
  const set = (p, m) => { it.prog = p; if (m) it.msg = m; paintItem(it); };
  try {
    const decRate = S.rate === 'auto' ? 48000 : +S.rate;
    let vinfo = null, vWarn = null;
    if ((it.tool === 'denoise' || (it.tool === 'eq' && S.eqSpeed === 100)) && S.noiseKeepVideo && !AUDIO_EXT.test(it.file.name) && !/^audio\//.test(it.file.type)) {
      try { vinfo = await STAB.readMp4(it.file); } catch (e) { vWarn = L('Video ini bukan MP4/MOV yang bisa dibaca (' + (e && e.message ? e.message : e) + '), jadi hasil disimpan sebagai audio saja.', 'This video is not a readable MP4/MOV (' + (e && e.message ? e.message : e) + '), so the result was saved as audio only.'); }
    }
    if (it.tool === 'eq' && S.eqSpeed !== 100 && S.noiseKeepVideo && !AUDIO_EXT.test(it.file.name) && !/^audio\//.test(it.file.type)) vWarn = L('Kecepatan diubah, jadi gambar video tidak bisa ikut. Hasil disimpan sebagai audio saja.', 'The speed was changed, so the picture cannot follow. The result was saved as audio only.');
    if (S.fmt === 'mp3' && !vinfo) { it.msg = L('Menyiapkan encoder MP3…','Preparing MP3 encoder…'); paintItem(it); await loadLame(); }
    const buf = await decodeFile(it.file, decRate, ctrl, p => set(p * .25, L('Membaca audio…','Reading audio…')));
    if (!buf || !buf.length) throw new Error(L('Tidak ada trek audio di file ini.','No audio track in this file.'));
    set(.28, L('Memproses…','Processing…')); await tick(ctrl);
    const dur = buf.duration, srcCh = buf.numberOfChannels;
    let plan = vinfo ? { ch: Math.min(2, srcCh), warns: [] } : makePlan(it, dur, srcCh, buf.sampleRate);
    if (vWarn) plan.warns.push(vWarn);
    let chs = mixdown(buf, plan.ch);
    let encBase = .3;
    if (it.tool === 'denoise') {
      chs = await denoise(chs, buf.sampleRate, { type: S.noiseType, amt: S.noiseAmt / 100 }, ctrl, p => set(.28 + p * .22, L('Menghilangkan noise…', 'Removing noise…')));
      encBase = .5;
    }
    let eqInfo = null;
    if (it.tool === 'eq') {
      if (!EQ) throw new Error(L('eq.js tidak termuat. Muat ulang halaman.', 'eq.js did not load. Reload the page.'));
      eqInfo = await EQ.process(chs, buf.sampleRate, eqParams(), ctrl, p => set(.28 + p * .24, L('Menyetel suara…', 'Tuning the sound…')));
      if (eqInfo.chs) chs = eqInfo.chs;
      if (vinfo) chs = chs.map(x => x.subarray(0, buf.length));
      encBase = .52;
    }
    applyGain(chs);
    it.dur = dur;
    const eqTxt = eqInfo ? EQ_NAME[S.eqProfile] ? L(EQ_NAME[S.eqProfile][0], EQ_NAME[S.eqProfile][1]) + ' · ' + fmtLufs(eqInfo.lufsOut) + ' LUFS · ' + L('puncak ', 'peak ') + eqInfo.peakOutDb.toFixed(1) + ' dB · ' + (S.eqSpeed !== 100 ? L('kecepatan ', 'speed ') + S.eqSpeed + '% · ' : '') + (S.eqReverb ? 'reverb ' + S.eqReverb + '% · ' : '') : '' : '';
    if (vinfo) {
      const au = await encAudioForMp4(chs, buf.sampleRate, ctrl, p => set(encBase + p * (.75 - encBase), eqInfo ? L('Mengompres audio…', 'Encoding the audio…') : L('Mengompres audio bersih…', 'Encoding the cleaned audio…')));
      set(.75, L('Menyusun video…', 'Building video…'));
      const blob = await STAB.remuxWithAudio(it.file, vinfo, au, ctrl, p => set(.75 + p * .24));
      const name = uniqueName(safeName(baseName(it.file.name)) + (S.suffix ? S.suffix.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '') : '') + '.mp4');
      it.out = { name, size: blob.size, crc: null, blob, kind: 'video', info: (eqInfo ? eqTxt + L('MP4 · gambar asli + audio disetel · ', 'MP4 · original picture + tuned audio · ') : L('MP4 · gambar asli + audio bersih · ', 'MP4 · original picture + clean audio · ')) + au.label, lufsIn: eqInfo && eqInfo.lufsIn, lufsOut: eqInfo && eqInfo.lufsOut, warns: plan.warns, saved: false, date: new Date() };
      if (dirHandle) {
        try { const fh = await dirHandle.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(blob); await w.close(); it.out.saved = true; it.out.blob = null; }
        catch (e) { it.out.warns.push(L('Gagal simpan ke folder: ', 'Could not save to folder: ') + e.message); }
      }
      it.status = 'done'; it.prog = 1; it.msg = ''; it.secs = (performance.now() - t0) / 1000;
      paintItem(it); paintSummary(); return;
    }
    let tries = 0, res = null, curPick = plan.pick || 0, rateNow = buf.sampleRate, chsNow = chs, chNow = plan.ch;
    for (;;) {
      if (plan.ladder) { const c = plan.ladder[curPick]; plan = Object.assign(plan, { ch: c.ch, sr: c.sr, bits: c.bits }); }
      if (chsNow.length !== plan.ch) { chsNow = mixdown({ length: chsNow[0].length, numberOfChannels: chsNow.length, getChannelData: i => chsNow[i] }, plan.ch); }
      if (plan.sr !== rateNow) { set(encBase, L('Mengubah sample rate…', 'Changing sample rate…')); chsNow = await resample(chsNow, rateNow, plan.sr); rateNow = plan.sr; }
      it.msg = L('Mengompres ke ', 'Encoding to ') + FORMATS[plan.f].l + '…';
      res = await encodeWith(plan, chsNow, ctrl, p => set(encBase + p * (1 - encBase)));
      let size = 0; for (const p of res.parts) size += p.length;
      res.size = size;
      /* FLAC: verifikasi ukuran, turunkan bertahap bila perlu */
      if (plan.f === 'flac' && plan.target && size > plan.target && plan.ladder && curPick < plan.ladder.length - 1 && tries < 4) { tries++; curPick++; continue; }
      break;
    }
    if (plan.target && res.size > plan.target * 1.06 && !plan.warns.length) plan.warns.push(L('Ukuran ' + fmtB(res.size) + ' sedikit di atas target', 'Size ' + fmtB(res.size) + ' is slightly above target'));
    let crc = 0; for (const p of res.parts) crc = crc32(p, crc);
    const name = uniqueName(safeName(baseName(it.file.name)) + (S.suffix ? S.suffix.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '') : '') + '.' + FORMATS[plan.f].ext);
    const blob = new Blob(res.parts, { type: res.mime });
    const info = FORMATS[plan.f].l + ' · ' + (plan.kbps ? plan.kbps + ' kbps · ' : plan.bits + '-bit · ') + fmtHz(plan.sr) + ' · ' + (plan.ch === 1 ? 'Mono' : 'Stereo');
    it.out = { name, size: res.size, crc, blob, info: eqTxt + info, lufsIn: eqInfo && eqInfo.lufsIn, lufsOut: eqInfo && eqInfo.lufsOut, warns: plan.warns, saved: false, date: new Date() };
    if (dirHandle) {
      try { const fh = await dirHandle.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(blob); await w.close(); it.out.saved = true; it.out.blob = null; }
      catch (e) { it.out.warns.push(L('Gagal simpan ke folder: ', 'Could not save to folder: ') + e.message); }
    }
    it.status = 'done'; it.prog = 1; it.msg = ''; it.secs = (performance.now() - t0) / 1000;
  } catch (e) {
    if (e.cancel) { it.status = 'wait'; it.prog = 0; it.msg = L('Dibatalkan', 'Cancelled'); }
    else { console.error(e); it.status = 'err'; it.msg = e && e.message ? e.message : String(e); }
  }
  paintItem(it); paintSummary();
}

async function runQueue(list) {
  if (running) return; running = true; ctrl = { cancelled: false };
  const todo = list.filter(i => i.status !== 'run'); todo.forEach(i => { i.status = 'wait'; i.msg = L('Menunggu…','Waiting…'); paintItem(i); });
  const total = todo.length; let doneN = 0; const t0 = performance.now();
  setRunUI(true);
  let idx = 0;
  const upd = () => {
    const p = $('#overall'); p.hidden = false; $('#overallBar').style.width = (doneN / total * 100) + '%';
    const el = (performance.now() - t0) / 1000, eta = doneN ? el / doneN * (total - doneN) : 0;
    $('#overallTxt').textContent = doneN + ' / ' + total + L(' selesai', ' done') + (doneN && doneN < total ? L(' · perkiraan sisa ', ' · about left ') + fmtT(eta) : '');
  };
  upd();
  const worker = async () => {
    while (!ctrl.cancelled && idx < todo.length) { const it = todo[idx++]; await convertItem(it); doneN++; upd(); }
  };
  const conc = todo.some(i => i.tool === 'stabilize' || i.tool === 'vcompress') ? 1 : S.conc;   /* stabilizer berat: satu video sekali jalan */
  await Promise.all(Array.from({ length: Math.min(conc, total) || 1 }, worker));
  running = false; setRunUI(false);
  const ok = todo.filter(i => i.status === 'done').length, bad = todo.filter(i => i.status === 'err').length;
  $('#overallTxt').textContent = ctrl.cancelled ? L('Dihentikan · ', 'Stopped · ') + ok + L(' selesai', ' done') : L('Selesai · ', 'Finished · ') + ok + L(' berhasil', ' succeeded') + (bad ? ', ' + bad + L(' gagal', ' failed') : '') + L(' dalam ', ' in ') + fmtT((performance.now() - t0) / 1000);
  if (!ctrl.cancelled) { $('#overallBar').style.width = '100%'; toast(L('Selesai: ', 'Done: ') + ok + L(' berhasil', ' succeeded') + (bad ? ', ' + bad + L(' gagal', ' failed') : '')); }
  todo.forEach(i => { if (i.status === 'wait') { i.msg = ''; paintItem(i); } });
  paintSummary();
}

/* =========================================================
   ZIP & unduhan
   ========================================================= */
function buildZip(entries) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  for (const e of entries) {
    const nm = enc.encode(e.name), d = e.date || new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true); lh.setUint16(10, time, true); lh.setUint16(12, date, true);
    lh.setUint32(14, e.crc, true); lh.setUint32(18, e.size, true); lh.setUint32(22, e.size, true); lh.setUint16(26, nm.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), nm, e.blob);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, time, true); ch.setUint16(14, date, true);
    ch.setUint32(16, e.crc, true); ch.setUint32(20, e.size, true); ch.setUint32(24, e.size, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), nm);
    off += 30 + nm.length + e.size;
  }
  let cl = 0; for (const c of central) cl += c.length;
  const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true); end.setUint32(12, cl, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function doneItems(sel) { return items.filter(i => i.status === 'done' && i.out && (!sel || i.sel)); }
async function downloadZip(sel) {
  const list = doneItems(sel).filter(i => i.out.blob);
  if (!list.length) { toast(sel ? L('Pilih file yang sudah selesai diproses', 'Select files that have finished processing') : L('Belum ada hasil yang bisa diunduh', 'No results to download yet')); return; }
  for (const i of list) if (i.out.crc == null) { toast(L('Menyiapkan ZIP…', 'Preparing ZIP…')); i.out.crc = await blobCrc(i.out.blob); }
  const max = S.zip * 1048576, groups = []; let cur = [], sz = 0;
  for (const i of list) { if (cur.length && (sz + i.out.size > max || cur.length >= 60000)) { groups.push(cur); cur = []; sz = 0; } cur.push(i); sz += i.out.size; }
  if (cur.length) groups.push(cur);
  for (let g = 0; g < groups.length; g++) {
    const z = buildZip(groups[g].map(i => ({ name: i.out.name, blob: i.out.blob, crc: i.out.crc, size: i.out.size, date: i.out.date })));
    saveBlob(z, 'MultiCompres.Arts-' + (groups.length > 1 ? 'bagian-' + (g + 1) + 'dari' + groups.length : (sel ? 'terpilih' : 'semua')) + '.zip');
    if (g < groups.length - 1) await sleep(900);
  }
  toast(groups.length > 1 ? L('ZIP dibagi menjadi ' + groups.length + ' bagian', 'ZIP split into ' + groups.length + ' parts') : L('ZIP diunduh (' + list.length + ' file)', 'ZIP downloaded (' + list.length + ' files)'));
}
async function downloadEach() {
  const list = doneItems(true).filter(i => i.out.blob);
  if (!list.length) { toast(L('Pilih file yang sudah selesai diproses', 'Select files that have finished processing')); return; }
  if (list.length > 5) toast(L('Jika browser menanyakan izin unduhan berganda, pilih Izinkan','If the browser asks to allow multiple downloads, choose Allow'));
  for (const i of list) { saveBlob(i.out.blob, i.out.name); await sleep(450); }
}

/* =========================================================
   UI: daftar antrean
   ========================================================= */
const ICO = {
  dl: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>',
  x: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  re: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5"/></svg>',
  pv: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 5v14l12-7z"/></svg>'
};
const VALID = /\.(mp4|m4v|mov|avi|mkv|flv|webm|3gp|3g2|wmv|ogv|mpg|mpeg|ts|mts|m2ts|vob|mp3|m4a|aac|wav|ogg|opus|flac|wma|aiff?)$/i;
const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|opus|flac|wma|aiff?)$/i;
const STAB_EXT = /\.(mp4|m4v|mov|3gp|3g2|qt)$/i;
const CH = (window.makeChordStudio && window.makeNotes ? window.makeChordStudio({ L, toast, decodeFile, tick, saveBlob }) : null);
const UPL = (window.makeUploadTool ? window.makeUploadTool({ L, toast }) : null);
const LK = (window.makeLinkTool ? window.makeLinkTool({ L, toast, saveBlob }) : null);
const DOCS = window.makeDocs ? window.makeDocs({ L, lang: () => S.lang }) : null;
const DOC_EXT = /\.(pdf|docx|pptx|xlsx|doc|xls|ppt)$/i;
const EQ = (window.makeEQ ? window.makeEQ({ tick, clamp }) : null);
const STAB = window.makeStabilizer ? window.makeStabilizer({ L, tick, Cancel, sleep, clamp }) : {
  supported: () => false,
  stabilize: async () => { throw new Error(L('File stab.js tidak ditemukan. Ekstrak seluruh isi ZIP ke satu folder (index.html, app.js, stab.js, style.css, dll.) lalu buka index.html dari folder itu.', 'stab.js was not found. Extract the whole ZIP into one folder (index.html, app.js, stab.js, style.css, etc.) and open index.html from there.')); }
};
function addFiles(fl) {
  if (!viewIsTool || !tool) { toast(L('Pilih alat dulu', 'Choose a tool first')); return; }
  if (TOOLS[tool].docs) {
    if (tool === 'imgcompress') {
      const ok = Array.from(fl).filter(f => IMG.EXT.test(f.name));
      if (!ok.length) { toast(L('Pilih file gambar.', 'Choose image files.')); return; }
      for (const f of ok) { const it = { id: nextId++, file: f, tool, status: 'wait', prog: 0, msg: '', sel: true, out: null }; items.push(it); $('#list').insertAdjacentHTML('beforeend', rowHtml(it)); }
      items.forEach(paintItem); paintSummary(); toast(ok.length + L(' file ditambahkan', ' files added')); return;
    }
    const all = Array.from(fl), ok = all.filter(f => DOC_EXT.test(f.name) || f.type === 'application/pdf');
    if (!ok.length) { toast(L('Alat ini menerima PDF, DOCX, PPTX, dan XLSX.', 'This tool accepts PDF, DOCX, PPTX and XLSX.')); return; }
    const fr = []; for (const f of ok) { const it = { id: nextId++, file: f, tool, status: 'wait', prog: 0, msg: '', sel: true, out: null }; items.push(it); fr.push(rowHtml(it)); }
    $('#list').insertAdjacentHTML('beforeend', fr.join('')); items.forEach(paintItem);
    paintSummary(); toast(ok.length + L(' file ditambahkan', ' files added') + (all.length > ok.length ? L(' · ' + (all.length - ok.length) + ' dilewati', ' · ' + (all.length - ok.length) + ' skipped') : '')); return;
  }
  let arr = Array.from(fl).filter(f => VALID.test(f.name) || /^(video|audio)\//.test(f.type)), skipped = 0;
  if (TOOLS[tool].audioOnly) {
    const au = arr.filter(f => AUDIO_EXT.test(f.name) || /^audio\//.test(f.type));
    skipped = arr.length - au.length; arr = au;
  }
  if (TOOLS[tool].videoOnly) {
    const vd = arr.filter(f => STAB_EXT.test(f.name) || /^video\/(mp4|quicktime|3gpp2?)$/.test(f.type));
    skipped = arr.length - vd.length; arr = vd;
  }
  if (!arr.length) { toast(skipped ? (TOOLS[tool].videoOnly ? L('Alat ini menerima video MP4, MOV, M4V, atau 3GP. Format lain ubah dulu ke MP4.', 'This tool accepts MP4, MOV, M4V or 3GP video. Convert other formats to MP4 first.') : L('Alat ini hanya menerima file audio. Untuk video pakai “Video → Audio”.', 'This tool only accepts audio files. For video use “Video → Audio”.')) : L('Tidak ada file video/audio yang dikenali', 'No recognised video/audio files')); return; }
  const frag = [];
  for (const f of arr) { const it = { id: nextId++, file: f, tool, status: 'wait', prog: 0, msg: '', sel: true, out: null }; items.push(it); frag.push(rowHtml(it)); }
  $('#list').insertAdjacentHTML('beforeend', frag.join(''));
  paintSummary(); toast(arr.length + L(' file ditambahkan', ' files added') + (skipped ? L(' · ' + skipped + ' video dilewati', ' · ' + skipped + ' video skipped') : ''));
}
function rowHtml(it) {
  return `<div class="item" id="it${it.id}" data-id="${it.id}">
    <label class="chk"><input type="checkbox" data-a="sel" ${it.sel ? 'checked' : ''}><span></span></label>
    <div class="body"><div class="nm" title="${esc(it.file.name)}">${esc(it.file.name)}</div><div class="st"></div><div class="bar" hidden><i></i></div></div>
    <div class="acts">${it.tool === 'imgcompress' ? '' : `<button class="ib" data-a="pv" hidden title="Pratinjau" aria-label="Pratinjau">${ICO.pv}</button>`}<button class="ib dl" data-a="dl" hidden title="Unduh" aria-label="Unduh">${ICO.dl}</button><button class="ib" data-a="re" hidden title="Ulangi" aria-label="Ulangi">${ICO.re}</button><button class="ib" data-a="rm" title="Hapus" aria-label="Hapus">${ICO.x}</button></div>
    ${it.tool === 'imgcompress' ? '' : '<div class="pv" hidden></div>'}
  </div>`;
}
/* ---- Pratinjau hasil (video / audio), bisa dibandingkan dengan file asli ---- */
async function outBlob(it) {
  if (it.out.blob) return it.out.blob;
  if (dirHandle) { try { const fh = await dirHandle.getFileHandle(it.out.name); return await fh.getFile(); } catch (e) { /* tidak ketemu */ } }
  return null;
}
function closePreview(it) {
  if (!it.pvOpen) return; it.pvOpen = false;
  const el = document.getElementById('it' + it.id);
  if (el) { const box = $('.pv', el); const m = box.querySelector('video,audio'); if (m) { try { m.pause(); } catch (e) { /* abaikan */ } m.removeAttribute('src'); m.load(); } box.innerHTML = ''; box.hidden = true; const b = $('[data-a=pv]', el); if (b) b.title = L('Pratinjau', 'Preview'); }
  for (const u of it.pvUrls || []) URL.revokeObjectURL(u); it.pvUrls = [];
}
async function togglePreview(it, row) {
  if (it.pvOpen) { closePreview(it); return; }
  const blob = await outBlob(it);
  if (!blob) { toast(L('Hasil sudah tersimpan di folder; buka dari sana.', 'The result was saved to the folder; open it from there.')); return; }
  const isVideo = it.out.kind === 'video' || /^video\//.test(blob.type);
  const box = $('.pv', row); box.hidden = false; it.pvOpen = true;
  const urls = it.pvUrls = [URL.createObjectURL(blob)];
  const compare = !!(it.file && it.file.size < 4e9);
  box.innerHTML = (compare ? `<div class="pvt"><button class="chip small on" data-pv="res">${L('Hasil', 'Result')}</button><button class="chip small" data-pv="orig">${L('Asli', 'Original')}</button></div>` : '') +
    (isVideo ? '<video controls playsinline preload="metadata"></video>' : '<audio controls preload="metadata"></audio>');
  const m = box.querySelector('video,audio'); m.src = urls[0];
  let origUrl = null, cur = 'res';
  $('[data-a=pv]', row).title = L('Tutup pratinjau', 'Close preview');
  const canMatch = compare && isFinite(it.out.lufsIn) && isFinite(it.out.lufsOut);
  let match = false;
  const applyVol = () => {
    if (!canMatch || !match) { m.volume = 1; return; }
    const d = it.out.lufsOut - it.out.lufsIn;
    m.volume = cur === 'res' ? (d > 0 ? Math.pow(10, -d / 20) : 1) : (d < 0 ? Math.pow(10, d / 20) : 1);
  };
  if (canMatch) { const bar = $('.pvt', box); bar.insertAdjacentHTML('beforeend', `<button class="chip small" data-pvm="1" title="${L('Samakan volume Asli dan Hasil agar adil dibandingkan', 'Match the volume of Original and Result for a fair comparison')}">${L('Volume sama', 'Match volume')}</button>`); }
  box.onclick = e => {
    const mb = e.target.closest('[data-pvm]'); if (mb) { match = !match; mb.classList.toggle('on', match); applyVol(); return; }
    const b = e.target.closest('[data-pv]'); if (!b || b.dataset.pv === cur) return;
    const want = b.dataset.pv, t = m.currentTime, playing = !m.paused, rate = m.playbackRate;
    if (want === 'orig' && !origUrl) { origUrl = URL.createObjectURL(it.file); urls.push(origUrl); }
    cur = want; m.src = want === 'orig' ? origUrl : urls[0]; applyVol();
    m.onerror = () => { if (cur === 'orig') { toast(L('Browser tidak bisa memutar file asli ini untuk dibandingkan.', 'This browser cannot play the original file for comparison.')); cur = 'res'; m.src = urls[0]; box.querySelectorAll('[data-pv]').forEach(x => x.classList.toggle('on', x.dataset.pv === 'res')); } };
    m.onloadedmetadata = () => { try { m.currentTime = Math.min(t, (m.duration || t) - .05); m.playbackRate = rate; } catch (x) { /* abaikan */ } if (playing) m.play().catch(() => { }); m.onloadedmetadata = null; };
    box.querySelectorAll('[data-pv]').forEach(x => x.classList.toggle('on', x.dataset.pv === cur));
  };
}
function paintItem(it) {
  const el = document.getElementById('it' + it.id); if (!el) return;
  el.className = 'item ' + (it.status === 'done' ? 'done' : it.status === 'err' ? 'err' : '');
  const st = $('.st', el), bar = $('.bar', el); let h = '';
  if (it.status === 'wait') h = esc(it.msg) || fmtB(it.file.size);
  else if (it.status === 'run') h = esc(it.msg);
  else if (it.status === 'err') h = esc(it.msg);
  else if (it.status === 'done') {
    const o = it.out, pct = it.file.size ? Math.round((1 - o.size / it.file.size) * 100) : 0;
    h = `<b>${fmtB(it.file.size)} → ${fmtB(o.size)}</b>${pct > 0 ? L(' · hemat ', ' · saved ') + pct + '%' : ''} · ${fmtT(it.dur)} · ${esc(o.info)}${o.saved ? L(' · tersimpan di folder', ' · saved to folder') : ''}${o.warns.map(w => `<br><span class="w">⚠ ${esc(w)}</span>`).join('')}`;
  }
  st.innerHTML = h;
  bar.hidden = it.status !== 'run'; if (it.status === 'run') $('i', bar).style.width = Math.round(it.prog * 100) + '%';
  $('[data-a=dl]', el).hidden = !(it.status === 'done' && it.out && it.out.blob);
  if (it.tool !== 'imgcompress') $('[data-a=pv]', el).hidden = !(it.status === 'done' && it.out) || !!(TOOLS[it.tool] && TOOLS[it.tool].docs);
  if (it.status !== 'done' && it.pvOpen) closePreview(it);
  $('[data-a=re]', el).hidden = !(it.status === 'err' || it.status === 'done');
  $('[data-a=sel]', el).checked = it.sel;
}
function paintSummary() {
  try { pvFiles('nzPvFile', 'denoise'); pvFiles('stPvFile', 'stabilize'); } catch (e) { /* abaikan */ }
  $('#empty').hidden = items.length > 0;
  let orig = 0, res = 0, nd = 0, ne = 0;
  for (const i of items) { orig += i.file.size; if (i.status === 'done') { nd++; res += i.out.size; } else if (i.status === 'err') ne++; }
  $('#sum').textContent = items.length ? items.length + L(' file · ', ' files · ') + fmtB(orig) + (nd ? ' · ' + nd + L(' selesai → ', ' done → ') + fmtB(res) : '') + (ne ? ' · ' + ne + L(' gagal', ' failed') : '') : L('Belum ada file', 'No files yet');
  const sel = items.filter(i => i.sel).length, all = $('#selAll');
  all.checked = items.length > 0 && sel === items.length; all.indeterminate = sel > 0 && sel < items.length;
}
function setRunUI(on) {
  $('#btnStart').hidden = on; $('#btnStop').hidden = !on;
  ['btnClear', 'btnRedo', 'btnRemoveSel'].forEach(id => { $('#' + id).disabled = on; });
  $$('.item [data-a=rm]').forEach(b => { b.disabled = on; });
}

$('#list').addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const row = b.closest('.item'), it = items.find(i => i.id === +row.dataset.id); if (!it) return;
  const a = b.dataset.a;
  if (a === 'sel') { it.sel = b.checked; paintSummary(); }
  else if (a === 'dl' && it.out && it.out.blob) saveBlob(it.out.blob, it.out.name);
  else if (a === 'pv') togglePreview(it, row);
  else if (a === 'rm') { if (it.status === 'run') return; closePreview(it); usedNames.delete(it.out ? it.out.name.toLowerCase() : ''); items = items.filter(i => i !== it); row.remove(); paintSummary(); }
  else if (a === 're') { if (running) { toast(L('Tunggu proses selesai','Wait for the process to finish')); return; } if (it.out) usedNames.delete(it.out.name.toLowerCase()); closePreview(it); runQueue([it]); }
});

/* =========================================================
   UI: pengaturan
   ========================================================= */
function build() {
  $('#fmtChips').innerHTML = Object.keys(FORMATS).map(k => `<button class="chip fmt" data-fmt="${k}">${FORMATS[k].l}</button>`).join('');
  $('#kbpsChips').innerHTML = KBPS.map(k => `<button class="chip" data-kbps="${k}">${k} kbps</button>`).join('');
  $('#sizeQuick').innerHTML = [['1', 'MB'], ['2', 'MB'], ['5', 'MB'], ['10', 'MB'], ['50', 'MB'], ['100', 'MB'], ['500', 'MB'], ['1', 'GB']].map(([v, u]) => `<button class="chip small" data-sz="${v}" data-u="${u}">${v} ${u}</button>`).join('');
}
function syncUI() {
  const f = S.fmt, lossy = FORMATS[f].lossy;
  $$('[data-fmt]').forEach(b => b.classList.toggle('on', b.dataset.fmt === f));
  $('#fmtNote').textContent = L(FORMATS[f].note[0], FORMATS[f].note[1]);
  $$('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === S.mode));
  $$('.panel').forEach(p => p.classList.toggle('on', p.dataset.panel === S.mode));
  $('#fKbps').hidden = !lossy; $('#fBits').hidden = lossy;
  $$('[data-kbps]').forEach(b => b.classList.toggle('on', +b.dataset.kbps === S.kbps));
  const bl = f === 'wav' ? [8, 16, 24, 32] : [16, 24];
  if (!bl.includes(S.bits)) S.bits = 16;
  $('#bitsChips').innerHTML = bl.map(b => `<button class="chip ${b === S.bits ? 'on' : ''}" data-bits="${b}">${b === 32 ? '32-bit float' : b + '-bit'}</button>`).join('');
  $$('#unitSeg button').forEach(b => b.classList.toggle('on', b.dataset.unit === S.sizeUnit));
  if (document.activeElement !== $('#sizeVal')) $('#sizeVal').value = S.sizeVal;
  $('#pct').value = S.pct; $('#pctOut').textContent = S.pct + '%'; rng($('#pct'));
  $('#selRate').value = S.rate; $('#selCh').value = S.ch; $('#selConc').value = String(S.conc); $('#selZip').value = String(S.zip);
  $('#gain').value = S.gain; $('#gainOut').textContent = (S.gain > 0 ? '+' : '') + S.gain.toFixed(1) + ' dB'; rng($('#gain'));
  $('#swNorm').classList.toggle('on', S.norm); $('#suffix').value = S.suffix;
  syncTool();
}
function rng(el) { el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min) * 100) + '%'); }
function bindUI() {
  document.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.fmt) { S.fmt = t.dataset.fmt; }
    else if (t.dataset.kbps) S.kbps = +t.dataset.kbps;
    else if (t.dataset.bits) S.bits = +t.dataset.bits;
    else if (t.dataset.mode) S.mode = t.dataset.mode;
    else if (t.dataset.unit) S.sizeUnit = t.dataset.unit;
    else if (t.dataset.sz) { S.sizeVal = +t.dataset.sz; S.sizeUnit = t.dataset.u; }
    else if (t.id === 'swNorm') S.norm = !S.norm;
    else return;
    syncUI(); saveS();
  });
  $('#sizeVal').addEventListener('input', e => { const v = parseFloat(String(e.target.value).replace(',', '.')); if (v > 0) { S.sizeVal = v; saveS(); } });
  $('#pct').addEventListener('input', e => { S.pct = +e.target.value; $('#pctOut').textContent = S.pct + '%'; rng(e.target); saveS(); });
  $('#gain').addEventListener('input', e => { S.gain = +e.target.value; syncUI(); saveS(); });
  $('#selRate').onchange = e => { S.rate = e.target.value; saveS(); };
  $('#selCh').onchange = e => { S.ch = e.target.value; saveS(); };
  $('#selConc').onchange = e => { S.conc = +e.target.value; saveS(); };
  $('#selZip').onchange = e => { S.zip = +e.target.value; saveS(); };
  $('#suffix').addEventListener('input', e => { S.suffix = e.target.value; saveS(); });

  $('#btnFiles').onclick = () => $('#inFiles').click();
  $('#btnFolder').onclick = () => $('#inFolder').click();
  $('#inFiles').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  $('#inFolder').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  const drop = $('#drop');
  ['dragenter', 'dragover'].forEach(ev => window.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => window.addEventListener(ev, e => { e.preventDefault(); if (ev === 'drop' || e.target === document.documentElement || !e.relatedTarget) drop.classList.remove('over'); }));
  window.addEventListener('drop', async e => {
    e.preventDefault();
    const dt = e.dataTransfer; if (!dt) return;
    const out = [];
    const walk = async en => {
      if (en.isFile) await new Promise(r => en.file(f => { out.push(f); r(); }, r));
      else if (en.isDirectory) { const rd = en.createReader(); for (;;) { const ents = await new Promise(r => rd.readEntries(r, () => r([]))); if (!ents.length) break; for (const x of ents) await walk(x); } }
    };
    const ens = Array.from(dt.items || []).map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    if (ens.length) { for (const en of ens) await walk(en); addFiles(out); } else addFiles(dt.files);
  });

  $('#selAll').onchange = e => { items.forEach(i => { i.sel = e.target.checked; }); $$('.item [data-a=sel]').forEach(c => { c.checked = e.target.checked; }); paintSummary(); };
  $('#btnStart').onclick = () => {
    const list = items.filter(i => i.sel && i.status !== 'done');
    if (!items.length) { toast(L('Tambahkan file dulu','Add files first')); return; }
    if (!list.length) { toast(L('Tidak ada file terpilih yang perlu dikonversi','No selected files need processing')); return; }
    runQueue(list);
  };
  $('#btnStop').onclick = () => { ctrl.cancelled = true; $('#overallTxt').textContent = L('Menghentikan…', 'Stopping…'); };
  $('#btnRedo').onclick = () => {
    const list = items.filter(i => i.sel); if (!list.length) { toast(L('Pilih file dulu','Select files first')); return; }
    list.forEach(i => { if (i.out) usedNames.delete(i.out.name.toLowerCase()); i.out = null; i.status = 'wait'; i.msg = ''; paintItem(i); });
    paintSummary(); runQueue(list);
  };
  $('#btnClear').onclick = () => { if (running) return; items.forEach(i => { closePreview(i); if (i.out) usedNames.delete(i.out.name.toLowerCase()); }); items = []; $('#list').innerHTML = ''; $('#overall').hidden = true; paintSummary(); };
  $('#btnRemoveSel').onclick = () => {
    if (running) return;
    items.filter(i => i.sel).forEach(i => { if (i.out) usedNames.delete(i.out.name.toLowerCase()); const el = document.getElementById('it' + i.id); if (el) el.remove(); });
    items = items.filter(i => !i.sel); paintSummary();
  };
  $('#btnZipSel').onclick = () => downloadZip(true);
  $('#btnZipAll').onclick = () => downloadZip(false);
  $('#btnOneByOne').onclick = downloadEach;
  const bd = $('#btnDir');
  if (window.showDirectoryPicker) {
    bd.hidden = false;
    bd.onclick = async () => {
      if (dirHandle) { dirHandle = null; dirBtnUI(); return; }
      try { dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' }); dirBtnUI(); toast(L('Hasil berikutnya langsung disimpan ke folder tersebut', 'Next results are saved straight to that folder')); } catch (e) { /* dibatalkan */ }
    };
  }
  window.addEventListener('beforeunload', e => { if (running) { e.preventDefault(); e.returnValue = ''; } });
}

/* ---- Online/offline, PWA, status library ---- */
function netUI() { const b = $('#netBadge'), on = navigator.onLine; b.classList.toggle('off', !on); $('span', b).textContent = on ? 'Online' : 'Offline'; libsUI(); }
function libsUI() {
  const caps = [];
  const aac = !!(window.AudioEncoder), mp3 = lameCached() || (window.lamejs && window.lamejs.Mp3Encoder);
  const mk = (n, d, ok, extra) => `<div class="lib"><div><b>${n}</b><small>${d}</small></div><div>${extra || `<span class="${ok ? 'ok' : 'no'}">${ok ? L('✓ Siap', '✓ Ready') : L('! Perlu cek', '! Check')}</span>`}</div></div>`;
  caps.push(mk('WAV · FLAC', L('Encoder bawaan aplikasi, tanpa internet', 'Built-in encoder, no internet needed'), true));
  const sv = STAB.supported();
  caps.push(mk(L('Stabilizer video', 'Video stabilizer'), sv ? L('Memakai codec video bawaan browser (offline)', 'Uses the browser built-in video codecs (offline)') : L('Browser ini tidak punya WebCodecs video', 'This browser has no video WebCodecs'), sv));
  caps.push(mk('Opus · OGG · AAC', aac ? L('Memakai encoder audio bawaan browser (offline)', 'Uses the browser built-in audio encoder (offline)') : L('Browser ini tidak punya WebCodecs AudioEncoder', 'This browser has no WebCodecs AudioEncoder'), aac));
  caps.push(mk('MP3', mp3 ? L('Encoder tersimpan, bisa offline', 'Encoder stored, works offline') : L('Diunduh otomatis saat pertama dipakai (butuh internet sekali)', 'Downloaded automatically on first use (needs internet once)'), !!mp3,
    mp3 ? '<span class="ok">' + L('✓ Siap offline', '✓ Ready offline') + '</span>' : `<button class="chip small" id="btnPrep">${L('Siapkan offline', 'Prepare offline')}</button>`));
  $('#libs').innerHTML = caps.join('');
  const p = $('#btnPrep'); if (p) p.onclick = async () => { p.disabled = true; p.textContent = L('Mengunduh…', 'Downloading…'); try { await loadLame(); toast(L('Encoder MP3 tersimpan untuk offline', 'MP3 encoder stored for offline use')); } catch (e) { toast(e.message); } libsUI(); };
}
let deferred = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('#btnInstall').hidden = false; });
$('#btnInstall').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; $('#btnInstall').hidden = true; };
window.addEventListener('online', netUI); window.addEventListener('offline', netUI);

/* =========================================================
   >>> DONASI: ISI NOMOR DI SINI <<<
   Kosongkan ('') bila belum ingin ditampilkan.
   ========================================================= */
const DONATE = {
  dana:  { number: '088247010237', name: '' },   // contoh: number: '081234567890', name: 'Nama Kamu'
  gopay: { number: '088247010237', name: '' }
};
const PAY = { dana: { label: 'DANA', color: '#118EEA' }, gopay: { label: 'GoPay', color: '#00AED6' } };

/* =========================================================
   Teks dua bahasa untuk HTML statis: kunci → [Indonesia, English]
   ========================================================= */
const T = {
  brandSub: ['Alat audio & dokumen · Online & offline', 'Audio & document tools · Online & offline'],
  install: ['Pasang aplikasi', 'Install app'],
  support: ['Dukung', 'Support'], settings: ['Pengaturan', 'Settings'], back: ['Kembali', 'Back'], close: ['Tutup', 'Close'],
  homeTitle: ['Pilih alat', 'Choose a tool'],
  homeSub: ['Semua proses berjalan di perangkatmu — file tidak diunggah ke server mana pun.', 'Everything runs on your device — files are never uploaded to any server.'],
  spTitle: ['Suka MultiCompres.Arts?', 'Enjoying MultiCompres.Arts?'],
  spDesc: ['Gratis dan tanpa iklan. Dukung pengembangannya lewat DANA atau GoPay.', 'Free and ad-free. Support development via DANA or GoPay.'],
  spBtn: ['Dukung', 'Support'],
  offTitle: ['Mode offline', 'Offline mode'],
  offNote: ['Aplikasi ini berjalan sepenuhnya di perangkatmu — file tidak diunggah ke server mana pun. Setelah dibuka sekali saat online, halaman tersimpan dan bisa dipakai offline. Encoder MP3 perlu diunduh sekali (otomatis, lalu tersimpan); WAV, FLAC, AAC, Opus, OGG, dan Stabilizer Video tidak butuh internet sama sekali.',
    'This app runs entirely on your device — files are never uploaded to any server. After opening it once online, the page is saved and works offline. The MP3 encoder needs a one-time download (automatic, then stored); WAV, FLAC, AAC, Opus, OGG and the Video Stabilizer need no internet at all.'],
  dropTitle: ['Seret & lepas file di sini', 'Drag & drop files here'],
  btnFiles: ['Pilih file', 'Choose files'], btnFolder: ['Pilih folder', 'Choose folder'],
  nzTitle: ['Jenis kebisingan', 'Noise type'],
  nzAuto: ['Otomatis', 'Auto'], nzVehicle: ['Kendaraan', 'Vehicles'], nzCrowd: ['Keramaian orang', 'Crowd'], nzEquip: ['Peralatan', 'Equipment'],
  nzStrength: ['Kekuatan', 'Strength'],
  nzGeneral: ['Berjalan di perangkatmu (tanpa server, tanpa AI awan). Mulai dari kekuatan sedang; terlalu tinggi bisa membuat suara terdengar “berair”. Paling ampuh untuk noise yang stabil.',
    'Runs on your device (no server, no cloud AI). Start at a medium strength; too high can make voices sound “watery”. Works best on steady noise.'],
  nvLabel: ['Video tetap jadi video', 'Keep video as video'], nvSub: ['Kalau file video: hasilnya MP4 dengan gambar asli (tanpa kompres ulang) + audio yang sudah bersih', 'For video files: MP4 with the original picture (not re-encoded) + the cleaned audio'],
  pvOpen: ['Pratinjau', 'Preview'], pvClose: ['Tutup pratinjau', 'Close preview'], pvRes: ['Hasil', 'Result'], pvOrig: ['Asli', 'Original'],
  pvNoOrig: ['Browser tidak bisa memutar file asli ini untuk dibandingkan.', 'This browser cannot play the original file for comparison.'],
  docTitle: ['Pengaturan dokumen', 'Document settings'],
  docLevel: ['Tingkat kompres', 'Compression level'], docLight: ['Ringan', 'Light'], docMedium: ['Sedang', 'Medium'], docHigh: ['Tinggi', 'High'], docMax: ['Maksimal', 'Maximum'],
  docLevelNote: ['Hanya gambar yang diperkecil (resolusi & kualitas), teks dan tata letak tidak disentuh. Ringan ≈ hampir tak terlihat; Maksimal ≈ untuk dikirim lewat email/formulir.', 'Only images are reduced (resolution & quality); text and layout are untouched. Light ≈ barely visible; Maximum ≈ for email/form uploads.'],
  docSize: ['Target ukuran per file (opsional)', 'Target size per file (optional)'], docKBu: ['KB (0 = mati)', 'KB (0 = off)'],
  docSizeNote: ['Jika diisi, tingkat dinaikkan otomatis sampai ukuran tercapai atau tingkat terkuat habis.', 'If set, the level is raised automatically until the size is reached or the strongest level runs out.'],
  docRaster: ['PDF: jadikan gambar (paling kecil)', 'PDF: flatten to images (smallest)'], docRasterSub: ['Teks tetap bisa dicari & disalin, tetapi tidak setajam aslinya. Cocok untuk PDF hasil scan.', 'Text stays searchable & copyable but is less crisp. Good for scanned PDFs.'],
  docTo: ['Ubah ke', 'Convert to'], docMode: ['Gaya hasil DOCX', 'DOCX style'], docFlow: ['Mengalir (mudah diedit)', 'Flowing (easy to edit)'], docExact: ['Posisi persis', 'Exact positions'],
  stTitle: ['Pengaturan stabilizer', 'Stabilizer settings'],
  stPresets: ['Gaya stabilisasi', 'Stabilization style'],
  stNatural: ['Natural', 'Natural'], stBalanced: ['Seimbang', 'Balanced'], stTripod: ['Tripod (diam)', 'Tripod (locked)'],
  stVib: ['Redam getaran', 'Vibration reduction'], stVibType: ['Jenis getaran', 'Type of vibration'],
  stVLight: ['Halus (mesin/kendaraan)', 'Fine (engine/vehicle)'], stVMid: ['Sedang (tangan gemetar)', 'Medium (shaky hands)'], stVHeavy: ['Berat (guncangan jalan)', 'Heavy (road bumps)'],
  stVibNote: ['Membuang getaran cepat yang bergetar-getar, terpisah dari kehalusan gerakan kamera. 0 = tidak diredam, 100 = getaran dihilangkan sepenuhnya.', 'Removes the fast jittery vibration, separately from the smoothness of the camera movement. 0 = untouched, 100 = vibration fully removed.'],
  stSmooth: ['Kehalusan (smooth)', 'Smoothness'], stStrength: ['Kekuatan stabilizer', 'Stabilizer strength'],
  stSmoothNote: ['Kecil = mengikuti gerakan asli, hanya getaran halus dibuang. Besar = gerakan kamera makin tenang dan “melayang”; sangat besar meniru tripod.', 'Low = follows the original movement and only removes small shake. High = calmer, floating camera movement; very high imitates a tripod.'],
  stRot: ['Koreksi putaran & zoom', 'Fix roll & zoom'], stRotSub: ['Meluruskan miring kecil dan goyangan maju-mundur', 'Straightens small tilts and forward/back wobble'],
  stZoom: ['Tepi frame', 'Frame edges'], stZoomAuto: ['Zoom otomatis', 'Auto zoom'], stZoomNone: ['Tanpa zoom (tepi diisi)', 'No zoom (fill edges)'],
  stMaxZoom: ['Zoom maksimal', 'Maximum zoom'],
  stZoomNote: ['Zoom otomatis memperbesar secukupnya (dan mulus) supaya tidak ada tepi hitam. Resolusi dan frame rate tetap sama dengan video asli.', 'Auto zoom enlarges just enough (smoothly) to avoid black edges. Resolution and frame rate stay the same as the original.'],
  stDeflick: ['Anti-kedip cahaya', 'Flicker removal'],
  stDeflickNote: ['Meratakan kecerahan antar-frame (kedip lampu, exposure naik-turun) tanpa menghilangkan perubahan cahaya yang memang terjadi. 0 = mati.', 'Evens out brightness between frames (lamp flicker, pumping exposure) without removing real lighting changes. 0 = off.'],
  stQuality: ['Kualitas hasil', 'Output quality'], stQOrig: ['Mirip asli', 'Close to original'], stQMax: ['Maksimal', 'Maximum'], stQSmall: ['Hemat ukuran', 'Smaller size'],
  stAudio: ['Pertahankan audio asli', 'Keep original audio'], stAudioSub: ['Audio disalin tanpa diproses ulang', 'Audio is copied without re-encoding'],
  stNote: ['Hasil MP4 (H.264) dengan resolusi & fps asli, durasi bebas (pendek atau panjang). Video panjang butuh waktu lebih lama; biarkan halaman tetap terbuka.', 'MP4 (H.264) result at the original resolution and fps, any length (short or long). Long videos take longer; keep the page open.'],
  eqTitle: ['Equalizer & penyetelan suara', 'Equalizer & sound tuning'],
  eqDev: ['Perangkat tujuan', 'Target device'], eqSty: ['Karakter suara', 'Sound character'], eqAmt: ['Kekuatan penyetelan', 'Tuning strength'],
  eqBandsT: ['10 band (±12 dB) — geser untuk menyetel sendiri', '10 bands (±12 dB) — drag to fine-tune'], eqReset: ['Kembali ke profil', 'Reset to profile'],
  eqVb: ['Bass virtual', 'Virtual bass'], eqHp: ['Buang gemuruh bawah (HPF)', 'Cut low rumble (HPF)'], eqDs: ['Haluskan desis “s” (de-esser)', 'Soften “s” hiss (de-esser)'], eqWd: ['Lebar stereo', 'Stereo width'],
  eqLoud: ['Kenyaringan akhir', 'Final loudness'], eqNoteAll: ['Puncak suara dijaga di −1 dB (limiter) agar tidak pecah. Kenyaringan −14 LUFS cocok untuk YouTube/Spotify. Penyetelan ini penyesuaian umum, bukan pengukuran tiap perangkat; periksa dengan telinga di perangkat aslinya.', 'Peaks are held at −1 dB (limiter) so nothing clips. −14 LUFS suits YouTube/Spotify. These are general tunings, not per-device measurements; check by ear on the real device.'],
  eqKeepSub: ['Kalau file video: hasilnya MP4 dengan gambar asli (tanpa kompres ulang) + audio yang sudah disetel', 'For video files: MP4 with the original picture (not re-encoded) + the tuned audio'],
  nzPvNote: ['Memutar potongan ±30 detik dari bagian tengah memakai mesin yang sama dengan hasil akhir. Ubah jenis atau kekuatan noise dan hasilnya diperbarui otomatis. Tekan Asli / Hasil untuk membandingkan di titik yang sama.', 'Plays a ±30 s excerpt from the middle with the same engine as the final result. Change the noise type or strength and it updates automatically. Tap Original / Result to compare at the same point.'],
  stPvNote: ['Menstabilkan potongan ±6 detik dari video (tanpa audio) memakai mesin yang sama dengan hasil akhir. Setelah mengubah setelan, tekan Pratinjau lagi. Tekan Asli / Hasil untuk membandingkan di titik yang sama.', 'Stabilizes a ±6 s excerpt of the video (no audio) with the same engine as the final result. After changing settings, press Preview again. Tap Original / Result to compare at the same point.'],
  eqPvT: ['Pratinjau sebelum diproses', 'Preview before processing'], eqPvGo: ['Pratinjau', 'Preview'],
  eqPvNote: ['Memutar potongan ±30 detik dari bagian tengah lagu memakai mesin yang sama dengan hasil akhir. Geser slider apa pun dan suara langsung ikut berubah. Spektrum bergerak di grafik saat diputar.', 'Plays a ~30 s excerpt from the middle of the song through the same engine as the final result. Move any slider and the sound updates live. The spectrum moves on the graph while playing.'],
  eqSlowT: ['Slowed & Reverb', 'Slowed & Reverb'], eqSpd: ['Kecepatan', 'Speed'], eqPitchT: ['Cara memperlambat', 'Slowdown style'], eqRv: ['Reverb (gema ruang)', 'Reverb (room echo)'],
  eqCurveNote: ['Tarik titik di grafik naik/turun untuk menyetel band.', 'Drag the dots on the graph up/down to tune each band.'],
  pzTitle: ['Preset cepat', 'Quick presets'],
  pzNote: ['Butuh ukuran tertentu? Pakai mode “Target ukuran” di bawah.', 'Need a specific size? Use the “Target size” mode below.'],
  fmtTitle: ['Format keluaran', 'Output format'],
  modeTitle: ['Mode ukuran & kualitas', 'Size & quality mode'],
  mQuality: ['Kualitas', 'Quality'], mSize: ['Target ukuran', 'Target size'], mPct: ['% dari asli', '% of original'],
  bitrate: ['Bitrate', 'Bitrate'], bitDepth: ['Kedalaman bit', 'Bit depth'],
  sizeMax: ['Ukuran maksimal <b>per file</b>', 'Maximum size <b>per file</b>'],
  sizeNote: ['Bitrate dihitung otomatis dari durasi tiap file. Untuk WAV/FLAC, sample rate, kanal, dan bit diturunkan bertahap sampai muat. Ada batas bawah teknis tiap codec; bila tidak tercapai, hasil diberi peringatan.',
    'Bitrate is calculated automatically from each file duration. For WAV/FLAC, sample rate, channels and bit depth are lowered step by step until it fits. Each codec has a technical lower limit; if the target cannot be reached, the result is flagged with a warning.'],
  pctLabel: ['Ukuran hasil dibanding file asli', 'Result size compared to original'],
  pctNote: ['Contoh: video 200 MB dengan 10% → target audio sekitar 20 MB.', 'Example: a 200 MB video at 10% → audio target of about 20 MB.'],
  advanced: ['Pengaturan lanjutan', 'Advanced settings'],
  sampleRate: ['Sample rate', 'Sample rate'], channels: ['Kanal', 'Channels'],
  auto: ['Otomatis', 'Auto'], stereo: ['Stereo', 'Stereo'], mono: ['Mono', 'Mono'],
  parallel: ['Proses paralel', 'Parallel jobs'],
  par1: ['1 file sekaligus', '1 file at a time'], par2: ['2 file', '2 files'], par3: ['3 file', '3 files'], par4: ['4 file', '4 files'],
  zipMax: ['Maks. ukuran per ZIP', 'Max size per ZIP'], zipNone: ['Tanpa batas (dipecah otomatis)', 'No limit (split automatically)'],
  volume: ['Volume', 'Volume'], normalize: ['Normalisasi volume', 'Normalize volume'], normSub: ['Puncak diratakan ke −1 dBFS', 'Peak leveled to −1 dBFS'],
  suffix: ['Akhiran nama file (opsional)', 'File name suffix (optional)'], suffixPh: ['contoh: -audio', 'e.g. -audio'],
  qTitle: ['Antrean', 'Queue'], qClear: ['Kosongkan', 'Clear'], selAll: ['Pilih semua', 'Select all'], stop: ['Hentikan', 'Stop'],
  zipSel: ['ZIP terpilih', 'ZIP selected'], zipAll: ['ZIP semua', 'ZIP all'], oneByOne: ['Unduh satu-satu', 'Download one by one'],
  redo: ['Proses ulang terpilih', 'Redo selected'], removeSel: ['Hapus terpilih', 'Remove selected'],
  empty: ['Belum ada file. Tambahkan file di atas.', 'No files yet. Add files above.'],
  footer: ['MultiCompres.Arts', 'MultiCompres.Arts · processed locally in your browser'],
  setTitle: ['Pengaturan', 'Settings'], setLang: ['Bahasa', 'Language'], setTheme: ['Tema', 'Theme'], setColor: ['Warna aksen', 'Accent color'],
  thDark: ['Gelap', 'Dark'], thLight: ['Terang', 'Light'], thAuto: ['Otomatis', 'Auto'],
  dnTitle: ['Dukung MultiCompres.Arts', 'Support MultiCompres.Arts'],
  dnDesc: ['MultiCompres.Arts gratis tanpa iklan. Jika bermanfaat, kamu bisa mendukung lewat transfer berikut.', 'MultiCompres.Arts is free and ad-free. If it is useful, you can support it with a transfer below.'],
  dnNote: ['Donasi bersifat sukarela. Terima kasih! 💛', 'Donations are voluntary. Thank you! 💛']
};

const ICONS = {
  convert: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="12" height="12" rx="2"/><path d="M15 10l6-3v10l-6-3"/></svg>',
  compress: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>',
  denoise: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h2M8 7v10M13 3v18M18 8v8M21 12h0"/></svg>'
};
ICONS.stabilize = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="12" r="3"/><path d="M12 7v2M12 15v2M7 12h2M15 12h2"/></svg>';
ICONS.doccompress = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 14l3 3 3-3M12 11v6"/></svg>';
ICONS.docconvert = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v6M14 3l5 5v11a2 2 0 0 1-2 2h-4"/><path d="M3 15h8m0 0-3-3m3 3-3 3"/></svg>';
ICONS.chord = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 5v8M12 5v8M16 5v8M6 13h4M14 13h4"/></svg>';
ICONS.links = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v11M7 10l5 5 5-5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>';
ICONS.upload = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M7 9l5-5 5 5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>';
ICONS.eq = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4v16M12 4v16M19 4v16"/><circle cx="5" cy="14" r="2" fill="currentColor"/><circle cx="12" cy="8" r="2" fill="currentColor"/><circle cx="19" cy="16" r="2" fill="currentColor"/></svg>';
const TOOLS = {
  convert: {
    icon: ICONS.convert, title: ['Video → Audio', 'Video → Audio'],
    desc: ['Ambil audio dari video, massal, ke MP3, WAV, FLAC, AAC, Opus, OGG.', 'Extract audio from videos in bulk to MP3, WAV, FLAC, AAC, Opus, OGG.'],
    long: ['Ekstrak dan kompres audio dari video secara massal.', 'Extract and compress audio from videos in bulk.'],
    drop: ['MP4 · MOV · M4V · AVI · MKV · FLV · WebM · 3GP, juga file audio. Jumlah file tanpa batas (100, 500, atau lebih).', 'MP4 · MOV · M4V · AVI · MKV · FLV · WebM · 3GP, audio files too. Unlimited number of files (100, 500 or more).'],
    start: ['Mulai konversi', 'Start converting'], tags: [['MP4', 'MP4'], ['MOV', 'MOV'], ['MKV', 'MKV']]
  },
  compress: {
    icon: ICONS.compress, title: ['Kompresor Audio', 'Audio Compressor'], audioOnly: true,
    desc: ['Perkecil ukuran file audio: pilih bitrate atau target ukuran per file.', 'Shrink audio files: choose a bitrate or a target size per file.'],
    long: ['Perkecil ukuran file audio secara massal.', 'Shrink audio files in bulk.'],
    drop: ['File audio: MP3 · M4A · AAC · WAV · FLAC · OGG · Opus. Jumlah file tanpa batas.', 'Audio files: MP3 · M4A · AAC · WAV · FLAC · OGG · Opus. Unlimited number of files.'],
    start: ['Mulai kompres', 'Start compressing'], tags: [['Target ukuran', 'Target size'], ['Massal', 'Batch']]
  },
  doccompress: {
    icon: ICONS.doccompress, title: ['Kompres Dokumen', 'Document Compressor'], docs: true,
    desc: ['Perkecil PDF, DOCX, PPTX, XLSX tanpa mengubah teks dan tata letak.', 'Shrink PDF, DOCX, PPTX and XLSX without changing text or layout.'],
    long: ['Perkecil ukuran dokumen secara massal. Teks, tabel, dan tampilan halaman tetap sama; yang dikecilkan hanya gambar dan data berlebih.', 'Shrink documents in bulk. Text, tables and page look stay the same; only images and surplus data are reduced.'],
    drop: ['PDF · DOCX · PPTX · XLSX. Jumlah file tanpa batas. Semua diproses di perangkatmu.', 'PDF · DOCX · PPTX · XLSX. Unlimited files. Everything is processed on your device.'],
    start: ['Mulai kompres', 'Start compressing'], tags: [['PDF', 'PDF'], ['Word', 'Word'], ['Target ukuran', 'Target size']]
  },
  imgcompress: {
    icon: ICONS.doccompress, title: ['Kompres Gambar', 'Image Compressor'], docs: true,
    desc: ['Perkecil ukuran foto dan gambar, resolusi tetap.', 'Shrink photos and images, same resolution.'],
    long: ['Perkecil ukuran gambar secara massal tanpa mengubah resolusi atau file asli.', 'Shrink images in bulk without changing resolution or originals.'],
    drop: ['PNG · JPG · WebP · AVIF · GIF · SVG · HEIC · TIFF · PSD · RAW', 'PNG · JPG · WebP · AVIF · GIF · SVG · HEIC · TIFF · PSD · RAW'],
    start: ['Mulai kompres', 'Start compressing'], tags: [['JPG', 'JPG'], ['PNG', 'PNG'], ['RAW', 'RAW']]
  },
  docconvert: {
    icon: ICONS.docconvert, title: ['Konversi Dokumen', 'Document Converter'], docs: true,
    desc: ['Ubah antara PDF, DOCX, PPTX, dan XLSX dengan tampilan tetap rapi.', 'Convert between PDF, DOCX, PPTX and XLSX with the look kept tidy.'],
    long: ['Ubah dokumen antar format. Ukuran kertas, font, warna, gambar, dan tabel dipertahankan semirip mungkin.', 'Convert documents between formats. Paper size, fonts, colours, images and tables are kept as close as possible.'],
    drop: ['PDF · DOCX · PPTX · XLSX (.doc/.xls/.ppt lama: simpan dulu sebagai format baru).', 'PDF · DOCX · PPTX · XLSX (old .doc/.xls/.ppt: save as the new format first).'],
    start: ['Mulai konversi', 'Start converting'], tags: [['PDF ⇄ Word', 'PDF ⇄ Word'], ['PPTX', 'PPTX'], ['XLSX', 'XLSX']]
  },
  denoise: {
    icon: ICONS.denoise, title: ['Penghilang Noise', 'Noise Remover'],
    desc: ['Kurangi suara kendaraan, keramaian orang, mesin, dan peralatan di latar.', 'Reduce background vehicle, crowd, machine and equipment noise.'],
    long: ['Bersihkan kebisingan latar dari audio atau video.', 'Clean background noise from audio or video.'],
    drop: ['Bisa file audio (MP3 · WAV · M4A · AAC · FLAC · OGG · Opus) maupun video (MP4 · MOV · MKV · AVI · WebM …). Hasil dibersihkan lalu disimpan sebagai audio.', 'Audio files (MP3 · WAV · M4A · AAC · FLAC · OGG · Opus) or video (MP4 · MOV · MKV · AVI · WebM …). The result is cleaned and saved as audio.'],
    start: ['Mulai bersihkan', 'Start cleaning'], tags: [['Audio', 'Audio'], ['Video', 'Video'], ['Kendaraan', 'Vehicles'], ['Keramaian', 'Crowd']]
  },
  chord: {
    icon: ICONS.chord, title: ['Chord & Melodi Piano', 'Piano Chords & Melody'], studio: true,
    desc: ['Dari lagu (file audio/video atau rekam tab YouTube/TikTok) jadi chord & melodi: piano Synthesia, pianika, MIDI, video.', 'Turn a song (audio/video file or a recorded YouTube/TikTok tab) into chords & melody: Synthesia piano, melodica, MIDI, video.'],
    long: ['Cari chord dan melodi lagu, lihat di piano & pianika, unduh MIDI atau video.', 'Find a song\'s chords and melody, see them on piano & melodica, download MIDI or video.'],
    drop: ['', ''], start: ['', ''], tags: [['Piano', 'Piano'], ['Pianika', 'Melodica'], ['MIDI', 'MIDI'], ['Video', 'Video']]
  },
  upload: {
    icon: ICONS.upload, title: ['Upload Link', 'Upload to Link'], studio: true, upTool: true,
    desc: ['Upload file jadi link: biasa, password, subscribe/ikuti/like, atau ketuk & hitung. Penerima bisa unduh atau buka.', 'Upload a file to a link: plain, password, subscribe/follow/like, or tap & count. Recipients can download or open.'],
    long: ['Unggah dokumen, gambar, audio, video, arsip, atau aplikasi dan bagikan lewat link dengan pengaman pilihanmu.', 'Upload documents, images, audio, video, archives or apps and share them via a link with the protection you choose.'],
    drop: ['', ''], start: ['', ''], tags: [['Password', 'Password'], ['Subscribe', 'Subscribe'], ['Ketuk', 'Tap'], ['Cepat', 'Fast']]
  },
  links: {
    icon: ICONS.links, title: ['Unduh Link', 'Link Downloader'], studio: true, linkTool: true,
    desc: ['Tempel link Google Drive, MediaFire, MEGA, Terabox, DevUploads, UsersDrive, Rapidgator, dll. Dikenali otomatis, unduh cepat multi-koneksi untuk link langsung.', 'Paste Google Drive, MediaFire, MEGA, Terabox, DevUploads, UsersDrive, Rapidgator links and more. Auto-detected, fast multi-connection download for direct links.'],
    long: ['Unduh banyak link sekaligus: dikenali, dirapikan, lalu diunduh cepat atau dibuka satu per satu.', 'Download many links at once: detected, cleaned up, then fast-downloaded or opened one by one.'],
    drop: ['', ''], start: ['', ''], tags: [['Drive', 'Drive'], ['MediaFire', 'MediaFire'], ['MEGA', 'MEGA'], ['Multi-koneksi', 'Multi-connection']]
  },
  eq: {
    icon: ICONS.eq, title: ['Equalizer Audio', 'Audio Equalizer'],
    desc: ['Sesuaikan suara untuk speaker HP, tablet, laptop, komputer, earphone kabel, dan TWS. Jernih, halus, siap upload.', 'Tune sound for phone, tablet, laptop, desktop speakers, wired earphones and TWS. Clear, smooth, upload-ready.'],
    long: ['Setel suara agar enak di banyak perangkat sebelum diunggah.', 'Tune the sound so it works on many devices before you upload.'],
    drop: ['File audio (MP3 · WAV · M4A · FLAC · OGG …) atau video (MP4 · MOV · MKV · WebM …). Video MP4/MOV tetap jadi video dengan gambar asli.', 'Audio files (MP3 · WAV · M4A · FLAC · OGG …) or video (MP4 · MOV · MKV · WebM …). MP4/MOV video stays video with the original picture.'],
    start: ['Mulai setel suara', 'Start tuning'], tags: [['HP', 'Phone'], ['Laptop', 'Laptop'], ['TWS', 'TWS'], ['Musik', 'Music']]
  },
  vcompress: {
    icon: ICONS.stabilize, title: ['Kompres Video', 'Compress Video'], videoOnly: true,
    desc: ['Kecilkan video ke ukuran KB, MB, atau GB yang kamu tentukan.', 'Shrink video to the KB, MB or GB size you choose.'],
    long: ['Kompres video ke ukuran target.', 'Compress video to a target size.'],
    drop: ['Video MP4 · MOV · M4V · 3GP.', 'MP4 · MOV · M4V · 3GP video.'],
    start: ['Mulai kompres', 'Start compressing'], tags: [['Ukuran target', 'Target size'], ['Cepat', 'Fast']]
  },
  stabilize: {
    icon: ICONS.stabilize, title: ['Stabilizer Video', 'Video Stabilizer'], videoOnly: true,
    desc: ['Haluskan video goyang tanpa mengubah tampilan asli. Anti-kedip cahaya, kehalusan bisa diatur.', 'Smooth shaky video while keeping the original look. Flicker removal, adjustable smoothness.'],
    long: ['Stabilkan video goyang: halus, natural, tanpa kedip cahaya.', 'Stabilize shaky video: smooth, natural, no light flicker.'],
    drop: ['Video MP4 · MOV · M4V · 3GP, pendek maupun panjang. Resolusi, fps, dan audio asli dipertahankan.', 'MP4 · MOV · M4V · 3GP video, short or long. Original resolution, fps and audio are kept.'],
    start: ['Mulai stabilkan', 'Start stabilizing'], tags: [['Smooth', 'Smooth'], ['Anti-kedip', 'Anti-flicker'], ['Durasi bebas', 'Any length']]
  }
};
const EQ_NAME = {
  universal: ['Umum', 'All-round'], phone: ['Speaker HP', 'Phone speaker'], tablet: ['Speaker tablet', 'Tablet speaker'], laptop: ['Speaker laptop', 'Laptop speaker'],
  desktop: ['Speaker komputer', 'Desktop speakers'], speaker: ['Speaker (aktif/BT)', 'Speaker (powered/BT)'], wired: ['Earphone kabel', 'Wired earphones'], tws: ['TWS', 'TWS earbuds'], flat: ['Datar (manual)', 'Flat (manual)']
};
const EQ_NOTE = {
  universal: ['Penyetelan aman untuk semua perangkat: seimbang, jernih, tidak menusuk.', 'A safe all-round tuning: balanced, clear, not harsh.'],
  phone: ['Speaker HP tidak sanggup bass dalam: bass dibuang agar tidak pecah, diganti bass virtual, suara dibuat berisi di 250–500 Hz dan puncak tajam diredam.', 'Phone speakers cannot reproduce deep bass: it is trimmed to avoid distortion, replaced by virtual bass, with body at 250–500 Hz and harsh peaks tamed.'],
  tablet: ['Speaker tablet lebih besar dari HP: bass ringan, badan suara hangat, vokal tetap jelas.', 'Tablet speakers are larger than phones: light bass, warm body, vocals stay clear.'],
  laptop: ['Speaker laptop tipis: tambah badan suara di 250 Hz, redam bagian yang membuat suara kotak dan nyaring.', 'Laptop speakers are thin: adds body around 250 Hz, tames the boxy, shrill region.'],
  desktop: ['Speaker komputer / monitor: hampir datar, sedikit kejernihan di atas, bass dijaga.', 'Desktop / monitor speakers: nearly flat, a touch of clarity on top, bass preserved.'],
  speaker: ['Speaker aktif atau Bluetooth: bass dan kilau dipertegas sedikit, tengah dirapikan agar tidak kotak.', 'Powered or Bluetooth speaker: slightly more bass and sparkle, cleaned-up mids so it is not boxy.'],
  wired: ['Earphone kabel: dekat telinga, jadi desis dan bagian tajam diredam supaya nyaman lama.', 'Wired earphones: close to the ear, so hiss and harsh highs are softened for long listening.'],
  tws: ['TWS: bass dan kilau diangkat sedikit (earbud kecil), desis diredam, lebar stereo sedikit ditambah.', 'TWS: bass and sparkle lifted a little (small drivers), hiss softened, stereo slightly widened.'],
  flat: ['Datar: semua mulai dari nol, atur sendiri.', 'Flat: everything starts at zero, tune it yourself.']
};
const EQ_STYLE = { balanced: ['Seimbang', 'Balanced'], warm: ['Hangat', 'Warm'], clear: ['Jernih', 'Clear'], smooth: ['Halus', 'Smooth'], bass: ['Bass lebih', 'More bass'] };
const fmtLufs = v => (isFinite(v) ? v.toFixed(1) : '−∞');
const NZ_NOTE = {
  auto: ['Cocok untuk noise yang stabil: desis, dengung ringan, kipas.', 'Good for steady noise: hiss, light hum, fans.'],
  vehicle: ['Meredam deru mesin, gemuruh jalan raya, dan getaran frekuensi rendah.', 'Reduces engine drone, highway rumble and low-frequency vibration.'],
  crowd: ['Mengurangi riuh orang di latar. Noise yang menyatu dengan ucapan hanya bisa dikurangi, tidak hilang total.', 'Reduces background crowd chatter. Noise that overlaps with speech can only be reduced, not fully removed.'],
  equipment: ['Meredam dengung listrik, kipas, AC, genset, dan suara mesin/peralatan yang konstan.', 'Reduces electrical hum, fans, AC, generators and constant machine/equipment noise.']
};
const PRESETS = [
  { id: 'voice', l: ['Suara / podcast', 'Voice / podcast'], sub: '64 kbps · mono', set: { fmt: 'mp3', mode: 'quality', kbps: 64, ch: '1' } },
  { id: 'balanced', l: ['Seimbang', 'Balanced'], sub: '128 kbps', set: { fmt: 'mp3', mode: 'quality', kbps: 128, ch: 'auto' } },
  { id: 'music', l: ['Musik HQ', 'Music HQ'], sub: '192 kbps', set: { fmt: 'mp3', mode: 'quality', kbps: 192, ch: 'auto' } },
  { id: 'tiny', l: ['Sekecil mungkin', 'Smallest'], sub: '32 kbps · mono', set: { fmt: 'mp3', mode: 'quality', kbps: 32, ch: '1' } }
];
const ACCENTS = ['#ffd25a', '#5aa9ff', '#4ade80', '#ff6b9d', '#a78bfa', '#ff9a3d', '#2dd4bf'];
let ACCEPT_ALL = '';
const stash = {};

/* ---- bahasa ---- */
function applyLang() {
  const i = S.lang === 'en' ? 1 : 0;
  document.documentElement.lang = S.lang;
  $$('[data-i]').forEach(e => { const v = T[e.dataset.i]; if (v) e.textContent = v[i]; });
  $$('[data-ih]').forEach(e => { const v = T[e.dataset.ih]; if (v) e.innerHTML = v[i]; });
  $$('[data-iph]').forEach(e => { const v = T[e.dataset.iph]; if (v) e.placeholder = v[i]; });
  $$('[data-ia]').forEach(e => { const v = T[e.dataset.ia]; if (v) { e.setAttribute('aria-label', v[i]); e.title = v[i]; } });
  document.title = L('MultiCompres.Arts — Alat Audio: Video ke Audio, Kompresor, Penghilang Noise', 'MultiCompres.Arts — Audio tools: Video to Audio, Compressor, Noise Remover');
  renderTiles(); renderPresets(); renderSwatches(); renderDonate(); uiTool(); syncUI(); libsUI(); dirBtnUI(); renderSettings();
  items.forEach(paintItem); paintSummary();
  try { CH && CH.refresh(); } catch (e) { console.warn(e); }
  try { LK && LK.refresh(); } catch (e) { console.warn(e); }
  try { UPL && UPL.refresh(); } catch (e) { console.warn(e); }
}

/* ---- tema & warna ---- */
function hexRgb(h) { h = String(h).replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function rgbHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2; let h = 0, s = 0;
  if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; }
  return [h, s, l];
}
function applyTheme() {
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const dark = S.theme === 'auto' ? (mq ? mq.matches : true) : S.theme !== 'light';
  const root = document.documentElement, st = root.style;
  root.dataset.theme = dark ? 'dark' : 'light';
  const [r, g, b] = hexRgb(S.accent), lum = (.299 * r + .587 * g + .114 * b) / 255, [h, sat, l] = rgbHsl(r, g, b);
  st.setProperty('--acc', S.accent); st.setProperty('--acc-rgb', r + ',' + g + ',' + b);
  st.setProperty('--acc-ink', lum > .55 ? '#1b1608' : '#ffffff');
  st.setProperty('--acc-t', 'hsl(' + h.toFixed(0) + 'deg ' + (sat * 100).toFixed(0) + '% ' + ((dark ? Math.max(l, .62) : Math.min(l, .36)) * 100).toFixed(0) + '%)');
  st.setProperty('--acc-2', 'hsl(' + ((h + 25) % 360).toFixed(0) + 'deg ' + (sat * 100).toFixed(0) + '% ' + (Math.min(l, .62) * 100).toFixed(0) + '%)');
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', dark ? '#101115' : '#f4f3ee');
}
function renderSwatches() {
  const cur = S.accent.toLowerCase(), pre = ACCENTS.includes(cur);
  $('#swRow').innerHTML = ACCENTS.map(c => `<button class="swatch ${c === cur ? 'on' : ''}" style="background:${c}" data-acc="${c}" aria-label="${c}"></button>`).join('')
    + `<label class="swatch custom ${pre ? '' : 'on'}" title="${L('Warna lain', 'Custom color')}"><input type="color" id="accCustom" value="${/^#[0-9a-f]{6}$/i.test(S.accent) ? S.accent : '#ffd25a'}"></label>`;
  const ci = $('#accCustom'); if (ci) ci.oninput = e => { S.accent = e.target.value; saveS(); applyTheme(); $$('.swatch').forEach(x => x.classList.remove('on')); ci.parentElement.classList.add('on'); };
}
function renderSettings() {
  $$('#langSeg button').forEach(b => b.classList.toggle('on', b.dataset.lang === S.lang));
  $$('#themeSeg button').forEach(b => b.classList.toggle('on', b.dataset.th === S.theme));
}

/* ---- donasi ---- */
const APPS = {
  dana:  { pkg: 'id.dana', scheme: 'dana' },
  gopay: { pkg: 'com.gojek.gopay', scheme: 'gopay' }
};
let donAmt = 5000;
/* Tempel link dari DANA > Minta di sini (di antara tanda kutip). 0 = Seikhlasnya. */
const DANA_LINK = {
  5000: 'https://m.dana.id/n/link/minta?full_url=https://qr.dana.id/v1/281012092027010285861095',
  10000: 'https://m.dana.id/n/link/minta?full_url=https://qr.dana.id/v1/281012092027010214731281',
  0: 'https://m.dana.id/n/link/minta?full_url=https://qr.dana.id/v1/281012012025071831243482'
};
const rp = n => 'Rp' + n.toLocaleString('id-ID');
function renderDonate() {
  const amts = [[5000, rp(5000)], [10000, rp(10000)], [0, L('Seikhlasnya', 'Any amount')]];
  $('#payList').innerHTML = `<div class="amts" role="group" aria-label="${L('Pilih nominal', 'Choose amount')}">`
    + amts.map(([v, t]) => `<button type="button" data-amt="${v}" aria-pressed="${v === donAmt}">${t}</button>`).join('') + '</div>'
    + '<div class="wal">' + Object.keys(DONATE).map(k => `<div class="slide" style="--pc:${PAY[k].color}">`
      + `<span>${L('Geser ke ', 'Slide to ') + PAY[k].label}</span>`
      + `<div class="knob" role="button" tabindex="0" data-app="${k}" aria-label="${PAY[k].label}">${PAY[k].label}<img src="${k}-logo.png" alt="" draggable="false" onerror="this.remove()"></div></div>`).join('')
    + `</div>`
    + Object.keys(DONATE).map(k => `<div class="pay"><div class="grow"><b>${PAY[k].label}</b><div class="no">${esc(DONATE[k].number)}</div></div>`
      + `<button class="chip small" data-copy="${k}">${L('Salin', 'Copy')}</button></div>`).join('')
    + '<div id="walAsk"></div>';
  $$('#payList [data-copy]').forEach(b => b.addEventListener('click', () => {
    $$('#payList [data-copy]').forEach(x => x.classList.toggle('copied', x === b));
  }));
  $$('#payList [data-amt]').forEach(b => { b.onclick = () => {
    donAmt = +b.dataset.amt;
    $$('#payList [data-amt]').forEach(x => x.setAttribute('aria-pressed', x === b));
  }; });
  $$('#payList .knob').forEach(initSlide);
}
function initSlide(knob) {
  const track = knob.parentElement;
  let x0 = null, dx = 0, max = 0, skip = false;
  const open = () => {
    $$('#payList .slide').forEach(x => x.classList.toggle(x === track ? 'open' : 'away', true));
  };
  const close = () => $$('#payList .slide').forEach(x => x.classList.remove('open', 'away'));
  const move = v => { dx = v; track.style.setProperty('--x', v + 'px'); knob.style.transform = `translateX(${v}px)`; track.firstElementChild.style.opacity = track.classList.contains('open') ? 1 - v / (max || 1) : ''; };
  const reset = () => { x0 = null; track.classList.remove('drag'); move(0); track.firstElementChild.style.opacity = ''; };
  knob.onpointerdown = e => {
    e.stopPropagation(); skip = !track.classList.contains('open'); if (skip) return;
    x0 = e.clientX; max = track.clientWidth - knob.offsetWidth - 8; track.classList.add('drag'); knob.setPointerCapture(e.pointerId);
  };
  knob.onpointermove = e => { if (x0 !== null) move(Math.max(0, Math.min(max, e.clientX - x0))); };
  knob.onpointerup = () => { if (x0 === null) return; const done = max > 40 && dx >= max * .9, tap = dx < 6; reset(); if (done) openWallet(knob.dataset.app); else if (tap) close(); };
  knob.onpointercancel = reset;
  knob.onclick = () => { if (skip) { skip = false; open(); } };
  knob.onkeydown = e => {
    if (e.key === 'Escape' && track.classList.contains('open')) { e.stopPropagation(); close(); return; }
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); if (track.classList.contains('open')) openWallet(knob.dataset.app); else open();
  };
}
/* Web tidak bisa memeriksa pembayaran, jadi pendukung yang mengonfirmasi sendiri. */
const PEND = 'mca.pend';
function askPaid() {
  try { if (!sessionStorage.getItem(PEND)) return; } catch (e) { return; }
  sessionStorage.removeItem(PEND);
  openSheet('sheetDonate');
  const box = $('#walAsk');
  box.innerHTML = `<div class="ask"><b>${L('Transfernya sudah terkirim?', 'Did you send the transfer?')}</b>`
    + `<button type="button" class="btn small">${L('Sudah', 'Yes')}</button><button type="button" class="chip small">${L('Belum', 'Not yet')}</button></div>`;
  const [yes, no] = box.querySelectorAll('button');
  const done = () => { sessionStorage.removeItem(PEND); box.innerHTML = ''; };
  yes.onclick = () => { done(); thanks(); };
  no.onclick = done;
  box.scrollIntoView({ block: 'nearest' });
}
function thanks() {
  const C = ['#ff8030', '#10bfee', '#34c967', '#ffce30', '#f87c90', '#1a73f0'];
  const el = document.createElement('div');
  el.className = 'thx'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  el.innerHTML = '<div class="fx">' + Array.from({ length: 40 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${C[i % 6]};rotate:${i * 47}deg;animation-duration:${2.6 + (i % 5) * .45}s;animation-delay:-${(i * .37) % 4}s"></i>`).join('') + '</div>'
    + `<div class="stars">★★★★★</div><h2>${L('Terima kasih!', 'Thank you!')}</h2>`
    + '<img class="anim" src="selamat.webp" alt="" width="240" height="240">'
    + `<div class="card2"><b>${L('Selamat, dukunganmu sangat berarti', 'Your support means a lot')}</b><p>${L('Bantuanmu dipakai untuk mengembangkan MultiCompres.Arts. Semoga rezekimu makin lancar.', 'Your help goes into developing MultiCompres.Arts. Wishing you well.')}</p>`
    + `<button type="button">${L('Kembali', 'Back')}</button></div>`;
  document.body.appendChild(el);
  const b = el.querySelector('button'); b.focus(); b.onclick = () => el.remove();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) askPaid(); });
window.addEventListener('pageshow', () => setTimeout(askPaid, 600));
function openWallet(k) {
  try { sessionStorage.setItem(PEND, '1'); } catch (e) { /* abaikan */ }
  const a = APPS[k], label = PAY[k].label, ua = navigator.userAgent;
  const link = k === 'dana' ? String(DANA_LINK[donAmt] || '').trim() : '';
  if (/^https:\/\/([a-z0-9-]+\.)*dana\.id\//i.test(link)) { location.href = link; return; }
  copyText(String(DONATE[k].number).replace(/[^\d+]/g, ''));
  const info = L('Nomor disalin. Di ' + label + ' pilih Kirim, tempel nomor', 'Number copied. In ' + label + ' choose Send, paste it')
    + (donAmt ? L(', isi ', ', enter ') + rp(donAmt) : L(', isi seikhlasnya', ', enter any amount'));
  toast(info);
  const android = /Android/i.test(ua), ios = /iPhone|iPad|iPod/i.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1);
  if (!android && !ios) return;
  location.href = android ? `intent://#Intent;scheme=${a.scheme};package=${a.pkg};end` : `${a.scheme}://`;
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (_) { /* abaikan */ } ta.remove(); return ok;
  }
}
function openSheet(id) { $('#' + id).hidden = false; document.body.style.overflow = 'hidden'; }
function closeSheets() { const q = $('#walAsk'); if (q) q.innerHTML = ''; $$('.sheet').forEach(x => { x.hidden = true; }); document.body.style.overflow = ''; }

/* ---- beranda & alat ---- */
function renderTiles() {
  $('#tiles').innerHTML = Object.keys(TOOLS).map(k => {
    const t = TOOLS[k];
    return `<a class="tile" href="#/${k}"><div class="t-ic">${t.icon}</div><b>${L(t.title[0], t.title[1])}</b><span>${L(t.desc[0], t.desc[1])}</span>`
      + `<div class="tags">${t.tags.map(x => `<i>${L(x[0], x[1])}</i>`).join('')}</div></a>`;
  }).join('') + `<div class="tile soon"><div class="t-ic">+</div><b>${L('Segera hadir', 'Coming soon')}</b><span>${L('Alat baru akan ditambahkan.', 'More tools are on the way.')}</span></div>`;
}
function renderPresets() {
  $('#presetChips').innerHTML = PRESETS.map(p => `<button class="chip" data-preset="${p.id}">${L(p.l[0], p.l[1])} · ${p.sub}</button>`).join('');
}
const EQ_BANDLBL = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
function eqApply(keepBands) {
  if (!EQ) return;
  const pr = EQ.preset(S.eqProfile, S.eqStyle, S.eqAmt);
  if (!keepBands) S.eqBands = pr.bands.slice();
  S.eqHpf = pr.hpf; S.eqVbass = pr.vbass; S.eqDeess = pr.deess; S.eqWidth = pr.width;
}
/* ---- kurva EQ interaktif + spektrum langsung ---- */
const eqUI = { spec: null, active: -1, raf: 0, ctx: null, an: null, src: null, buf: null };
function eqGeom(cv) { const dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth || 300, h = cv.clientHeight || 190; const pw = Math.round(w * dpr), ph = Math.round(h * dpr); if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; } return { dpr, w, h }; }
const eqX = (f, w) => 8 + (Math.log(f / 20) / Math.log(1000)) * (w - 16);
const eqY = (d, h) => h / 2 - d / 15 * (h / 2 - 16);
function eqDraw() {
  const cv = $('#eqCurve'); if (!cv || !EQ) return;
  const { dpr, w, h } = eqGeom(cv), g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const bgc = getComputedStyle(document.body).color.match(/\d+/g) || [255];
  const ink = +bgc[0] < 128 ? '0,0,0' : '255,255,255';
  const acc = getComputedStyle(document.documentElement).getPropertyValue('--acc').trim() || '#ffd25a';
  const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, `rgba(${ink},.08)`); bg.addColorStop(1, `rgba(${ink},.02)`); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.lineWidth = 1; g.font = '10px system-ui,sans-serif'; g.textBaseline = 'middle';
  [50, 100, 200, 500, 1000, 2000, 5000, 10000].forEach(f => { const x = eqX(f, w); g.strokeStyle = `rgba(${ink},.06)`; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.fillStyle = `rgba(${ink},.75)`; g.textAlign = 'center'; g.fillText(f >= 1000 ? f / 1000 + 'k' : f, x, h - 7); });
  [-12, -6, 0, 6, 12].forEach(d => { const y = eqY(d, h); g.strokeStyle = d === 0 ? `rgba(${ink},.3)` : `rgba(${ink},.08)`; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.fillStyle = `rgba(${ink},.75)`; g.textAlign = 'left'; g.fillText((d > 0 ? '+' : '') + d, 4, y - 7); });
  /* zona HPF */
  if (S.eqHpf > 0) { const x = eqX(S.eqHpf, w); g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, 0, x, h); g.setLineDash([4, 4]); g.strokeStyle = `rgba(${ink},.35)`; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.setLineDash([]); }
  /* spektrum langsung (saat pratinjau diputar) */
  if (eqUI.spec) {
    const sp = eqUI.spec, sr = eqUI.ctx ? eqUI.ctx.sampleRate : 48000, binHz = sr / (sp.length * 2), base = h - 22;
    g.beginPath(); g.moveTo(0, base);
    for (let px = 0; px <= w; px += 2) {
      const f = 20 * Math.pow(1000, Math.max(0, (px - 8) / (w - 16))), b = Math.min(sp.length - 1, Math.max(1, Math.round(f / binHz)));
      const db = isFinite(sp[b]) ? sp[b] : -120, v = Math.max(0, Math.min(1, (db + 95) / 65));
      g.lineTo(px, base - v * (h * .62));
    }
    g.lineTo(w, base); g.closePath();
    const sg = g.createLinearGradient(0, h * .2, 0, base); sg.addColorStop(0, 'rgba(120,200,255,.42)'); sg.addColorStop(1, 'rgba(120,200,255,.03)'); g.fillStyle = sg; g.fill();
  }
  /* kurva respons */
  const fr = [], N = 180; for (let i = 0; i <= N; i++) fr.push(20 * Math.pow(1000, i / N));
  let r; try { r = EQ.response({ bands: S.eqBands, hpf: S.eqHpf, vbass: 0, deess: 0, width: 100 }, 48000, fr); } catch (e) { return; }
  const y0 = eqY(0, h), pts = r.map((d, i) => [eqX(fr[i], w), eqY(Math.max(-15, Math.min(15, d)), h)]);
  g.beginPath(); g.moveTo(pts[0][0], y0); pts.forEach(p => g.lineTo(p[0], p[1])); g.lineTo(pts[N][0], y0); g.closePath();
  const fg = g.createLinearGradient(0, 0, 0, h); fg.addColorStop(0, acc + '99'); fg.addColorStop(.5, acc + '10'); fg.addColorStop(1, 'rgba(110,150,255,.45)'); g.fillStyle = fg; g.fill();
  g.save(); g.shadowColor = acc; g.shadowBlur = 14; g.strokeStyle = acc; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); g.restore();
  /* titik band (bisa digeser) */
  EQ.FREQS.forEach((f, i) => {
    const x = eqX(f, w), y = eqY(S.eqBands[i], h), on = eqUI.active === i;
    g.beginPath(); g.arc(x, y, on ? 10 : 6.5, 0, 7); g.fillStyle = on ? acc : '#fff'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = on ? '#fff' : acc; g.stroke();
    if (on) { const t = (S.eqBands[i] > 0 ? '+' : '') + S.eqBands[i].toFixed(1) + ' dB · ' + (f >= 1000 ? f / 1000 + 'k' : f) + ' Hz', tw = g.measureText(t).width + 14, bx = Math.max(2, Math.min(w - tw - 2, x - tw / 2)), by = y < 40 ? y + 16 : y - 32; g.fillStyle = 'rgba(20,20,26,.92)'; g.beginPath(); g.roundRect ? g.roundRect(bx, by, tw, 20, 8) : g.rect(bx, by, tw, 20); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(t, bx + tw / 2, by + 10); }
  });
}
function eqCurveBind() {
  const cv = $('#eqCurve'); if (!cv) return;
  const nodeAt = e => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left; let bi = -1, bd = 1e9; EQ.FREQS.forEach((f, i) => { const d = Math.abs(eqX(f, r.width) - x); if (d < bd) { bd = d; bi = i; } }); return bd < 30 ? bi : -1; };
  const move = e => { if (eqUI.active < 0) return; const r = cv.getBoundingClientRect(), d = (r.height / 2 - (e.clientY - r.top)) / (r.height / 2 - 16) * 15; S.eqBands[eqUI.active] = clamp(Math.round(d * 2) / 2, -12, 12); eqSync(); };
  cv.addEventListener('pointerdown', e => { const i = nodeAt(e); if (i < 0) return; eqUI.active = i; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* abaikan */ } move(e); e.preventDefault(); });
  cv.addEventListener('pointermove', move);
  const up = () => { if (eqUI.active >= 0) { eqUI.active = -1; saveS(); eqDraw(); } };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
}
function eqSpecStart() {
  const au = $('#eqPvAudio'); if (!au) return;
  if (!eqUI.ctx) {
    try { const AC = window.AudioContext || window.webkitAudioContext; eqUI.ctx = new AC(); eqUI.src = eqUI.ctx.createMediaElementSource(au); eqUI.an = eqUI.ctx.createAnalyser(); eqUI.an.fftSize = 4096; eqUI.an.smoothingTimeConstant = .8; eqUI.src.connect(eqUI.an); eqUI.an.connect(eqUI.ctx.destination); eqUI.buf = new Float32Array(eqUI.an.frequencyBinCount); }
    catch (e) { eqUI.ctx = null; return; }
  }
  if (eqUI.ctx.state === 'suspended') eqUI.ctx.resume().catch(() => { });
  cancelAnimationFrame(eqUI.raf);
  const loop = () => { if (au.paused || au.ended) { eqUI.spec = null; eqDraw(); return; } eqUI.an.getFloatFrequencyData(eqUI.buf); eqUI.spec = eqUI.buf; eqDraw(); eqUI.raf = requestAnimationFrame(loop); };
  loop();
}

/* ---- pratinjau sebelum diproses: potongan ±30 dtk lewat mesin yang sama dengan hasil akhir ---- */
const eqPv = { ex: null, itId: null, urls: { o: null, p: null }, mode: 'p', tok: 0, timer: 0, sig: '', info: null, dur: { o: 0, p: 0 }, vm: true };
const eqParams = () => ({ bands: S.eqBands.slice(), hpf: S.eqHpf, vbass: S.eqVbass, deess: S.eqDeess, width: S.eqWidth, lufs: S.eqLufs, ceil: -1, speed: S.eqSpeed, pitch: S.eqPitch, reverb: S.eqReverb });
const eqSig = () => JSON.stringify([S.eqBands, S.eqHpf, S.eqVbass, S.eqDeess, S.eqWidth, S.eqLufs, S.eqSpeed, S.eqPitch, S.eqReverb]);
function eqWav(chs, sr) {
  const n = chs[0].length, c = chs.length, buf = new ArrayBuffer(44 + n * c * 2), v = new DataView(buf), ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); v.setUint32(4, 36 + n * c * 2, true); ws(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, c, true); v.setUint32(24, sr, true); v.setUint32(28, sr * c * 2, true); v.setUint16(32, c * 2, true); v.setUint16(34, 16, true); ws(36, 'data'); v.setUint32(40, n * c * 2, true);
  let o = 44; for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) { const s = Math.max(-1, Math.min(1, chs[k][i])); v.setInt16(o, s < 0 ? s * 32768 : s * 32767, true); o += 2; }
  return new Blob([buf], { type: 'audio/wav' });
}
function eqPvSt(m) { const e = $('#eqPvSt'); if (e) e.textContent = m || ''; }
function eqPvVol() {
  const au = $('#eqPvAudio'); if (!au) return; let v = 1;
  if (eqPv.vm && eqPv.info && isFinite(eqPv.info.lufsIn) && isFinite(eqPv.info.lufsOut)) { const d = eqPv.info.lufsOut - eqPv.info.lufsIn; v = eqPv.mode === 'p' ? (d > 0 ? Math.pow(10, -d / 20) : 1) : (d < 0 ? Math.pow(10, d / 20) : 1); }
  au.volume = Math.min(1, v);
}
function eqPvSwap(url, ratio) {
  const au = $('#eqPvAudio'), t = au.currentTime * ratio, playing = !au.paused;
  au.src = url; au.onloadedmetadata = () => { try { au.currentTime = Math.min(t, (au.duration || t) - .05); } catch (e) { /* abaikan */ } eqPvVol(); if (playing) au.play().catch(() => { }); au.onloadedmetadata = null; };
  au.load();
}
function eqPvUI() {
  $$('[data-eqab]').forEach(b => b.classList.toggle('on', b.dataset.eqab === eqPv.mode));
  const vm = $('[data-eqvm]'); if (vm) vm.classList.toggle('on', eqPv.vm);
}
async function eqPvExcerpt(it, st = eqPvSt) {
  const buf = await decodeFile(it.file, 48000, { cancelled: false }, p => st(L('Membaca file… ', 'Reading file… ') + Math.round(p * 100) + '%'));
  if (!buf || !buf.length) throw new Error(L('Tidak ada trek audio di file ini.', 'No audio track in this file.'));
  const sr = buf.sampleRate, len = Math.min(buf.length, Math.round(sr * 30)), start = Math.max(0, Math.min(buf.length - len, Math.round(buf.length * .3)));
  const src = buf.numberOfChannels > 2 ? mixdown(buf, 2) : [...Array(buf.numberOfChannels)].map((_, c) => buf.getChannelData(c));
  return { chs: src.map(x => Float32Array.from(x.subarray(start, start + len))), sr };
}
async function eqPvRender() {
  if (!eqPv.ex || !EQ) return;
  const my = ++eqPv.tok, sig = eqSig(); eqPv.sig = sig; eqPvSt(L('Menyetel…', 'Tuning…'));
  try {
    const ex = eqPv.ex, chs = ex.chs.map(x => Float32Array.from(x));
    const info = await EQ.process(chs, ex.sr, eqParams(), { cancelled: false }, () => { });
    if (my !== eqPv.tok) return;
    const out = info.chs || chs, oldP = eqPv.urls.p, oldDur = eqPv.dur.p || 1;
    eqPv.urls.p = URL.createObjectURL(eqWav(out, ex.sr)); eqPv.info = info; eqPv.dur.p = out[0].length / ex.sr;
    if (!eqPv.urls.o) { eqPv.urls.o = URL.createObjectURL(eqWav(ex.chs, ex.sr)); eqPv.dur.o = ex.chs[0].length / ex.sr; }
    $('#eqPvBox').hidden = false;
    if (eqPv.mode === 'p') eqPvSwap(eqPv.urls.p, oldDur ? eqPv.dur.p / oldDur : 1); else eqPvVol();
    if (oldP) setTimeout(() => URL.revokeObjectURL(oldP), 3000);
    eqPvSt(isFinite(info.lufsOut) ? fmtLufs(info.lufsIn) + ' → ' + fmtLufs(info.lufsOut) + ' LUFS' : '');
    eqPvUI();
  } catch (e) { console.error(e); eqPvSt(L('Gagal: ', 'Failed: ') + (e && e.message ? e.message : e)); }
}
async function eqPvGo() {
  const sel = $('#eqPvFile'), it = items.find(i => i.id === +sel.value) || items[0];
  if (!it) { toast(L('Tambahkan file dulu di bagian atas, lalu tekan Pratinjau.', 'Add a file at the top first, then press Preview.')); return; }
  const go = $('#eqPvGo'); go.disabled = true;
  try {
    if (eqPv.itId !== it.id || !eqPv.ex) { eqPv.ex = null; eqPv.urls.o && URL.revokeObjectURL(eqPv.urls.o); eqPv.urls.o = null; eqPv.ex = await eqPvExcerpt(it); eqPv.itId = it.id; }
    eqPv.mode = 'p'; await eqPvRender();
    const au = $('#eqPvAudio'); au.play().catch(() => { });
  } catch (e) { console.error(e); eqPvSt(L('Gagal: ', 'Failed: ') + (e && e.message ? e.message : e)); }
  go.disabled = false;
}
function eqPvSchedule() {
  if (!eqPv.ex || eqSig() === eqPv.sig) return;
  clearTimeout(eqPv.timer); eqPv.timer = setTimeout(eqPvRender, 350);
}
function eqPvFiles() {
  const sel = $('#eqPvFile'); if (!sel) return;
  const want = items.map(i => i.id).join(',');
  if (sel.dataset.ids === want) return;
  const cur = sel.value; sel.dataset.ids = want;
  sel.innerHTML = items.length ? items.map(i => `<option value="${i.id}">${esc(i.file.name)}</option>`).join('') : `<option value="">${L('(belum ada file)', '(no files yet)')}</option>`;
  if (cur && items.some(i => i.id === +cur)) sel.value = cur;
}

/* ---- Pratinjau sebelum diproses: Noise (audio ±30 dtk) & Stabilizer (video ±6 dtk) ---- */
function pvFiles(selId, tool) {
  const sel = $('#' + selId); if (!sel) return;
  const list = items.filter(i => i.tool === tool), want = list.map(i => i.id).join(',');
  if (sel.dataset.ids === want) return;
  const cur = sel.value; sel.dataset.ids = want;
  sel.innerHTML = list.length ? list.map(i => `<option value="${i.id}">${esc(i.file.name)}</option>`).join('') : `<option value="">${L('(belum ada file)', '(no files yet)')}</option>`;
  if (cur && list.some(i => i.id === +cur)) sel.value = cur;
}
const pvPick = selId => { const v = $('#' + selId).value; return items.find(i => i.id === +v); };
const nzPv = { ex: null, itId: null, urls: { o: null, p: null }, mode: 'p', tok: 0, timer: 0, sig: '', dur: { o: 0, p: 0 } };
const nzSig = () => JSON.stringify([S.noiseType, S.noiseAmt]);
function nzPvSt(m) { const e = $('#nzPvSt'); if (e) e.textContent = m || ''; }
function nzPvUI() { $$('[data-nzab]').forEach(b => b.classList.toggle('on', b.dataset.nzab === nzPv.mode)); }
function nzPvSwap(url, ratio) {
  const au = $('#nzPvAudio'), t = au.currentTime * ratio, playing = !au.paused;
  au.src = url; au.onloadedmetadata = () => { try { au.currentTime = Math.min(t, (au.duration || t) - .05); } catch (e) { /* abaikan */ } if (playing) au.play().catch(() => { }); au.onloadedmetadata = null; };
  au.load();
}
async function nzPvRender() {
  if (!nzPv.ex) return;
  const my = ++nzPv.tok; nzPv.sig = nzSig(); nzPvSt(L('Membersihkan noise…', 'Removing noise…'));
  try {
    const ex = nzPv.ex;
    const out = await denoise(ex.chs.map(x => Float32Array.from(x)), ex.sr, { type: S.noiseType, amt: S.noiseAmt / 100 }, { cancelled: false }, () => { });
    if (my !== nzPv.tok) return;
    const oldP = nzPv.urls.p, oldDur = nzPv.dur.p || 1;
    nzPv.urls.p = URL.createObjectURL(eqWav(out, ex.sr)); nzPv.dur.p = out[0].length / ex.sr;
    if (!nzPv.urls.o) { nzPv.urls.o = URL.createObjectURL(eqWav(ex.chs, ex.sr)); nzPv.dur.o = ex.chs[0].length / ex.sr; }
    $('#nzPvBox').hidden = false;
    if (nzPv.mode === 'p') nzPvSwap(nzPv.urls.p, nzPv.dur.p / oldDur);
    if (oldP) setTimeout(() => URL.revokeObjectURL(oldP), 3000);
    nzPvSt(''); nzPvUI();
  } catch (e) { console.error(e); nzPvSt(L('Gagal: ', 'Failed: ') + (e && e.message ? e.message : e)); }
}
async function nzPvGo() {
  const it = pvPick('nzPvFile');
  if (!it) { toast(L('Tambahkan file dulu di bagian atas, lalu tekan Pratinjau.', 'Add a file at the top first, then press Preview.')); return; }
  const go = $('#nzPvGo'); go.disabled = true;
  try {
    if (nzPv.itId !== it.id || !nzPv.ex) { nzPv.ex = null; nzPv.urls.o && URL.revokeObjectURL(nzPv.urls.o); nzPv.urls.o = null; nzPv.ex = await eqPvExcerpt(it, nzPvSt); nzPv.itId = it.id; }
    nzPv.mode = 'p'; await nzPvRender();
    $('#nzPvAudio').play().catch(() => { });
  } catch (e) { console.error(e); nzPvSt(L('Gagal: ', 'Failed: ') + (e && e.message ? e.message : e)); }
  go.disabled = false;
}
function nzPvSchedule() {
  if (!nzPv.ex || nzSig() === nzPv.sig) return;
  clearTimeout(nzPv.timer); nzPv.timer = setTimeout(nzPvRender, 450);
}

const stPv = { itId: null, urls: { o: null, p: null }, clip: { start: 0, dur: 0 }, mode: 'p', cur: 'p', sig: '', busy: false };
const stSig = () => JSON.stringify([S.stabSmooth, S.stabStrength, S.stabVib, S.stabVibType, S.stabRot, S.stabZoom, S.stabMaxZoom, S.stabDeflick]);
function stPvSt(m) { const e = $('#stPvSt'); if (e) e.textContent = m || ''; }
function stPvUI() { $$('[data-stab]').forEach(b => b.classList.toggle('on', b.dataset.stab === stPv.mode)); }
function stPvLoad(mode, rel, play) {
  const v = $('#stPvVideo'), c = stPv.clip; stPv.mode = mode; stPv.cur = mode;
  v.loop = mode === 'p';
  v.onerror = () => {
    if (mode === 'o') { toast(L('Browser tidak bisa memutar video asli ini untuk dibandingkan.', 'This browser cannot play the original video for comparison.')); stPvLoad('p', rel, play); }
  };
  v.onloadedmetadata = () => { try { v.currentTime = (mode === 'o' ? c.start : 0) + Math.max(0, Math.min(rel, (c.dur || rel) - .05)); } catch (e) { /* abaikan */ } if (play) v.play().catch(() => { }); v.onloadedmetadata = null; };
  v.ontimeupdate = () => { if (stPv.cur === 'o' && c.dur && v.currentTime >= c.start + c.dur) { try { v.currentTime = c.start; } catch (e) { /* abaikan */ } } };
  v.src = stPv.urls[mode]; v.load(); stPvUI();
}
function stPvSwapTo(mode) {
  if (!stPv.urls.p || mode === stPv.cur) return;
  const v = $('#stPvVideo'), rel = v.currentTime - (stPv.cur === 'o' ? stPv.clip.start : 0);
  stPvLoad(mode, rel, !v.paused);
}
async function stPvGo() {
  const it = pvPick('stPvFile');
  if (!it) { toast(L('Tambahkan video dulu di bagian atas, lalu tekan Pratinjau.', 'Add a video at the top first, then press Preview.')); return; }
  if (stPv.busy) return;
  stPv.busy = true; const go = $('#stPvGo'); go.disabled = true; stPvSt(L('Memulai…', 'Starting…'));
  try {
    const sig = stSig();
    const o = { smooth: S.stabSmooth, strength: S.stabStrength, vib: S.stabVib, vibType: S.stabVibType, rot: S.stabRot, zoom: S.stabZoom, maxZoom: S.stabMaxZoom, deflick: S.stabDeflick, quality: 'small', audio: false, clip: 6 };
    let last = 0;
    const res = await STAB.stabilize(it.file, o, { cancelled: false }, (p, m) => { const n = performance.now(); if (n - last > 150) { last = n; stPvSt(m || Math.round(p * 100) + '%'); } });
    const oldP = stPv.urls.p; stPv.urls.p = URL.createObjectURL(res.blob);
    if (oldP) setTimeout(() => URL.revokeObjectURL(oldP), 3000);
    if (stPv.itId !== it.id || !stPv.urls.o) { stPv.urls.o && URL.revokeObjectURL(stPv.urls.o); stPv.urls.o = URL.createObjectURL(it.file); stPv.itId = it.id; }
    stPv.clip = res.clip || { start: 0, dur: res.dur }; stPv.sig = sig;
    $('#stPvBox').hidden = false; stPvLoad('p', 0, true); stPvSt('');
  } catch (e) { console.error(e); stPvSt(L('Gagal: ', 'Failed: ') + (e && e.message ? e.message : e)); }
  stPv.busy = false; go.disabled = false;
}
function stPvSchedule() {
  if (stPv.busy || !stPv.urls.p) return;
  stPvSt(stSig() === stPv.sig ? '' : L('Setelan berubah · tekan Pratinjau', 'Settings changed · press Preview'));
}
function pvSyncAll() { pvFiles('nzPvFile', 'denoise'); pvFiles('stPvFile', 'stabilize'); nzPvUI(); stPvUI(); nzPvSchedule(); stPvSchedule(); }
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('#nzPvGo,#stPvGo,[data-nzab],[data-stab]'); if (!t) return;
  if (t.id === 'nzPvGo') nzPvGo();
  else if (t.id === 'stPvGo') stPvGo();
  else if (t.dataset.nzab) { if (nzPv.urls.p && nzPv.mode !== t.dataset.nzab) { nzPv.mode = t.dataset.nzab; nzPvSwap(nzPv.urls[nzPv.mode], nzPv.dur[nzPv.mode] / (nzPv.dur[nzPv.mode === 'p' ? 'o' : 'p'] || 1)); nzPvUI(); } }
  else if (t.dataset.stab) stPvSwapTo(t.dataset.stab);
});
const EQ_SLOW = { normal: [100, 0], slow90: [90, 25], slow80: [80, 35], slow70: [70, 45], fast115: [115, 0] };
function eqSync() {
  $$('[data-eqp]').forEach(b => b.classList.toggle('on', b.dataset.eqp === S.eqProfile));
  $$('[data-eqs]').forEach(b => b.classList.toggle('on', b.dataset.eqs === S.eqStyle));
  const n = EQ_NOTE[S.eqProfile] || EQ_NOTE.universal; $('#eqNote').textContent = L(n[0], n[1]);
  $('#eqAmt').value = S.eqAmt; $('#eqAmtOut').textContent = S.eqAmt + '%'; rng($('#eqAmt'));
  const box = $('#eqBands');
  if (!box.children.length) box.innerHTML = EQ_BANDLBL.map((l, i) => `<div class="eqb"><span>${l}</span><input type="range" data-eqb="${i}" min="-12" max="12" step="0.5"><b></b></div>`).join('');
  [...box.children].forEach((row, i) => { const r = $('input', row); r.value = S.eqBands[i]; rng(r); $('b', row).textContent = (S.eqBands[i] > 0 ? '+' : '') + S.eqBands[i].toFixed(1); });
  [['eqVb', 'eqVbass'], ['eqHp', 'eqHpf'], ['eqDs', 'eqDeess']].forEach(([id, k]) => { const el = $('#' + id); el.value = S[k]; rng(el); $('#' + id + 'Out').textContent = S[k] ? (k === 'eqHpf' ? S[k] + ' Hz' : S[k] + '%') : L('Mati', 'Off'); });
  $('#eqWd').value = S.eqWidth; rng($('#eqWd')); $('#eqWdOut').textContent = S.eqWidth + '%';
  $$('[data-eql]').forEach(b => b.classList.toggle('on', +b.dataset.eql === S.eqLufs && (!b.dataset.plat || b.dataset.plat === S.eqPlat)));
  $('#swEqVideo').classList.toggle('on', S.noiseKeepVideo);
  /* slowed */
  $('#eqSpd').value = S.eqSpeed; rng($('#eqSpd')); $('#eqSpdOut').textContent = S.eqSpeed + '%' + (S.eqSpeed < 100 ? ' · slowed' : S.eqSpeed > 100 ? ' · sped up' : '');
  $('#eqRv').value = S.eqReverb; rng($('#eqRv')); $('#eqRvOut').textContent = S.eqReverb ? S.eqReverb + '%' : L('Mati', 'Off');
  $$('[data-eqsl]').forEach(b => { const p = EQ_SLOW[b.dataset.eqsl]; b.classList.toggle('on', S.eqSpeed === p[0] && S.eqReverb === p[1]); });
  $$('[data-eqpt]').forEach(b => b.classList.toggle('on', b.dataset.eqpt === S.eqPitch));
  $('#eqSlowNote').textContent = S.eqSpeed === 100 ? L('Kecepatan normal: video MP4/MOV tetap jadi video.', 'Normal speed: MP4/MOV video stays video.') : L('Kecepatan diubah: durasi berubah, jadi video disimpan sebagai audio saja. “Pitch ikut turun” = suara melambat seperti kaset (gaya slowed); “Pitch tetap” = hanya tempo yang berubah.', 'Speed changed: the duration changes, so video is saved as audio only. “Pitch follows” = tape-style slowdown (slowed look); “Keep pitch” = only the tempo changes.');
  eqPvFiles(); eqPvUI(); eqDraw(); eqPvSchedule();
}
function syncTool() {
  try { if ($('#eqBands')) eqSync(); } catch (e) { console.warn('eq', e); }
  try { pvSyncAll(); } catch (e) { console.warn('pv', e); }
  $$('[data-noise]').forEach(b => b.classList.toggle('on', b.dataset.noise === S.noiseType));
  const nn = NZ_NOTE[S.noiseType] || NZ_NOTE.auto; $('#nzNote').textContent = L(nn[0], nn[1]);
  $('#noiseAmt').value = S.noiseAmt; $('#noiseOut').textContent = S.noiseAmt + '%'; rng($('#noiseAmt'));
  $$('[data-preset]').forEach(b => { const p = PRESETS.find(x => x.id === b.dataset.preset); b.classList.toggle('on', !!p && Object.keys(p.set).every(k => S[k] === p.set[k])); });
  /* stabilizer */
  const sec = .1 * Math.pow(40, S.stabSmooth / 100);
  $('#stSmooth').value = S.stabSmooth; $('#stSmoothOut').textContent = S.stabSmooth + '% · ' + sec.toFixed(1).replace('.', ',') + L(' dtk', ' s'); rng($('#stSmooth'));
  $('#stStrength').value = S.stabStrength; $('#stStrengthOut').textContent = S.stabStrength + '%'; rng($('#stStrength'));
  $('#stVib').value = S.stabVib; $('#stVibOut').textContent = S.stabVib ? S.stabVib + '%' : L('Mati', 'Off'); rng($('#stVib'));
  $$('[data-stvt]').forEach(b => b.classList.toggle('on', b.dataset.stvt === S.stabVibType));
  $('#stDeflick').value = S.stabDeflick; $('#stDeflickOut').textContent = S.stabDeflick ? S.stabDeflick + '%' : L('Mati', 'Off'); rng($('#stDeflick'));
  $('#swNoiseVideo').classList.toggle('on', S.noiseKeepVideo); $('#swStabRot').classList.toggle('on', S.stabRot); $('#swStabAudio').classList.toggle('on', S.stabAudio);
  $$('[data-stzoom]').forEach(b => b.classList.toggle('on', b.dataset.stzoom === S.stabZoom));
  $$('[data-stmz]').forEach(b => b.classList.toggle('on', +b.dataset.stmz === S.stabMaxZoom));
  $('#stMzField').hidden = S.stabZoom === 'none';
  $$('[data-dclv]').forEach(b => b.classList.toggle('on', b.dataset.dclv === S.docLevel));
  if ($('#docKB') && document.activeElement !== $('#docKB')) $('#docKB').value = S.docKB > 0 ? S.docKB : '';
  $('#swDocRaster').classList.toggle('on', S.docRaster);
  $$('[data-dctg]').forEach(b => b.classList.toggle('on', b.dataset.dctg === S.docTo));
  $$('[data-dcmode]').forEach(b => b.classList.toggle('on', b.dataset.dcmode === S.docMode));
  $('#docModeBox').hidden = S.docTo !== 'docx';
  $('#docModeNote').textContent = S.docMode === 'flow' ? L('Paragraf, daftar, dan tabel dibuat sebagai teks Word biasa yang bisa diedit bebas. Gambar tetap di posisinya.', 'Paragraphs, lists and tables become normal editable Word text. Images keep their position.') : L('Setiap baris teks diletakkan di posisi aslinya agar tampilannya identik. Kurang nyaman diedit panjang.', 'Each text line sits at its original position so the look is identical. Less comfortable for long edits.');
  $('#docConvNote').textContent = ({ pdf: L('Hasil PDF memakai font setara (Calibri→Carlito, Arial/Times→Liberation) sehingga pemenggalan baris sama dengan aslinya.', 'PDF output uses metric-compatible fonts (Calibri→Carlito, Arial/Times→Liberation) so line breaks match the original.'), docx: L('Nama font asli dipertahankan di berkas Word; font itu harus ada di komputer pembuka agar tampilannya sama.', 'Original font names are kept in the Word file; the font must exist on the opening computer to look the same.'), pptx: L('Satu halaman = satu slide. Teks tetap bisa diedit, gambar & garis ikut.', 'One page = one slide. Text stays editable; images and lines come along.'), xlsx: L('Tabel dan baris teks dipetakan ke sel menurut posisinya; angka dikenali otomatis.', 'Tables and text lines are mapped to cells by position; numbers are detected automatically.') })[S.docTo] || '';
  $$('[data-stq]').forEach(b => b.classList.toggle('on', b.dataset.stq === S.stabQuality));
  $$('[data-stpre]').forEach(b => { const p = STAB_PRESETS[b.dataset.stpre]; b.classList.toggle('on', S.stabSmooth === p[0] && S.stabStrength === p[1]); });
}
const STAB_PRESETS = { natural: [35, 85, 50], balanced: [55, 100, 60], tripod: [95, 100, 100] };
function dirBtnUI() {
  const bd = $('#btnDir');
  bd.textContent = dirHandle ? L('Simpan ke folder: ', 'Save to folder: ') + dirHandle.name : L('Simpan ke folder: mati', 'Save to folder: off');
  bd.classList.toggle('on', !!dirHandle);
}
function uiTool() {
  if (!tool) return;
  
  const t = TOOLS[tool];
  $('#toolTitle').textContent = L(t.title[0], t.title[1]); $('#toolDesc').textContent = L(t.long[0], t.long[1]);
  $('#dropDesc').textContent = L(t.drop[0], t.drop[1]);
  $('#cardDenoise').hidden = tool !== 'denoise'; $('#cardEq').hidden = tool !== 'eq'; $('#cardPresets').hidden = tool !== 'compress';
  $('#cardStab').hidden = tool !== 'stabilize'; $('#cardOut').hidden = tool === 'stabilize' || tool === 'vcompress' || !!t.studio || !!t.docs;
  $('#cardImg').hidden = tool !== 'imgcompress'; if (tool === 'imgcompress') IMG.mount(L);
  $('#cardDoc').hidden = !t.docs || tool === 'imgcompress'; $('#docCompBox').hidden = tool !== 'doccompress'; $('#docConvBox').hidden = tool !== 'docconvert';
  $('#drop').hidden = !!t.studio; $('#queueCard').hidden = !!t.studio; $('#cardChord').hidden = !t.studio || !!t.linkTool || !!t.upTool; $('#cardLinks').hidden = !t.linkTool; $('#cardUpload').hidden = !t.upTool;
  if (t.upTool) { if (UPL) UPL.mount(); else $('#cardUpload').textContent = 'upload.js tidak termuat. Muat ulang halaman (Ctrl+Shift+R).'; }
  else if (t.linkTool) { if (LK) LK.mount(); else $('#cardLinks').textContent = 'links.js tidak termuat. Muat ulang halaman (Ctrl+Shift+R).'; }
  else if (t.studio) { if (CH) CH.mount(); else $('#cardChord').textContent = 'chord.js / notes.js tidak termuat. Muat ulang halaman (Ctrl+Shift+R).'; }
  vcCard();
  $('#btnStart').textContent = L(t.start[0], t.start[1]);
  if (tool === 'eq') requestAnimationFrame(() => { try { eqDraw(); } catch (e) { /* abaikan */ } });
  $('#inFiles').accept = tool === 'imgcompress' ? 'image/*,.heic,.heif,.tif,.tiff,.psd,.cr2,.cr3,.nef,.arw,.dng,.orf,.rw2,.raf,.pef,.srw' : t.docs ? '.pdf,.docx,.pptx,.xlsx,.doc,.xls,.ppt,application/pdf' : t.audioOnly ? 'audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac,.wma,.aif,.aiff' : t.videoOnly ? 'video/mp4,video/quicktime,.mp4,.m4v,.mov,.3gp,.3g2' : ACCEPT_ALL;
}
/* ---- kartu ukuran target untuk Kompres Video ---- */
function vcCard() {
  let c = $('#cardVC');
  if (!c) {
    c = document.createElement('section'); c.className = 'card'; c.id = 'cardVC';
    $('#queueCard').before(c);
    c.addEventListener('input', e => { if (e.target.matches('input')) { S.vcVal = +e.target.value; saveS(); } });
    c.addEventListener('click', e => { const d = e.target.dataset; if (d.vcu) S.vcUnit = d.vcu; else if (d.vcr) S.vcRes = +d.vcr; else if (d.vcs) S.vcSharp = !S.vcSharp; else return; saveS(); vcCard(); });
  }
  c.hidden = tool !== 'vcompress';
  if (c.hidden) return;
  const unit = S.vcUnit || 'MB';
  c.innerHTML = `<h3>${L('Ukuran target per video', 'Target size per video')}</h3><div class="sizebox">`
    + `<input type="number" min="0.01" step="any" inputmode="decimal" value="${+S.vcVal || 10}" aria-label="${L('Ukuran target', 'Target size')}">`
    + `<div class="seg mini">${['KB', 'MB', 'GB'].map(u => `<button data-vcu="${u}" class="${u === unit ? 'on' : ''}">${u}</button>`).join('')}</div></div>`
    + `<h3 style="margin-top:16px">${L('Kualitas', 'Quality')}</h3><div class="chips">`
    + [[0, L('Asli', 'Original')], [480, 'SD 480p'], [720, 'HD 720p'], [1080, 'FHD 1080p'], [1440, 'QHD 1440p'], [2160, '4K 2160p']].map(([r, t]) => `<button class="chip fmt${r === (+S.vcRes || 0) ? ' on' : ''}" data-vcr="${r}">${t}</button>`).join('')
    + `</div><h3 style="margin-top:16px">${L('Detail', 'Detail')}</h3><div class="chips"><button class="chip fmt${S.vcSharp ? ' on' : ''}" data-vcs="1" aria-pressed="${!!S.vcSharp}">${L('Pertajam', 'Sharpen')}</button>`
    + `</div><div class="note">${L('Target lebih besar atau lebih kecil dari file asli sama-sama bisa. Memperbesar tidak menambah detail. File asli tidak diubah.', 'The target can be larger or smaller than the source. Enlarging adds no detail. The source file is not changed.')}</div>`;
}
function swapTool(next) {
  if (tool) stash[tool] = { items, names: usedNames };
  const st = stash[next] || { items: [], names: new Set() };
  items = st.items; usedNames = st.names; tool = next;
  $('#list').innerHTML = items.map(rowHtml).join(''); items.forEach(paintItem);
  $('#overall').hidden = true; paintSummary();
}
function route() {
  const h = location.hash.replace(/^#\/?/, '');
  if (TOOLS[h]) {
    if (running && tool && h !== tool) { toast(L('Tunggu proses selesai atau hentikan dulu', 'Wait for the job to finish or stop it first')); location.hash = '#/' + tool; return; }
    if (tool !== h) swapTool(h);
    viewIsTool = true; uiTool();
  } else viewIsTool = false;
  $('#vHome').hidden = viewIsTool; $('#vTool').hidden = !viewIsTool;
  window.scrollTo(0, 0);
}
function bindApp() {
  window.addEventListener('hashchange', () => { closeSheets(); route(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheets(); });
  const mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
  if (mq && mq.addEventListener) mq.addEventListener('change', () => { if (S.theme === 'auto') applyTheme(); });
  $('#btnSettings').onclick = () => openSheet('sheetSettings');
  $('#btnDonate').onclick = $('#btnDonate2').onclick = () => openSheet('sheetDonate');
  $('#noiseAmt').addEventListener('input', e => { S.noiseAmt = +e.target.value; $('#noiseOut').textContent = S.noiseAmt + '%'; rng(e.target); saveS(); });
  const eqIn = (id, k) => $('#' + id) && $('#' + id).addEventListener('input', e => { S[k] = +e.target.value; eqSync(); saveS(); });
  eqIn('eqVb', 'eqVbass'); eqIn('eqHp', 'eqHpf'); eqIn('eqDs', 'eqDeess'); eqIn('eqWd', 'eqWidth');
  if ($('#eqAmt')) $('#eqAmt').addEventListener('input', e => { S.eqAmt = +e.target.value; eqApply(false); eqSync(); saveS(); });
  if ($('#eqBands')) $('#eqBands').addEventListener('input', e => { const i = e.target.dataset.eqb; if (i == null) return; S.eqBands[+i] = +e.target.value; eqSync(); saveS(); });
  window.addEventListener('resize', () => { try { eqDraw(); } catch (e) { /* abaikan */ } });
  const eqIn2 = (id, k) => $('#' + id) && $('#' + id).addEventListener('input', e => { S[k] = +e.target.value; eqSync(); saveS(); });
  eqIn2('eqSpd', 'eqSpeed'); eqIn2('eqRv', 'eqReverb');
  eqCurveBind();
  if ($('#eqPvAudio')) $('#eqPvAudio').addEventListener('play', eqSpecStart);
  $('#stSmooth').addEventListener('input', e => { S.stabSmooth = +e.target.value; syncTool(); saveS(); });
  $('#stStrength').addEventListener('input', e => { S.stabStrength = +e.target.value; syncTool(); saveS(); });
  $('#stVib').addEventListener('input', e => { S.stabVib = +e.target.value; syncTool(); saveS(); });
  $('#stDeflick').addEventListener('input', e => { S.stabDeflick = +e.target.value; syncTool(); saveS(); });
  document.addEventListener('click', async e => {
    const t = e.target.closest('button,[data-close]'); if (!t) return;
    if (t.hasAttribute('data-close')) { closeSheets(); return; }
    const d = t.dataset;
    if (d.lang) { S.lang = d.lang; saveS(); applyLang(); }
    else if (d.th) { S.theme = d.th; saveS(); applyTheme(); renderSettings(); }
    else if (d.acc) { S.accent = d.acc; saveS(); applyTheme(); renderSwatches(); }
    else if (d.eqsl) { const p = EQ_SLOW[d.eqsl]; S.eqSpeed = p[0]; S.eqReverb = p[1]; if (p[0] < 100) S.eqPitch = 'tape'; saveS(); eqSync(); }
    else if (d.eqpt) { S.eqPitch = d.eqpt; saveS(); eqSync(); }
    else if (d.eqab) { if (eqPv.urls.o && eqPv.urls.p && d.eqab !== eqPv.mode) { const r = d.eqab === 'o' ? eqPv.dur.o / eqPv.dur.p : eqPv.dur.p / eqPv.dur.o; eqPv.mode = d.eqab; eqPvSwap(eqPv.urls[d.eqab], r); eqPvUI(); } }
    else if (d.eqvm) { eqPv.vm = !eqPv.vm; eqPvVol(); eqPvUI(); }
    else if (t.id === 'eqPvGo') { eqPvGo(); }
    else if (d.eqp) { S.eqProfile = d.eqp; eqApply(false); saveS(); eqSync(); }
    else if (d.eqs) { S.eqStyle = d.eqs; eqApply(false); saveS(); eqSync(); }
    else if (t.id === 'eqReset') { eqApply(false); saveS(); eqSync(); }
    else if (d.eql != null) { S.eqLufs = +d.eql; S.eqPlat = d.plat || ''; saveS(); eqSync(); }
    else if (t.id === 'swEqVideo') { S.noiseKeepVideo = !S.noiseKeepVideo; saveS(); syncTool(); }
    else if (d.noise) { S.noiseType = d.noise; saveS(); syncTool(); }
    else if (d.stpre) { const p = STAB_PRESETS[d.stpre]; S.stabSmooth = p[0]; S.stabStrength = p[1]; S.stabVib = p[2]; saveS(); syncTool(); }
    else if (d.stvt) { S.stabVibType = d.stvt; saveS(); syncTool(); }
    else if (d.stzoom) { S.stabZoom = d.stzoom; saveS(); syncTool(); }
    else if (d.stmz) { S.stabMaxZoom = +d.stmz; saveS(); syncTool(); }
    else if (d.dclv) { S.docLevel = d.dclv; saveS(); syncTool(); }
    else if (d.dctg) { S.docTo = d.dctg; saveS(); syncTool(); }
    else if (d.dcmode) { S.docMode = d.dcmode; saveS(); syncTool(); }
    else if (t.id === 'swDocRaster') { S.docRaster = !S.docRaster; saveS(); syncTool(); }
    else if (d.stq) { S.stabQuality = d.stq; saveS(); syncTool(); }
    else if (t.id === 'swStabRot') { S.stabRot = !S.stabRot; saveS(); syncTool(); }
    else if (t.id === 'swNoiseVideo') { S.noiseKeepVideo = !S.noiseKeepVideo; saveS(); syncTool(); }
    else if (t.id === 'swStabAudio') { S.stabAudio = !S.stabAudio; saveS(); syncTool(); }
    else if (d.preset) { Object.assign(S, PRESETS.find(p => p.id === d.preset).set); saveS(); syncUI(); }
    else if (d.copy) { const ok = await copyText(String(DONATE[d.copy].number).replace(/[^\d+]/g, '')); toast(ok ? L('Nomor disalin', 'Number copied') : L('Gagal menyalin', 'Could not copy')); }
  });
}

function init() {
  ACCEPT_ALL = $('#inFiles').accept;
  { const kb = $('#docKB'); if (kb) kb.addEventListener('input', () => { S.docKB = Math.max(0, Math.round(parseFloat(kb.value) || 0)); saveS(); }); }
  build(); bindUI(); bindApp(); applyTheme(); applyLang(); netUI(); route();
  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.__ap = { CH, LK, UPL, EQ, STAB, stabilizeItem, denoise, NOISE, get items() { return items; }, S, addFiles, runQueue, downloadZip, buildZip, encFlac, encWav, makePlan, decodeFile, loadLame, get running() { return running; } };
}
/* jembatan untuk bg.js */
window.__bgApi = { sleep, esc, toast, downloadZip, downloadEach,
  get items() { return items; }, get running() { return running; }, get ctrl() { return ctrl; },
  wrap(t, c, r) { tick = t(tick); convertItem = c(convertItem); runQueue = r(runQueue); } };
new MutationObserver(() => eqDraw()).observe(document.documentElement, { attributes: true });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => setTimeout(eqDraw, 50));
init();
})();
