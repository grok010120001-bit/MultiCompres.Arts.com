/* Equalizer audio — profil per perangkat (speaker HP, tablet, laptop, komputer, speaker, earphone, TWS).
   Semua dihitung di browser: filter biquad 64-bit, bass virtual, de-esser, lebar stereo,
   pengukuran kenyaringan (LUFS, BS.1770) dan limiter lookahead. */
(() => {
'use strict';

window.makeEQ = function (D) {
const { tick, clamp } = D;

const FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const Z = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

/* Kurva koreksi tiap perangkat (dB pada 10 band) + pengaturan tambahan.
   Prinsip: speaker kecil tidak sanggup bass dalam -> geser bass ke harmonik (bass virtual), beri "badan" di 250-500 Hz,
   redam puncak tajam 2-4 kHz; earphone/TWS: jaga bass & halusi desis. */
const PROFILES = {
  flat:      { bands: Z,                                           hpf: 0,   vbass: 0,  deess: 0,  width: 100 },
  universal: { bands: [0, 0, 0.5, 1, 0.5, 0, -0.5, -1, 0.5, 0.5],  hpf: 30,  vbass: 15, deess: 20, width: 100 },
  phone:     { bands: [0, 0, 0, 1.5, 3, 1.5, -0.5, -2, 1, 0],      hpf: 110, vbass: 55, deess: 25, width: 100 },
  tablet:    { bands: [0, 0, 1, 3, 2, 0.5, 0, -1.5, 1, 0.5],       hpf: 90,  vbass: 40, deess: 25, width: 100 },
  laptop:    { bands: [0, 0, 1.5, 3, 1.5, 0, -1, -1.5, 1, 1],      hpf: 80,  vbass: 35, deess: 25, width: 100 },
  desktop:   { bands: [0, 0.5, 0, -1, 0, 0.5, 1, 1, 0.5, 0],       hpf: 35,  vbass: 10, deess: 15, width: 100 },
  speaker:   { bands: [1, 1, 0, -1.5, -0.5, 0, 0.5, 1, 1.5, 1],    hpf: 30,  vbass: 0,  deess: 20, width: 100 },
  wired:     { bands: [0.5, 0.5, 0, 0, 0, 0, -0.5, -1.5, -1, 0.5], hpf: 25,  vbass: 0,  deess: 30, width: 100 },
  tws:       { bands: [2, 2, 1.5, 0.5, 0, 0, 0, 0.5, 1.5, 1],      hpf: 30,  vbass: 20, deess: 30, width: 105 }
};
const STYLES = {
  balanced: { bands: Z, vbass: 0, deess: 0 },
  warm:     { bands: [1, 1.5, 1.5, 1, 0.5, 0, -0.5, -1, -1.5, -1], vbass: 0, deess: 0 },
  clear:    { bands: [-1, -1, -0.5, -1, 0, 0.5, 1.5, 2, 1.5, 1],    vbass: 0, deess: 0 },
  smooth:   { bands: [0, 0, 0, 0, 0, 0, -1, -2, -2.5, -1.5],        vbass: 0, deess: 20 },
  bass:     { bands: [3, 3.5, 2.5, 1, 0, 0, 0, 0, 0, 0],            vbass: 15, deess: 0 }
};
const r05 = x => Math.round(x * 2) / 2;

/* gabungkan profil + gaya + intensitas -> pengaturan lengkap */
function preset(profile, style, amt) {
  const p = PROFILES[profile] || PROFILES.universal, st = STYLES[style] || STYLES.balanced, a = clamp(amt, 0, 150) / 100;
  return {
    bands: p.bands.map((g, i) => clamp(r05(g * a + st.bands[i]), -12, 12)),
    hpf: Math.round(p.hpf * (a > 0 ? 1 : 0)), vbass: clamp(Math.round(p.vbass * a + st.vbass), 0, 100),
    deess: clamp(Math.round(p.deess * a + st.deess), 0, 100), width: p.width
  };
}

/* ---------- Biquad (RBJ) ---------- */
function bq(type, fs, f0, Q, gdb) {
  f0 = Math.min(f0, fs * .45);
  const w = 2 * Math.PI * f0 / fs, c = Math.cos(w), sn = Math.sin(w), A = Math.pow(10, (gdb || 0) / 40), al = sn / (2 * Q);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'peak') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
  else if (type === 'ls') { const sq = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) - (A - 1) * c + sq); b1 = 2 * A * ((A - 1) - (A + 1) * c); b2 = A * ((A + 1) - (A - 1) * c - sq); a0 = (A + 1) + (A - 1) * c + sq; a1 = -2 * ((A - 1) + (A + 1) * c); a2 = (A + 1) + (A - 1) * c - sq; }
  else if (type === 'hs') { const sq = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) + (A - 1) * c + sq); b1 = -2 * A * ((A - 1) + (A + 1) * c); b2 = A * ((A + 1) + (A - 1) * c - sq); a0 = (A + 1) - (A - 1) * c + sq; a1 = 2 * ((A - 1) - (A + 1) * c); a2 = (A + 1) - (A - 1) * c - sq; }
  else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }   /* lp */
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}
function runBq(x, c) {
  let z1 = 0, z2 = 0; const b0 = c.b0, b1 = c.b1, b2 = c.b2, a1 = c.a1, a2 = c.a2;
  for (let i = 0, n = x.length; i < n; i++) { const v = x[i], y = b0 * v + z1; z1 = b1 * v - a1 * y + z2; z2 = b2 * v - a2 * y; x[i] = y; }
}
function magDb(c, f, fs) {
  const w = 2 * Math.PI * f / fs, cw = Math.cos(w), sw = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  const nr = c.b0 + c.b1 * cw + c.b2 * c2, ni = -(c.b1 * sw + c.b2 * s2), dr = 1 + c.a1 * cw + c.a2 * c2, di = -(c.a1 * sw + c.a2 * s2);
  return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di) + 1e-30);
}
/* rantai filter statis: HPF (Butterworth orde 4) + 10 band */
function chain(fs, P) {
  const out = [];
  if (P.hpf > 0) { out.push(bq('hp', fs, P.hpf, .5412)); out.push(bq('hp', fs, P.hpf, 1.3066)); }
  P.bands.forEach((g, i) => {
    if (Math.abs(g) < .05) return;
    if (i === 0) out.push(bq('ls', fs, 45, .707, g));
    else if (i === 9) out.push(bq('hs', fs, 11000, .707, g));
    else out.push(bq('peak', fs, FREQS[i], 1.2, g));
  });
  return out;
}
/* respons frekuensi untuk grafik (dB) */
function response(P, fs, freqs) {
  const ch = chain(fs, P);
  return freqs.map(f => ch.reduce((s, c) => s + magDb(c, f, fs), 0));
}

/* ---------- Kenyaringan (ITU-R BS.1770 / EBU R128) ---------- */
function kCoefs(fs) {
  let f0 = 1681.974450955533, G = 3.999843853973347, Q = .7071752369554196, K = Math.tan(Math.PI * f0 / fs);
  const Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, .4996667741545416); let a0 = 1 + K / Q + K * K;
  const s1 = { b0: (Vh + Vb * K / Q + K * K) / a0, b1: 2 * (K * K - Vh) / a0, b2: (Vh - Vb * K / Q + K * K) / a0, a1: 2 * (K * K - 1) / a0, a2: (1 - K / Q + K * K) / a0 };
  f0 = 38.13547087602444; Q = .5003270373238773; K = Math.tan(Math.PI * f0 / fs); a0 = 1 + K / Q + K * K;
  const s2 = { b0: 1, b1: -2, b2: 1, a1: 2 * (K * K - 1) / a0, a2: (1 - K / Q + K * K) / a0 };
  return [s1, s2];
}
async function lufs(chs, fs, ctrl) {
  const [s1, s2] = kCoefs(fs), seg = Math.round(fs * .1), n = chs[0].length, nseg = Math.floor(n / seg);
  if (nseg < 4) return { lufs: -Infinity, peak: 0 };
  const E = new Float64Array(nseg * chs.length);
  for (let c = 0; c < chs.length; c++) {
    const x = chs[c]; let a1 = 0, a2 = 0, c1 = 0, c2 = 0;
    for (let sI = 0; sI < nseg; sI++) {
      let sum = 0; const e = (sI + 1) * seg;
      for (let i = sI * seg; i < e; i++) {
        const v = x[i], y = s1.b0 * v + a1; a1 = s1.b1 * v - s1.a1 * y + a2; a2 = s1.b2 * v - s1.a2 * y;
        const z = s2.b0 * y + c1; c1 = s2.b1 * y - s2.a1 * z + c2; c2 = s2.b2 * y - s2.a2 * z;
        sum += z * z;
      }
      E[sI * chs.length + c] = sum / seg;
      if ((sI & 255) === 255) await tick(ctrl);
    }
  }
  const nb = nseg - 3, blk = new Float64Array(nb);
  for (let b = 0; b < nb; b++) { let s = 0; for (let k = 0; k < 4; k++) for (let c = 0; c < chs.length; c++) s += E[(b + k) * chs.length + c] / 4; blk[b] = s; }
  const L = z => -.691 + 10 * Math.log10(z + 1e-20);
  let sum = 0, cnt = 0; for (let b = 0; b < nb; b++) if (L(blk[b]) > -70) { sum += blk[b]; cnt++; }
  if (!cnt) return { lufs: -Infinity };
  const rel = L(sum / cnt) - 10; sum = 0; cnt = 0;
  for (let b = 0; b < nb; b++) if (L(blk[b]) > rel) { sum += blk[b]; cnt++; }
  return { lufs: cnt ? L(sum / cnt) : -Infinity };
}
function peakOf(chs) { let p = 0; for (const x of chs) for (let i = 0, n = x.length; i < n; i++) { const v = x[i] < 0 ? -x[i] : x[i]; if (v > p) p = v; } return p; }
const dB = x => 20 * Math.log10(Math.max(x, 1e-9));

/* ---------- Bass virtual: harmonik dari bass yang tak sanggup dibunyikan speaker kecil ---------- */
async function virtualBass(chs, fs, amt, ctrl) {
  const n = chs[0].length, mono = new Float32Array(n);
  for (let c = 0; c < chs.length; c++) { const x = chs[c]; for (let i = 0; i < n; i++) mono[i] += x[i] / chs.length; }
  for (const f of [bq('lp', fs, 130, .5412), bq('lp', fs, 130, 1.3066)]) runBq(mono, f);
  let ss = 0; for (let i = 0; i < n; i += 4) ss += mono[i] * mono[i]; const rms = Math.sqrt(ss / Math.ceil(n / 4));
  if (rms < 1e-5) return;
  const drive = clamp(.8 / rms, 2, 60), g = amt * 1.1;
  for (let i = 0; i < n; i++) mono[i] = Math.tanh(drive * mono[i]) / drive;
  for (const f of [bq('hp', fs, 140, .707), bq('lp', fs, 650, .707)]) runBq(mono, f);
  await tick(ctrl);
  for (const x of chs) for (let i = 0; i < n; i++) x[i] += g * mono[i];
}

/* ---------- De-esser dinamis (5-9 kHz) ---------- */
async function deEss(chs, fs, amt, ctrl) {
  const n = chs[0].length, atk = Math.exp(-1 / (fs * .001)), rel = Math.exp(-1 / (fs * .04)), slow = Math.exp(-1 / (fs * .25));
  for (const x of chs) {
    const bp = Float32Array.from(x);
    for (const f of [bq('hp', fs, 5000, .707), bq('lp', fs, 9500, .707)]) runBq(bp, f);
    let eb = 0, ew = 1e-4;
    for (let i = 0; i < n; i++) {
      const a = bp[i] < 0 ? -bp[i] : bp[i], v = x[i] < 0 ? -x[i] : x[i];
      eb = a > eb ? atk * eb + (1 - atk) * a : rel * eb + (1 - rel) * a;
      ew = slow * ew + (1 - slow) * v;
      const r = eb / (ew + 1e-4), over = clamp((r - .3) / .5, 0, 1);
      if (over > 0) x[i] -= bp[i] * amt * over * .55;
      if ((i & 0x3FFFF) === 0x3FFFF) await tick(ctrl);
    }
  }
}

/* ---------- Limiter lookahead (tanpa melewati plafon) ---------- */
async function limiter(chs, fs, ceil, ctrl) {
  const n = chs[0].length, W = Math.max(8, Math.round(fs * .0015)), g = new Float32Array(n);
  let any = false;
  for (let i = 0; i < n; i++) {
    let m = 0; for (let c = 0; c < chs.length; c++) { const v = chs[c][i] < 0 ? -chs[c][i] : chs[c][i]; if (v > m) m = v; }
    if (m > ceil) { g[i] = ceil / m; any = true; } else g[i] = 1;
  }
  if (!any) return 0;
  /* minimum bergerak (deque) lalu rata-rata bergerak -> mulus & tetap <= plafon */
  const mn = new Float32Array(n), dq = new Int32Array(n + 1); let h = 0, t = 0;
  for (let i = 0; i < n + W; i++) {
    if (i < n) { while (t > h && g[dq[t - 1]] >= g[i]) t--; dq[t++] = i; }
    const c = i - W; if (c < 0) continue;
    while (dq[h] < c - W) h++;
    mn[c] = g[dq[h]];
  }
  const sm = new Float32Array(n), w2 = 2 * W + 1; let acc = 0;
  for (let i = -W; i <= W; i++) acc += mn[Math.min(n - 1, Math.max(0, i))];
  let worst = 1;
  for (let i = 0; i < n; i++) {
    sm[i] = acc / w2; if (sm[i] < worst) worst = sm[i];
    acc += mn[Math.min(n - 1, i + W + 1)] - mn[Math.max(0, i - W)];
    if ((i & 0x7FFFF) === 0x7FFFF) await tick(ctrl);
  }
  for (const x of chs) for (let i = 0; i < n; i++) x[i] *= sm[i];
  return -dB(worst);
}


/* ---------- Ubah kecepatan: tape (pitch ikut) atau WSOLA (pitch tetap) ---------- */
async function tapeSpeed(chs, fs, r, ctrl) {
  const n = chs[0].length, m = Math.max(1, Math.floor(n / r)), out = [];
  for (const x of chs) {
    let src = x;
    if (r > 1) { src = Float32Array.from(x); runBq(src, bq('lp', fs, Math.min(fs * .45, fs * .45 / r * 1.02), .707)); }
    const y = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      const p = i * r, k = Math.floor(p), t = p - k;
      const p0 = src[k > 0 ? k - 1 : 0], p1 = src[k], p2 = src[k + 1 < n ? k + 1 : n - 1], p3 = src[k + 2 < n ? k + 2 : n - 1];
      y[i] = p1 + .5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
      if ((i & 0x3FFFF) === 0x3FFFF) await tick(ctrl);
    }
    out.push(y);
  }
  return out;
}
async function wsola(chs, fs, r, ctrl) {
  const n = chs[0].length, N = fs >= 32000 ? 2048 : 1024, Hs = N >> 1, Ha = Hs * r, tol = Math.round(fs * .008), D = 8;
  if (n < N * 4) return tapeSpeed(chs, fs, r, ctrl);
  const nd = Math.floor(n / D), dm = new Float32Array(nd);
  for (let j = 0; j < nd; j++) { let s = 0; for (const x of chs) for (let q = 0; q < D; q++) s += x[j * D + q]; dm[j] = s; }
  const mono = new Float32Array(n); for (const x of chs) for (let i = 0; i < n; i++) mono[i] += x[i];
  const w = new Float32Array(N); for (let i = 0; i < N; i++) w[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N);
  const F = Math.max(1, Math.floor((n - N) / Ha)), outLen = (F - 1) * Hs + N, out = chs.map(() => new Float32Array(outLen));
  const L = Hs / D | 0; let prev = 0;
  for (let k = 0; k < F; k++) {
    let cand = 0;
    if (k > 0) {
      const nom = Math.round(k * Ha), nat = prev + Hs, lo = Math.max(0, nom - tol), hi = Math.min(n - N, nom + tol);
      if (nat + Hs >= n) cand = Math.min(n - N, nom);
      else {
        let best = -Infinity, bc = Math.min(Math.max(nom, lo), hi);
        const nd0 = Math.floor(nat / D);
        for (let c = Math.ceil(lo / D); c * D <= hi; c++) {
          let s = 0, e = 1e-9; for (let j = 0; j < L; j++) { const a = dm[c + j]; s += a * dm[nd0 + j]; e += a * a; }
          const sc = s / Math.sqrt(e); if (sc > best) { best = sc; bc = c * D; }
        }
        best = -Infinity; let fc = bc;
        for (let c = Math.max(lo, bc - D); c <= Math.min(hi, bc + D); c++) {
          let s = 0, e = 1e-9; for (let j = 0; j < Hs; j += 4) { const a = mono[c + j]; s += a * mono[nat + j]; e += a * a; }
          const sc = s / Math.sqrt(e); if (sc > best) { best = sc; fc = c; }
        }
        cand = fc;
      }
    }
    for (let c = 0; c < chs.length; c++) { const x = chs[c], y = out[c], o = k * Hs; for (let i = 0; i < N; i++) y[o + i] += w[i] * x[cand + i]; }
    prev = cand;
    if ((k & 63) === 63) await tick(ctrl);
  }
  const m = Math.min(outLen, Math.floor(n / r));
  return out.map(y => y.subarray(0, m));
}
async function changeSpeed(chs, fs, r, keepPitch, ctrl) { return keepPitch ? wsola(chs, fs, r, ctrl) : tapeSpeed(chs, fs, r, ctrl); }

/* ---------- Reverb (Freeverb: 8 comb + 4 allpass, gelap & lembut ala slowed) ---------- */
async function reverb(chs, fs, amt, ctrl) {
  const n0 = chs[0].length, n = n0 + Math.round(fs * 3), sc = fs / 44100;
  const dry = chs.map(x => { const y = new Float32Array(n); y.set(x); return y; });
  const mono = new Float32Array(n); for (const x of chs) for (let i = 0; i < n0; i++) mono[i] += x[i] / chs.length;
  const combD = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617], apD = [556, 441, 341, 225];
  const pre = Math.round(fs * .02), fb = .87, damp = .38, spread = Math.round(23 * sc), out = [];
  let ss = 0, cnt = 0; for (let i = 0; i < n0; i += 3) { for (const x of chs) { ss += x[i] * x[i]; cnt++; } } const rmsDry = Math.sqrt(ss / Math.max(1, cnt));
  for (let c = 0; c < chs.length; c++) {
    const cb = combD.map(d => new Float32Array(Math.round(d * sc) + (c ? spread : 0))), cf = new Float64Array(8), ci = new Int32Array(8);
    const ab = apD.map(d => new Float32Array(Math.round(d * sc) + (c ? spread : 0))), ai = new Int32Array(4);
    const wet = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const inp = (i >= pre ? mono[i - pre] : 0) * .03; let sum = 0;
      for (let k = 0; k < 8; k++) { const b = cb[k], y = b[ci[k]]; cf[k] = y * (1 - damp) + cf[k] * damp; b[ci[k]] = inp + cf[k] * fb; if (++ci[k] >= b.length) ci[k] = 0; sum += y; }
      for (let k = 0; k < 4; k++) { const b = ab[k], y = b[ai[k]], o = -sum + y; b[ai[k]] = sum + y * .5; if (++ai[k] >= b.length) ai[k] = 0; sum = o; }
      wet[i] = sum;
      if ((i & 0x3FFFF) === 0x3FFFF) await tick(ctrl);
    }
    for (const f of [bq('lp', fs, 5500, .707), bq('hp', fs, 160, .707)]) runBq(wet, f);
    out.push(wet);
  }
  let sw = 0, cw = 0; for (const wv of out) for (let i = 0; i < n; i += 3) { sw += wv[i] * wv[i]; cw++; }
  const rmsWet = Math.sqrt(sw / Math.max(1, cw)), g = rmsWet > 1e-9 ? amt * .6 * rmsDry / rmsWet : 0;
  for (let c = 0; c < chs.length; c++) { const d = dry[c], wv = out[c]; for (let i = 0; i < n; i++) d[i] += g * wv[i]; }
  return dry;
}

/* ---------- Proses utama (mengubah chs di tempat; bila durasi berubah, hasil di info.chs) ---------- */
async function process(chs, fs, P, ctrl, onProg) {
  const prog = onProg || (() => { });
  const info = { lufsIn: null, lufsOut: null, peakOutDb: null, gainDb: 0, limitDb: 0 };
  prog(0); info.lufsIn = (await lufs(chs, fs, ctrl)).lufs;
  const filters = chain(fs, P);
  let k = 0, tot = filters.length * chs.length + 6;
  for (const f of filters) for (const x of chs) { runBq(x, f); prog(.1 + .5 * (++k / tot)); await tick(ctrl); }
  if (P.vbass > 0) { prog(.55); await virtualBass(chs, fs, P.vbass / 100, ctrl); }
  if (P.deess > 0) { prog(.65); await deEss(chs, fs, P.deess / 100, ctrl); }
  if (chs.length === 2 && Math.abs(P.width - 100) > 1) {
    const w = P.width / 100, L = chs[0], R = chs[1];
    for (let i = 0, n = L.length; i < n; i++) { const m = (L[i] + R[i]) * .5, s = (L[i] - R[i]) * .5 * w; L[i] = m + s; R[i] = m - s; }
  }
  if (P.speed && Math.abs(P.speed - 100) > .4) { prog(.68); chs = await changeSpeed(chs, fs, P.speed / 100, P.pitch === 'keep', ctrl); }
  if (P.reverb > 0) { prog(.72); chs = await reverb(chs, fs, P.reverb / 100, ctrl); }
  info.chs = chs;
  const ceil = Math.pow(10, (P.ceil == null ? -1 : P.ceil) / 20);
  prog(.75);
  if (P.lufs) {
    let cur = (await lufs(chs, fs, ctrl)).lufs, gain = 0;
    for (let pass = 0; pass < 3 && isFinite(cur); pass++) {
      const g = clamp(P.lufs - cur, -24, 18); if (Math.abs(g) < .05 && pass) break;
      const lin = Math.pow(10, g / 20); for (const x of chs) for (let i = 0, n = x.length; i < n; i++) x[i] *= lin; gain += g;
      info.limitDb = await limiter(chs, fs, ceil, ctrl);
      cur = (await lufs(chs, fs, ctrl)).lufs; prog(.75 + .08 * (pass + 1));
    }
    info.gainDb = gain; info.lufsOut = cur;
  } else {
    const pk = peakOf(chs);
    if (pk > ceil) { const lin = ceil / pk; for (const x of chs) for (let i = 0, n = x.length; i < n; i++) x[i] *= lin; info.gainDb = dB(lin); }
    info.lufsOut = (await lufs(chs, fs, ctrl)).lufs;
  }
  info.peakOutDb = dB(peakOf(chs)); prog(1);
  return info;
}

return { FREQS, PROFILES, STYLES, preset, process, changeSpeed, reverb, response, lufs, chain, bq, runBq, peakOf };
};
})();
