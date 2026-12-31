/* Transkripsi musik di browser: audio -> melodi + chord + tempo + kunci nada -> MIDI.
   Metode: STFT -> penjumlahan harmonik (salience tiap nada MIDI) -> pelacakan melodi (Viterbi)
   -> chroma per ketukan + pencocokan template chord (Viterbi). Perkiraan, bukan transkripsi sempurna. */
(() => {
'use strict';
window.makeNotes = function (D) {
const tick = (D && D.tick) || (async () => { });
const NN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteName = m => NN[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const PMIN = 36, PMAX = 96, NP = PMAX - PMIN + 1;
const MEL_LO = 52, MEL_HI = 88;

/* ---------- FFT ---------- */
function makeFFT(n) {
  const lg = Math.log2(n) | 0, rev = new Uint32Array(n), cs = new Float64Array(n / 2), sn = new Float64Array(n / 2);
  for (let i = 0; i < n; i++) { let r = 0, x = i; for (let b = 0; b < lg; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
  for (let i = 0; i < n / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / n); sn[i] = -Math.sin(2 * Math.PI * i / n); }
  return function (re, im) {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
        const a = i + j, b = a + half, tr = re[b] * cs[k] - im[b] * sn[k], ti = re[b] * sn[k] + im[b] * cs[k];
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  };
}

/* ---------- Spektrogram ---------- */
async function spectro(x, sr, ctrl, onProg) {
  const N = 4096, HOP = Math.round(sr * .04), fft = makeFFT(N), binHz = sr / N, K = Math.min(N / 2 - 1, Math.floor(5000 / binHz));
  const frames = Math.max(0, Math.floor((x.length - N) / HOP) + 1);
  const win = new Float64Array(N); for (let i = 0; i < N; i++) win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N);
  const M = new Float32Array(frames * K), re = new Float64Array(N), im = new Float64Array(N);
  const fmax = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const o = f * HOP; for (let i = 0; i < N; i++) { re[i] = x[o + i] * win[i]; im[i] = 0; }
    fft(re, im); let mx = 0;
    for (let k = 1; k <= K; k++) { const v = Math.hypot(re[k], im[k]); M[f * K + k - 1] = v; if (v > mx) mx = v; }
    fmax[f] = mx;
    if ((f & 63) === 63) { await tick(ctrl); onProg && onProg(f / frames); }
  }
  const sorted = Float32Array.from(fmax).sort(), ref = Math.max(1e-6, sorted[Math.floor(sorted.length * .95)] || 1e-6);
  /* kompresi log + pemutihan lokal (puncak relatif terhadap sekitarnya) */
  const C = new Float32Array(frames * K), A = new Float32Array(frames * K), W = 14;
  for (let f = 0; f < frames; f++) {
    const o = f * K; for (let k = 0; k < K; k++) C[o + k] = Math.log1p(M[o + k] / ref * 40);
    let acc = 0; const pre = new Float64Array(K + 1); for (let k = 0; k < K; k++) pre[k + 1] = pre[k] + C[o + k];
    for (let k = 0; k < K; k++) { const lo = Math.max(0, k - W), hi = Math.min(K, k + W + 1), mean = (pre[hi] - pre[lo]) / (hi - lo); A[o + k] = Math.max(0, C[o + k] - mean * 1.05); }
  }
  return { A, C, K, frames, HOP, binHz, fps: sr / HOP, sr, off: N / 2 / sr };
}

/* ---------- Salience nada (jumlah harmonik) ---------- */
function salience(sp) {
  const { A, K, frames, binHz } = sp, S = new Float32Array(frames * NP);
  const taps = [];
  for (let m = PMIN; m <= PMAX; m++) {
    const f0 = 440 * Math.pow(2, (m - 69) / 12), list = [];
    for (let h = 1; h <= 8; h++) {
      const b = h * f0 / binHz; if (b < 3 || b >= K - 2) break;
      const w = Math.max(1, b * .018); list.push([Math.max(0, Math.round(b - w)), Math.min(K - 1, Math.round(b + w)), Math.pow(.82, h - 1)]);
    }
    taps.push(list);
  }
  for (let f = 0; f < frames; f++) {
    const o = f * K;
    for (let p = 0; p < NP; p++) {
      let s = 0; const list = taps[p];
      for (let q = 0; q < list.length; q++) { const t = list[q]; let mx = 0; for (let k = t[0]; k <= t[1]; k++) { const v = A[o + k]; if (v > mx) mx = v; } s += mx * t[2]; }
      /* hukuman bila harmonik ke-1 lemah (hindari kesalahan oktaf ke bawah) */
      const fund = list.length ? (() => { let mx = 0; for (let k = list[0][0]; k <= list[0][1]; k++) if (A[o + k] > mx) mx = A[o + k]; return mx; })() : 0;
      S[f * NP + p] = s * (.55 + .45 * Math.min(1, fund / 1.2));
    }
  }
  return S;
}

/* ---------- Tempo & ketukan ---------- */
function tempo(sp) {
  const { C, K, frames, binHz, fps } = sp, k0 = Math.max(1, Math.round(100 / binHz)), k1 = Math.min(K, Math.round(2500 / binHz));
  const o = new Float32Array(frames);
  for (let f = 1; f < frames; f++) { let s = 0; for (let k = k0; k < k1; k++) { const d = C[f * K + k] - C[(f - 1) * K + k]; if (d > 0) s += d; } o[f] = s; }
  const w = Math.round(fps), sm = new Float32Array(frames);
  for (let f = 0; f < frames; f++) { let a = 0, c = 0; for (let j = Math.max(0, f - w); j <= Math.min(frames - 1, f + w); j++) { a += o[j]; c++; } sm[f] = Math.max(0, o[f] - a / c); }
  const at = x => { const i = Math.floor(x); if (i < 0 || i >= frames - 1) return 0; const t = x - i; return sm[i] * (1 - t) + sm[i + 1] * t; };
  let best = -1, bb = 120, bp = 0;
  for (let bpm = 60; bpm <= 200; bpm += .5) {
    const per = 60 / bpm * fps, prior = Math.exp(-.5 * Math.pow(Math.log2(bpm / 112) / .75, 2));
    let top = -1, tp = 0;
    for (let ph = 0; ph < per; ph += .5) { let s = 0, n = 0; for (let x = ph; x < frames - 1; x += per) { s += at(x); n++; } s = n ? s / n : 0; if (s > top) { top = s; tp = ph; } }
    const sc = top * (.4 + .6 * prior);
    if (sc > best) { best = sc; bb = bpm; bp = tp; }
  }
  return { bpm: bb, phase: bp / fps + sp.off };
}

/* ---------- Melodi (Viterbi) ---------- */
function melody(sp, S) {
  const { frames, fps } = sp, NS = MEL_HI - MEL_LO + 1, U = NS, ST = NS + 1;
  const fm = new Float32Array(frames);
  for (let f = 0; f < frames; f++) { let mx = 0; for (let p = MEL_LO - PMIN; p < NP; p++) { const v = S[f * NP + p]; if (v > mx) mx = v; } fm[f] = mx; }
  const sorted = Float32Array.from(fm).sort(), ref = Math.max(1e-6, sorted[Math.floor(sorted.length * .9)] || 1e-6);
  const em = new Float32Array(frames * ST);
  for (let f = 0; f < frames; f++) {
    const strength = fm[f] / ref, voiced = strength > .22;
    for (let s = 0; s < NS; s++) {
      const r = S[f * NP + (MEL_LO - PMIN + s)] / (fm[f] + 1e-9);
      em[f * ST + s] = voiced && r >= .45 ? Math.pow(r, 1.5) * Math.min(1, strength) + .10 * s / NS : -1;
    }
    em[f * ST + U] = voiced ? .25 : 1.2;
  }
  const cost = new Float32Array(frames * ST), bk = new Uint8Array(frames * ST);
  for (let s = 0; s < ST; s++) cost[s] = em[s];
  for (let f = 1; f < frames; f++) {
    for (let s = 0; s < ST; s++) {
      let best = -1e9, arg = 0;
      for (let q = 0; q < ST; q++) {
        let tr;
        if (s === U && q === U) tr = 0; else if (s === U || q === U) tr = -.35; else { const d = Math.abs(s - q); tr = d === 0 ? 0 : -.05 * Math.min(d, 12) - .08; }
        const v = cost[(f - 1) * ST + q] + tr; if (v > best) { best = v; arg = q; }
      }
      cost[f * ST + s] = best + em[f * ST + s]; bk[f * ST + s] = arg;
    }
  }
  let s = 0, b = -1e9; for (let q = 0; q < ST; q++) if (cost[(frames - 1) * ST + q] > b) { b = cost[(frames - 1) * ST + q]; s = q; }
  const path = new Int16Array(frames);
  for (let f = frames - 1; f >= 0; f--) { path[f] = s; s = bk[f * ST + s]; }
  /* segmentasi nada */
  const notes = []; let i = 0;
  while (i < frames) {
    if (path[i] === U) { i++; continue; }
    let j = i; while (j + 1 < frames && path[j + 1] === path[i]) j++;
    notes.push({ m: MEL_LO + path[i], f0: i, f1: j }); i = j + 1;
  }
  /* pisahkan nada sama yang diulang (salience turun lalu naik) */
  const out = [];
  for (const n of notes) {
    const p = n.m - PMIN; let start = n.f0;
    for (let f = n.f0 + 2; f <= n.f1 - 2; f++) {
      const v = S[f * NP + p], a = Math.max(S[(f - 2) * NP + p], S[(f - 1) * NP + p]), c = Math.max(S[(f + 1) * NP + p], S[(f + 2) * NP + p]);
      if (v < .55 * Math.min(a, c) && f - start >= 3 && n.f1 - f >= 2) { out.push({ m: n.m, f0: start, f1: f - 1, split: start !== n.f0 }); start = f; }
    }
    out.push({ m: n.m, f0: start, f1: n.f1, split: start !== n.f0 });
  }
  /* gabung celah pendek, buang nada terlalu pendek */
  const merged = [];
  for (const n of out) { const l = merged[merged.length - 1]; if (l && l.m === n.m && !n.split && n.f0 - l.f1 - 1 <= 1) l.f1 = n.f1; else merged.push(Object.assign({}, n)); }
  const res = [];
  for (const n of merged) {
    if (n.f1 - n.f0 + 1 < 2) continue;
    let e = 0; for (let f = n.f0; f <= n.f1; f++) e += S[f * NP + n.m - PMIN] / ref; e /= (n.f1 - n.f0 + 1);
    res.push({ m: n.m, t0: n.f0 / fps + sp.off, t1: (n.f1 + 1) / fps + sp.off, vel: clamp(Math.round(55 + 55 * Math.min(1, e)), 40, 118) });
  }
  return res;
}

/* ---------- Chord ---------- */
const CTYPES = [
  { s: '', iv: [0, 4, 7], pen: 0, w: [1, .8, .75] }, { s: 'm', iv: [0, 3, 7], pen: 0, w: [1, .8, .75] },
  { s: '7', iv: [0, 4, 7, 10], pen: .12, w: [1, .8, .7, .6] }, { s: 'm7', iv: [0, 3, 7, 10], pen: .12, w: [1, .8, .7, .6] },
  { s: 'maj7', iv: [0, 4, 7, 11], pen: .13, w: [1, .8, .7, .55] }, { s: 'dim', iv: [0, 3, 6], pen: .09, w: [1, .8, .7] },
  { s: 'sus4', iv: [0, 5, 7], pen: .09, w: [1, .85, .75] }
];
const KS_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], KS_MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
function corr(a, b) { let ma = 0, mb = 0; for (let i = 0; i < 12; i++) { ma += a[i]; mb += b[i]; } ma /= 12; mb /= 12; let n = 0, da = 0, db = 0; for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; } return n / Math.sqrt(da * db + 1e-12); }
function detectKey(chroma) {
  let best = -2, key = { root: 0, minor: false };
  for (let r = 0; r < 12; r++) for (const minor of [false, true]) {
    const prof = minor ? KS_MIN : KS_MAJ, rot = new Array(12); for (let i = 0; i < 12; i++) rot[i] = prof[(i - r + 12) % 12];
    const c = corr(chroma, rot); if (c > best) { best = c; key = { root: r, minor }; }
  }
  return key;
}
const chordName = c => c ? NN[c.root] + c.s : 'N.C.';
function diatonic(key) {
  const set = new Set(), r = key.root;
  if (!key.minor) { [[0, ''], [5, ''], [7, ''], [2, 'm'], [4, 'm'], [9, 'm'], [7, '7'], [0, 'maj7'], [5, 'maj7'], [2, 'm7'], [4, 'm7'], [9, 'm7']].forEach(([d, t]) => set.add(((r + d) % 12) + t)); }
  else { [[0, 'm'], [3, ''], [8, ''], [10, ''], [5, 'm'], [7, ''], [7, 'm'], [7, '7'], [0, 'm7'], [5, 'm7'], [3, 'maj7'], [8, 'maj7']].forEach(([d, t]) => set.add(((r + d) % 12) + t)); }
  return set;
}
function chords(sp, S, bpm, phase, key) {
  const { frames, fps } = sp, per = 60 / bpm, dur = frames / fps + sp.off;
  const beats = []; for (let t = phase - per * Math.floor(phase / per); t < dur; t += per) beats.push(t);
  const nB = beats.length; if (nB < 2) return { beats, segs: [] };
  const chromas = [], bass = [], energy = [];
  for (let b = 0; b < nB; b++) {
    const f0 = clamp(Math.floor((beats[b] - sp.off) * fps), 0, frames - 1), f1 = Math.min(frames, Math.max(f0 + 1, Math.floor(((b + 1 < nB ? beats[b + 1] : dur) - sp.off) * fps)));
    const ch = new Float64Array(12), bs = new Float64Array(12); let e = 0;
    for (let f = f0; f < f1; f++) for (let p = 0; p < NP; p++) {
      const m = p + PMIN, v = S[f * NP + p]; if (m > 84) break; const w = m < 48 ? 1.15 : 1;
      ch[m % 12] += v * w; if (m <= 52) bs[m % 12] += v; e += v;
    }
    let mx = 0; for (let i = 0; i < 12; i++) { ch[i] = Math.pow(ch[i] / (f1 - f0), .7); mx = Math.max(mx, ch[i]); }
    chromas.push(ch); bass.push(bs); energy.push(e / (f1 - f0));
  }
  const sortedE = Float64Array.from(energy).sort(), eRef = sortedE[Math.floor(nB * .8)] || 1;
  const dia = diatonic(key), ST = 12 * CTYPES.length + 1, NCs = ST - 1;
  const emit = new Float32Array(nB * ST);
  for (let b = 0; b < nB; b++) {
    const ch = chromas[b]; let nrm = 0; for (let i = 0; i < 12; i++) nrm += ch[i] * ch[i]; nrm = Math.sqrt(nrm) + 1e-9;
    let bmax = 0, bpc = -1; for (let i = 0; i < 12; i++) if (bass[b][i] > bmax) { bmax = bass[b][i]; bpc = i; }
    for (let t = 0; t < CTYPES.length; t++) for (let r = 0; r < 12; r++) {
      const T = CTYPES[t]; let dot = 0, tn = 0;
      for (let q = 0; q < T.iv.length; q++) { dot += ch[(r + T.iv[q]) % 12] * T.w[q]; tn += T.w[q] * T.w[q]; }
      let sc = dot / (nrm * Math.sqrt(tn)) - T.pen;
      if (bpc === r) sc += .07; if (dia.has(r + T.s)) sc += .04;
      emit[b * ST + t * 12 + r] = sc;
    }
    emit[b * ST + NCs] = energy[b] < .12 * eRef ? 2 : .3;
  }
  const cost = new Float32Array(nB * ST), bk = new Uint16Array(nB * ST), SW = 0.224;
  for (let s = 0; s < ST; s++) cost[s] = emit[s];
  for (let b = 1; b < nB; b++) {
    let gb = -1e9, ga = 0; for (let q = 0; q < ST; q++) if (cost[(b - 1) * ST + q] > gb) { gb = cost[(b - 1) * ST + q]; ga = q; }
    for (let s = 0; s < ST; s++) {
      const stay = cost[(b - 1) * ST + s], sw = gb - SW;
      if (stay >= sw) { cost[b * ST + s] = stay + emit[b * ST + s]; bk[b * ST + s] = s; } else { cost[b * ST + s] = sw + emit[b * ST + s]; bk[b * ST + s] = ga; }
    }
  }
  let s = 0, bv = -1e9; for (let q = 0; q < ST; q++) if (cost[(nB - 1) * ST + q] > bv) { bv = cost[(nB - 1) * ST + q]; s = q; }
  const path = new Int16Array(nB); for (let b = nB - 1; b >= 0; b--) { path[b] = s; s = bk[b * ST + s]; }
  const segs = []; let i = 0;
  while (i < nB) {
    let j = i; while (j + 1 < nB && path[j + 1] === path[i]) j++;
    const st = path[i], t0 = beats[i], t1 = j + 1 < nB ? beats[j + 1] : Math.min(dur, beats[j] + per);
    if (st === NCs) segs.push({ t0, t1, root: -1, s: '', name: 'N.C.' }); else { const t = Math.floor(st / 12), r = st % 12; segs.push({ t0, t1, root: r, s: CTYPES[t].s, name: NN[r] + CTYPES[t].s }); }
    i = j + 1;
  }
  return { beats, segs };
}

/* ---------- Iringan dari chord ---------- */
function accompany(segs, bpm, style) {
  const per = 60 / bpm, out = [];
  for (const c of segs) {
    if (c.root < 0) continue;
    const T = CTYPES.find(x => x.s === c.s) || CTYPES[0];
    let bass = 36 + c.root; if (bass < 38) bass += 12; if (bass > 49) bass -= 12;
    const tones = T.iv.map(iv => { let m = 60 + ((c.root + iv) % 12); if (m > 66) m -= 12; return m; }).sort((a, b) => a - b);
    const len = c.t1 - c.t0;
    if (style === 'arp') {
      out.push({ m: bass, t0: c.t0, t1: c.t1, vel: 80 });
      const step = per / 2; let k = 0;
      for (let t = c.t0; t < c.t1 - .02; t += step, k++) { const m = tones[[0, 1, 2, 1][k % 4] % tones.length] + (k % 4 === 2 ? 12 : 0); out.push({ m, t0: t, t1: Math.min(c.t1, t + step * 1.6), vel: 62 }); }
    } else if (style === 'bass') {
      out.push({ m: bass, t0: c.t0, t1: c.t1, vel: 84 }); out.push({ m: bass + 12, t0: c.t0, t1: c.t1, vel: 60 });
    } else {
      out.push({ m: bass, t0: c.t0, t1: c.t1, vel: 80 });
      for (const m of tones) out.push({ m, t0: c.t0, t1: c.t0 + Math.max(.1, len * .95), vel: 64 });
    }
  }
  return out;
}

/* ---------- Analisis utama ---------- */
async function analyze(x, sr, opt, onProg, ctrl) {
  opt = opt || {}; const pr = onProg || (() => { });
  const sp = await spectro(x, sr, ctrl, p => pr(p * .5));
  if (sp.frames < 20) throw new Error('Audio terlalu pendek untuk dianalisis.');
  await tick(ctrl); const S = salience(sp); pr(.55); await tick(ctrl);
  const tp = tempo(sp); pr(.62);
  let mel = melody(sp, S); pr(.75); await tick(ctrl);
  /* kunci nada dari chroma seluruh lagu */
  const ch = new Float64Array(12); for (let f = 0; f < sp.frames; f++) for (let p = 0; p < NP; p++) { const m = p + PMIN; if (m > 84) break; ch[m % 12] += S[f * NP + p]; }
  const key = detectKey(Array.from(ch));
  if (opt.snap) {
    const dia = new Set(); const sc = key.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]; sc.forEach(d => dia.add((key.root + d) % 12));
    mel.forEach(n => { if (!dia.has(n.m % 12)) { n.m += dia.has((n.m + 1) % 12) ? 1 : dia.has((n.m - 1 + 12) % 12) ? -1 : 0; } });
  }
  const cs = chords(sp, S, tp.bpm, tp.phase, key); pr(.95);
  /* gabung nada berurutan yang sama setelah snap */
  const dur = x.length / sr;
  return { bpm: tp.bpm, phase: tp.phase, key, keyName: NN[key.root] + (key.minor ? ' minor' : ' major'), melody: mel, chords: cs.segs, beats: cs.beats, duration: dur, sr };
}

/* ---------- MIDI (SMF format 1) ---------- */
function vlq(v) { const b = [v & 127]; while ((v >>= 7) > 0) b.unshift((v & 127) | 128); return b; }
function writeMidi(res, o) {
  o = o || {}; const PPQ = 480, bpm = res.bpm, per = 60 / bpm, q = o.quant === 'none' ? 1 : o.quant === '8' ? PPQ / 2 : PPQ / 4;
  let first = Infinity; for (const n of (res.melody || [])) first = Math.min(first, n.t0); for (const c of (res.chords || [])) first = Math.min(first, c.t0);
  if (!isFinite(first)) first = 0;
  let origin = res.phase - per * Math.ceil((res.phase - first) / per + 1e-9); if (origin > first) origin -= per;
  const tk = t => (t - origin) / per * PPQ;
  const trackBytes = (events) => { events.sort((a, b) => a.t - b.t || (a.ord || 0) - (b.ord || 0)); const out = []; let last = 0; for (const e of events) { out.push(...vlq(Math.max(0, e.t - last)), ...e.d); last = e.t; } out.push(0, 0xFF, 0x2F, 0); return out; };
  const str = s => Array.from(new TextEncoder().encode(s));
  const mkTrack = (name, ch, prog, notes) => {
    const ev = [{ t: 0, d: [0xFF, 0x03, name.length, ...str(name)], ord: -2 }, { t: 0, d: [0xC0 | ch, prog], ord: -1 }];
    for (const n of notes) {
      let a = Math.round(tk(n.t0)), b = Math.round(tk(n.t1)); if (q > 1) { a = Math.round(a / q) * q; b = Math.max(a + q, Math.round(b / q) * q); }
      if (b <= a) b = a + Math.max(1, q); if (a < 0) { b -= a; a = 0; }
      const m = clamp(Math.round(n.m) + (n.shift || 0), 0, 127);
      ev.push({ t: a, d: [0x90 | ch, m, clamp(n.vel || 80, 1, 127)], ord: 1 }, { t: b, d: [0x80 | ch, m, 0], ord: 0 });
    }
    return trackBytes(ev);
  };
  const us = Math.round(60e6 / bpm);
  const tempoTr = trackBytes([{ t: 0, d: [0xFF, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255], ord: -3 }, { t: 0, d: [0xFF, 0x58, 4, 4, 2, 24, 8], ord: -3 }, { t: 0, d: [0xFF, 0x03, 5, ...str('Tempo')], ord: -2 }]);
  const tracks = [tempoTr];
  const melNotes = (res.melody || []).map(n => Object.assign({}, n, { shift: o.melShift || 0 }));
  if (melNotes.length && o.mel !== false) tracks.push(mkTrack('Melodi', 0, o.melProg == null ? 0 : o.melProg, melNotes));
  const acc = accompany(res.chords || [], bpm, o.accStyle || 'block');
  if (acc.length && o.acc !== false) tracks.push(mkTrack('Chord', 1, 0, acc));
  const hdr = [0x4D, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, PPQ >> 8, PPQ & 255], bytes = [...hdr];
  for (const t of tracks) bytes.push(0x4D, 0x54, 0x72, 0x6B, (t.length >>> 24) & 255, (t.length >>> 16) & 255, (t.length >>> 8) & 255, t.length & 255, ...t);
  return new Uint8Array(bytes);
}

return { analyze, writeMidi, accompany, noteName, chordName, NN, CTYPES, MEL_LO, MEL_HI };
};
})();
