/* Server Upload Link untuk MultiCompres.Arts. Node 18+, tanpa dependensi.
   Jalankan:  UPLOAD_KEY=kunci-rahasia-kamu PUBLIC_URL=https://domain-kamu.com node server.mjs
   Fitur: upload per potongan paralel, link biasa / password / subscribe-ikuti-like / ketuk & hitung,
   unduh + buka (preview) dengan Range, kedaluwarsa, hapus oleh pemilik. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { spawn } from 'node:child_process';

const PORT = +process.env.PORT || 8788;
const DATA = path.resolve(process.env.DATA || './data');
const MAX = (+process.env.MAX_MB || 2048) * 1048576;
const CHUNK = 4 * 1048576;
const ORIGIN = process.env.ORIGIN || '*';
fs.mkdirSync(DATA, { recursive: true });
const cfgFile = path.join(DATA, 'config.json');
let KEY = (process.env.UPLOAD_KEY || '').trim(), savedCfg = {};
try { savedCfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8')); } catch (_) { /* belum ada */ }
if (!KEY) { KEY = savedCfg.key || crypto.randomBytes(9).toString('base64url'); }
if (!process.env.UPLOAD_KEY && savedCfg.key !== KEY) fs.writeFileSync(cfgFile, JSON.stringify({ key: KEY }), { mode: 0o600 });
let publicOverride = '';
const secretFile = path.join(DATA, '.secret');
if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
const SECRET = fs.readFileSync(secretFile, 'utf8');

/* ---------- kategori & tipe ---------- */
const CATS = {
  doc: { name: 'Dokumen', ext: 'pdf doc docx xls xlsx ppt pptx txt rtf odt ods odp csv epub md' },
  img: { name: 'Gambar & Desain', ext: 'png jpg jpeg gif webp svg bmp psd ai eps fig sketch xd cdr ico tif tiff heic' },
  aud: { name: 'Audio', ext: 'mp3 m4a wav flac ogg opus aac wma mid midi' },
  vid: { name: 'Video', ext: 'mp4 mkv mov avi webm flv 3gp m4v wmv' },
  arc: { name: 'Arsip / Kompresi', ext: 'zip rar 7z tar gz tgz bz2 xz iso' },
  app: { name: 'Aplikasi & Sistem', ext: 'apk xapk exe msi dmg pkg deb rpm appimage ipa jar bin' }
};
for (const c of Object.values(CATS)) c.set = new Set(c.ext.split(' '));
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg', aac: 'audio/aac', mp4: 'video/mp4', webm: 'video/webm', m4v: 'video/mp4', mov: 'video/quicktime', pdf: 'application/pdf' };
const extOf = n => (path.extname(n).slice(1) || '').toLowerCase();
const PLAT = {
  youtube: 'Subscribe channel YouTube', ytlike: 'Like video YouTube', tiktok: 'Ikuti TikTok', instagram: 'Ikuti Instagram',
  facebook: 'Ikuti Facebook', x: 'Ikuti X (Twitter)', telegram: 'Gabung Telegram', whatsapp: 'Gabung saluran WhatsApp', web: 'Buka website'
};

/* ---------- util ---------- */
const hmac = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const eq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const idOk = id => /^[A-Za-z0-9]{8}$/.test(id || '');
const newId = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'; let s = ''; for (const b of crypto.randomBytes(8)) s += a[b % a.length]; return s; };
const mp = id => path.join(DATA, id + '.json'), fp = id => path.join(DATA, id + '.bin');
const getMeta = id => { try { return JSON.parse(fs.readFileSync(mp(id), 'utf8')); } catch (_) { return null; } };
const putMeta = m => fs.writeFileSync(mp(m.id), JSON.stringify(m));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtB = n => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return (i ? n.toFixed(n >= 100 ? 0 : 1) : n) + ' ' + u[i]; };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');
const tokenFor = (id, ttl = 30 * 60e3) => { const exp = Date.now() + ttl; return exp + '.' + hmac('dl|' + id + '|' + exp); };
const tokenOk = (id, t) => { const [exp, sig] = String(t || '').split('.'); return !!sig && +exp > Date.now() && eq(sig, hmac('dl|' + id + '|' + exp)); };
const cors = () => ({ 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'Content-Type, X-Key, X-Owner', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Max-Age': '86400' });
const sendJson = (res, o, st = 200) => { res.writeHead(st, { ...cors(), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
const readJson = (req, lim = 65536) => new Promise((ok, no) => { let b = '', n = 0; req.on('data', d => { n += d.length; if (n > lim) { no(new Error('big')); req.destroy(); } else b += d; }); req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch (e) { no(e); } }); req.on('error', no); });
const hits = new Map();
const limited = (k, max, ms) => { const now = Date.now(), a = (hits.get(k) || []).filter(t => now - t < ms); a.push(now); hits.set(k, a); return a.length > max; };
const baseUrl = req => (process.env.PUBLIC_URL || publicOverride || ((req.headers['x-forwarded-proto'] || 'http') + '://' + req.headers.host)).replace(/\/+$/, '');
const expired = m => m.expires && Date.now() > m.expires;
const wipe = id => { for (const f of [mp(id), fp(id), fp(id) + '.part']) fs.rm(f, { force: true }, () => {}); };

/* ---------- validasi opsi link ---------- */
function cleanOpts(b) {
  const o = { mode: ['plain', 'password', 'social', 'taps'].includes(b.mode) ? b.mode : 'plain', theme: THEMES.includes(b.theme) ? b.theme : 'simple' };
  if (o.mode === 'password') {
    const pw = String(b.password || ''); if (pw.length < 4 || pw.length > 100) throw new Error('Password 4-100 karakter.');
    o.salt = crypto.randomBytes(16).toString('hex'); o.pw = hashPw(pw, o.salt);
  }
  if (o.mode === 'social') {
    const tasks = (Array.isArray(b.tasks) ? b.tasks : []).slice(0, 5).map(t => {
      if (!PLAT[t.p]) throw new Error('Platform tidak dikenal.');
      let u; try { u = new URL(String(t.url || '')); } catch (_) { throw new Error('URL tugas tidak valid.'); }
      if (u.protocol !== 'https:') throw new Error('URL tugas harus https://');
      return { p: t.p, url: u.href.slice(0, 500) };
    });
    if (!tasks.length) throw new Error('Tambahkan minimal satu tugas.');
    o.tasks = tasks; o.wait = Math.max(0, Math.min(30, +b.wait || 5));
  }
  if (o.mode === 'taps') { o.taps = Math.max(1, Math.min(20, Math.floor(+b.taps || 3))); o.secs = Math.max(0, Math.min(60, Math.floor(+b.secs || 5))); }
  const days = +b.expireDays || 0; o.expires = days > 0 ? Date.now() + Math.min(days, 365) * 864e5 : 0;
  return o;
}

/* ---------- tampilan voucher (5 tema) ---------- */
/* ===== TEKS VOUCHER: ubah di sini ===== */
const VOUCHER_TEXT = {
  tag: 'VOUCHER FILE',            /* label kecil di atas */
  note: '',                       /* pesan di bawah judul (kosong = tidak tampil) */
  dl: 'Unduh',                    /* tombol unduh */
  op: 'Buka',                     /* tombol buka */
  foot: 'MultiCompres.Arts Upload Link'  /* teks paling bawah */
};
/* ====================================== */
const THEMES = ['liquid', 'overthink', 'glass', 'simple', 'minimal'];
const MODE_NAME = { plain: 'Link biasa', password: 'Password', social: 'Subscribe / Ikuti', taps: 'Ketuk & hitung' };
const barcode = id => { let x = 0, s = ''; for (const ch of String(id)) { const n = ch.charCodeAt(0); for (let k = 0; k < 4; k++) { const w = 1 + ((n >> k) & 1) + (k === 3 ? 1 : 0); if (k % 2 === 0) s += `<rect x="${x}" y="0" width="${w}" height="34"/>`; x += w + 1; } x += 1; } return `<svg viewBox="0 0 ${x} 34" preserveAspectRatio="none" aria-hidden="true" fill="currentColor">${s}</svg>`; };
const VOUCHER_CSS = `
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:22px 16px;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--tx);position:relative;overflow-x:hidden}
.bg{position:fixed;inset:0;z-index:0;pointer-events:none}
.v{width:100%;max-width:420px;position:relative;z-index:1;filter:var(--shadow,none)}
.vt,.vb{position:relative;background:var(--card);border:var(--bd);-webkit-backdrop-filter:var(--blur,none);backdrop-filter:var(--blur,none);--n:11px}
.vt{border-radius:var(--r) var(--r) 0 0;border-bottom:0;padding:24px 24px 22px;
 -webkit-mask:radial-gradient(circle at 0 100%,#0000 10.5px,#000 11.2px) left/51% 100% no-repeat,radial-gradient(circle at 100% 100%,#0000 10.5px,#000 11.2px) right/51% 100% no-repeat;
 mask:radial-gradient(circle at 0 100%,#0000 10.5px,#000 11.2px) left/51% 100% no-repeat,radial-gradient(circle at 100% 100%,#0000 10.5px,#000 11.2px) right/51% 100% no-repeat}
.vb{border-radius:0 0 var(--r) var(--r);border-top:0;padding:22px 24px 18px;
 -webkit-mask:radial-gradient(circle at 0 0,#0000 10.5px,#000 11.2px) left/51% 100% no-repeat,radial-gradient(circle at 100% 0,#0000 10.5px,#000 11.2px) right/51% 100% no-repeat;
 mask:radial-gradient(circle at 0 0,#0000 10.5px,#000 11.2px) left/51% 100% no-repeat,radial-gradient(circle at 100% 0,#0000 10.5px,#000 11.2px) right/51% 100% no-repeat}
.vb::before{content:"";position:absolute;top:0;left:20px;right:20px;border-top:2px dashed var(--line)}
.vtag{display:flex;justify-content:space-between;align-items:center;font-size:11px;letter-spacing:.14em;font-weight:700;color:var(--mut);margin-bottom:16px;text-transform:uppercase}
.ic{width:52px;height:52px;border-radius:16px;background:var(--icbg);display:grid;place-items:center;font-size:26px;margin-bottom:14px}
h1{font-size:19px;line-height:1.3;margin:0 0 6px;word-break:break-word}
.m{color:var(--mut);font-size:13px}
.sp,.bc{display:none}
.nt{margin-top:10px;font-size:13.5px;line-height:1.5;opacity:.92;word-break:break-word}
.dg{display:grid;grid-template-columns:1fr 1fr;gap:10px 16px;margin-bottom:6px}
.dg div{min-width:0}.dg span{display:block;font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--mut)}.dg b{display:block;font-size:13.5px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.b{display:block;width:100%;margin-top:12px;padding:14px;border-radius:var(--br);border:0;background:var(--acc);color:var(--acc-ink);font:700 16px inherit;font-family:inherit;cursor:pointer;text-align:center;text-decoration:none}
.b.g{background:transparent;color:var(--tx);border:1px solid var(--line)}.b[disabled]{opacity:.45;cursor:not-allowed}
input{width:100%;padding:13px 14px;border-radius:calc(var(--br) - 2px);border:1px solid var(--line);background:var(--inp);color:inherit;font:inherit;margin-top:12px;outline:0}
input::placeholder{color:var(--mut)}input:focus{border-color:var(--tx)}
.e{color:var(--err);font-size:13px;margin-top:8px;min-height:18px}
.st{display:flex;gap:10px;align-items:center;padding:12px;border:1px solid var(--line);border-radius:calc(var(--br) - 2px);margin-top:10px;background:var(--inp)}.st b{flex:1;font-size:14px}.ok{color:var(--okc)}
#gate .m{margin-top:14px;color:var(--mut)}
.f{margin-top:16px;color:var(--mut);font-size:12px;text-align:center}

/* --- Simpel --- */
.t-simple{--bg:#eef1f6;--card:#fff;--bd:1px solid #e3e7ef;--r:18px;--br:12px;--tx:#14161a;--mut:#667085;--line:#d5dbe6;--acc:#2563eb;--acc-ink:#fff;--icbg:#eef3ff;--inp:#fff;--err:#d92d4a;--okc:#12a05c;--shadow:drop-shadow(0 12px 22px rgba(30,45,90,.14))}
@media(prefers-color-scheme:dark){.t-simple{--bg:#12141a;--card:#1b1e27;--bd:1px solid #2a2f3a;--tx:#f2f3f5;--mut:#9aa1ad;--line:#343a47;--icbg:#242a38;--inp:#1b1e27;--acc:#5b8cff;--acc-ink:#0a1230;--err:#ff6b7d;--okc:#3ddc97;--shadow:drop-shadow(0 12px 22px rgba(0,0,0,.45))}}
.t-simple .vtag span:first-child{background:var(--icbg);color:var(--acc);padding:4px 10px;border-radius:999px}

/* --- Minimalis --- */
.t-minimal{--bg:#fff;--card:#fff;--bd:1px solid #111;--r:0px;--br:0px;--tx:#111;--mut:#777;--line:#111;--acc:#111;--acc-ink:#fff;--icbg:transparent;--inp:transparent;--err:#c0002d;--okc:#111}
@media(prefers-color-scheme:dark){.t-minimal{--bg:#0b0b0c;--card:#0b0b0c;--bd:1px solid #eee;--tx:#f4f4f4;--mut:#8a8a8a;--line:#eee;--acc:#f4f4f4;--acc-ink:#0b0b0c;--err:#ff6b7d}}
.t-minimal .ic{display:none}.t-minimal h1{font-size:17px;font-weight:600;letter-spacing:.01em}.t-minimal .vtag{font-weight:500;letter-spacing:.2em;font-size:10px}.t-minimal .vno{display:none}
.t-minimal .vb::before{border-top:1px dashed var(--line)}.t-minimal .dg{grid-template-columns:1fr;gap:6px}.t-minimal .dg div{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid color-mix(in srgb,var(--line) 14%,transparent);padding-bottom:5px}
.t-minimal .dg span{letter-spacing:.1em}.t-minimal .dg b{font-weight:500}.t-minimal .b{font-size:13px;letter-spacing:.14em;text-transform:uppercase;font-weight:600}.t-minimal .b.g{border-color:var(--line)}
.t-minimal .st{border-radius:0}.t-minimal input{border-radius:0}

/* --- Glassmorphism --- */
.t-glass{--bg:#4b3fa8;--card:rgba(255,255,255,.16);--bd:1px solid rgba(255,255,255,.32);--blur:blur(18px);--r:22px;--br:14px;--tx:#fff;--mut:rgba(255,255,255,.75);--line:rgba(255,255,255,.45);--acc:#fff;--acc-ink:#3b2f8f;--icbg:rgba(255,255,255,.2);--inp:rgba(255,255,255,.12);--err:#ffd1d9;--okc:#b6ffd9}
.t-glass .bg{background:radial-gradient(circle at 15% 20%,#ff8bd0 0,transparent 42%),radial-gradient(circle at 85% 15%,#5fd3ff 0,transparent 40%),radial-gradient(circle at 70% 90%,#8f6bff 0,transparent 45%),linear-gradient(135deg,#667eea,#764ba2)}
.t-glass .vt,.t-glass .vb{box-shadow:0 8px 32px rgba(31,20,92,.25)}

/* --- Liquid Glass --- */
.t-liquid{--bg:#0a0f1f;--card:linear-gradient(145deg,rgba(255,255,255,.3),rgba(255,255,255,.07) 55%,rgba(255,255,255,.16));--bd:1px solid rgba(255,255,255,.38);--blur:blur(30px) saturate(190%) brightness(1.08);--r:34px;--br:999px;--tx:#fff;--mut:rgba(255,255,255,.74);--line:rgba(255,255,255,.5);--acc:rgba(255,255,255,.3);--acc-ink:#fff;--icbg:linear-gradient(145deg,rgba(255,255,255,.4),rgba(255,255,255,.08));--inp:rgba(255,255,255,.1);--err:#ffd1d9;--okc:#b6ffd9}
.t-liquid .bg{background:#0a0f1f;overflow:hidden}
.t-liquid .bg::before,.t-liquid .bg::after{content:"";position:absolute;border-radius:50%;filter:blur(48px);opacity:.9;animation:fl 16s ease-in-out infinite alternate}
.t-liquid .bg::before{width:55vmax;height:55vmax;left:-15vmax;top:-12vmax;background:radial-gradient(circle,#ff5fa8,#7a5cff 60%,transparent 70%)}
.t-liquid .bg::after{width:50vmax;height:50vmax;right:-14vmax;bottom:-14vmax;background:radial-gradient(circle,#29d3ff,#2f7bff 55%,transparent 70%);animation-delay:-8s}
@keyframes fl{to{transform:translate(8vmax,6vmax) scale(1.15)}}
.t-liquid .vt,.t-liquid .vb{box-shadow:inset 0 1.5px 1px rgba(255,255,255,.85),inset 0 -1px 2px rgba(255,255,255,.25),inset 0 0 28px rgba(255,255,255,.14),0 18px 40px rgba(0,0,0,.25)}
.t-liquid .vt::after{content:"";position:absolute;inset:0;border-radius:inherit;background:linear-gradient(115deg,rgba(255,255,255,.35) 0,rgba(255,255,255,0) 34%);pointer-events:none}
.t-liquid .b{border:1px solid rgba(255,255,255,.6);background:linear-gradient(180deg,rgba(255,255,255,.5),rgba(255,255,255,.16));box-shadow:inset 0 1.5px 1px rgba(255,255,255,.9),inset 0 -6px 12px rgba(255,255,255,.12),0 8px 20px rgba(0,0,0,.2);text-shadow:0 1px 6px rgba(0,0,0,.25);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
.t-liquid .b.g{background:rgba(255,255,255,.08);box-shadow:inset 0 1px 1px rgba(255,255,255,.5)}
.t-liquid input,.t-liquid .st{border-radius:20px;box-shadow:inset 0 1px 1px rgba(255,255,255,.45)}
.t-liquid .ic{border:1px solid rgba(255,255,255,.5);box-shadow:inset 0 1px 1px rgba(255,255,255,.8)}

/* --- Overthink (detail penuh: bingkai ganda, stempel, barcode) --- */
.t-overthink{--bg:#07080c;--card:linear-gradient(180deg,#12141c,#0c0e14);--bd:1px solid #c9a24a;--r:8px;--br:4px;--tx:#f3ecd9;--mut:#a39a82;--line:#c9a24a;--acc:linear-gradient(135deg,#f4d98a,#c9a24a 55%,#9c7a2c);--acc-ink:#1a1303;--icbg:#1b1d27;--inp:#0a0b10;--err:#ff7b8b;--okc:#7dffb8;--shadow:drop-shadow(0 18px 30px rgba(201,162,74,.18))}
.t-overthink .bg{background:radial-gradient(circle at 50% 0,rgba(201,162,74,.18),transparent 55%),repeating-linear-gradient(0deg,rgba(201,162,74,.06) 0 1px,transparent 1px 28px),repeating-linear-gradient(90deg,rgba(201,162,74,.06) 0 1px,transparent 1px 28px),#07080c}
.t-overthink .vt::before,.t-overthink .vb::before{content:"";position:absolute;inset:6px;border:1px solid rgba(201,162,74,.35);border-radius:4px;pointer-events:none}
.t-overthink .vb::before{inset:0 6px 6px 6px;border:1px solid rgba(201,162,74,.35);border-top:0;border-radius:0 0 4px 4px}
.t-overthink .vb::after{content:"";position:absolute;top:0;left:20px;right:20px;border-top:2px dashed var(--line)}
.t-overthink .vt::before{inset:6px 6px 0 6px;border-bottom:0;border-radius:4px 4px 0 0}
.t-overthink .vt{background:repeating-linear-gradient(135deg,rgba(201,162,74,.05) 0 2px,transparent 2px 10px),var(--card)}
.t-overthink .vtag{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#c9a24a;border-bottom:1px solid rgba(201,162,74,.3);padding-bottom:10px}
.t-overthink h1{font-family:Georgia,'Times New Roman',serif;font-size:21px;letter-spacing:.02em}
.t-overthink .ic{border:1px solid #c9a24a;border-radius:50%;box-shadow:0 0 0 4px #0c0e14,0 0 0 5px rgba(201,162,74,.5)}
.t-overthink .m,.t-overthink .dg span,.t-overthink .f{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.08em}
.t-overthink .dg{border:1px solid rgba(201,162,74,.3);padding:12px;border-radius:4px;background:rgba(201,162,74,.04);margin-top:4px}
.t-overthink .dg span{color:#c9a24a}
.t-overthink .b{text-transform:uppercase;letter-spacing:.16em;font-size:14px;box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 6px 18px rgba(201,162,74,.28)}
.t-overthink .b.g{background:transparent;border:1px solid #c9a24a;color:#e8d79d;box-shadow:none}
.t-overthink .sp{display:block;position:absolute;right:18px;bottom:14px;transform:rotate(-12deg);border:2px solid #c9a24a;color:#c9a24a;padding:2px 10px;border-radius:4px;font:800 13px ui-monospace,Menlo,Consolas,monospace;letter-spacing:.2em;opacity:.85}
.t-overthink .bc{display:block;height:34px;margin-top:18px;color:#c9a24a;opacity:.85}.t-overthink .bc svg{width:100%;height:100%;display:block}
.t-overthink .st{border-radius:4px;border-color:rgba(201,162,74,.45)}
`;

/* ---------- halaman link (yang dilihat penerima) ---------- */
function landing(m, nonce) {
  const ext = extOf(m.name), prev = !!MIME[ext];
  const T = VOUCHER_TEXT;
  const cfg = { t: { dl: T.dl || 'Unduh', op: T.op || 'Buka' }, id: m.id, mode: m.mode, taps: m.taps, secs: m.secs, wait: m.wait, prev, tasks: (m.tasks || []).map(t => ({ label: PLAT[t.p], p: t.p })) };
  const cat = CATS[m.cat] ? CATS[m.cat].name : '';
  const theme = THEMES.includes(m.theme) ? m.theme : 'simple';
  const catIc = { doc: '📄', img: '🖼️', aud: '🎵', vid: '🎬', arc: '🗜️', app: '📦' }[m.cat] || '📁';
  const exp = m.expires ? new Date(m.expires).toLocaleDateString('id-ID') : 'Selamanya';
  const dg = [['Kode', m.id.toUpperCase()], ['Ukuran', fmtB(m.size)], ['Akses', MODE_NAME[m.mode] || 'Link biasa'], ['Berlaku', exp]].map(x => `<div><span>${x[0]}</span><b>${esc(x[1])}</b></div>`).join('');
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(m.name)}</title><meta name="robots" content="noindex">
<style>${VOUCHER_CSS}</style></head><body class="t-${theme}"><div class="bg"></div><div class="v" id="app">
<div class="vt"><div class="vtag"><span>${esc(T.tag || 'VOUCHER FILE')}</span><span class="vno">No. ${esc(m.id.toUpperCase())}</span></div><div class="ic">${catIc}</div><h1>${esc(m.name)}</h1><div class="m">${esc(cat)} · ${fmtB(m.size)}</div>${T.note ? `<div class="nt">${esc(T.note)}</div>` : ''}<div class="sp">VALID</div></div>
<div class="vb"><div class="dg">${dg}</div><div id="gate"></div><div class="bc">${barcode(m.id)}</div><div class="f">${esc(T.foot || 'MultiCompres.Arts Upload Link')}</div></div></div>
<script nonce="${nonce}">const C=${JSON.stringify(cfg).replace(/</g, '\\u003c')};const g=document.getElementById('gate');const X=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));const J=(u,b)=>fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b||{})}).then(r=>r.json().then(j=>({s:r.status,j})));
function done(k){g.innerHTML='<a class="b" href="/d/'+C.id+'?k='+encodeURIComponent(k||'')+'">'+X(C.t.dl)+'</a>'+(C.prev?'<a class="b g" target="_blank" rel="noopener" href="/v/'+C.id+'?k='+encodeURIComponent(k||'')+'">'+X(C.t.op)+'</a>':'')}
if(C.mode==='plain')done('');
if(C.mode==='password'){g.innerHTML='<input id="pw" type="password" placeholder="Masukkan password" autocomplete="off"><button class="b" id="go">Buka kunci</button><div class="e" id="er"></div>';const go=async()=>{const r=await J('/api/unlock/'+C.id,{password:document.getElementById('pw').value});if(r.j.ok)done(r.j.token);else document.getElementById('er').textContent=r.j.error||'Gagal'};document.getElementById('go').onclick=go;document.getElementById('pw').onkeydown=e=>{if(e.key==='Enter')go()}}
if(C.mode==='social'){const proofs={};let html='<div class="m" style="margin-top:14px">Selesaikan langkah berikut untuk membuka file:</div>';C.tasks.forEach((t,i)=>{html+='<div class="st"><b>'+t.label+'</b><button class="b" style="width:auto;margin:0;padding:8px 14px;font-size:14px" id="s'+i+'">Buka</button></div>'});html+='<button class="b" id="ul" disabled>Buka file</button><div class="e" id="er"></div>';g.innerHTML=html;
const T=${JSON.stringify((m.tasks || []).map(t => t.url)).replace(/</g, '\\u003c')};
C.tasks.forEach((t,i)=>{const b=document.getElementById('s'+i);b.onclick=async()=>{window.open(T[i],'_blank','noopener');b.disabled=true;const r=await J('/api/step/'+C.id,{i});if(!r.j.ok){b.disabled=false;return}let n=C.wait;const tick=()=>{if(n>0){b.textContent=n+' dtk';n--;setTimeout(tick,1000)}else{b.textContent='✔';b.className='b ok';b.style.background='transparent';proofs[i]=r.j.proof;if(Object.keys(proofs).length===C.tasks.length)document.getElementById('ul').disabled=false}};tick()}});
document.getElementById('ul').onclick=async()=>{const r=await J('/api/unlock/'+C.id,{proofs:Object.values(proofs)});if(r.j.ok)done(r.j.token);else document.getElementById('er').textContent=r.j.error||'Gagal'}}
if(C.mode==='taps'){let n=0,proof=null,run=false;g.innerHTML='<div class="m" style="margin-top:14px">Ketuk tombol '+C.taps+' kali untuk membuka'+(C.secs?', lalu tunggu '+C.secs+' detik':'')+'.</div><button class="b" id="tp">Ketuk (0/'+C.taps+')</button><div class="e" id="er"></div>';const tp=document.getElementById('tp');
tp.onclick=async()=>{if(run)return;if(n===0){const r=await J('/api/start/'+C.id);if(!r.j.ok)return;proof=r.j.proof}n++;if(n<C.taps){tp.textContent='Ketuk ('+n+'/'+C.taps+')';return}run=true;tp.disabled=true;let s=C.secs;const tick=async()=>{if(s>0){tp.textContent='Tunggu '+s+' dtk…';s--;setTimeout(tick,1000)}else{const r=await J('/api/unlock/'+C.id,{proof});if(r.j.ok)done(r.j.token);else{document.getElementById('er').textContent=r.j.error||'Gagal';tp.disabled=false;run=false;n=0;tp.textContent='Ketuk (0/'+C.taps+')'}}};tick()}}
</script></body></html>`;
}

/* ---------- kirim file (Range) ---------- */
function sendFile(req, res, m, inline) {
  const file = fp(m.id); let st; try { st = fs.statSync(file); } catch (_) { return sendJson(res, { ok: false, error: 'File hilang.' }, 404); }
  const ext = extOf(m.name), type = inline ? MIME[ext] : 'application/octet-stream';
  if (inline && !type) return sendJson(res, { ok: false, error: 'Tipe ini tidak bisa dibuka, hanya diunduh.' }, 415);
  let a = 0, b = st.size - 1, code = 200; const rg = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (rg && (rg[1] || rg[2])) { if (rg[1]) { a = +rg[1]; if (rg[2]) b = Math.min(b, +rg[2]); } else { a = Math.max(0, st.size - +rg[2]); } if (a > b || a >= st.size) { res.writeHead(416, { 'Content-Range': 'bytes */' + st.size }); return res.end(); } code = 206; }
  const h = { 'Content-Type': type, 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=0', 'Content-Disposition': (inline ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(m.name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16)) };
  if (code === 206) h['Content-Range'] = 'bytes ' + a + '-' + b + '/' + st.size;
  res.writeHead(code, h); if (req.method === 'HEAD') return res.end();
  if (a === 0) { m.downloads = (m.downloads || 0) + 1; putMeta(m); }
  const rs = fs.createReadStream(file, { start: a, end: b }); res.on('close', () => rs.destroy()); rs.pipe(res);
}

/* ---------- router ---------- */
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x'), p = u.pathname, ip = req.socket.remoteAddress;
    if (req.method === 'OPTIONS') { res.writeHead(204, cors()); return res.end(); }
    const authed = () => eq(req.headers['x-key'] || '', KEY);

    if (p === '/' && req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Upload Link</title><body style="font:16px system-ui;max-width:460px;margin:12vh auto;padding:0 20px;line-height:1.6"><h2>✔ Server Upload Link aktif</h2><p>Server ini siap dipakai. Buka aplikasi MultiCompres.Arts, pilih alat <b>Upload Link</b>, lalu tempel <b>kode pengaturan</b> yang tampil di layar/terminal tempat server dijalankan.</p>'); }
    if (p === '/api/ping') return authed() ? sendJson(res, { ok: true, max: MAX, chunk: CHUNK, cats: Object.fromEntries(Object.entries(CATS).map(([k, v]) => [k, v.name])) }) : sendJson(res, { ok: false, error: 'Kunci upload salah.' }, 401);

    if (p === '/api/init' && req.method === 'POST') {
      if (!authed()) return sendJson(res, { ok: false, error: 'Kunci upload salah.' }, 401);
      if (limited('init' + ip, 60, 3600e3)) return sendJson(res, { ok: false, error: 'Terlalu banyak upload.' }, 429);
      const b = await readJson(req);
      const name = String(b.name || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').slice(0, 180), size = Math.floor(+b.size);
      if (!name || !(size > 0)) return sendJson(res, { ok: false, error: 'Nama atau ukuran file tidak valid.' }, 400);
      if (size > MAX) return sendJson(res, { ok: false, error: 'File melebihi batas ' + fmtB(MAX) + '.' }, 413);
      const cat = CATS[b.cat]; if (!cat) return sendJson(res, { ok: false, error: 'Kategori tidak valid.' }, 400);
      if (!cat.set.has(extOf(name))) return sendJson(res, { ok: false, error: 'Ekstensi .' + extOf(name) + ' tidak termasuk kategori ' + cat.name + '.' }, 415);
      let o; try { o = cleanOpts(b); } catch (e) { return sendJson(res, { ok: false, error: e.message }, 400); }
      const id = newId(), owner = crypto.randomBytes(16).toString('base64url');
      fs.writeFileSync(fp(id) + '.part', '');
      putMeta({ id, name, size, cat: b.cat, created: Date.now(), ownerHash: sha(owner), got: [], ready: false, downloads: 0, ...o });
      return sendJson(res, { ok: true, id, owner, chunk: CHUNK });
    }
    let m;
    if ((m = /^\/api\/chunk\/(\w{8})$/.exec(p)) && req.method === 'PUT') {
      const meta = idOk(m[1]) && getMeta(m[1]); if (!meta || meta.ready) return sendJson(res, { ok: false, error: 'Upload tidak ditemukan.' }, 404);
      if (!eq(sha(req.headers['x-owner'] || ''), meta.ownerHash)) return sendJson(res, { ok: false, error: 'Bukan pemilik.' }, 403);
      const i = +u.searchParams.get('i'), n = Math.ceil(meta.size / CHUNK);
      if (!(Number.isInteger(i) && i >= 0 && i < n)) return sendJson(res, { ok: false, error: 'Nomor potongan tidak valid.' }, 400);
      const want = i === n - 1 ? meta.size - i * CHUNK : CHUNK;
      const ws = fs.createWriteStream(fp(meta.id) + '.part', { flags: 'r+', start: i * CHUNK }); let got = 0, bad = false;
      req.on('data', d => { got += d.length; if (got > want && !bad) { bad = true; req.destroy(); ws.destroy(); } });
      req.pipe(ws);
      ws.on('finish', () => { if (got !== want) return sendJson(res, { ok: false, error: 'Ukuran potongan salah.' }, 400); const mm = getMeta(meta.id); if (!mm.got.includes(i)) { mm.got.push(i); putMeta(mm); } sendJson(res, { ok: true }); });
      ws.on('error', () => { if (!res.headersSent) sendJson(res, { ok: false, error: 'Gagal menulis.' }, 500); });
      return;
    }
    if ((m = /^\/api\/finish\/(\w{8})$/.exec(p)) && req.method === 'POST') {
      const meta = idOk(m[1]) && getMeta(m[1]); if (!meta) return sendJson(res, { ok: false, error: 'Tidak ditemukan.' }, 404);
      if (!eq(sha(req.headers['x-owner'] || ''), meta.ownerHash)) return sendJson(res, { ok: false, error: 'Bukan pemilik.' }, 403);
      const n = Math.ceil(meta.size / CHUNK); if (new Set(meta.got).size !== n || fs.statSync(fp(meta.id) + '.part').size !== meta.size) return sendJson(res, { ok: false, error: 'Potongan belum lengkap.' }, 409);
      fs.renameSync(fp(meta.id) + '.part', fp(meta.id)); meta.ready = true; meta.got = []; putMeta(meta);
      return sendJson(res, { ok: true, url: baseUrl(req) + '/f/' + meta.id });
    }
    if ((m = /^\/api\/f\/(\w{8})$/.exec(p)) && req.method === 'DELETE') {
      const meta = idOk(m[1]) && getMeta(m[1]); if (!meta) return sendJson(res, { ok: true });
      if (!eq(sha(req.headers['x-owner'] || ''), meta.ownerHash)) return sendJson(res, { ok: false, error: 'Bukan pemilik.' }, 403);
      wipe(meta.id); return sendJson(res, { ok: true });
    }
    /* --- sisi penerima --- */
    if ((m = /^\/f\/(\w{8})$/.exec(p)) && req.method === 'GET') {
      const meta = idOk(m[1]) && getMeta(m[1]);
      if (!meta || !meta.ready) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Link tidak ditemukan.'); }
      if (expired(meta)) { wipe(meta.id); res.writeHead(410, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Link sudah kedaluwarsa.'); }
      const nonce = crypto.randomBytes(12).toString('base64');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` });
      return res.end(landing(meta, nonce));
    }
    if ((m = /^\/api\/(step|start|unlock)\/(\w{8})$/.exec(p)) && req.method === 'POST') {
      const meta = idOk(m[2]) && getMeta(m[2]); if (!meta || !meta.ready || expired(meta)) return sendJson(res, { ok: false, error: 'Link tidak tersedia.' }, 404);
      const b = await readJson(req), now = Date.now();
      if (m[1] === 'step' && meta.mode === 'social') { const i = Math.floor(+b.i); if (!(i >= 0 && i < meta.tasks.length)) return sendJson(res, { ok: false }, 400); return sendJson(res, { ok: true, proof: { i, ts: now, sig: hmac('step|' + meta.id + '|' + i + '|' + now) } }); }
      if (m[1] === 'start' && meta.mode === 'taps') return sendJson(res, { ok: true, proof: { ts: now, sig: hmac('tap|' + meta.id + '|' + now) } });
      if (m[1] === 'unlock') {
        if (limited('un' + meta.id + ip, 10, 600e3)) return sendJson(res, { ok: false, error: 'Terlalu banyak percobaan. Coba lagi nanti.' }, 429);
        if (meta.mode === 'plain') return sendJson(res, { ok: true, token: tokenFor(meta.id) });
        if (meta.mode === 'password') { if (eq(hashPw(b.password || '', meta.salt), meta.pw)) return sendJson(res, { ok: true, token: tokenFor(meta.id) }); return sendJson(res, { ok: false, error: 'Password salah.' }, 403); }
        if (meta.mode === 'social') {
          const seen = new Set(), ps = Array.isArray(b.proofs) ? b.proofs : [];
          for (const x of ps) { if (!x || !(x.i >= 0 && x.i < meta.tasks.length) || !eq(x.sig || '', hmac('step|' + meta.id + '|' + x.i + '|' + x.ts)) || now - x.ts < meta.wait * 1000 - 600 || now - x.ts > 3600e3) return sendJson(res, { ok: false, error: 'Langkah belum selesai. Ulangi tombolnya.' }, 403); seen.add(x.i); }
          return seen.size === meta.tasks.length ? sendJson(res, { ok: true, token: tokenFor(meta.id) }) : sendJson(res, { ok: false, error: 'Selesaikan semua langkah.' }, 403);
        }
        if (meta.mode === 'taps') { const x = b.proof; if (x && eq(x.sig || '', hmac('tap|' + meta.id + '|' + x.ts)) && now - x.ts >= meta.secs * 1000 - 600 && now - x.ts < 3600e3) return sendJson(res, { ok: true, token: tokenFor(meta.id) }); return sendJson(res, { ok: false, error: 'Hitungan belum selesai.' }, 403); }
      }
      return sendJson(res, { ok: false }, 400);
    }
    if ((m = /^\/([dv])\/(\w{8})$/.exec(p)) && (req.method === 'GET' || req.method === 'HEAD')) {
      const meta = idOk(m[2]) && getMeta(m[2]); if (!meta || !meta.ready) return sendJson(res, { ok: false, error: 'Tidak ditemukan.' }, 404);
      if (expired(meta)) { wipe(meta.id); return sendJson(res, { ok: false, error: 'Kedaluwarsa.' }, 410); }
      if (meta.mode !== 'plain' && !tokenOk(meta.id, u.searchParams.get('k'))) { res.writeHead(302, { Location: '/f/' + meta.id }); return res.end(); }
      return sendFile(req, res, meta, m[1] === 'v');
    }
    sendJson(res, { ok: false, error: 'Tidak ditemukan.' }, 404);
  } catch (e) { if (!res.headersSent) sendJson(res, { ok: false, error: 'Kesalahan server.' }, 500); else res.destroy(); }
});

/* bersih-bersih: link kedaluwarsa dan upload terbengkalai (>24 jam) */
setInterval(() => { for (const f of fs.readdirSync(DATA)) { if (!f.endsWith('.json')) continue; const m = getMeta(f.slice(0, -5)); if (m && ((m.expires && Date.now() > m.expires) || (!m.ready && Date.now() - m.created > 864e5))) wipe(m.id); } }, 3600e3).unref();
function banner(url) {
  const line = '─'.repeat(58);
  console.log('\n' + line + '\n  SERVER UPLOAD LINK SIAP\n' + line);
  console.log('  Alamat server : ' + url + '\n  Kunci upload  : ' + KEY);
  console.log('\n  KODE PENGATURAN (tempel satu kali di kolom server pada aplikasi):\n\n    ' + url + '#' + KEY + '\n' + line + '\n');
}
function lanIps() { const o = []; try { for (const l of Object.values(os.networkInterfaces())) for (const a of l || []) if (a.family === 'IPv4' && !a.internal) o.push(a.address); } catch (_) { /* Android/Termux melarang membaca daftar jaringan; abaikan */ } return o; }
function startTunnel() {
  let child;
  try { child = spawn('cloudflared', ['tunnel', '--url', 'http://127.0.0.1:' + PORT, '--no-autoupdate'], { stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (_) { child = null; }
  const fail = () => { console.log('cloudflared belum terpasang, jadi link HTTPS otomatis tidak aktif. Lihat README.txt (bagian "Link HTTPS gratis").'); banner('http://localhost:' + PORT); };
  if (!child) return fail();
  let found = false;
  child.on('error', () => { if (!found) fail(); });
  const onData = d => { const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i.exec(String(d)); if (m && !found) { found = true; publicOverride = m[0]; banner(m[0]); } };
  child.stdout.on('data', onData); child.stderr.on('data', onData);
  child.on('exit', () => { if (found) console.log('Tunnel Cloudflare berhenti. Jalankan ulang server untuk mendapatkan alamat baru (alamat tunnel gratis berubah tiap start).'); });
  const stop = () => { try { child.kill(); } catch (_) { /* abaikan */ } };
  process.on('exit', stop); process.on('SIGINT', () => { stop(); process.exit(0); }); process.on('SIGTERM', () => { stop(); process.exit(0); });
}
process.on('uncaughtException', e => console.error('Kesalahan tak terduga (server tetap jalan):', e && e.message || e));
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? 'Port ' + PORT + ' sudah dipakai. Tutup server lama atau jalankan dengan PORT=8789 (nomor lain).' : 'Server gagal start: ' + e.message); process.exit(1); });
server.listen(PORT, () => {
  console.log('Upload Link jalan di port ' + PORT + ' | data: ' + DATA + ' | batas file: ' + fmtB(MAX));
  if (process.env.PUBLIC_URL) return banner(process.env.PUBLIC_URL.replace(/\/+$/, ''));
  if (process.env.TUNNEL === '1') return startTunnel();
  banner('http://localhost:' + PORT);
  const ips = lanIps(); if (ips.length) console.log('  Satu Wi-Fi, tanpa HTTPS: ' + ips.map(i => 'http://' + i + ':' + PORT).join(' , ') + '  (hanya jika aplikasi dibuka lewat http://, bukan https://)\n');
});
