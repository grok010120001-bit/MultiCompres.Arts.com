/* bg.js: proses latar belakang, notifikasi, layar logo, suara. Dimuat setelah app.js */
(() => {
const A = window.__bgApi;
if (!A) return;
const { sleep, esc, toast, downloadZip, downloadEach } = A;
const NAME = 'MultiCompres.Arts';
let paused = false, batch = [], timer = 0, lastKey = '', tab = 'run', hidden = new Set();
const snd = { semua: new Audio('semua.mp3'), satu: new Audio('satu.mp3'), gagal: new Audio('gagal.mp3') };
const play = k => { const a = snd[k]; a.muted = false; a.currentTime = 0; a.play().catch(() => {}); };

/* audio hening agar tab tetap aktif saat layar mati / pindah aplikasi */
function silence() {
  const sr = 8000, n = sr * 10, v = new DataView(new ArrayBuffer(44 + n * 2));
  const s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, i & 1 ? 2 : -2, true);
  return URL.createObjectURL(new Blob([v], { type: 'audio/wav' }));
}
const keep = new Audio(silence()); keep.loop = true;
const unlock = () => Object.values(snd).forEach(a => { a.muted = true; a.play().then(() => { a.pause(); a.muted = false; }).catch(() => {}); });

const P = 'M-3-44Q0-50 3-44Q0-38-3-44Z', C = 'M-30-33Q0-58 30-33Q0-48-30-33Z';
const path = r => `<path transform="rotate(${r})" d="${P}"><animate attributeName="d" dur="2.4s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1" values="${P};${C};${P}"/></path>`;
const MORPH = `<svg class="mf" viewBox="-50 -50 100 100" aria-hidden="true"><g>${path(0)}${path(180)}<animateTransform attributeName="transform" type="rotate" dur="2.4s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1" keyTimes="0;1" values="0;180"/></g></svg>`;
document.head.insertAdjacentHTML('beforeend', `<style>
#chSeek{-webkit-appearance:none;appearance:none;height:8px;border-radius:9px;background:linear-gradient(90deg,var(--acc) var(--p,0%),var(--line) var(--p,0%))}
#chSeek::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 6px #0008}
.mf{position:absolute;pointer-events:none;fill:var(--acc);filter:drop-shadow(0 0 5px var(--acc));overflow:visible}
#bgLogo .mf{inset:-24%;width:148%;height:148%}
#bgLogo:not(.busy) .mf{display:none}
.tile{position:relative}
.tr{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;opacity:0;transition:opacity .3s}
.tr rect{x:1px;y:1px;width:calc(100% - 2px);height:calc(100% - 2px);fill:none;stroke:var(--acc);stroke-width:3px;stroke-linecap:round;filter:drop-shadow(0 0 6px var(--acc))}
.tile.go>.tr{opacity:1}
#bgFab{padding:9px!important}
</style>`);
const ring = t => {
  if (!t.querySelector(':scope>.tr')) t.insertAdjacentHTML('beforeend', `<svg class="tr" aria-hidden="true"><rect rx="${parseFloat(getComputedStyle(t).borderTopLeftRadius) || 20}" pathLength="100">
<animate attributeName="stroke-dasharray" dur="1.6s" repeatCount="indefinite" values="0.1 49.9;32 18;0.1 49.9"/><animate attributeName="stroke-dashoffset" dur="1.6s" repeatCount="indefinite" from="0" to="-100"/></rect></svg>`);
  t.classList.add('go'); clearTimeout(t.mt); t.mt = setTimeout(() => t.classList.remove('go'), 1800);
};
['pointerover', 'pointerdown'].forEach(ev => document.addEventListener(ev, e => { const t = e.target.closest?.('.tile'); if (t) ring(t); }));
/* tahan sebentar agar animasi pilihan terlihat */
document.addEventListener('click', e => {
  const t = e.target.closest?.('.tile:not(.soon)'); if (!t) return;
  if (t.passed) { t.passed = false; return; }
  e.preventDefault(); e.stopImmediatePropagation(); ring(t);
  clearTimeout(t.nav); t.nav = setTimeout(() => { t.passed = true; t.click(); }, 650);
}, true);
const seekDrag = v => e => { if (e.target.id === 'chSeek') v ? e.target.dataset.drag = 1 : delete e.target.dataset.drag; };
document.addEventListener('pointerdown', seekDrag(true)); ['pointerup', 'pointercancel', 'change'].forEach(n => document.addEventListener(n, seekDrag(false)));
document.addEventListener('input', e => { if (e.target.id === 'chSeek') e.target.style.setProperty('--p', e.target.value / 10 + '%'); });
document.body.insertAdjacentHTML('beforeend', `<style>
#bg{position:fixed;inset:0;z-index:999;background:#0c0d14;color:#fff;display:flex;flex-direction:column;align-A.items:center;justify-content:center;gap:14px;padding:24px}
#bg[hidden],#bgFab[hidden]{display:none}
#bgLogo{position:relative;width:180px;height:180px;background:none;border:0;padding:0}
#bgLogo img{position:absolute;inset:0;width:100%;height:100%}
#bgLogo img:first-child{opacity:.14}
#bgFill{transition:clip-path .4s}
#bg button.b{color:#fff;background:#ffffff1a;border:1px solid #ffffff40;border-radius:99px;padding:11px 20px;font:inherit}
.bgRow{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
#bgPanel{width:100%;max-width:420px;max-height:38vh;overflow:auto}
.bgIt{padding:10px 14px;margin:6px 0;border-radius:12px;background:#ffffff12;overflow-wrap:anywhere;touch-action:pan-y}
#bgFab{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:998;width:58px;height:58px;border-radius:50%;background:#0c0d14;border:1px solid #fff5;padding:12px}
#bgFab img{width:100%}
#bg,#bgFab{background:var(--bg)!important;color:var(--text)}
#bg{display:flex;flex-direction:column!important;align-items:center!important;justify-content:safe center!important;text-align:center;overflow:auto;gap:16px}
#bg>*{margin:0 auto!important;flex:none}
#bgLogo,#bgFab i{display:block}
#bgLogo{width:clamp(140px,28vmin,240px)!important;height:clamp(140px,28vmin,240px)!important}
#bgLogo i,#bgFab i{background:var(--acc);-webkit-mask:url(logo-dixz.png) center/contain no-repeat;mask:url(logo-dixz.png) center/contain no-repeat}
#bgLogo i{position:absolute;inset:0;transition:clip-path .4s}
#bgLogo i:first-child{opacity:.18}
.bgRow{width:100%;max-width:420px;margin:0 auto 12px}
#bg button.b{flex:1 1 130px;min-height:46px;margin:0;color:var(--text);background:var(--f07);border:1px solid var(--line)}
#bg button.b.on,#bg #bgPause,#bg #bgRetry{background:var(--acc);color:var(--acc-ink)}
#bg button[hidden]{display:none}
#bgPanel{max-height:none!important}
#bgFab{touch-action:none;user-select:none;cursor:grab;border-color:var(--acc)!important}
#bgFab i{width:100%;height:100%}
#bgX{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:997;width:68px;height:68px;border-radius:50%;display:grid;place-items:center;font-size:30px;background:var(--sheet);color:var(--err);border:2px solid var(--err)}
#bgX.on{background:var(--err);color:#fff;transform:translateX(-50%) scale(1.2)}
#bgX[hidden]{display:none}
</style>
<div id="bg" hidden role="dialog">
<button id="bgLogo" aria-label="Lihat daftar proses"><i></i><i id="bgFill"></i></button>
<b>${NAME}</b><div id="bgTxt"></div>
<div class="bgRow"><button class="b" id="bgPause" hidden>Jeda</button><button class="b" id="bgCancel" hidden>Batal</button><button class="b" id="bgRetry" hidden>Ulangi gagal / lanjutkan sisa</button><button class="b" id="bgHide">Sembunyikan</button></div>
<div id="bgPanel" hidden></div></div>
<button id="bgFab" hidden aria-label="Buka proses"><i></i></button><div id="bgX" hidden>✕</div>`);
const q = id => document.getElementById(id);
const wave = 'M-100 0Q-75-7-50 0T0 0T50 0T100 0T150 0T200 0V130H-100Z';
const liquid = k => `<svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
<mask id="lm${k}"><image href="logo-dixz.png" width="100" height="100"/></mask>
<linearGradient id="lg${k}" x1="0" y1="-7" x2=".25" y2="75" gradientUnits="objectBoundingBox">
<stop offset="0" style="stop-color:color-mix(in srgb,var(--acc) 45%,#ffc2a8)"/></linearGradient>
<linearGradient id="ls${k}" x1="0" y1="-7" x2="20" y2="75" gradientUnits="userSpaceOnUse">
<stop offset="0" style="stop-color:color-mix(in srgb,var(--acc) 45%,#ffb89a)"/><stop offset=".16" stop-color="#fff"/><stop offset=".3" style="stop-color:color-mix(in srgb,var(--acc) 40%,#cfe6ff)"/><stop offset=".55" style="stop-color:var(--acc)"/><stop offset="1" style="stop-color:color-mix(in srgb,var(--acc) 55%,#fff)"/></linearGradient>
<g mask="url(#lm${k})"><rect width="100" height="100" fill="#8a8a8a"/><g class="lv" style="transform:translateY(62px)">
<path d="${wave}" fill="url(#ls${k})"><animateTransform attributeName="transform" type="translate" from="0 0" to="100 0" dur="2.2s" repeatCount="indefinite"/></path></g></g></svg>`;
q('bgLogo').innerHTML = liquid('a');
q('bgFab').innerHTML = liquid('b');
const pct = () => batch.length ? batch.reduce((a, i) => a + (i.status === 'done' ? 1 : i.status === 'run' ? Math.min(i.prog || 0, .99) : 0), 0) / batch.length : 0;

const logo = new Image(); logo.src = 'logo-dixz.png';
function art(p) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'), img = logo, css = getComputedStyle(document.documentElement);
  g.fillStyle = css.getPropertyValue('--bg') || '#101115'; g.fillRect(0, 0, 512, 512);
  const t = document.createElement('canvas'); t.width = t.height = 320;
  const x = t.getContext('2d');
  if (img.complete && img.naturalWidth) {
    x.drawImage(img, 0, 0, 320, 320); x.globalCompositeOperation = 'source-in'; x.fillStyle = css.getPropertyValue('--acc') || '#ffd25a'; x.fillRect(0, 0, 320, 320);
    g.globalAlpha = .18; g.drawImage(t, 96, 96);
    g.globalAlpha = 1; g.beginPath(); g.rect(0, 416 - 320 * p, 512, 320 * p); g.clip(); g.drawImage(t, 96, 96);
  }
  return c.toDataURL('image/png');
}
async function notify(title, body, p, active) {
  if (!('serviceWorker' in navigator) || window.Notification?.permission !== 'granted') return;
  const r = await navigator.serviceWorker.ready, pic = art(p);
  r.showNotification(title, { body, tag: 'mc', icon: pic, image: pic, silent: true, requireInteraction: active,
    actions: active ? [{ action: 'toggle', title: paused ? 'Lanjutkan' : 'Jeda' }, { action: 'cancel', title: 'Batal' }] : [] });
}
function panel() {
  const list = A.items.filter(i => tab === 'run' ? i.status === 'run' || i.status === 'wait' : (i.status === 'done' || i.status === 'err') && !hidden.has(i.id));
  q('bgPanel').innerHTML = `<div class="bgRow"><button class="b ${tab === 'run' ? 'on' : ''}" data-t="run">Proses</button><button class="b ${tab === 'done' ? 'on' : ''}" data-t="done">Selesai</button></div>` +
    list.map(i => `<div class="bgIt" data-id="${i.id}">${esc(i.file.name)}<br><small>${i.status === 'run' ? Math.round(i.prog * 100) + '%' : i.status === 'done' ? 'Selesai (geser untuk menyingkirkan)' : i.status === 'err' ? 'Gagal' : 'Menunggu'}</small></div>`).join('') +
    (tab === 'done' ? `<div class="bgRow"><button class="b" data-z="1">Unduh 1 ZIP</button><button class="b" data-z="each">Unduh terpisah</button></div>` : '');
}
function update() {
  const p = pct(), n = batch.filter(i => i.status === 'done').length, t = `${paused ? 'Terjeda' : A.running ? 'Memproses' : n === batch.length ? 'Semua selesai' : batch.some(i => i.status === 'err') ? 'Ada yang gagal' : 'Berhenti'} ${Math.round(p * 100)}%`, sub = `${n} / ${batch.length} selesai`;
  document.querySelectorAll('.lv').forEach(g => g.style.transform = `translateY(${p >= 1 ? -10 : 96 - p * 92}px)`);
  q('bgLogo').classList.toggle('busy', A.running && !paused);
  q('bgTxt').textContent = t + ', ' + sub;
  q('bgPause').textContent = paused ? 'Lanjutkan' : 'Jeda';
  q('bgPause').hidden = q('bgCancel').hidden = !A.running;
  q('bgRetry').hidden = A.running || !rest().length;
  const key = Math.round(p * 10) + t.split(' ')[0] + n + A.running;
  if (key === lastKey) return; lastKey = key;
  if (!q('bgPanel').hidden) panel();
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t, artist: NAME, album: sub, artwork: [{ src: art(p), sizes: '512x512', type: 'image/png' }] });
    navigator.mediaSession.playbackState = paused ? 'paused' : 'playing';
  }
  notify(t, sub, p, A.running);
}
function setPause(v) { if (!A.running) return; paused = v; update(); }
function cancel() { if (!A.running) return; A.ctrl.cancelled = true; paused = false; update(); }

/* salin file ke penyimpanan internal (OPFS) agar akses tidak putus di tengah proses */
const store = navigator.storage?.getDirectory?.().then(r => r.getDirectoryHandle('mc-tmp', { create: true }));
store?.then(async d => { for await (const n of d.keys()) if (Date.now() - parseInt(n) > 864e5) d.removeEntry(n).catch(() => {}); }).catch(() => {});
const safe = it => it.copy ||= (async () => {
  if (!store) return;
  const f = it.file, h = await (await store).getFileHandle(Date.now() + '-' + it.id + '-' + Math.random().toString(36).slice(2), { create: true });
  await f.stream().pipeTo(await h.createWritable());
  it.file = new File([await h.getFile()], f.name, { type: f.type, lastModified: f.lastModified });
})().catch(e => { it.copy = null; console.warn('Salinan file gagal', e); });
new MutationObserver(() => A.items.forEach(safe)).observe(document.getElementById('list'), { childList: true });

/* jumlah proses bersamaan */
const S = window.__ap.S;
document.getElementById('list').insertAdjacentHTML('beforebegin', '<label style="display:block;margin:10px 0">Proses bersamaan <select id="bgConc" style="font:inherit;padding:6px 12px;border-radius:8px"><option>1</option><option>3</option><option>5</option></select></label>');
const sel = document.getElementById('bgConc');
sel.parentElement.insertAdjacentHTML('afterend', '<button type="button" class="chip small" id="bgOpen">Lihat proses latar belakang</button>');
document.getElementById('bgOpen').onclick = () => { document.getElementById('bg').hidden = false; document.getElementById('bgFab').hidden = false; if (!batch.length) document.getElementById('bgTxt').textContent = 'Belum ada proses'; };
sel.value = S.conc = [1, 3, 5].includes(+localStorage.getItem('mc.conc')) ? +localStorage.getItem('mc.conc') : 3;
sel.onchange = () => { S.conc = +sel.value; localStorage.setItem('mc.conc', sel.value); };
const rest = () => A.items.filter(i => i.status === 'err' || i.status === 'wait');

let run0;
const wrapTick = f => async c => { while (paused && !c?.cancelled) await sleep(200); return f(c); };
const wrapItem = f => async it => {
  while (paused && !A.ctrl.cancelled) await sleep(200);
  if (A.ctrl.cancelled) return;
  await safe(it);
  await f(it);
  if (it.status === 'err') play('gagal');
  else if (it.status === 'done' && batch.some(i => i.status !== 'done' && i.status !== 'err')) play('satu');
};
async function guarded(list) {
  batch = list.filter(i => i.status !== 'run'); if (!batch.length) return;
  paused = false; lastKey = ''; hidden.clear(); q('bg').hidden = false; q('bgFab').hidden = false;
  const done = run0(list);
  timer = setInterval(update, 400); update();
  try { await done; } finally {
    clearInterval(timer); keep.pause(); lastKey = ''; update();
    if (!A.ctrl.cancelled && batch.every(i => i.status === 'done')) play('semua');
  }
}
const start = list => {
  if (A.running) return Promise.resolve();
  unlock(); keep.play().catch(() => {});
  if (window.Notification?.permission === 'default') Notification.requestPermission();
  if (!navigator.locks) return guarded(list);
  return navigator.locks.request('mc-run', { ifAvailable: true }, l => l ? guarded(list) : (keep.pause(), toast('Proses sedang berjalan di tab lain')));
};
A.wrap(wrapTick, wrapItem, f => { run0 = f; return start; });
if ('mediaSession' in navigator) {
  const m = navigator.mediaSession, set = (a, f) => { try { m.setActionHandler(a, f); } catch (e) {} };
  set('play', () => { keep.play(); setPause(false); });
  set('pause', () => setPause(true));
  set('stop', cancel);
}
navigator.serviceWorker?.addEventListener('message', e => { if (e.data === 'toggle') setPause(!paused); if (e.data === 'cancel') cancel(); });
addEventListener('beforeunload', e => { if (A.running) e.preventDefault(); });
q('bgPause').onclick = () => setPause(!paused);
q('bgCancel').onclick = cancel;
q('bgRetry').onclick = () => A.items.length && start(rest());
q('bgHide').onclick = () => q('bg').hidden = true;
const fab = q('bgFab'), bx = q('bgX');
let drag = null;
const place = (x, y) => Object.assign(fab.style, { left: Math.max(8, Math.min(innerWidth - 66, x)) + 'px', top: Math.max(8, Math.min(innerHeight - 66, y)) + 'px', right: 'auto', bottom: 'auto' });
const overX = e => Math.hypot(e.clientX - innerWidth / 2, e.clientY - (innerHeight - 58)) < 64;
fab.onpointerdown = e => { const r = fab.getBoundingClientRect(); drag = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false }; fab.setPointerCapture(e.pointerId); };
fab.onpointermove = e => {
  if (!drag || (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8)) return;
  drag.moved = true; fab.style.transition = 'none'; bx.hidden = false; bx.classList.toggle('on', overX(e)); place(e.clientX - drag.dx, e.clientY - drag.dy);
};
fab.onpointerup = e => {
  if (!drag) return;
  bx.hidden = true;
  if (!drag.moved) q('bg').hidden = false;
  else if (overX(e)) fab.hidden = true;
  else { fab.style.transition = 'left .25s'; place(e.clientX < innerWidth / 2 ? 8 : innerWidth, parseFloat(fab.style.top)); }
  drag = null;
};
fab.onpointercancel = () => { drag = null; bx.hidden = true; };
fab.onkeydown = e => { if (e.key === 'Enter') q('bg').hidden = false; };
addEventListener('resize', () => { if (fab.style.left) place(parseFloat(fab.style.left), parseFloat(fab.style.top)); });
q('bgLogo').onclick = () => { q('bgPanel').hidden = !q('bgPanel').hidden; panel(); };
q('bgPanel').onclick = e => {
  const d = e.target.dataset;
  if (d.t) { tab = d.t; panel(); }
  if (d.z) d.z === 'each' ? downloadEach() : downloadZip(false);
};
let sx = 0;
q('bgPanel').addEventListener('touchstart', e => sx = e.touches[0].clientX, { passive: true });
q('bgPanel').addEventListener('touchend', e => {
  const el = e.target.closest('.bgIt');
  if (el && tab === 'done' && Math.abs(e.changedTouches[0].clientX - sx) > 70) { hidden.add(+el.dataset.id); panel(); }
});
})();
