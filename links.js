/* Unduh Link: tempel banyak link (Google Drive, MediaFire, MEGA, Terabox, DevUploads, UsersDrive, Rapidgator,
   Safelinku, Dropbox, GitHub, link langsung), dikenali otomatis, dirapikan, lalu diunduh.
   - Link langsung yang servernya mengizinkan: unduh multi-koneksi (Range) langsung ke disk / memori.
   - Link lain: diserahkan ke pengunduh bawaan browser, atau halaman host dibuka satu per satu.
   Aplikasi ini TIDAK melewati halaman verifikasi iklan, countdown, kuota, atau batas akun milik host. */
(() => {
'use strict';
window.makeLinkTool = function (D) {
const { L, toast, saveBlob } = D;
const $ = (s, r) => (r || document).querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const root = () => document.getElementById('cardLinks');
const fmtB = n => { if (!(n >= 0)) return '?'; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return (i ? n.toFixed(n >= 100 ? 0 : 1) : n) + ' ' + u[i]; };

/* ---------- daftar host ---------- */
const HOSTS = [
  { id: 'gdrive', name: 'Google Drive', re: /(^|\.)(drive|docs)\.google\.com$|(^|\.)drive\.usercontent\.google\.com$/ },
  { id: 'mediafire', name: 'MediaFire', re: /(^|\.)mediafire\.com$/,
    note: ['Buka halamannya lalu tekan tombol Download di sana.', 'Open the page, then press its Download button.'] },
  { id: 'mega', name: 'MEGA', re: /(^|\.)mega\.(nz|io|co\.nz)$/,
    note: ['MEGA mengunduh dan membuka kunci file lewat situs/aplikasinya sendiri; kuota harian MEGA berlaku.', 'MEGA downloads and decrypts through its own site/app; MEGA\'s daily quota applies.'] },
  { id: 'terabox', name: 'Terabox', re: /(^|\.)(terabox|teraboxapp|1024terabox|freeterabox|terafileshare|4funbox|mirrobox|nephobox|momerybox|tibibox)\.(com|app)$/,
    note: ['Terabox harus lewat situs/aplikasinya; akun gratis punya batas kecepatan dan ukuran.', 'Terabox must go through its own site/app; free accounts have speed and size limits.'] },
  { id: 'safelinku', name: 'Safelinku', re: /(^|\.)safelinku\.(com|net)$/,
    note: ['Link pendek dengan halaman verifikasi iklan. Buka, lalu selesaikan langkahnya sendiri di tab itu.', 'A short link with an ad-verification page. Open it and complete the steps yourself in that tab.'] },
  { id: 'devuploads', name: 'DevUploads', re: /(^|\.)devuploads\.com$/,
    note: ['Halaman penampung file: buka lalu ikuti tombol Download di sana.', 'File-host page: open it and follow its Download button.'] },
  { id: 'usersdrive', name: 'UsersDrive', re: /(^|\.)usersdrive\.com$/,
    note: ['Halaman penampung file: buka lalu ikuti tombol Download di sana.', 'File-host page: open it and follow its Download button.'] },
  { id: 'rapidgator', name: 'Rapidgator', re: /(^|\.)rapidgator\.(net|asia)$|(^|\.)rg\.to$/,
    note: ['Akun gratis punya batas kecepatan dan kuota. Bila punya akun premium, pakai di tab yang terbuka.', 'Free accounts have speed and quota limits. If you have a premium account, use it in the opened tab.'] },
  { id: 'dropbox', name: 'Dropbox', re: /(^|\.)dropbox\.com$|(^|\.)dropboxusercontent\.com$/ },
  { id: 'github', name: 'GitHub', re: /^github\.com$|^raw\.githubusercontent\.com$/ },
  { id: 'onedrive', name: 'OneDrive', re: /(^|\.)1drv\.ms$|(^|\.)onedrive\.live\.com$/,
    note: ['Buka halamannya lalu pilih Unduh.', 'Open the page, then choose Download.'] }
];
const DIRECT_EXT = /\.(zip|rar|7z|tar|gz|tgz|bz2|xz|iso|apk|exe|msi|dmg|pkg|deb|img|bin|mp3|m4a|aac|flac|wav|ogg|opus|wma|mp4|m4v|mkv|mov|webm|avi|flv|3gp|pdf|docx?|xlsx?|pptx?|csv|txt|json|epub|psd|ttf|otf|torrent)$/i;
const BARE = /(?:https?:\/\/|\b(?:www\.)?(?:drive\.google\.com|docs\.google\.com|mediafire\.com|mega\.nz|terabox\.com|1024terabox\.com|teraboxapp\.com|safelinku\.com|devuploads\.com|usersdrive\.com|rapidgator\.net|dropbox\.com|github\.com)\/)[^\s<>"'`]+/gi;

function gdId(u) {
  const m = u.pathname.match(/\/(?:file\/d|document\/d|spreadsheets\/d|presentation\/d|folders)\/([\w-]{10,})/);
  return m ? m[1] : u.searchParams.get('id');
}
function classify(u) {
  const h = u.hostname.toLowerCase();
  const host = HOSTS.find(x => x.re.test(h));
  const out = { host: host ? host.id : 'other', name: host ? host.name : h.replace(/^www\./, ''), kind: 'page', dl: u.href, native: false, note: host && host.note ? host.note : null };
  if (host && host.id === 'gdrive') {
    const id = gdId(u), p = u.pathname;
    if (!id) return out;
    if (/\/folders\//.test(p)) { out.note = ['Folder Drive tidak bisa diunduh langsung dari sini: buka foldernya, pilih file, lalu salin link tiap file.', 'Drive folders cannot be downloaded directly here: open the folder, pick files, and copy each file\'s link.']; return out; }
    out.kind = 'direct'; out.native = true;
    if (/^\/document\/d\//.test(p)) out.dl = 'https://docs.google.com/document/d/' + id + '/export?format=docx';
    else if (/^\/spreadsheets\/d\//.test(p)) out.dl = 'https://docs.google.com/spreadsheets/d/' + id + '/export?format=xlsx';
    else if (/^\/presentation\/d\//.test(p)) out.dl = 'https://docs.google.com/presentation/d/' + id + '/export/pptx';
    else out.dl = 'https://drive.usercontent.google.com/download?id=' + id + '&export=download&confirm=t';
    out.note = ['Link Drive diubah ke link unduh langsung. File harus dibagikan “siapa saja yang memiliki link”. Kuota unduhan Google bisa membatasi file populer.', 'Drive link converted to a direct download link. The file must be shared as “anyone with the link”. Google\'s download quota can limit popular files.'];
    return out;
  }
  if (host && host.id === 'mega') {
    let m = u.pathname.match(/^\/file\/([\w-]{8})$/), key = (u.hash || '').replace(/^#/, '');
    if (!m) { const l = (u.hash || '').match(/^#!([\w-]{8})!([\w-]+)/); if (l) { m = [0, l[1]]; key = l[2]; } }
    if (m && key.length >= 40) {
      out.kind = 'direct'; out.mega = { id: m[1], key: key.split(/[^\w-]/)[0] }; out.native = false;
      out.note = ['MEGA diunduh dan didekripsi langsung di aplikasi (multi-koneksi). Kuota transfer harian MEGA tetap berlaku.', 'MEGA is downloaded and decrypted right in the app (multi-connection). MEGA\'s daily transfer quota still applies.'];
    } else out.note = ['Folder MEGA atau link tanpa kunci belum bisa diunduh langsung. Buka di situs MEGA.', 'MEGA folders or links without a key cannot be downloaded directly yet. Open it on the MEGA site.'];
    return out;
  }
  if (host && host.id === 'dropbox') { out.kind = 'direct'; const x = new URL(u.href); x.searchParams.delete('dl'); x.searchParams.delete('raw'); x.searchParams.set('dl', '1'); out.dl = x.href; return out; }
  if (host && host.id === 'github') {
    const m = u.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
    if (m) { out.kind = 'direct'; out.dl = 'https://raw.githubusercontent.com/' + m[1] + '/' + m[2] + '/' + m[3]; }
    else if (h === 'raw.githubusercontent.com') out.kind = 'direct';
    return out;
  }
  if (!host && DIRECT_EXT.test(u.pathname)) { out.kind = 'direct'; return out; }
  return out;
}
function nameFrom(url, cd) {
  if (cd) {
    let m = /filename\*=UTF-8''([^;]+)/i.exec(cd); if (m) { try { return decodeURIComponent(m[1]); } catch (_) { /* abaikan */ } }
    m = /filename="?([^";]+)"?/i.exec(cd); if (m) return m[1];
  }
  try { const n = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || ''); if (n) return n.replace(/[\\/:*?"<>|]+/g, '_'); } catch (_) { /* abaikan */ }
  return 'download';
}
function pageName(u) {
  const seg = u.pathname.split('/').filter(Boolean).reverse().find(x => /\.[a-z0-9]{2,5}$/i.test(x) && !/\.(html?|php|aspx?)$/i.test(x));
  try { return seg ? decodeURIComponent(seg) : ''; } catch (_) { return seg || ''; }
}
function parse(text) {
  const out = [], seen = new Set();
  for (let s of (String(text).match(BARE) || [])) {
    s = s.replace(/[)\]}>.,;:!?'"]+$/, '');
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    let u; try { u = new URL(s); } catch (_) { continue; }
    if (seen.has(u.href)) continue; seen.add(u.href); out.push(u);
  }
  return out;
}

/* ---------- state ---------- */
let conns = 8; try { conns = +localStorage.getItem('ap_lk_conns') || 8; } catch (_) { /* abaikan */ }
let cfg = { megaApi: 'https://g.api.mega.co.nz' };
try { Object.assign(cfg, JSON.parse(localStorage.getItem('ap_lk_cfg') || '{}')); } catch (_) { /* abaikan */ }
const saveCfg = () => { try { localStorage.setItem('ap_lk_cfg', JSON.stringify(cfg)); } catch (_) { /* abaikan */ } };
const dlable = it => it.kind === 'direct';   /* bisa diunduh dari dalam aplikasi (MEGA, Drive, link langsung, dll.) */
const st = { text: '', items: [], running: false, ctl: null, uid: 0, fs: typeof window.showSaveFilePicker === 'function' };

function sync() {
  const items = [];
  for (const u of parse(st.text)) {
    const old = st.items.find(i => i.url === u.href);
    if (old) { items.push(old); continue; }
    const c = classify(u);
    items.push({ id: ++st.uid, url: u.href, host: c.host, hostName: c.name, kind: c.kind, dl: c.dl, native: c.native, mega: c.mega || null, note: c.note, status: 'idle', pct: 0, done: 0, total: 0, speed: 0, mode: '', err: '', fname: c.kind === 'direct' ? nameFrom(c.dl, '') : pageName(u) });
  }
  st.items = items; paintList();
}

/* ---------- mesin unduh ---------- */
async function probe(src, sig) {
  const r = await fetch(src, { headers: { Range: 'bytes=0-0' }, signal: sig });
  let total = 0, ranged = false; const cd = r.headers.get('content-disposition') || '';
  if (r.status === 206) { const m = /\/(\d+)\s*$/.exec(r.headers.get('content-range') || ''); if (m) { total = +m[1]; ranged = total > 0; } }
  else if (r.ok) total = +(r.headers.get('content-length') || 0);
  else { try { r.body && r.body.cancel(); } catch (_) { /* abaikan */ } throw new Error('HTTP ' + r.status); }
  try { r.body && r.body.cancel(); } catch (_) { /* abaikan */ }
  return { total, ranged, cd };
}
async function fastGet(it, sig) {
  if (it.mega) return megaGet(it, sig);
  if (it.native) return 'native';
  const src = it.dl;
  let info;
  try { info = await probe(src, sig); }
  catch (e) { if (sig.aborted) throw e; if (e instanceof TypeError) return 'native'; throw e; }   /* server tidak mengizinkan CORS -> pengunduh browser */
  const { total, ranged, cd } = info;
  const cn = cd ? nameFrom('', cd) : '';
  const name = (cn && cn !== 'download' ? cn : '') || (it.fname && it.fname !== 'download' ? it.fname : '') || nameFrom(it.dl, '');
  const r = await transfer(it, sig, { total, ranged, name, okRange: x => x === 206, rangeReq: (a, b, sg) => fetch(src, { headers: { Range: 'bytes=' + a + '-' + b }, signal: sg }), whole: sg => fetch(src, { signal: sg }) });
  return r === 'toobig' ? 'native' : r;
}
/* mesin penyimpan: potongan paralel -> disk (File System Access) atau memori; tx = dekripsi opsional per potongan */
async function transfer(it, sig, o) {
  const { total, ranged, name } = o;
  it.fname = name; it.total = total;
  const MEMMAX = 1.5 * 1024 * 1024 * 1024;
  let w = null;
  if (st.fs && total >= 64 * 1048576 && (ranged || !o.tx)) {
    try { const h = await window.showSaveFilePicker({ suggestedName: name }); w = await h.createWritable(); }
    catch (e) { if (e && e.name === 'AbortError') throw { cancel: true }; w = null; }
  }
  if (!w && total > MEMMAX) return 'toobig';

  let got = 0;
  const setGot = v => { got = v; it.done = v; it.pct = total ? Math.min(100, got / total * 100) : 0; };
  const ac = new AbortController(), onAb = () => ac.abort(); sig.addEventListener('abort', onAb);
  const asig = ac.signal;
  try {
    if (ranged) {
      it.mode = 'multi';
      const chunk = Math.max(1 << 20, Math.min(16 << 20, Math.ceil(total / (conns * 3)))), n = Math.ceil(total / chunk);
      const parts = w ? null : new Array(n); let next = 0;
      const worker = async () => {
        for (;;) {
          const i = next++; if (i >= n) return;
          const a = i * chunk, b = Math.min(total - 1, a + chunk - 1);
          for (let tries = 0; ;) {
            let c = 0;
            try {
              const r = await o.rangeReq(a, b, asig);
              if (!o.okRange(r.status)) throw new Error(L('Server menolak unduhan per bagian (HTTP ' + r.status + ')', 'Server refused ranged download (HTTP ' + r.status + ')'));
              const pcs = [], rd = r.body.getReader();
              for (;;) { const x = await rd.read(); if (x.done) break; pcs.push(x.value); c += x.value.length; setGot(got + x.value.length); }
              if (c !== b - a + 1) throw new Error(L('Ukuran bagian tidak cocok', 'Chunk size mismatch'));
              let blob = new Blob(pcs);
              if (o.tx) blob = new Blob([await o.tx(new Uint8Array(await blob.arrayBuffer()), a)]);
              if (w) await w.write({ type: 'write', position: a, data: blob }); else parts[i] = blob;
              break;
            } catch (e) { setGot(got - c); if (asig.aborted) throw e; if (++tries > 3) throw e; await sleep(700 * tries); }
          }
        }
      };
      try { await Promise.all(Array.from({ length: Math.min(conns, n) }, worker)); } catch (e) { ac.abort(); throw e; }
      if (w) { await w.close(); w = null; } else saveBlob(new Blob(parts), name);
    } else {
      it.mode = 'single';
      const r = await o.whole(asig); if (!r.ok) throw new Error('HTTP ' + r.status);
      const rd = r.body.getReader(), pcs = [];
      for (;;) {
        const x = await rd.read(); if (x.done) break; setGot(got + x.value.length);
        if (w) await w.write(x.value); else { pcs.push(x.value); if (got > MEMMAX) throw new Error(L('File terlalu besar untuk memori browser. Gunakan Chrome/Edge desktop atau mode “Langsung ke browser”.', 'File too large for browser memory. Use desktop Chrome/Edge or the “Straight to browser” mode.')); }
      }
      if (w) { await w.close(); w = null; }
      else { let blob = new Blob(pcs); if (o.tx) blob = new Blob([await o.tx(new Uint8Array(await blob.arrayBuffer()), 0)]); saveBlob(blob, name); }
    }
    it.pct = 100; it.total = it.total || got; return 'done';
  } catch (e) { if (w) { try { await w.abort(); } catch (_) { /* abaikan */ } } throw e; }
  finally { sig.removeEventListener('abort', onAb); }
}

/* ---------- MEGA: unduh + dekripsi di browser (kuota transfer MEGA tetap berlaku) ---------- */
const b64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/]/g, ''); while (s.length % 4) s += '='; const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const MEGA_ERR = {
  '-9': ['File MEGA tidak ditemukan (dihapus atau link salah).', 'MEGA file not found (removed or wrong link).'],
  '-16': ['File ini diblokir/dinonaktifkan oleh MEGA.', 'This file was blocked/disabled by MEGA.'],
  '-17': ['Kuota transfer MEGA habis. Tunggu kuota pulih (biasanya beberapa jam) atau pakai akun MEGA milikmu di situs MEGA.', 'MEGA transfer quota exceeded. Wait for it to recover (usually a few hours) or use your own MEGA account on the MEGA site.'],
  '-8': ['Link MEGA kedaluwarsa.', 'MEGA link expired.'],
  '-11': ['Akses ke file ini ditolak oleh MEGA.', 'MEGA denied access to this file.'],
  '-3': ['MEGA sedang sibuk. Coba lagi sebentar lagi.', 'MEGA is busy. Try again shortly.']
};
async function megaAttr(aesKey, atB64) {
  const ct = b64u(atB64), pad = ct.length % 16 ? 16 - ct.length % 16 : 0, buf = new Uint8Array(ct.length + pad); buf.set(ct);
  const key = await crypto.subtle.importKey('raw', aesKey, 'AES-CBC', false, ['encrypt', 'decrypt']);
  const zero = new Uint8Array(16);
  /* AES-CBC tanpa padding lewat WebCrypto: tambahkan satu blok yang menghasilkan padding PKCS7 yang sah */
  const last = buf.slice(buf.length - 16);
  const extra = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv: last }, key, new Uint8Array(0))).slice(0, 16);
  const all = new Uint8Array(buf.length + 16); all.set(buf); all.set(extra, buf.length);
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: zero }, key, all));
  const txt = new TextDecoder().decode(pt).replace(/\0+$/, '');
  if (!txt.startsWith('MEGA{')) throw new Error(L('Kunci link MEGA tidak cocok (link terpotong?).', 'MEGA link key does not match (truncated link?).'));
  return JSON.parse(txt.slice(4));
}
async function megaGet(it, sig) {
  if (!(window.crypto && crypto.subtle)) throw new Error(L('Dekripsi MEGA butuh koneksi aman (https:// atau localhost). Buka aplikasi lewat https.', 'MEGA decryption needs a secure context (https:// or localhost). Open the app over https.'));
  const { id, key } = it.mega, k = b64u(key);
  if (k.length < 32) throw new Error(L('Link MEGA tidak lengkap: kuncinya terpotong.', 'Incomplete MEGA link: the key is truncated.'));
  const aesKey = new Uint8Array(16); for (let i = 0; i < 16; i++) aesKey[i] = k[i] ^ k[i + 16];
  const nonce = k.slice(16, 24);
  let j;
  try {
    const r = await fetch(cfg.megaApi.replace(/\/+$/, '') + '/cs?id=' + Math.floor(Math.random() * 1e9), { method: 'POST', body: JSON.stringify([{ a: 'g', g: 1, p: id }]), signal: sig });
    j = await r.json();
  } catch (e) { if (sig.aborted) throw e; throw new Error(L('Tidak bisa menghubungi API MEGA (jaringan atau diblokir).', 'Cannot reach the MEGA API (network or blocked).')); }
  if (typeof j === 'number') j = [j];
  const g = Array.isArray(j) ? j[0] : j;
  if (typeof g === 'number') { const m = MEGA_ERR[String(g)]; throw new Error(m ? L(m[0], m[1]) : 'MEGA error ' + g); }
  if (!g || !g.g || !g.s) throw new Error(L('Respons MEGA tidak dikenali.', 'Unrecognised MEGA response.'));
  let name = it.fname && it.fname !== 'download' ? it.fname : 'mega-file';
  try { const at = await megaAttr(aesKey, g.at); if (at.n) name = String(at.n).replace(/[\\/:*?"<>|]+/g, '_'); } catch (e) { if (/Kunci|key/i.test(e.message)) throw e; }
  it.fname = name;
  const ck = await crypto.subtle.importKey('raw', aesKey, 'AES-CTR', false, ['decrypt']);
  const tx = async (u8, off) => {
    const ctr = new Uint8Array(16); ctr.set(nonce); new DataView(ctr.buffer).setBigUint64(8, BigInt(off / 16));
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CTR', counter: ctr, length: 64 }, ck, u8));
  };
  const url = g.g, total = +g.s;
  const base = { total, name, tx, okRange: x => x === 200 || x === 206, rangeReq: (a, b, sg) => fetch(url + '/' + a + '-' + b, { signal: sg }), whole: sg => fetch(url, { signal: sg }) };
  try {
    const r = await transfer(it, sig, { ...base, ranged: total > (4 << 20) });
    if (r === 'toobig') throw new Error(L('File MEGA terlalu besar untuk memori browser ini. Pakai Chrome/Edge desktop (simpan langsung ke disk).', 'This MEGA file is too big for this browser\'s memory. Use desktop Chrome/Edge (streams to disk).'));
    return r;
  } catch (e) {
    if (sig.aborted || (e && e.cancel) || !(e instanceof TypeError || /per bagian|bagian tidak|ranged|chunk/i.test(e.message || ''))) throw e;
    it.pct = 0; it.done = 0;
    try { const r = await transfer(it, sig, { ...base, ranged: false }); if (r === 'toobig') throw new Error(L('File MEGA terlalu besar untuk memori browser ini.', 'This MEGA file is too big for this browser\'s memory.')); return r; }
    catch (e2) { if (e2 instanceof TypeError) throw new Error(L('Browser tidak bisa mengunduh dari server MEGA (diblokir). Gunakan situs/aplikasi MEGA.', 'The browser cannot download from MEGA\'s servers (blocked). Use the MEGA site/app.')); throw e2; }
  }
}
function nativeGet(it) {
  const a = document.createElement('a'); a.href = it.dl2 || it.dl; a.target = '_blank'; a.rel = 'noopener'; a.download = ''; document.body.appendChild(a); a.click(); a.remove();
}
async function one(it) {
  it.status = 'run'; it.pct = 0; it.done = 0; it.err = ''; it.speed = 0; paintRow(it);
  const sig = st.ctl.signal; let last = { t: Date.now(), b: 0 };
  const timer = setInterval(() => { const t = Date.now(), sp = (it.done - last.b) / Math.max(0.001, (t - last.t) / 1000); last = { t, b: it.done }; it.speed = it.speed ? it.speed * 0.6 + sp * 0.4 : sp; paintRow(it, true); }, 500);
  try {
    const res = await fastGet(it, sig);
    if (res === 'native') { nativeGet(it); it.status = 'native'; await sleep(900); } else it.status = 'done';
  } catch (e) {
    if (sig.aborted || (e && e.cancel)) { it.status = 'idle'; it.err = ''; } else { it.status = 'err'; it.err = (e && e.message) || String(e); }
  } finally { clearInterval(timer); paintRow(it); }
}
async function run(list) {
  if (st.running || !list.length) return;
  st.running = true; st.ctl = new AbortController(); paintBar();
  try { for (const it of list) { if (st.ctl.signal.aborted) break; await one(it); } }
  finally { st.running = false; st.ctl = null; paintBar(); }
}

/* ---------- aksi ---------- */
function copyText(t) {
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(() => true, () => false);
  const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch (_) { /* abaikan */ } ta.remove(); return Promise.resolve(ok);
}
function openPage(it) {
  const w = window.open(it.url, '_blank'); if (w) { try { w.opener = null; } catch (_) { /* abaikan */ } it.status = it.status === 'done' ? 'done' : 'opened'; paintRow(it); return true; }
  toast(L('Pop-up diblokir browser. Izinkan pop-up untuk situs ini.', 'Pop-ups are blocked. Allow pop-ups for this site.')); return false;
}
const cleanLinks = () => st.items.map(i => i.kind === 'direct' ? i.dl : i.url).join('\n');
const pages = () => st.items.filter(i => !dlable(i) && i.status !== 'opened');
const directs = () => st.items.filter(i => dlable(i) && i.status !== 'done' && i.status !== 'native');

/* ---------- tampilan ---------- */
function statusText(it) {
  if (it.status === 'run') return Math.floor(it.pct) + '% · ' + fmtB(it.done) + (it.total ? ' / ' + fmtB(it.total) : '') + ' · ' + fmtB(it.speed) + '/s' + (it.mode === 'multi' ? ' · ' + conns + ' ' + L('koneksi', 'connections') : '');
  if (it.status === 'done') return '✔ ' + L('Selesai', 'Done') + ' · ' + fmtB(it.total) + ' · ' + esc(it.fname);
  if (it.status === 'native' && it.dl2) return L('Link unduhan langsung sudah diurai dan dikirim ke pengunduh browser. Lihat daftar unduhan browser.', 'The direct download link was resolved and sent to the browser downloader. Check your browser\'s downloads.');
  if (it.status === 'native') return L('Diserahkan ke pengunduh browser (server tidak mengizinkan unduhan multi-koneksi dari sini). Lihat daftar unduhan browser.', 'Handed to the browser downloader (the server does not allow multi-connection downloads from here). Check your browser\'s downloads.');
  if (it.status === 'opened') return dlable(it) ? L('Dibuka di tab baru', 'Opened in a new tab') : L('Dibuka di tab baru. Browser tidak boleh membaca halaman host ini, jadi unduh cepat tidak tersedia: selesaikan unduhan di tab itu.', 'Opened in a new tab. Browsers cannot read this host\'s page, so fast download is unavailable here: finish the download in that tab.');
  if (it.status === 'err') return '✖ ' + esc(it.err);
  return it.note ? esc(L(it.note[0], it.note[1])) : (it.kind === 'direct' ? L('Link langsung: siap diunduh multi-koneksi bila server mengizinkan.', 'Direct link: ready for multi-connection download if the server allows it.') : '');
}
function rowHtml(it) {
  const u = it.url.length > 70 ? it.url.slice(0, 48) + '…' + it.url.slice(-18) : it.url;
  const act = `<button class="btn small" data-lk="dl" data-id="${it.id}"${st.running ? ' disabled' : ''}>${L('Unduh cepat', 'Fast download')}</button><button class="chip small" data-lk="open" data-id="${it.id}">${L('Tab baru', 'New tab')}</button>`;
  return `<div class="lkrow" data-id="${it.id}" data-s="${it.status}"><div class="lkh"><span class="lkb">${esc(it.hostName)}</span><b>${esc(it.fname && it.fname !== 'download' ? it.fname : '')}</b></div>`
    + `<div class="lku">${esc(u)}</div><div class="bar lkbar"${it.status === 'run' || it.status === 'done' ? '' : ' hidden'}><i style="width:${it.pct}%"></i></div>`
    + `<div class="note lks">${statusText(it)}</div><div class="lkact">${act}<button class="chip small" data-lk="copy" data-id="${it.id}">${L('Salin', 'Copy')}</button><button class="chip small" data-lk="rm" data-id="${it.id}">✕</button></div></div>`;
}
function paintRow(it, light) {
  const r = root(); if (!r) return; const el = $('.lkrow[data-id="' + it.id + '"]', r); if (!el) return;
  if (light) { const b = $('.lkbar', el); b.hidden = false; $('i', b).style.width = it.pct + '%'; $('.lks', el).innerHTML = statusText(it); return; }
  el.outerHTML = rowHtml(it); paintBar();
}
function paintBar() {
  const r = root(); if (!r) return;
  const nd = st.items.filter(dlable).length, np = st.items.length - nd;
  $('#lkSum', r).textContent = st.items.length ? L(st.items.length + ' link · ' + nd + ' langsung · ' + np + ' lewat halaman host', st.items.length + ' links · ' + nd + ' direct · ' + np + ' via host page') : L('Belum ada link', 'No links yet');
  $('#lkAll', r).disabled = st.running || !directs().length; $('#lkAll', r).hidden = st.running;
  $('#lkStop', r).hidden = !st.running;
  $('#lkNext', r).disabled = !pages().length; $('#lkNext', r).textContent = L('Buka berikutnya', 'Open next') + (pages().length ? ' (' + pages().length + ')' : '');
  $('#lkCopyAll', r).disabled = !st.items.length;
  r.querySelectorAll('.lkrow [data-lk="dl"]').forEach(b => { b.disabled = st.running; });
}
function paintList() {
  const r = root(); if (!r) return;
  $('#lkList', r).innerHTML = st.items.map(rowHtml).join(''); paintBar();
}
function tpl() {
  return `
  <h3>${L('Unduh link', 'Download links')}</h3>
  <textarea id="lkIn" class="lkin" rows="5" spellcheck="false" placeholder="${L('Tempel satu atau banyak link, satu per baris: Google Drive, MediaFire, MEGA, Terabox, DevUploads, UsersDrive, Rapidgator, Safelinku, Dropbox, GitHub, atau link file langsung.', 'Paste one or many links, one per line: Google Drive, MediaFire, MEGA, Terabox, DevUploads, UsersDrive, Rapidgator, Safelinku, Dropbox, GitHub or direct file links.')}">${esc(st.text)}</textarea>
  <div class="btns lkbtns"><button class="btn ghost small" data-lk="paste">${L('Tempel dari clipboard', 'Paste from clipboard')}</button><button class="chip small" data-lk="clear">${L('Bersihkan', 'Clear')}</button></div>
  <label class="flab" style="margin-top:12px">${L('Koneksi paralel (link langsung)', 'Parallel connections (direct links)')}</label>
  <div class="chips">${[4, 8, 16].map(n => `<button class="chip small${n === conns ? ' on' : ''}" data-lkc="${n}">${n}×</button>`).join('')}</div>
  <div class="note">${L('Unduhan multi-koneksi memecah file jadi potongan yang diambil bersamaan, lalu menggabungkannya. Ini hanya jalan bila server file mengizinkan akses dari browser (CORS) dan permintaan per bagian (Range). Jika tidak, link otomatis diserahkan ke pengunduh bawaan browser.', 'Multi-connection download splits the file into pieces fetched at the same time, then joins them. It only works when the file server allows browser access (CORS) and ranged requests. Otherwise the link is handed to the browser\'s built-in downloader automatically.')}</div>
  <div class="note">${st.fs ? L('Browser ini bisa menyimpan file besar langsung ke disk (tanpa memenuhi memori).', 'This browser can stream large files straight to disk (no memory limit).') : L('Browser ini menyimpan hasil di memori dulu, jadi file multi-koneksi dibatasi sekitar 1,5 GB. Untuk file lebih besar pakai Chrome/Edge desktop.', 'This browser buffers in memory first, so multi-connection files are limited to about 1.5 GB. For bigger files use desktop Chrome/Edge.')}</div>
  <div class="sep"></div>
  <div class="note">${L('<b>Unduh cepat</b> bekerja penuh untuk MEGA (diunduh dan didekripsi di aplikasi) dan link file langsung, Dropbox, GitHub bila servernya mengizinkan. Google Drive diurai ke link unduh langsung lalu dikirim ke pengunduh browser. MediaFire, Terabox, DevUploads, UsersDrive, Rapidgator, dan Safelinku tidak mengizinkan browser membaca halamannya, jadi tombolnya membuka <b>tab baru</b>.', '<b>Fast download</b> works fully for MEGA (downloaded and decrypted in the app) and direct file links, Dropbox, GitHub when their server allows it. Google Drive is converted to a direct link and sent to the browser downloader. MediaFire, Terabox, DevUploads, UsersDrive, Rapidgator and Safelinku do not let browsers read their pages, so the button opens a <b>new tab</b>.')}</div>
  <div class="sep"></div>
  <div class="lab"><span id="lkSum"></span></div>
  <div class="tools wrap2" style="margin-top:8px">
    <button class="btn small" id="lkAll" data-lk="all">${L('Unduh semua (langsung)', 'Download all (direct)')}</button>
    <button class="btn small danger" id="lkStop" data-lk="stop" hidden>${L('Hentikan', 'Stop')}</button>
    <button class="chip small" id="lkNext" data-lk="next"></button>
    <button class="chip small" id="lkCopyAll" data-lk="copyall">${L('Salin link bersih', 'Copy clean links')}</button>
  </div>
  <div id="lkList"></div>
  <div class="note">${L('<b>Yang tidak dilakukan:</b> halaman verifikasi iklan (mis. Safelinku), hitung mundur, kuota, dan batas akun milik MEGA, Terabox, Rapidgator, dll. tidak dilewati; itu bagian dari layanan mereka dan selesaikan sendiri di tab host. Untuk antrean besar dan unduhan yang bisa dilanjutkan, tempel “Salin link bersih” ke IDM, ADM, JDownloader, atau aria2.', '<b>What it does not do:</b> ad-verification pages (e.g. Safelinku), countdowns, quotas and account limits at MEGA, Terabox, Rapidgator etc. are not bypassed; they are part of those services, so finish them yourself in the host tab. For big queues and resumable downloads, paste “Copy clean links” into IDM, ADM, JDownloader or aria2.')}</div>`;
}
function rerender() { const r = root(); if (!r) return; const ta = $('#lkIn', r); if (ta) st.text = ta.value; r.innerHTML = tpl(); paintList(); }

let mounted = false;
function mount() {
  const r = root(); if (!r) return;
  if (!mounted) {
    mounted = true;
    let t = 0;
    r.addEventListener('input', e => { if (e.target.id === 'lkIn') { st.text = e.target.value; clearTimeout(t); t = setTimeout(sync, 250); } });
    r.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      const it = d.id ? st.items.find(x => x.id === +d.id) : null;
      if (d.lkc) { conns = +d.lkc; try { localStorage.setItem('ap_lk_conns', conns); } catch (_) { /* abaikan */ } r.querySelectorAll('[data-lkc]').forEach(x => x.classList.toggle('on', +x.dataset.lkc === conns)); }
      else if (d.lk === 'paste') {
        let tx = ''; try { tx = await navigator.clipboard.readText(); } catch (_) { /* abaikan */ }
        if (!tx) { toast(L('Tidak bisa membaca clipboard. Tempel manual di kotak (Ctrl+V / tekan lama).', 'Cannot read the clipboard. Paste into the box manually (Ctrl+V / long-press).')); return; }
        const ta = $('#lkIn', r); ta.value = (ta.value.trim() ? ta.value.trim() + '\n' : '') + tx; st.text = ta.value; sync();
      }
      else if (d.lk === 'clear') { if (st.running) return; st.text = ''; st.items = []; $('#lkIn', r).value = ''; paintList(); }
      else if (d.lk === 'all') run(directs());
      else if (d.lk === 'stop') { if (st.ctl) st.ctl.abort(); }
      else if (d.lk === 'next') { const p = pages()[0]; if (p) openPage(p); }
      else if (d.lk === 'copyall') toast((await copyText(cleanLinks())) ? L('Link bersih disalin', 'Clean links copied') : L('Gagal menyalin', 'Could not copy'));
      else if (d.lk === 'dl' && it) { if (dlable(it)) run([it]); else openPage(it); }
      else if (d.lk === 'open' && it) openPage(it);
      else if (d.lk === 'copy' && it) toast((await copyText(it.kind === 'direct' ? it.dl : it.url)) ? L('Link disalin', 'Link copied') : L('Gagal menyalin', 'Could not copy'));
      else if (d.lk === 'rm' && it) { if (st.running && it.status === 'run') return; st.items = st.items.filter(x => x !== it); st.text = st.items.map(x => x.url).join('\n'); const ta = $('#lkIn', r); if (ta) ta.value = st.text; paintList(); }
    });
  }
  rerender(); sync();
}
return { mount, refresh: () => { if (mounted) rerender(), sync(); }, state: st, parse, classify, _fastGet: fastGet };
};
})();
