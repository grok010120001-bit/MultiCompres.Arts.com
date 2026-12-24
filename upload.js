/* Upload Link: unggah file ke server penyimpan milikmu (server.mjs), dapat link berbentuk voucher
   (5 tampilan: Liquid Glass, Overthink, Glassmorphism, Simpel, Minimalis):
   link biasa, link password, link subscribe/ikuti/like, atau link ketuk & hitung.
   Unggah per potongan 4 MB secara paralel dengan percobaan ulang. */
(() => {
'use strict';
window.makeUploadTool = function (D) {
const { L, toast } = D;
const $ = (s, r) => (r || document).querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const root = () => document.getElementById('cardUpload');
const fmtB = n => { if (!(n >= 0)) return '?'; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return (i ? n.toFixed(n >= 100 ? 0 : 1) : n) + ' ' + u[i]; };
const extOf = n => ((n.match(/\.([^.]+)$/) || [])[1] || '').toLowerCase();

const CATS = [
  { id: 'doc', n: ['Dokumen', 'Documents'], ext: 'pdf doc docx xls xlsx ppt pptx txt rtf odt ods odp csv epub md' },
  { id: 'img', n: ['Gambar & Desain', 'Images & Design'], ext: 'png jpg jpeg gif webp svg bmp psd ai eps fig sketch xd cdr ico tif tiff heic' },
  { id: 'aud', n: ['Audio', 'Audio'], ext: 'mp3 m4a wav flac ogg opus aac wma mid midi' },
  { id: 'vid', n: ['Video', 'Video'], ext: 'mp4 mkv mov avi webm flv 3gp m4v wmv' },
  { id: 'arc', n: ['Arsip / Kompresi', 'Archives'], ext: 'zip rar 7z tar gz tgz bz2 xz iso' },
  { id: 'app', n: ['Aplikasi & Sistem', 'Apps & System'], ext: 'apk xapk exe msi dmg pkg deb rpm appimage ipa jar bin' }
];
const catOf = name => { const e = extOf(name); return (CATS.find(c => c.ext.split(' ').includes(e)) || {}).id || ''; };
const MODES = [
  ['plain', 'Link biasa', 'Plain link'], ['password', 'Pakai password', 'Password'],
  ['social', 'Subscribe / Ikuti / Like', 'Subscribe / Follow / Like'], ['taps', 'Ketuk & hitung', 'Tap & count']
];
const PLATS = [
  ['youtube', 'YouTube Channel (Subscribe)', 'YouTube Channel (Subscribe)'], ['ytlike', 'YouTube Video (Like)', 'YouTube Video (Like)'],
  ['tiktok', 'TikTok (Ikuti)', 'TikTok (Follow)'], ['instagram', 'Instagram (Ikuti)', 'Instagram (Follow)'],
  ['facebook', 'Facebook (Ikuti)', 'Facebook (Follow)'], ['x', 'X / Twitter (Ikuti)', 'X / Twitter (Follow)'],
  ['telegram', 'Telegram (Gabung)', 'Telegram (Join)'], ['whatsapp', 'Saluran WhatsApp (Gabung)', 'WhatsApp Channel (Join)'],
  ['web', 'Website lain', 'Other website']
];
const THEMES = [
  ['liquid', 'Liquid Glass', 'Liquid Glass', 'linear-gradient(135deg,#ff5fa8,#2f7bff)'],
  ['overthink', 'Overthink', 'Overthink', 'linear-gradient(135deg,#f4d98a,#9c7a2c)'],
  ['glass', 'Glassmorphism', 'Glassmorphism', 'linear-gradient(135deg,#667eea,#764ba2)'],
  ['simple', 'Simpel', 'Simple', 'linear-gradient(135deg,#2563eb,#93b4ff)'],
  ['minimal', 'Minimalis', 'Minimal', 'linear-gradient(135deg,#111,#888)']
];
const THEME_NOTE = {
  liquid: ['Kaca cair bening dengan kilau dan latar warna bergerak.', 'Clear liquid glass with specular shine and a moving colour backdrop.'],
  overthink: ['Voucher penuh detail: bingkai emas ganda, stempel VALID, nomor seri, dan barcode.', 'Highly detailed voucher: double gold frame, VALID stamp, serial number and barcode.'],
  glass: ['Kaca buram klasik di atas gradien ungu-biru.', 'Classic frosted glass over a purple-blue gradient.'],
  simple: ['Kartu bersih dengan satu warna aksen biru. Mengikuti mode terang/gelap.', 'Clean card with a single blue accent. Follows light/dark mode.'],
  minimal: ['Hitam-putih, garis tipis, tanpa ikon dan bayangan. Mengikuti mode terang/gelap.', 'Black and white, thin lines, no icon or shadow. Follows light/dark mode.']
};
const EXPIRY = [[0, 'Selamanya', 'Never'], [1, '1 hari', '1 day'], [7, '7 hari', '7 days'], [30, '30 hari', '30 days']];

let cfg = { server: '', key: '' }; try { Object.assign(cfg, JSON.parse(localStorage.getItem('ap_up_cfg') || '{}')); } catch (_) { /* abaikan */ }
let hist = []; try { hist = JSON.parse(localStorage.getItem('ap_up_hist') || '[]'); } catch (_) { /* abaikan */ }
const save = () => { try { localStorage.setItem('ap_up_cfg', JSON.stringify(cfg)); localStorage.setItem('ap_up_hist', JSON.stringify(hist.slice(0, 100))); } catch (_) { /* abaikan */ } };
const st = { cat: 'doc', mode: 'plain', theme: 'liquid', files: [], password: '', tasks: [{ p: 'youtube', url: '' }], wait: 5, taps: 3, secs: 5, days: 0, jobs: [], running: false, uid: 0, info: null };
const base = () => (cfg.server || '').trim().replace(/\/+$/, '');
const hasServer = () => /^https?:\/\//i.test(base());
const hdr = () => ({ 'x-key': (cfg.key || '').trim() });

/* ---------- unggah ---------- */
function putChunk(url, owner, blob, onProg, sig) {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest(); x.open('PUT', url); x.setRequestHeader('x-owner', owner);
    x.upload.onprogress = e => onProg(e.loaded);
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch (_) { /* abaikan */ } x.status === 200 && j.ok ? ok() : no(new Error(j.error || 'HTTP ' + x.status)); };
    x.onerror = () => no(new TypeError('network')); x.onabort = () => no(new Error('abort'));
    sig.addEventListener('abort', () => x.abort(), { once: true }); x.send(blob);
  });
}
async function uploadJob(job, sig) {
  const f = job.file, opt = job.opt;
  const init = await fetch(base() + '/api/init', { method: 'POST', headers: { ...hdr(), 'content-type': 'application/json' }, signal: sig, body: JSON.stringify({ name: f.name, size: f.size, cat: opt.cat, mode: opt.mode, theme: opt.theme, password: opt.password, tasks: opt.tasks, wait: opt.wait, taps: opt.taps, secs: opt.secs, expireDays: opt.days }) }).then(r => r.json(), () => { throw new Error(L('Tidak bisa terhubung ke server upload.', 'Cannot reach the upload server.')); });
  if (!init.ok) throw new Error(init.error || 'init');
  const { id, owner, chunk } = init, n = Math.max(1, Math.ceil(f.size / chunk)), sent = new Array(n).fill(0); let next = 0;
  job.id = id; job.owner = owner;
  const t0 = Date.now(); let lastT = t0, lastB = 0;
  const timer = setInterval(() => { const b = sent.reduce((a, c) => a + c, 0), t = Date.now(), sp = (b - lastB) / Math.max(0.001, (t - lastT) / 1000); lastT = t; lastB = b; job.speed = job.speed ? job.speed * 0.6 + sp * 0.4 : sp; job.pct = Math.min(99, b / f.size * 100); job.done = b; paintJob(job); }, 400);
  const ac = new AbortController(), onAb = () => ac.abort(); sig.addEventListener('abort', onAb);
  try {
    const worker = async () => {
      for (;;) {
        const i = next++; if (i >= n) return;
        for (let tries = 0; ;) {
          try { await putChunk(base() + '/api/chunk/' + id + '?i=' + i, owner, f.slice(i * chunk, Math.min(f.size, (i + 1) * chunk)), l => { sent[i] = l; }, ac.signal); sent[i] = Math.min(f.size - i * chunk, chunk); break; }
          catch (e) { sent[i] = 0; if (ac.signal.aborted) throw e; if (++tries > 3) throw e; await sleep(600 * tries); }
        }
      }
    };
    try { await Promise.all(Array.from({ length: Math.min(4, n) }, worker)); } catch (e) { ac.abort(); throw e; }
    const fin = await fetch(base() + '/api/finish/' + id, { method: 'POST', headers: { 'x-owner': owner }, signal: sig }).then(r => r.json());
    if (!fin.ok) throw new Error(fin.error || 'finish');
    return fin.url;
  } finally { clearInterval(timer); sig.removeEventListener('abort', onAb); }
}
async function runAll() {
  if (st.running) return;
  if (!hasServer() || !cfg.key.trim()) { toast(L('Isi alamat server dan kunci upload dulu.', 'Enter the server address and upload key first.')); return; }
  if (!st.files.length) { toast(L('Pilih file dulu.', 'Pick a file first.')); return; }
  const o = readOpts(); if (o.err) { toast(o.err); return; }
  st.running = true; st.ctl = new AbortController();
  const jobs = st.files.map(file => ({ uid: ++st.uid, file, name: file.name, size: file.size, status: 'wait', pct: 0, speed: 0, done: 0, err: '', url: '', opt: { ...o.v, cat: st.cat } }));
  st.jobs = jobs.concat(st.jobs).slice(0, 30); st.files = []; paintAll();
  for (const j of jobs) {
    if (st.ctl.signal.aborted) { j.status = 'err'; j.err = L('Dibatalkan', 'Cancelled'); continue; }
    if (catOf(j.name) !== st.cat) { j.status = 'err'; j.err = L('Ekstensi .' + extOf(j.name) + ' tidak termasuk kategori ini.', 'Extension .' + extOf(j.name) + ' does not belong to this category.'); paintJob(j); continue; }
    j.status = 'run'; paintJob(j);
    try {
      j.url = await uploadJob(j, st.ctl.signal); j.status = 'done'; j.pct = 100;
      hist.unshift({ id: j.id, url: j.url, name: j.name, size: j.size, mode: j.opt.mode, theme: j.opt.theme, owner: j.owner, server: base(), created: Date.now() }); save();
    } catch (e) { j.status = 'err'; j.err = st.ctl.signal.aborted ? L('Dibatalkan', 'Cancelled') : (e && e.message) || String(e); }
    paintJob(j);
  }
  st.running = false; st.ctl = null; paintAll();
}
function readOpts() {
  const v = { mode: st.mode, theme: st.theme, days: st.days };
  if (st.mode === 'password') { if ((st.password || '').length < 4) return { err: L('Password minimal 4 karakter.', 'Password must be at least 4 characters.') }; v.password = st.password; }
  if (st.mode === 'social') {
    const tasks = st.tasks.filter(t => t.url.trim()); if (!tasks.length) return { err: L('Isi minimal satu tautan tugas.', 'Add at least one task link.') };
    for (const t of tasks) { if (!/^https:\/\//i.test(t.url.trim())) return { err: L('Tautan tugas harus diawali https://', 'Task links must start with https://') }; }
    v.tasks = tasks.map(t => ({ p: t.p, url: t.url.trim() })); v.wait = st.wait;
  }
  if (st.mode === 'taps') { v.taps = st.taps; v.secs = st.secs; }
  return { v };
}

/* ---------- tampilan ---------- */
const copyText = t => (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t).then(() => true, () => false) : Promise.resolve(false));
function jobHtml(j) {
  const bar = j.status === 'run' || j.status === 'done' ? `<div class="bar lkbar"><i style="width:${j.pct}%"></i></div>` : '';
  const sub = j.status === 'run' ? Math.floor(j.pct) + '% · ' + fmtB(j.done) + ' / ' + fmtB(j.size) + ' · ' + fmtB(j.speed) + '/s' : j.status === 'wait' ? L('Menunggu…', 'Waiting…') : j.status === 'err' ? '✖ ' + esc(j.err) : '';
  const act = j.status === 'done' ? `<input type="text" readonly value="${esc(j.url)}" onclick="this.select()"><div class="lkact"><button class="btn small" data-up="copy" data-u="${esc(j.url)}">${L('Salin link', 'Copy link')}</button><a class="chip small" href="${esc(j.url)}" target="_blank" rel="noopener">${L('Buka', 'Open')}</a><button class="chip small" data-up="share" data-u="${esc(j.url)}">${L('Bagikan', 'Share')}</button></div>` : '';
  return `<div class="lkrow" data-uid="${j.uid}"><div class="lkh"><span class="lkb">${esc((MODES.find(m => m[0] === j.opt.mode) || [])[L(1, 2) ] || '')}</span><b>${esc(j.name)}</b></div><div class="lku">${fmtB(j.size)}</div>${bar}<div class="note lks">${sub}</div>${act}</div>`;
}
function paintJob(j) {
  const r = root(); if (!r) return; const el = $('.lkrow[data-uid="' + j.uid + '"]', r); if (!el) return;
  if (j.status === 'run') { const b = $('.lkbar i', el); if (b) { b.style.width = j.pct + '%'; $('.lks', el).textContent = Math.floor(j.pct) + '% · ' + fmtB(j.done) + ' / ' + fmtB(j.size) + ' · ' + fmtB(j.speed) + '/s'; return; } }
  el.outerHTML = jobHtml(j);
}
function histHtml(h) {
  return `<div class="lkrow"><div class="lkh"><span class="lkb">${esc((MODES.find(m => m[0] === h.mode) || [])[L(1, 2)] || '')}</span><b>${esc(h.name)}</b></div><div class="lku">${fmtB(h.size)} · ${new Date(h.created).toLocaleDateString()}</div><input type="text" readonly value="${esc(h.url)}" onclick="this.select()"><div class="lkact"><button class="btn small" data-up="copy" data-u="${esc(h.url)}">${L('Salin link', 'Copy link')}</button><a class="chip small" href="${esc(h.url)}" target="_blank" rel="noopener">${L('Buka', 'Open')}</a><button class="chip small" data-up="del" data-id="${h.id}">${L('Hapus', 'Delete')}</button></div></div>`;
}
function optsHtml() {
  if (st.mode === 'password') return `<div class="field"><label>${L('Password untuk membuka file', 'Password to open the file')}</label><input type="text" id="upPw" autocomplete="off" value="${esc(st.password)}" placeholder="${L('minimal 4 karakter', 'at least 4 characters')}"></div>`;
  if (st.mode === 'taps') return `<div class="field"><label>${L('Jumlah ketukan', 'Number of taps')}: <b id="upTapsV">${st.taps}</b></label><input type="range" id="upTaps" min="1" max="20" value="${st.taps}"></div><div class="field"><label>${L('Waktu hitung mundur setelah ketukan (detik)', 'Countdown after the taps (seconds)')}: <b id="upSecsV">${st.secs}</b></label><input type="range" id="upSecs" min="0" max="60" value="${st.secs}"></div><div class="note">${L('Penerima mengetuk tombol sebanyak itu, lalu menunggu hitung mundur sebelum tombol Unduh/Buka muncul. Waktu tunggu dicek oleh server.', 'The recipient taps the button that many times, then waits out the countdown before Download/Open appears. The wait is enforced by the server.')}</div>`;
  if (st.mode === 'social') {
    const rows = st.tasks.map((t, i) => `<div class="field" style="display:flex;gap:8px;align-items:center"><select data-upt="p" data-i="${i}" style="flex:0 0 46%">${PLATS.map(p => `<option value="${p[0]}"${p[0] === t.p ? ' selected' : ''}>${esc(L(p[1], p[2]))}</option>`).join('')}</select><input type="text" data-upt="url" data-i="${i}" inputmode="url" autocomplete="off" placeholder="https://…" value="${esc(t.url)}">${st.tasks.length > 1 ? `<button class="chip small" data-up="rmt" data-i="${i}">✕</button>` : ''}</div>`).join('');
    return `${rows}${st.tasks.length < 5 ? `<button class="chip small" style="margin-top:10px" data-up="addt">+ ${L('Tambah tugas', 'Add task')}</button>` : ''}<div class="field"><label>${L('Jeda per tugas setelah dibuka (detik)', 'Wait per task after opening (seconds)')}: <b id="upWaitV">${st.wait}</b></label><input type="range" id="upWait" min="0" max="30" value="${st.wait}"></div><div class="note">${L('Penerima menekan tiap tombol (membuka channel/akun/video di tab baru), menunggu jedanya, lalu file terbuka. Ini mekanisme klik-dan-tunggu: YouTube, TikTok, dan Instagram tidak menyediakan cara memastikan seseorang benar-benar subscribe/like, jadi tidak ada verifikasi akun.', 'The recipient presses each button (opening the channel/account/video in a new tab), waits out the delay, then the file opens. This is a click-and-wait mechanism: YouTube, TikTok and Instagram offer no way to confirm someone truly subscribed/liked, so accounts are not verified.')}</div>`;
  }
  return '';
}
function tpl() {
  const cat = CATS.find(c => c.id === st.cat);
  return `
  <h3>${L('Upload file jadi link', 'Upload a file to a link')}</h3>
  <div class="note" style="margin-top:0">${L('File disimpan di server upload milikmu (<b>server.mjs</b>, lihat README-server.txt). Penerima membuka halaman link lalu bisa <b>Unduh</b> atau <b>Buka</b>.', 'Files are stored on your own upload server (<b>server.mjs</b>, see README-server.txt). Recipients open the link page and can <b>Download</b> or <b>Open</b>.')}</div>
  <div class="field"><input type="text" id="upSrv" inputmode="url" autocomplete="off" spellcheck="false" placeholder="${L('Tempel kode pengaturan dari server (https://…#kunci)', 'Paste the setup code from your server (https://…#key)')}" value="${esc(cfg.server)}"></div>
  <div class="field"><input type="text" id="upKey" autocomplete="off" spellcheck="false" placeholder="${L('Kunci upload (UPLOAD_KEY di server)', 'Upload key (UPLOAD_KEY on the server)')}" value="${esc(cfg.key)}"></div>
  <div class="chips" style="margin-top:8px"><button class="chip small" data-up="test">${L('Tes server', 'Test server')}</button></div><div class="note" id="upTest"></div>
  <div class="sep"></div>
  <label class="flab">${L('Jenis file', 'File type')}</label>
  <div class="chips">${CATS.map(c => `<button class="chip small${c.id === st.cat ? ' on' : ''}" data-upc="${c.id}">${esc(L(c.n[0], c.n[1]))}</button>`).join('')}</div>
  <div class="note">${L('Format yang diterima: ', 'Accepted formats: ')}${cat.ext.split(' ').map(e => '.' + e).join(' ')}</div>
  <div class="btns lkbtns"><label class="btn ghost small" style="cursor:pointer">${L('Pilih file', 'Choose files')}<input type="file" id="upFile" multiple hidden accept="${cat.ext.split(' ').map(e => '.' + e).join(',')}"></label></div>
  <div class="note" id="upSel">${st.files.length ? st.files.map(f => esc(f.name) + ' (' + fmtB(f.size) + ')').join(', ') : L('Belum ada file dipilih.', 'No file chosen yet.')}</div>
  <label class="flab" style="margin-top:12px">${L('Jenis link', 'Link type')}</label>
  <div class="chips">${MODES.map(m => `<button class="chip small${m[0] === st.mode ? ' on' : ''}" data-upm="${m[0]}">${esc(L(m[1], m[2]))}</button>`).join('')}</div>
  <div id="upOpts">${optsHtml()}</div>
  <label class="flab" style="margin-top:12px">${L('Tampilan voucher', 'Voucher style')}</label>
  <div class="chips">${THEMES.map(t => `<button class="chip small${t[0] === st.theme ? ' on' : ''}" data-upth="${t[0]}"><i style="display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:-1px;background:${t[3]}"></i>${esc(L(t[1], t[2]))}</button>`).join('')}</div>
  <div class="note" id="upThNote">${esc(L(THEME_NOTE[st.theme][0], THEME_NOTE[st.theme][1]))}</div>
  <label class="flab" style="margin-top:12px">${L('Masa berlaku link', 'Link validity')}</label>
  <div class="chips">${EXPIRY.map(x => `<button class="chip small${x[0] === st.days ? ' on' : ''}" data-upd="${x[0]}">${esc(L(x[1], x[2]))}</button>`).join('')}</div>
  <div class="tools wrap2" style="margin-top:14px"><button class="btn" id="upGo" data-up="go">${L('Upload & buat link', 'Upload & create link')}</button><button class="btn small danger" id="upStop" data-up="stop" hidden>${L('Batalkan', 'Cancel')}</button></div>
  <div id="upJobs"></div>
  <div class="sep"></div><div class="lab">${L('Link yang pernah dibuat', 'Links you created')}</div><div id="upHist"></div>
  <div class="note">${L('Unggahan dipecah per 4 MB dan dikirim 4 potongan sekaligus, jadi cepat dan potongan yang gagal diulang otomatis. Untuk kategori Aplikasi & Sistem, pastikan file aman sebelum dibagikan.', 'Uploads are split into 4 MB pieces sent 4 at a time, so they are fast and failed pieces retry automatically. For Apps & System, make sure the file is safe before sharing.')}</div>`;
}
function paintAll() {
  const r = root(); if (!r) return;
  $('#upJobs', r).innerHTML = st.jobs.map(jobHtml).join('');
  $('#upHist', r).innerHTML = hist.length ? hist.map(histHtml).join('') : `<div class="note">${L('Belum ada.', 'None yet.')}</div>`;
  $('#upGo', r).disabled = st.running; $('#upStop', r).hidden = !st.running;
}
function rerender() { const r = root(); if (!r) return; r.innerHTML = tpl(); paintAll(); }

let mounted = false;
function mount() {
  const r = root(); if (!r) return;
  if (!mounted) {
    mounted = true;
    r.addEventListener('input', e => {
      const t = e.target, id = t.id;
      if (id === 'upPw') st.password = t.value;
      else if (id === 'upTaps') { st.taps = +t.value; $('#upTapsV', r).textContent = t.value; }
      else if (id === 'upSecs') { st.secs = +t.value; $('#upSecsV', r).textContent = t.value; }
      else if (id === 'upWait') { st.wait = +t.value; $('#upWaitV', r).textContent = t.value; }
      else if (id === 'upSrv') {
        const v = t.value.trim(), h = v.indexOf('#');
        if (h > 0) { cfg.server = v.slice(0, h).replace(/\/+$/, ''); cfg.key = v.slice(h + 1).trim(); t.value = cfg.server; const k = $('#upKey', r); if (k) k.value = cfg.key; toast(L('Kode pengaturan terbaca. Tekan “Tes server”.', 'Setup code read. Press “Test server”.')); }
        else cfg.server = v;
        save();
      }
      else if (id === 'upKey') { cfg.key = t.value.trim(); save(); }
      else if (t.dataset.upt) { const i = +t.dataset.i; st.tasks[i][t.dataset.upt] = t.value; }
    });
    r.addEventListener('change', e => {
      if (e.target.id === 'upFile') {
        st.files = [...e.target.files]; const c = st.files.length ? catOf(st.files[0].name) : ''; if (c && c !== st.cat) { st.cat = c; const keep = st.files; rerender(); st.files = keep; $('#upSel', r).textContent = keep.map(f => f.name + ' (' + fmtB(f.size) + ')').join(', '); return; }
        $('#upSel', r).textContent = st.files.length ? st.files.map(f => f.name + ' (' + fmtB(f.size) + ')').join(', ') : L('Belum ada file dipilih.', 'No file chosen yet.');
      }
    });
    r.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.upc) { st.cat = d.upc; const keep = st.files; rerender(); st.files = keep; $('#upSel', r).textContent = keep.length ? keep.map(f => f.name + ' (' + fmtB(f.size) + ')').join(', ') : L('Belum ada file dipilih.', 'No file chosen yet.'); }
      else if (d.upm) { st.mode = d.upm; const keep = st.files; rerender(); st.files = keep; $('#upSel', r).textContent = keep.length ? keep.map(f => f.name + ' (' + fmtB(f.size) + ')').join(', ') : L('Belum ada file dipilih.', 'No file chosen yet.'); }
      else if (d.upth) { st.theme = d.upth; r.querySelectorAll('[data-upth]').forEach(x => x.classList.toggle('on', x.dataset.upth === st.theme)); $('#upThNote', r).textContent = L(THEME_NOTE[st.theme][0], THEME_NOTE[st.theme][1]); }
      else if (d.upd !== undefined) { st.days = +d.upd; r.querySelectorAll('[data-upd]').forEach(x => x.classList.toggle('on', +x.dataset.upd === st.days)); }
      else if (d.up === 'addt') { st.tasks.push({ p: 'youtube', url: '' }); $('#upOpts', r).innerHTML = optsHtml(); }
      else if (d.up === 'rmt') { st.tasks.splice(+d.i, 1); $('#upOpts', r).innerHTML = optsHtml(); }
      else if (d.up === 'go') runAll();
      else if (d.up === 'stop') { if (st.ctl) st.ctl.abort(); }
      else if (d.up === 'copy') toast((await copyText(d.u)) ? L('Link disalin', 'Link copied') : L('Gagal menyalin', 'Could not copy'));
      else if (d.up === 'share') { if (navigator.share) { try { await navigator.share({ url: d.u }); } catch (_) { /* batal */ } } else toast((await copyText(d.u)) ? L('Link disalin', 'Link copied') : L('Gagal menyalin', 'Could not copy')); }
      else if (d.up === 'del') {
        const h = hist.find(x => x.id === d.id); if (!h) return;
        if (!confirm(L('Hapus file dan link ini dari server?', 'Delete this file and link from the server?'))) return;
        try { const x = await fetch(h.server + '/api/f/' + h.id, { method: 'DELETE', headers: { 'x-owner': h.owner } }); const j = await x.json(); if (!j.ok) throw new Error(j.error); } catch (err) { toast(L('Gagal menghapus: ', 'Delete failed: ') + (err.message || '')); return; }
        hist = hist.filter(x => x !== h); save(); paintAll(); toast(L('Dihapus', 'Deleted'));
      }
      else if (d.up === 'test') {
        const o = $('#upTest', r); cfg.server = $('#upSrv', r).value.trim(); cfg.key = $('#upKey', r).value.trim(); save();
        if (!hasServer()) { o.textContent = L('Isi alamat server dulu (diawali https://).', 'Enter the server address first (starting with https://).'); return; }
        o.textContent = L('Menguji…', 'Testing…');
        try { const x = await fetch(base() + '/api/ping', { headers: hdr() }); const j = await x.json(); st.info = j; o.textContent = j.ok ? '✔ ' + L('Terhubung. Batas ukuran file: ', 'Connected. File size limit: ') + fmtB(j.max) : '✖ ' + (j.error || 'HTTP ' + x.status); }
        catch (_) { o.textContent = '✖ ' + L('Tidak bisa terhubung. Periksa alamat (harus https:// bila aplikasi dibuka lewat https) dan koneksi.', 'Cannot connect. Check the address (must be https:// if the app is opened over https) and your connection.'); }
      }
    });
  }
  rerender();
}
return { mount, refresh: () => { if (mounted) { const keep = st.files; rerender(); st.files = keep; } }, state: st, catOf };
};
})();
