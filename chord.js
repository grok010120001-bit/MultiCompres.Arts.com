/* Studio Chord & Melodi: impor audio/video (atau rekam tab), analisis, tampilan piano gaya Synthesia & pianika,
   pemutar (suara asli / sintesis), ekspor MIDI, video, dan daftar chord. Semua berjalan di browser. */
(() => {
'use strict';
window.makeChordStudio = function (D) {
const { L, toast, decodeFile, tick, saveBlob } = D;
const NT = window.makeNotes({ tick });
const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtT = s => { s = Math.max(0, s); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
const BLACK = [1, 3, 6, 8, 10], isBlack = m => BLACK.includes(((m % 12) + 12) % 12);
const MAXSEC = 360;

const st = {
  file: null, name: '', recorded: false, res: null, mono: null, view: 'piano', snd: 'synth', mel: true, chd: true, acc: 'block', quant: '16', snap: false, start: 0,
  pos: 0, playing: false, speed: 1, busy: false, pct: 0, msg: '', recOn: false, recT: 0, exporting: false, exPct: 0, url: ''
};
const au = { ctx: null, master: null, recDest: null, gOrig: null, gSyn: null, el: null, elSrc: null, events: [], idx: 0, timer: 0, base: { pos: 0, t: 0 }, voices: [], waves: null, baseNow: 0 };
let raf = 0, recMr = null, recStream = null, recTimer = 0, exMr = null, exCancel = false;

const root = () => document.getElementById('cardChord');

/* ---------- tampilan (template) ---------- */
function tpl() {
  return `
  <h3>${L('Chord & melodi dari lagu', 'Chords & melody from a song')}</h3>
  <div class="btns chbtns">
    <button class="btn" data-ch="pick">${L('Pilih file audio / video', 'Choose audio / video file')}</button>
    <button class="btn ghost" data-ch="rec" id="chRec">${st.recOn ? L('■ Stop rekam · ', '■ Stop · ') + fmtT(st.recT) : L('● Rekam audio tab', '● Record tab audio')}</button>
  </div>
  <input type="file" id="chFile" hidden accept="audio/*,video/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac,.mp4,.mov,.m4v,.mkv,.webm,.3gp,.avi,.flv">
  <div class="chlink"><input type="text" id="chUrl" inputmode="url" placeholder="${L('Tempel link YouTube / TikTok / dll.', 'Paste a YouTube / TikTok / etc. link')}" value="${esc(st.url)}"><button class="btn ghost small" data-ch="open">${L('Buka', 'Open')}</button></div>
  <div class="note">${L('<b>Tentang link:</b> aplikasi ini berjalan sepenuhnya di browser dan <b>tidak bisa mengunduh</b> dari YouTube/TikTok (situsnya memblokir). Caranya: <b>(1)</b> klik “Buka”, putar videonya di tab itu, lalu kembali ke sini dan klik <b>Rekam audio tab</b> → pilih tab tersebut → centang “Bagikan audio tab” → klik Stop saat selesai; atau <b>(2)</b> pakai file yang kamu punya. Pastikan kamu berhak memakai lagunya.', '<b>About links:</b> this app runs entirely in your browser and <b>cannot download</b> from YouTube/TikTok (they block it). Instead: <b>(1)</b> click “Open”, play the video in that tab, come back and click <b>Record tab audio</b> → pick that tab → tick “Share tab audio” → press Stop when done; or <b>(2)</b> use a file you already have. Make sure you have the right to use the song.')}</div>
  <div class="note" id="chFileInfo">${st.file ? '✔ ' + esc(st.name) + (st.recorded ? L(' (rekaman tab)', ' (tab recording)') : '') : ''}</div>
  <div class="sep"></div>
  <label class="flab">${L('Gaya iringan chord', 'Chord accompaniment style')}</label>
  <div class="chips">
    <button class="chip small" data-chacc="block">${L('Blok', 'Block')}</button><button class="chip small" data-chacc="arp">Arpeggio</button><button class="chip small" data-chacc="bass">Bass</button>
  </div>
  <div class="trow"><div><span>${L('Rapikan nada ke tangga nada', 'Snap notes to the key')}</span><small>${L('Menggeser nada yang di luar kunci ±1 semitone (membantu bila ada salah deteksi)', 'Moves out-of-key notes by ±1 semitone (helps with mis-detections)')}</small></div><button class="sw" id="chSnap" data-ch="snap" role="switch" aria-label="Snap"></button></div>
  <div class="lab" style="margin-top:6px"><span>${L('Mulai dari detik ke-', 'Start at second')}</span><input type="number" id="chStart" min="0" step="1" value="${st.start}" style="width:100px;padding:8px 10px"></div>
  <div class="note">${L('Menganalisis maksimal 6 menit dari titik mulai.', 'Analyses up to 6 minutes from the start point.')}</div>
  <div class="btns"><button class="btn" id="chGo" data-ch="go">${L('Analisis lagu', 'Analyse song')}</button></div>
  <div class="bar" id="chBar" hidden><i></i></div><div class="note" id="chMsg"></div>
  <div id="chStudio" hidden>
    <div class="sep"></div>
    <div class="chinfo" id="chInfo"></div>
    <label class="flab">${L('Tampilan', 'View')}</label>
    <div class="chips"><button class="chip" data-chview="piano">${L('Piano (Synthesia)', 'Piano (Synthesia)')}</button><button class="chip" data-chview="pianika">${L('Pianika (32 tuts)', 'Melodica (32 keys)')}</button></div>
    <label class="flab" style="margin-top:10px">${L('Suara & lapisan', 'Sound & layers')}</label>
    <div class="chips">
      <button class="chip small" data-chsnd="orig">${L('Lagu asli', 'Original')}</button><button class="chip small" data-chsnd="synth">${L('Piano/pianika', 'Piano/melodica')}</button><button class="chip small" data-chsnd="both">${L('Keduanya', 'Both')}</button>
      <button class="chip small" data-chtog="mel">${L('Melodi', 'Melody')}</button><button class="chip small" data-chtog="chd">Chord</button>
    </div>
    <canvas id="chCanvas" class="chcanvas" aria-label="Piano"></canvas>
    <div class="chtrans"><button class="btn" id="chPlay" data-ch="play">▶</button><input type="range" id="chSeek" min="0" max="1000" step="1" value="0"><span id="chTime">0:00</span></div>
    <div class="chips"><button class="chip small" data-chspd="0.5">0,5×</button><button class="chip small" data-chspd="0.75">0,75×</button><button class="chip small" data-chspd="1">1×</button></div>
    <div class="chstrip" id="chStrip"></div>
    <div class="sep"></div>
    <h3>${L('Unduh', 'Download')}</h3>
    <label class="flab">${L('Kuantisasi MIDI', 'MIDI quantize')}</label>
    <div class="chips"><button class="chip small" data-chq="none">${L('Tanpa', 'None')}</button><button class="chip small" data-chq="8">1/8</button><button class="chip small" data-chq="16">1/16</button></div>
    <div class="btns">
      <button class="btn" data-ch="midi">${L('Unduh MIDI', 'Download MIDI')}</button>
      <button class="btn ghost" data-ch="video" id="chVid">${st.exporting ? L('Batal · ', 'Cancel · ') + Math.round(st.exPct * 100) + '%' : L('Unduh video', 'Download video')}</button>
      <button class="btn ghost" data-ch="txt">${L('Daftar chord (.txt)', 'Chord list (.txt)')}</button>
    </div>
    <div class="note">${L('Video direkam langsung saat lagu diputar (durasi sama dengan lagu) — jangan pindah tab selama proses. Format MP4 bila browser mendukung, kalau tidak WebM. Pianika: nada di luar F3–C6 digeser oktaf agar muat; angka not memakai Do = kunci lagu (’ = oktaf atas, , = oktaf bawah).', 'The video is recorded live while the song plays (same length as the song) — do not switch tabs while it runs. MP4 if your browser supports it, otherwise WebM. Melodica: notes outside F3–C6 are octave-shifted to fit; numbers use Do = the song key (’ = octave up, , = octave down).')}</div>
  </div>`;
}

/* ---------- penyusunan data tampilan ---------- */
function fitShift(notes) {
  let best = 0, bs = -1;
  for (const k of [0, -12, 12, -24, 24, -36, 36]) { let c = 0; for (const n of notes) { const m = n.m + k; if (m >= 53 && m <= 84) c++; } if (c > bs) { bs = c; best = k; } }
  return best;
}
function view() {
  const r = st.res; if (!r) return null;
  const pk = st.view === 'pianika', shift = pk ? fitShift(r.melody) : 0;
  const mel = st.mel ? r.melody.map(n => ({ m: n.m + shift, t0: n.t0, t1: n.t1, vel: n.vel, kind: 'mel' })) : [];
  let acc = [];
  if (st.chd) { acc = NT.accompany(r.chords, r.bpm, st.acc).map(n => Object.assign(n, { kind: 'chd' })); }
  let lo, hi;
  if (pk) { lo = 53; hi = 84; }
  else {
    let mn = 127, mx = 0; for (const n of mel.concat(acc)) { mn = Math.min(mn, n.m); mx = Math.max(mx, n.m); }
    if (mx < mn) { mn = 48; mx = 84; }
    lo = Math.floor(mn / 12) * 12; hi = Math.ceil((mx + 1) / 12) * 12 - 1;
    while (hi - lo + 1 < 36) { if (lo > 24) lo -= 12; if (hi - lo + 1 < 36 && hi < 108) hi += 12; if (lo <= 24 && hi >= 108) break; }
    lo = clamp(lo, 21, 96); hi = clamp(hi, lo + 23, 108);
  }
  return { pk, shift, mel, acc: pk ? [] : acc, accAll: acc, lo, hi };
}
const tonicPc = key => key.minor ? (key.root + 3) % 12 : key.root;
const DEG = { 0: '1', 1: '1#', 2: '2', 3: '2#', 4: '3', 5: '4', 6: '4#', 7: '5', 8: '5#', 9: '6', 10: '6#', 11: '7' };
function angka(m, key) { const t = tonicPc(key), d = ((m - t) % 12 + 12) % 12, o = Math.floor((m - (60 + t)) / 12); return DEG[d] + (o > 0 ? '’'.repeat(Math.min(o, 3)) : o < 0 ? ','.repeat(Math.min(-o, 3)) : ''); }

/* ---------- gambar ---------- */
const accent = () => (getComputedStyle(document.documentElement).getPropertyValue('--acc').trim() || '#ffd25a');
function layoutKeys(lo, hi, w) {
  const whites = []; for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites.push(m);
  const ww = w / whites.length, map = {}; let idx = 0;
  for (let m = lo; m <= hi; m++) { if (!isBlack(m)) { map[m] = { x: idx * ww, w: ww, black: false }; idx++; } }
  const bw = ww * .62;
  for (let m = lo; m <= hi; m++) if (isBlack(m)) { const prev = map[m - 1]; const x = prev ? prev.x + prev.w - bw / 2 : 0; map[m] = { x, w: bw, black: true }; }
  return { map, ww, bw };
}
function rr(g, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function draw(g, w, h, pos, V, o) {
  o = o || {}; const acc = accent(), r = st.res, kh = clamp(h * .24, 70, 200), laneH = h - kh, look = 3.4, pps = laneH / look;
  const bgG = g.createLinearGradient(0, 0, 0, laneH); bgG.addColorStop(0, '#0c0e16'); bgG.addColorStop(1, '#171a28'); g.fillStyle = bgG; g.fillRect(0, 0, w, h);
  const { map, ww } = layoutKeys(V.lo, V.hi, w);
  /* garis oktaf & ketukan */
  g.lineWidth = 1;
  for (let m = V.lo; m <= V.hi; m++) { const k = map[m]; if (!k.black && m % 12 === 0) { g.strokeStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.moveTo(k.x, 0); g.lineTo(k.x, laneH); g.stroke(); } }
  for (const b of r.beats) { if (b < pos - .5 || b > pos + look) continue; const y = laneH - (b - pos) * pps; g.strokeStyle = 'rgba(255,255,255,.05)'; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  /* nada jatuh */
  const lit = {}, all = V.acc.concat(V.mel);
  g.font = `600 ${Math.max(10, Math.min(15, ww * .55))}px system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const n of all) {
    if (n.t1 < pos - .02 || n.t0 > pos + look) continue; const k = map[n.m]; if (!k) continue;
    const y1 = laneH - (n.t0 - pos) * pps, y0 = laneH - (n.t1 - pos) * pps, top = Math.max(-4, y0), bot = Math.min(laneH, y1), hh = bot - top; if (hh < 2) continue;
    const on = n.t0 <= pos && n.t1 > pos, mel = n.kind === 'mel'; if (on) lit[n.m] = mel ? 'mel' : lit[n.m] || 'chd';
    const bx = k.x + 1.5, bwid = k.w - 3, col = mel ? acc : '#5aa9ff';
    const gr = g.createLinearGradient(0, top, 0, bot); gr.addColorStop(0, col); gr.addColorStop(1, mel ? acc + 'aa' : '#3b6fd4');
    g.save(); if (on) { g.shadowColor = col; g.shadowBlur = 16; } g.globalAlpha = mel ? 1 : .82; g.fillStyle = gr; rr(g, bx, top, bwid, Math.max(3, hh - 1.5), Math.min(6, bwid / 2)); g.fill(); g.restore();
    if (mel && hh > 16 && bwid > 13) { g.fillStyle = 'rgba(0,0,0,.72)'; const lbl = V.pk ? angka(n.m - V.shift, r.key) : NT.noteName(n.m).replace(/\d/, ''); g.fillText(lbl, k.x + k.w / 2, bot - 9); }
  }
  /* papan tuts */
  const ky = laneH;
  g.fillStyle = '#e9ebf1'; g.fillRect(0, ky, w, kh);
  for (let m = V.lo; m <= V.hi; m++) { const k = map[m]; if (k.black) continue; const c = lit[m]; if (c) { const gg = g.createLinearGradient(0, ky, 0, ky + kh); gg.addColorStop(0, c === 'mel' ? acc : '#5aa9ff'); gg.addColorStop(1, '#fff'); g.fillStyle = gg; g.fillRect(k.x, ky, k.w, kh); } g.strokeStyle = '#9aa0b0'; g.lineWidth = 1; g.strokeRect(k.x + .5, ky + .5, k.w - 1, kh - 1); if (ww > 9) { if (m % 12 === 0) { g.fillStyle = acc; g.fillRect(k.x + 1, ky + kh - 4, k.w - 2, 4); } g.fillStyle = '#5b6070'; g.font = `600 ${Math.min(11, ww * .5)}px system-ui,sans-serif`; g.textAlign = 'center'; g.fillText(['C','','D','','E','F','','G','','A','','B'][m % 12] + (m % 12 === 0 && ww > 14 ? Math.floor(m / 12) - 1 : ''), k.x + k.w / 2, ky + kh - 9); } }
  for (let m = V.lo; m <= V.hi; m++) { const k = map[m]; if (!k.black) continue; const c = lit[m], bh = kh * .62; g.fillStyle = c ? (c === 'mel' ? acc : '#5aa9ff') : '#14161e'; rr(g, k.x, ky - 1, k.w, bh, 3); g.fill(); }
  g.fillStyle = acc; g.fillRect(0, ky - 2, w, 2);
  /* kepala: chord sekarang */
  let cur = null, next = null; for (let i = 0; i < r.chords.length; i++) { const c = r.chords[i]; if (pos >= c.t0 && pos < c.t1) { cur = c; next = r.chords[i + 1]; break; } }
  g.textBaseline = 'top'; g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,.92)'; g.font = `700 ${Math.round(clamp(w * .06, 22, 44))}px system-ui,sans-serif`;
  if (st.chd) { g.fillText(cur ? cur.name : '—', 14, 10); if (next) { g.fillStyle = 'rgba(255,255,255,.45)'; g.font = `600 ${Math.round(clamp(w * .035, 14, 24))}px system-ui,sans-serif`; g.fillText('→ ' + next.name, 14, 10 + clamp(w * .06, 22, 44) + 4); } }
  let curN = null; for (const n of r.melody) { if (pos >= n.t0 && pos < n.t1) { curN = n; break; } }
  if (st.mel && curN) { const m = curN.m + V.shift; g.textAlign = 'right'; g.fillStyle = acc; g.font = `700 ${Math.round(clamp(w * .05, 20, 38))}px system-ui,sans-serif`; g.fillText(NT.noteName(m) + (V.pk ? '  ·  ' + angka(curN.m, r.key) : ''), w - 14, 10); }
  if (o.title) { g.textAlign = 'right'; g.textBaseline = 'bottom'; g.fillStyle = 'rgba(255,255,255,.35)'; g.font = '600 14px system-ui,sans-serif'; g.fillText(o.title, w - 12, laneH - 8); }
}
function paint() {
  const cv = $('#chCanvas'); if (!cv || !st.res) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth || 320, h = cv.clientHeight || 300, pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const V = view(); draw(g, w, h, st.pos, V, {});
  if (st.exporting && st.recCanvas) { const rg = st.recCanvas.getContext('2d'); rg.setTransform(1, 0, 0, 1, 0, 0); draw(rg, st.recCanvas.width, st.recCanvas.height, st.pos, V, { title: st.name }); }
}

/* ---------- suara (WebAudio) ---------- */
function ensureCtx() {
  if (au.ctx) { if (au.ctx.state === 'suspended') au.ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; au.ctx = new AC();
  au.master = au.ctx.createGain(); au.master.connect(au.ctx.destination);
  au.recDest = au.ctx.createMediaStreamDestination(); au.master.connect(au.recDest);
  au.gSyn = au.ctx.createGain(); au.gSyn.connect(au.master); au.gOrig = au.ctx.createGain(); au.gOrig.connect(au.master);
  au.elSrc = au.ctx.createMediaElementSource(au.el); au.elSrc.connect(au.gOrig);
  const mk = (n, f) => { const re = new Float32Array(n + 1), im = new Float32Array(n + 1); for (let h = 1; h <= n; h++) im[h] = f(h); return au.ctx.createPeriodicWave(re, im); };
  au.waves = { piano: mk(10, h => 1 / Math.pow(h, 1.25) * (h % 2 === 0 ? .8 : 1)), reed: mk(14, h => 1 / Math.pow(h, .85) * (h % 2 === 0 ? .55 : 1)) };
}
function voice(t, dur, n, pianika) {
  const c = au.ctx, f = 440 * Math.pow(2, (n.m - 69) / 12), osc = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
  osc.setPeriodicWave(pianika ? au.waves.reed : au.waves.piano); osc.frequency.value = f;
  lp.type = 'lowpass'; lp.frequency.value = pianika ? Math.min(4200, 1500 + f * 2) : Math.min(9000, 1200 + f * 5); lp.Q.value = .5;
  const v = Math.pow(clamp(n.vel, 1, 127) / 127, 1.2) * (n.kind === 'chd' ? .20 : .30);
  const end = t + Math.max(.06, dur);
  g.gain.setValueAtTime(0, t);
  if (pianika) { g.gain.linearRampToValueAtTime(v * .95, t + .05); g.gain.setTargetAtTime(v * .75, t + .05, .15); g.gain.setTargetAtTime(0, end, .05); }
  else { const tau = clamp(2.4 - (n.m - 36) * .03, .45, 2.4); g.gain.linearRampToValueAtTime(v, t + .006); g.gain.setTargetAtTime(v * .02, t + .006, tau); g.gain.setTargetAtTime(0, end, .09); }
  if (pianika) { const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 5.2; lg.gain.value = f * .004; lfo.connect(lg); lg.connect(osc.frequency); lfo.start(t + .15); lfo.stop(end + .4); }
  osc.connect(lp); lp.connect(g); g.connect(au.gSyn); osc.start(t); osc.stop(end + .5);
  const vv = { osc, g, end }; au.voices.push(vv); osc.onended = () => { const i = au.voices.indexOf(vv); if (i >= 0) au.voices.splice(i, 1); };
}
function buildEvents() {
  const V = view(); if (!V) return [];
  const ev = V.mel.map(n => ({ m: n.m, t0: n.t0, t1: n.t1, vel: n.vel, kind: 'mel' })).concat(V.accAll.map(n => ({ m: n.m, t0: n.t0, t1: n.t1, vel: n.vel, kind: 'chd' })));
  ev.sort((a, b) => a.t0 - b.t0); return ev;
}
const synthOn = () => st.snd !== 'orig', origOn = () => st.snd !== 'synth';
function curPos() { return st.playing ? clamp(au.base.pos + (performance.now() - au.baseNow) / 1000 * st.speed, 0, st.res.duration) : st.pos; }
function startPlay() {
  if (!st.res) return; ensureCtx();
  if (st.pos >= st.res.duration - .05) st.pos = 0;
  au.events = buildEvents(); let lo = 0, hi = au.events.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (au.events[mid].t0 < st.pos - .001) lo = mid + 1; else hi = mid; } au.idx = lo;
  au.base = { pos: st.pos, t: au.ctx.currentTime + .08 }; au.baseNow = performance.now() + 80; st.playing = true;
  au.gSyn.gain.value = synthOn() ? (st.snd === 'both' ? .85 : 1) : 0; au.gOrig.gain.value = origOn() ? (st.snd === 'both' ? .6 : 1) : 0;
  if (origOn() && au.el.src) { try { au.el.currentTime = (st.res.start || 0) + st.pos; au.el.playbackRate = st.speed; setTimeout(() => au.el.play().catch(() => { }), 80); } catch (e) { /* abaikan */ } }
  clearInterval(au.timer); au.timer = setInterval(schedule, 50); schedule();
  cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); syncPlay();
}
function schedule() {
  if (!st.playing) return; const now = au.ctx.currentTime, pk = st.view === 'pianika';
  while (au.idx < au.events.length) {
    const n = au.events[au.idx]; const t = au.base.t + (n.t0 - au.base.pos) / st.speed;
    if (t > now + .4) break; au.idx++;
    if (!synthOn()) continue; if (t < now - .12) continue;
    voice(Math.max(t, now), (n.t1 - n.t0) / st.speed, n, pk && n.kind === 'mel');
  }
}
function stopVoices() { const c = au.ctx; if (!c) return; for (const v of au.voices.slice()) { try { v.g.gain.cancelScheduledValues(c.currentTime); v.g.gain.setTargetAtTime(0, c.currentTime, .03); v.osc.stop(c.currentTime + .2); } catch (e) { /* abaikan */ } } }
function pausePlay() {
  if (!st.playing) return; st.pos = curPos(); st.playing = false; clearInterval(au.timer); stopVoices(); try { au.el.pause(); } catch (e) { /* abaikan */ } syncPlay();
}
function seek(t) { const was = st.playing; if (was) pausePlay(); st.pos = clamp(t, 0, st.res.duration); paint(); syncPlay(); if (was) startPlay(); }
function loop() {
  if (!st.playing) { paint(); return; }
  st.pos = curPos(); if (st.pos >= st.res.duration - .02) { pausePlay(); st.pos = st.res.duration; if (st.exporting) finishExport(); }
  paint(); syncPlay(); if (st.playing) raf = requestAnimationFrame(loop);
}
function syncPlay() {
  const p = $('#chPlay'); if (p) p.textContent = st.playing ? '❚❚' : '▶';
  const s = $('#chSeek'); if (s && st.res) { if (!s.dataset.drag) s.value = Math.round(st.pos / st.res.duration * 1000); s.style.setProperty('--p', s.value / 10 + '%'); }
  const vb = $('#chVid'); if (vb && st.exporting) { st.exPct = st.res ? st.pos / st.res.duration : 0; vb.textContent = L('Batal · ', 'Cancel · ') + Math.round(st.exPct * 100) + '%'; }
  const t = $('#chTime'); if (t && st.res) t.textContent = fmtT(st.pos) + ' / ' + fmtT(st.res.duration);
}

/* ---------- sinkron UI ---------- */
function sync() {
  const r = root(); if (!r) return;
  $$('[data-chacc]', r).forEach(b => b.classList.toggle('on', b.dataset.chacc === st.acc));
  $$('[data-chview]', r).forEach(b => b.classList.toggle('on', b.dataset.chview === st.view));
  $$('[data-chsnd]', r).forEach(b => b.classList.toggle('on', b.dataset.chsnd === st.snd));
  $$('[data-chtog]', r).forEach(b => b.classList.toggle('on', !!st[b.dataset.chtog]));
  $$('[data-chspd]', r).forEach(b => b.classList.toggle('on', +b.dataset.chspd === st.speed));
  $$('[data-chq]', r).forEach(b => b.classList.toggle('on', b.dataset.chq === st.quant));
  const sn = $('#chSnap', r); if (sn) sn.classList.toggle('on', st.snap);
  const bar = $('#chBar', r); if (bar) { bar.hidden = !st.busy; $('i', bar).style.width = Math.round(st.pct * 100) + '%'; }
  const msg = $('#chMsg', r); if (msg) msg.textContent = st.msg;
  const go = $('#chGo', r); if (go) go.disabled = st.busy || !st.file;
  const stu = $('#chStudio', r); if (stu) stu.hidden = !st.res;
  if (st.res) {
    const rs = st.res, info = $('#chInfo', r);
    if (info) info.innerHTML = `<span><b>${Math.round(rs.bpm)}</b> BPM</span><span>${L('Kunci', 'Key')}: <b>${rs.keyName}</b></span><span><b>${rs.melody.length}</b> ${L('nada melodi', 'melody notes')}</span><span><b>${rs.chords.filter(c => c.root >= 0).length}</b> chord</span>`;
    const strip = $('#chStrip', r); if (strip && strip.dataset.n !== String(rs.chords.length) + st.view) { strip.dataset.n = String(rs.chords.length) + st.view; strip.innerHTML = rs.chords.map((c, i) => `<button class="chchip" data-chseek="${i}">${esc(c.name)}<small>${fmtT(c.t0)}</small></button>`).join(''); }
  }
  syncPlay(); paint();
}
function setFile(file, recorded, name) {
  st.file = file; st.name = name || file.name; st.recorded = !!recorded; st.res = null; st.mono = null; st.msg = ''; st.pos = 0;
  if (au.el) { try { au.el.pause(); } catch (e) { /* abaikan */ } }
  pausePlay(); sync(); const fi = $('#chFileInfo'); if (fi) fi.textContent = '✔ ' + st.name + (recorded ? L(' (rekaman tab)', ' (tab recording)') : '');
}

/* ---------- analisis ---------- */
function wav16(x, sr) {
  const n = x.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); ws(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); ws(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const s = clamp(x[i], -1, 1); v.setInt16(44 + i * 2, s < 0 ? s * 32768 : s * 32767, true); } return new Blob([buf], { type: 'audio/wav' });
}
async function analyse() {
  if (!st.file || st.busy) return; pausePlay(); st.busy = true; st.res = null; st.pct = 0; st.msg = L('Membaca audio…', 'Reading audio…'); sync();
  const ctrl = { cancelled: false };
  try {
    const sr = 22050, buf = await decodeFile(st.file, sr, ctrl, p => { st.pct = p * .25; st.msg = L('Membaca audio… ', 'Reading audio… ') + Math.round(p * 100) + '%'; sync(); });
    if (!buf || !buf.length) throw new Error(L('Tidak ada trek audio di file ini.', 'No audio track in this file.'));
    const rate = buf.sampleRate, nch = buf.numberOfChannels, total = buf.length, s0 = Math.min(total - 1, Math.round(st.start * rate)), n = Math.min(total - s0, Math.round(MAXSEC * rate));
    if (n < rate * 3) throw new Error(L('Bagian yang dianalisis terlalu pendek (minimal 3 detik).', 'The part to analyse is too short (3 s minimum).'));
    const mono = new Float32Array(n); for (let c = 0; c < nch; c++) { const x = buf.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += x[s0 + i] / nch; }
    let pk = 0; for (let i = 0; i < n; i += 7) pk = Math.max(pk, Math.abs(mono[i])); if (pk > 1e-4) { const g = .7 / pk; for (let i = 0; i < n; i++) mono[i] *= g; }
    st.msg = L('Menganalisis nada & chord…', 'Analysing notes & chords…');
    const res = await NT.analyze(mono, rate, { snap: st.snap }, p => { st.pct = .25 + p * .75; sync(); }, ctrl);
    res.start = st.recorded ? 0 : s0 / rate; st.mono = st.recorded ? mono : null; st.res = res;
    if (!au.el) { au.el = new Audio(); au.el.preload = 'auto'; au.el.crossOrigin = 'anonymous'; }
    if (st.srcUrl) URL.revokeObjectURL(st.srcUrl);
    st.srcUrl = URL.createObjectURL(st.recorded ? wav16(mono, rate) : st.file); au.el.src = st.srcUrl;
    st.msg = L('Selesai. Tekan ▶ untuk memutar.', 'Done. Press ▶ to play.'); st.pct = 1; st.pos = 0;
    if (!res.melody.length) st.msg = L('Hampir tidak ada melodi yang terdeteksi — coba bagian lagu yang lebih jelas.', 'Almost no melody detected — try a clearer part of the song.');
  } catch (e) { console.error(e); st.msg = L('Gagal: ', 'Failed: ') + (e && e.message ? e.message : e); st.res = null; }
  st.busy = false; sync();
}

/* ---------- rekam tab ---------- */
async function recToggle() {
  if (st.recOn) { stopRec(); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) { toast(L('Browser ini tidak mendukung rekam tab (pakai Chrome/Edge di komputer).', 'This browser cannot record a tab (use Chrome/Edge on a computer).')); return; }
  try {
    const ms = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }), at = ms.getAudioTracks();
    if (!at.length) { ms.getTracks().forEach(t => t.stop()); toast(L('Audio tab tidak ikut dibagikan. Ulangi dan centang “Bagikan audio tab”.', 'Tab audio was not shared. Try again and tick “Share tab audio”.')); return; }
    recStream = ms; const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
    const chunks = []; recMr = new MediaRecorder(new MediaStream(at), mime ? { mimeType: mime } : undefined);
    recMr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    recMr.onstop = () => { clearInterval(recTimer); ms.getTracks().forEach(t => t.stop()); st.recOn = false; const blob = new Blob(chunks, { type: recMr.mimeType || 'audio/webm' }); recMr = null;
      if (blob.size < 2000) { toast(L('Rekaman kosong.', 'The recording is empty.')); rerender(); return; }
      setFile(new File([blob], 'rekaman-tab.webm', { type: blob.type }), true, L('Rekaman tab', 'Tab recording')); rerender(); };
    ms.getTracks().forEach(t => t.addEventListener('ended', () => { if (recMr && recMr.state !== 'inactive') recMr.stop(); }));
    recMr.start(1000); st.recOn = true; st.recT = 0; recTimer = setInterval(() => { st.recT++; const b = $('#chRec'); if (b) b.textContent = L('■ Stop rekam · ', '■ Stop · ') + fmtT(st.recT); if (st.recT >= 600) stopRec(); }, 1000); rerender();
  } catch (e) { if (e && e.name !== 'NotAllowedError') toast(L('Gagal merekam: ', 'Could not record: ') + (e.message || e)); }
}
function stopRec() { if (recMr && recMr.state !== 'inactive') recMr.stop(); }

/* ---------- unduh ---------- */
const baseName = () => (st.name || 'lagu').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_') || 'lagu';
function exportMidi() {
  if (!st.res) return; const V = view(), pk = st.view === 'pianika';
  const bytes = NT.writeMidi(st.res, { quant: st.quant, accStyle: st.acc, mel: st.mel, acc: st.chd, melShift: pk ? V.shift : 0, melProg: pk ? 22 : 0 });
  saveBlob(new Blob([bytes], { type: 'audio/midi' }), baseName() + '-chord-melodi.mid'); toast(L('MIDI diunduh', 'MIDI downloaded'));
}
function exportTxt() {
  if (!st.res) return; const r = st.res;
  let t = `${st.name}\nTempo: ${Math.round(r.bpm)} BPM\n${L('Kunci', 'Key')}: ${r.keyName}\n\n`;
  t += r.chords.map(c => fmtT(c.t0).padStart(5) + '  ' + c.name).join('\n') + '\n\n' + L('Melodi (nama nada / angka):', 'Melody (note / number):') + '\n';
  t += r.melody.map(n => fmtT(n.t0).padStart(5) + '  ' + NT.noteName(n.m) + '  ' + angka(n.m, r.key)).join('\n') + '\n';
  saveBlob(new Blob([t], { type: 'text/plain;charset=utf-8' }), baseName() + '-chord.txt');
}
async function exportVideo() {
  if (st.exporting) { exCancel = true; try { exMr && exMr.stop(); } catch (e) { /* abaikan */ } return; }
  if (!st.res) return;
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { toast(L('Browser ini belum mendukung perekaman video.', 'This browser cannot record video.')); return; }
  pausePlay(); ensureCtx(); await au.ctx.resume();
  const rc = document.createElement('canvas'); rc.width = 1280; rc.height = 720; st.recCanvas = rc;
  const stream = rc.captureStream(30), at = au.recDest.stream.getAudioTracks()[0]; if (at) stream.addTrack(at);
  const mimes = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mime = mimes.find(m => MediaRecorder.isTypeSupported(m)) || '', chunks = [];
  try { exMr = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 6e6, audioBitsPerSecond: 192e3 } : undefined); } catch (e) { toast(L('Gagal memulai perekaman video.', 'Could not start the video recording.')); return; }
  exMr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  exMr.onstop = () => {
    st.exporting = false; st.recCanvas = null; const mt = (exMr && exMr.mimeType) || mime || 'video/webm'; exMr = null; pausePlay();
    if (!exCancel && chunks.length) { const ext = /mp4/.test(mt) ? 'mp4' : 'webm'; saveBlob(new Blob(chunks, { type: mt }), baseName() + '-chord-melodi.' + ext); toast(L('Video diunduh', 'Video downloaded')); }
    exCancel = false; rerender();
  };
  exCancel = false; st.exporting = true; st.exPct = 0; st.pos = 0; st.speed = 1; exMr.start(500); startPlay(); rerender();
  toast(L('Merekam video… jangan pindah tab sampai selesai.', 'Recording video… do not switch tabs until it finishes.'));
}
function finishExport() { setTimeout(() => { try { exMr && exMr.state !== 'inactive' && exMr.stop(); } catch (e) { /* abaikan */ } }, 700); }

/* ---------- render & event ---------- */
function rerender() { const r = root(); if (!r) return; const keep = { url: ($('#chUrl', r) || {}).value, start: ($('#chStart', r) || {}).value }; if (keep.url != null) st.url = keep.url; if (keep.start != null) st.start = Math.max(0, +keep.start || 0); r.innerHTML = tpl(); sync(); }
let mounted = false;
function mount() {
  const r = root(); if (!r) return;
  if (!au.el) { au.el = new Audio(); au.el.preload = 'auto'; au.el.crossOrigin = 'anonymous'; }
  if (!mounted) {
    mounted = true;
    r.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.ch === 'pick') $('#chFile', r).click();
      else if (d.ch === 'rec') recToggle();
      else if (d.ch === 'open') { const u = ($('#chUrl', r).value || '').trim(); if (!/^https?:\/\//i.test(u)) { toast(L('Tempel link lengkap (diawali https://).', 'Paste a full link (starting with https://).')); return; } st.url = u; window.open(u, '_blank', 'noopener'); toast(L('Putar videonya di tab itu, lalu kembali ke sini dan tekan “Rekam audio tab”.', 'Play the video in that tab, then come back and press “Record tab audio”.')); }
      else if (d.ch === 'snap') { st.snap = !st.snap; sync(); }
      else if (d.ch === 'go') analyse();
      else if (d.ch === 'play') { st.playing ? pausePlay() : startPlay(); sync(); }
      else if (d.ch === 'midi') exportMidi();
      else if (d.ch === 'txt') exportTxt();
      else if (d.ch === 'video') exportVideo();
      else if (d.chacc) { st.acc = d.chacc; changed(); }
      else if (d.chview) { st.view = d.chview; changed(); }
      else if (d.chsnd) { st.snd = d.chsnd; changed(); }
      else if (d.chtog) { st[d.chtog] = !st[d.chtog]; changed(); }
      else if (d.chspd) { st.speed = +d.chspd; if (st.playing) { const p = curPos(); pausePlay(); st.pos = p; startPlay(); } sync(); }
      else if (d.chq) { st.quant = d.chq; sync(); }
      else if (d.chseek != null) { const c = st.res && st.res.chords[+d.chseek]; if (c) seek(c.t0); }
    });
    r.addEventListener('input', e => { if (e.target.id === 'chSeek' && st.res) { const t = e.target.value / 1000 * st.res.duration; st.pos = t; paint(); const tt = $('#chTime'); if (tt) tt.textContent = fmtT(t) + ' / ' + fmtT(st.res.duration); } });
    r.addEventListener('change', e => {
      if (e.target.id === 'chSeek' && st.res) seek(e.target.value / 1000 * st.res.duration);
      else if (e.target.id === 'chFile') { const f = e.target.files && e.target.files[0]; if (f) setFile(f, false); e.target.value = ''; }
      else if (e.target.id === 'chStart') st.start = Math.max(0, +e.target.value || 0);
      else if (e.target.id === 'chUrl') st.url = e.target.value;
    });
    window.addEventListener('resize', () => { try { paint(); } catch (e) { /* abaikan */ } });
  }
  rerender();
}
function changed() {
  const was = st.playing, p = was ? curPos() : st.pos; if (was) pausePlay(); st.pos = p; if (was) startPlay(); const strip = $('#chStrip'); if (strip) strip.dataset.n = ''; sync();
}
return { mount, refresh: () => { if (mounted) rerender(); }, state: st, NT, _draw: draw, _view: view };
};
})();
