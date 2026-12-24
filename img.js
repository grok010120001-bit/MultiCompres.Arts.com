/* Kompresor gambar: ukuran file mengecil, resolusi (lebar x tinggi) tetap, file asli tidak diubah */
const IMG = (() => {
  const RAW = /\.(cr2|cr3|nef|arw|dng|orf|rw2|raf|pef|srw)$/i;
  const EXT = /\.(png|jpe?g|webp|avif|gif|svg|hei[cf]|tiff?|psd|cr2|cr3|nef|arw|dng|orf|rw2|raf|pef|srw)$/i;
  const cv = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const blobOf = (c, type, q) => new Promise(r => c.toBlob(r, type, q));
  const fromRGBA = (w, h, d) => { const c = cv(w, h); c.getContext('2d').putImageData(new ImageData(d, w, h), 0, 0); return c; };
  async function native(blob) {
    const b = await createImageBitmap(blob), c = cv(b.width, b.height), x = c.getContext('2d');
    if (!x) throw new Error('Gambar terlalu besar untuk browser ini');
    x.drawImage(b, 0, 0); b.close(); return c;
  }
  async function inflate(u) { return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); }
  function packbits(s, out, o) {
    for (let i = 0; i < s.length;) { let n = s[i++]; if (n < 128) { n++; out.set(s.subarray(i, i + n), o); i += n; o += n; } else if (n > 128) { n = 257 - n; out.fill(s[i++], o, o + n); o += n; } }
    return o;
  }
  function lzw(s) {
    const out = []; let tab, bits, pos = 0, prev = null;
    const read = () => { let v = 0; for (let i = 0; i < bits; i++, pos++) v = v << 1 | (s[pos >> 3] >> (7 - pos % 8) & 1); return v; };
    const reset = () => { tab = []; for (let i = 0; i < 256; i++) tab[i] = [i]; tab.length = 258; bits = 9; prev = null; };
    reset();
    while (pos + bits <= s.length * 8) {
      const c = read(); if (c === 257) break; if (c === 256) { reset(); continue; }
      const e = tab[c] || prev.concat(prev[0]); for (const v of e) out.push(v);
      if (prev) tab.push(prev.concat(e[0])); prev = e;
      if (tab.length >= (1 << bits) - 1 && bits < 12) bits++;
    }
    return out;
  }
  async function tiff(u) {
    const dv = new DataView(u.buffer), le = u[0] === 73, g16 = o => dv.getUint16(o, le), g32 = o => dv.getUint32(o, le);
    const ifd = g32(4), t = {};
    for (let i = 0, n = g16(ifd); i < n; i++) {
      const e = ifd + 2 + i * 12, sz = g16(e + 2) === 3 ? 2 : 4, c = g32(e + 4), at = c * sz > 4 ? g32(e + 8) : e + 8;
      t[g16(e)] = Array.from({ length: Math.min(c, 100000) }, (_, k) => sz === 2 ? g16(at + k * 2) : g32(at + k * 4));
    }
    const w = t[256][0], h = t[257][0], comp = (t[259] || [1])[0], ph = (t[262] || [2])[0], spp = (t[277] || [1])[0], rps = (t[278] || [h])[0];
    if (!t[273] || (t[258] || [1])[0] !== 8 || ![0, 1, 2].includes(ph) || (t[284] || [1])[0] !== 1 || ![1, 5, 8, 32773].includes(comp)) throw new Error('Jenis TIFF ini belum didukung');
    const d = new Uint8ClampedArray(w * h * 4), row = w * spp;
    for (let s = 0; s < t[273].length; s++) {
      let p = u.subarray(t[273][s], t[273][s] + t[279][s]); const rows = Math.min(rps, h - s * rps);
      if (comp === 5) p = lzw(p); else if (comp === 8) p = await inflate(p); else if (comp === 32773) { const o = new Uint8Array(row * rows); packbits(p, o, 0); p = o; }
      for (let y = 0; y < rows; y++) {
        const r = Array.prototype.slice.call(p, y * row, (y + 1) * row);
        if ((t[317] || [1])[0] === 2) for (let i = spp; i < row; i++) r[i] = (r[i] + r[i - spp]) & 255;
        for (let x = 0; x < w; x++) {
          const i = x * spp, j = ((s * rps + y) * w + x) * 4, v = ph === 0 ? 255 - r[i] : r[i];
          d[j] = v; d[j + 1] = ph === 2 ? r[i + 1] : v; d[j + 2] = ph === 2 ? r[i + 2] : v; d[j + 3] = ph === 2 && spp > 3 ? r[i + 3] : 255;
        }
      }
    }
    return fromRGBA(w, h, d);
  }
  function psd(u) {
    const dv = new DataView(u.buffer), ch = dv.getUint16(12), h = dv.getUint32(14), w = dv.getUint32(18), mode = dv.getUint16(24);
    if (dv.getUint16(4) !== 1 || dv.getUint16(22) !== 8 || (mode !== 3 && mode !== 1)) throw new Error('Hanya PSD 8-bit RGB/Grayscale');
    let o = 26; for (let i = 0; i < 3; i++) o += 4 + dv.getUint32(o);
    const comp = dv.getUint16(o), n = w * h, all = new Uint8Array(n * ch); o += 2;
    if (comp === 0) all.set(u.subarray(o, o + n * ch));
    else if (comp === 1) { let p = o + ch * h * 2, q = 0; for (let i = 0; i < ch * h; i++) { const len = dv.getUint16(o + i * 2); q = packbits(u.subarray(p, p + len), all, q); p += len; } }
    else throw new Error('Kompresi PSD ini belum didukung');
    const d = new Uint8ClampedArray(n * 4), rgb = mode === 3;
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) d[i * 4 + k] = all[(rgb ? k * n : 0) + i]; d[i * 4 + 3] = rgb && ch > 3 ? all[3 * n + i] : 255; }
    return fromRGBA(w, h, d);
  }
  /* RAW: ambil pratinjau JPEG terbesar yang tertanam di file */
  async function raw(u) {
    let best = null;
    for (let i = 0, tries = 0; i < u.length - 3 && tries < 40; i++) {
      if (u[i] !== 255 || u[i + 1] !== 216 || u[i + 2] !== 255) continue;
      tries++;
      try { const c = await native(new Blob([u.subarray(i)], { type: 'image/jpeg' })); if (!best || c.width * c.height > best.width * best.height) best = c; } catch (e) { /* bukan JPEG biasa */ }
    }
    if (!best) throw new Error('Tidak ada pratinjau JPEG di dalam file RAW ini');
    return best;
  }
  async function compress(file, o, prog) {
    const name = file.name, ext = (name.split('.').pop() || '').toLowerCase(), warns = [];
    const done = (blob, e, info) => ({ blob, ext: e, info, warns });
    const keep = msg => { warns.push(msg); return done(file, ext, 'Sama dengan asli'); };
    prog(0.1);
    if (ext === 'svg') {
      const s = (await file.text()).replace(/<!--[\s\S]*?-->/g, '').replace(/<metadata[\s\S]*?<\/metadata>/gi, '').replace(/>\s*[\r\n]\s*</g, '><').trim();
      const b = new Blob([s], { type: 'image/svg+xml' });
      if (o.target && b.size > o.target) warns.push('SVG hanya dirapikan (tetap vektor), target ukuran tidak tercapai');
      return b.size < file.size ? done(b, 'svg', 'SVG dirapikan') : keep('SVG sudah ringkas');
    }
    if (o.target && file.size <= o.target) return keep('File sudah di bawah target');
    const u = new Uint8Array(await file.arrayBuffer());
    if (ext === 'gif') {
      let frames = 0; for (let i = 0; i < u.length - 2; i++) if (u[i] === 33 && u[i + 1] === 249 && u[i + 2] === 4) frames++;
      if (frames > 1) return keep('GIF animasi belum bisa dikompres tanpa merusak animasinya');
    }
    let c;
    if (ext === 'psd') c = psd(u);
    else if (RAW.test(name)) { c = await raw(u); warns.push('RAW diambil dari pratinjau JPEG: ' + c.width + '×' + c.height + ', bisa lebih kecil dari sensor asli'); }
    else {
      try { c = await native(file); }
      catch (e) {
        if (/^tiff?$/.test(ext)) c = await tiff(u);
        else throw new Error(/^hei/.test(ext) ? 'Browser ini belum bisa membuka HEIC. Coba di Safari (iPhone/Mac).' : 'Browser ini tidak bisa membuka gambar tersebut');
      }
    }
    prog(0.4);
    const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let alpha = false; for (let i = 3; i < px.length; i += 4) if (px[i] < 255) { alpha = true; break; }
    let type = o.fmt === 'auto' ? (ext === 'png' || ext === 'gif' || alpha ? 'webp' : /^jpe?g$/.test(ext) ? 'jpeg' : ext === 'webp' || ext === 'avif' ? ext : 'jpeg') : o.fmt;
    const test = await blobOf(cv(1, 1), 'image/' + type, 0.8);
    if (!test || test.type !== 'image/' + type) { warns.push('Browser ini tidak bisa menyimpan ' + type.toUpperCase() + ', dipakai format lain'); type = type === 'jpeg' || !alpha ? 'jpeg' : 'png'; }
    if (type === 'jpeg' && alpha) { const x = c.getContext('2d'); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); warns.push('JPG tidak punya transparansi: latar dibuat putih'); }
    const Q = { high: 0.92, good: 0.82, small: 0.7 }[o.level];
    let out = await blobOf(c, 'image/' + type, Q), q = Q;
    if (o.target && out.size > o.target && type !== 'png') {
      let lo = 0.5, hi = Q, fit = null;
      for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2, b = await blobOf(c, 'image/' + type, m); if (b.size <= o.target) { fit = b; lo = m; q = m; } else hi = m; prog(0.5 + i * 0.07); }
      out = fit || await blobOf(c, 'image/' + type, q = 0.5);
    }
    if (!out) throw new Error('Gagal membuat gambar (mungkin terlalu besar)');
    if (o.target && out.size > o.target) warns.push('Target tidak tercapai tanpa menurunkan resolusi/kualitas terlalu jauh');
    if (out.size >= file.size && (o.fmt === 'auto' || type === ext)) return keep('Hasil tidak lebih kecil, file asli dipertahankan');
    return done(out, type === 'jpeg' ? 'jpg' : type, c.width + '×' + c.height + ' · ' + type.toUpperCase() + (type === 'png' ? ' lossless' : ' ' + Math.round(q * 100) + '%'));
  }
  function mount(L) {
    const el = document.getElementById('cardImg'); if (el.dataset.lang === L('id', 'en')) return; el.dataset.lang = L('id', 'en');
    el.innerHTML = `<h3>${L('Pengaturan gambar', 'Image settings')}</h3>
      <label class="flab">${L('Kualitas', 'Quality')}</label><select id="imgLv"><option value="high">${L('Sangat bagus', 'Very high')}</option><option value="good" selected>${L('Bagus', 'Good')}</option><option value="small">${L('Lebih kecil', 'Smaller')}</option></select>
      <label class="flab">${L('Format hasil', 'Output format')}</label><select id="imgFmt"><option value="auto">${L('Otomatis', 'Auto')}</option><option value="jpeg">JPG</option><option value="webp">WebP</option><option value="avif">AVIF</option><option value="png">PNG (lossless)</option></select>
      <label class="flab">${L('Target ukuran maksimal (opsional)', 'Maximum size (optional)')}</label><input id="imgSize" type="number" min="0" step="any"> <select id="imgUnit"><option value="1024">KB</option><option value="1048576">MB</option><option value="1073741824">GB</option></select>
      <div class="note">${L('Resolusi tidak diubah dan file asli tetap aman. Metadata (EXIF) tidak ikut disalin.', 'Resolution is unchanged and originals are untouched. Metadata (EXIF) is not copied.')}</div>`;
  }
  const opts = () => { const v = id => document.getElementById(id).value; return { level: v('imgLv'), fmt: v('imgFmt'), target: (+v('imgSize') || 0) * +v('imgUnit') }; };
  return { EXT, compress, mount, opts };
})();
