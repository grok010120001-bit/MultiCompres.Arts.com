/* MultiCompres.Arts — kompresi dokumen (tanpa mengubah teks/tata letak) */
(function () {
'use strict';
const D = window.__docs;
const LV = { light: { max: 2600, q: .86 }, medium: { max: 1800, q: .72 }, high: { max: 1200, q: .55 }, max: { max: 850, q: .42 } };
D.LEVELS = ['light', 'medium', 'high', 'max'];

/* TIFF tanpa kompresi (8-bit gray/RGB/RGBA) → ImageData; browser tidak bisa membaca TIFF sendiri */
function decodeTiff(u) {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), le = u[0] === 0x49, g16 = o => dv.getUint16(o, le), g32 = o => dv.getUint32(o, le);
  const ifd = g32(4), n = g16(ifd), tg = {};
  for (let i = 0; i < n; i++) { const o = ifd + 2 + i * 12, ty = g16(o + 2), cnt = g32(o + 4), sz = ty === 3 ? 2 : ty === 4 ? 4 : 1, vo = cnt * sz <= 4 ? o + 8 : g32(o + 8); const vals = []; for (let k = 0; k < cnt && k < 4096; k++) vals.push(ty === 3 ? g16(vo + k * 2) : ty === 4 ? g32(vo + k * 4) : dv.getUint8(vo + k)); tg[g16(o)] = vals; }
  const W = tg[256][0], H = tg[257][0], comp = tg[259] ? tg[259][0] : 1, ph = tg[262] ? tg[262][0] : 2, spp = tg[277] ? tg[277][0] : 1, bits = tg[258] ? tg[258][0] : 8;
  if (comp !== 1 || bits !== 8 || (tg[284] && tg[284][0] === 2) || ![1, 3, 4].includes(spp) || (ph !== 0 && ph !== 1 && ph !== 2)) return null;
  const offs = tg[273], cnts = tg[279]; const raw = new Uint8Array(W * H * spp); let p = 0;
  for (let i = 0; i < offs.length && p < raw.length; i++) { const len = Math.min(cnts ? cnts[i] : raw.length, raw.length - p); raw.set(u.subarray(offs[i], offs[i] + len), p); p += len; }
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let i = 0, j = 0; i < W * H; i++, j += 4) { if (spp === 1) { const v = ph === 0 ? 255 - raw[i] : raw[i]; rgba[j] = rgba[j + 1] = rgba[j + 2] = v; rgba[j + 3] = 255; } else { rgba[j] = raw[i * spp]; rgba[j + 1] = raw[i * spp + 1]; rgba[j + 2] = raw[i * spp + 2]; rgba[j + 3] = spp === 4 ? raw[i * 4 + 3] : 255; } }
  return new ImageData(rgba, W, H);
}
function a85(u) {
  const out = []; let grp = [];
  for (let i = 0; i < u.length; i++) {
    const c = u[i]; if (c === 126) break; if (c <= 32) continue;
    if (c === 122 && !grp.length) { out.push(0, 0, 0, 0); continue; }
    if (c < 33 || c > 117) continue; grp.push(c - 33);
    if (grp.length === 5) { let v = 0; for (const g of grp) v = v * 85 + g; out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); grp = []; }
  }
  if (grp.length > 1) { const n = grp.length; while (grp.length < 5) grp.push(84); let v = 0; for (const g of grp) v = v * 85 + g; const b = [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; out.push(...b.slice(0, n - 1)); }
  return Uint8Array.from(out);
}
function ahex(u) { let s = String.fromCharCode.apply(null, Array.from(u.subarray(0, Math.min(u.length, 1 << 20)))); s = s.replace(/[^0-9a-fA-F>]/g, ''); const e = s.indexOf('>'); if (e >= 0) s = s.slice(0, e); if (s.length % 2) s += '0'; const o = new Uint8Array(s.length / 2); for (let i = 0; i < o.length; i++) o[i] = parseInt(s.substr(i * 2, 2), 16); return o; }

/* encode ulang gambar mentah → {data,type,w,h} atau null jika tidak lebih kecil */
async function recode(bytes, lv, opt) {
  opt = opt || {};
  const kind = D.imgKind(bytes);
  let bmp; try { if (kind === 'tiff') { const id = decodeTiff(bytes); if (!id) return null; bmp = await createImageBitmap(id); } else bmp = await createImageBitmap(new Blob([bytes])); } catch (e) { return null; }
  const w0 = bmp.width, h0 = bmp.height, sc = Math.min(1, lv.max / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * sc)), h = Math.max(1, Math.round(h0 * sc));
  const c = D.canvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
  let alpha = false;
  if (kind === 'png' || kind === 'gif' || kind === 'webp') {
    x.drawImage(bmp, 0, 0, w, h);
    const px = x.getImageData(0, 0, w, h).data; for (let i = 3; i < px.length; i += 4 * 7) if (px[i] < 250) { alpha = true; break; }
    if (alpha) { for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { alpha = true; break; } }
  }
  if (alpha || opt.keepAlpha) {
    if (sc >= 1) return null;                         /* transparan & tidak diperkecil: biarkan */
    c.getContext('2d').clearRect(0, 0, w, h); c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const b = await D.canvasBlob(c, 'image/png'); const u = new Uint8Array(await b.arrayBuffer());
    return u.length < bytes.length * .95 ? { data: u, type: 'png', w, h } : null;
  }
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(bmp, 0, 0, w, h);
  const b = await D.canvasBlob(c, 'image/jpeg', lv.q); const u = new Uint8Array(await b.arrayBuffer());
  if (u.length < bytes.length * (kind === 'jpeg' ? .96 : .85)) return { data: u, type: 'jpeg', w, h };
  return null;
}
D.recode = recode;

/* ---------------- OOXML ---------------- */
D.compressOoxml = async function (u8, lvName, ctrl, onProg) {
  const lv = LV[lvName] || LV.medium; const z = await D.unzip(u8);
  const names = z.names.filter(n => !n.endsWith('/')); const ren = new Map(); const out = new Map();
  let i = 0;
  for (const n of names) {
    if (ctrl && ctrl.cancelled) throw Object.assign(new Error('Dibatalkan'), { cancel: true });
    if (onProg) await onProg(.05 + .8 * (i++ / names.length));
    const data = await z.read(n);
    if (/^docProps\/thumbnail\./i.test(n)) { out.set(n, null); continue; }
    if (/\/media\/[^/]+\.(jpe?g|png|bmp|tiff?|gif)$/i.test(n)) {
      let r = null; try { r = await recode(data, lv); } catch (e) { r = null; }
      if (r) {
        const ext = n.slice(n.lastIndexOf('.') + 1).toLowerCase(), want = r.type === 'jpeg' ? 'jpg' : 'png';
        let nn = n;
        if (!(r.type === 'jpeg' && /^jpe?g$/.test(ext)) && !(r.type === 'png' && ext === 'png')) { nn = n.slice(0, n.lastIndexOf('.') + 1) + want; ren.set(n, nn); }
        out.set(nn === n ? n : nn, r.data); if (nn !== n) out.set(n, null);
        continue;
      }
    }
    out.set(n, data);
  }
  /* perbarui relasi untuk berkas yang diganti nama, buang relasi thumbnail */
  const final = [];
  for (const [n, data] of out) {
    if (data === null) continue;
    let d = data;
    if (/\.rels$/i.test(n) || n === '[Content_Types].xml') {
      let t = D.dec.decode(d);
      for (const [o, nw] of ren) { const bo = o.split('/').pop(), bn = nw.split('/').pop(); t = t.split('/' + bo + '"').join('/' + bn + '"'); }
      if (n === '_rels/.rels') t = t.replace(/<Relationship\b[^>]*thumbnail[^>]*\/>/gi, '');
      if (n === '[Content_Types].xml' && ren.size && !/Extension="jpg"/i.test(t)) t = t.replace(/<Default /, '<Default Extension="jpg" ContentType="image/jpeg"/><Default ');
      d = D.enc.encode(t);
    }
    const store = /\.(jpe?g|png|gif|mp4|mp3|zip|odttf|docx|xlsx|pptx|bin)$/i.test(n);
    final.push({ name: n, data: d, store });
  }
  final.sort((a, b) => (a.name === '[Content_Types].xml' ? -1 : b.name === '[Content_Types].xml' ? 1 : 0));
  const mime = z.has('word/document.xml') ? D.MIME.docx : z.has('ppt/presentation.xml') ? D.MIME.pptx : D.MIME.xlsx;
  return D.zip(final, mime);
};

/* ---------------- PDF ---------------- */
function unfilter(data, w, h, bpp) {            /* PNG predictor (10–15) */
  const row = w * bpp, out = new Uint8Array(row * h); let p = 0;
  for (let y = 0; y < h; y++) {
    const f = data[p++], o = y * row, pr = o - row;
    for (let x = 0; x < row; x++) {
      const v = data[p++] || 0, a = x >= bpp ? out[o + x - bpp] : 0, b = y ? out[pr + x] : 0, c = (y && x >= bpp) ? out[pr + x - bpp] : 0; let r;
      switch (f) { case 0: r = v; break; case 1: r = v + a; break; case 2: r = v + b; break; case 3: r = v + ((a + b) >> 1); break; case 4: { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); break; } default: r = v; }
      out[o + x] = r & 255;
    }
  }
  return out;
}
D.compressPdf = async function (u8, lvName, ctrl, onProg) {
  const P = await D.need('pdflib'); const { PDFDocument, PDFName, PDFRawStream, PDFDict, PDFArray, PDFRef, PDFNumber, PDFStream } = P;
  const lv = LV[lvName] || LV.medium;
  let pdf;
  try { pdf = await PDFDocument.load(u8, { updateMetadata: false, throwOnInvalidObject: false }); }
  catch (e) { if (/encrypt/i.test(e.message)) D.fail('PDF ini terenkripsi/dikunci. Buka kuncinya dulu.'); throw e; }
  const ctx = pdf.context, N = n => PDFName.of(n);
  const objs = ctx.enumerateIndirectObjects(); let k = 0, saved = 0;
  const maskRefs = new Set();                    /* SMask/Mask harus tetap DeviceGray: jangan diubah jadi JPEG RGB */
  for (const [, o2] of objs) if (o2 instanceof PDFRawStream) for (const key of ['SMask', 'Mask']) { const m = o2.dict.get(N(key)); if (m instanceof PDFRef) maskRefs.add(m.tag); }
  for (const [ref, obj] of objs) {
    if (ctrl && ctrl.cancelled) throw Object.assign(new Error('Dibatalkan'), { cancel: true });
    if (onProg && (k++ % 8 === 0)) { await onProg(.05 + .75 * (k / Math.max(1, objs.length))); }
    if (!(obj instanceof PDFRawStream) || maskRefs.has(ref.tag)) continue;
    const dict = obj.dict; const st = dict.lookup(N('Subtype')); if (!st || st.toString() !== '/Image') continue;
    if (dict.has(N('Mask')) || dict.lookup(N('ImageMask'))) continue;
    const f = dict.lookup(N('Filter')); let chain = [];
    if (f instanceof PDFName) chain = [f.toString()]; else if (f instanceof PDFArray) for (let i = 0; i < f.size(); i++) chain.push(f.lookup(i).toString());
    const W = dict.lookup(N('Width')).asNumber(), H = dict.lookup(N('Height')).asNumber(); if (W * H < 6000) continue;
    let src = null;
    try {
      let data = obj.contents, idx = 0;
      while (idx < chain.length && (chain[idx] === '/ASCII85Decode' || chain[idx] === '/A85' || chain[idx] === '/ASCIIHexDecode' || chain[idx] === '/AHx')) { data = /85/.test(chain[idx]) ? a85(data) : ahex(data); idx++; }
      const last = chain[idx], rest = chain.length - idx;
      if (rest === 1 && (last === '/DCTDecode' || last === '/DCT')) src = data;
      else if (rest === 1 && (last === '/FlateDecode' || last === '/Fl') && dict.lookup(N('BitsPerComponent')) && dict.lookup(N('BitsPerComponent')).asNumber() === 8) {
        const cs = dict.lookup(N('ColorSpace')); let comps = 0, pal = null;
        if (cs instanceof PDFName) comps = cs.toString() === '/DeviceRGB' ? 3 : cs.toString() === '/DeviceGray' ? 1 : 0;
        else if (cs instanceof PDFArray) {
          const t0 = cs.lookup(0).toString();
          if (t0 === '/ICCBased') { const s = cs.lookup(1); comps = s.dict.lookup(N('N')).asNumber(); }
          else if (t0 === '/Indexed') { const base = cs.lookup(1); const bn = base instanceof PDFName ? base.toString() : ''; if (bn === '/DeviceRGB') { const lk = cs.lookup(3); pal = lk.contents ? lk.contents : lk.asBytes ? lk.asBytes() : null; comps = 1; } }
          else if (t0 === '/CalRGB') comps = 3; else if (t0 === '/CalGray') comps = 1;
        }
        if (comps === 1 || comps === 3) {
          let raw = await D.inflate(data); let dp = dict.lookup(N('DecodeParms')); if (dp instanceof PDFArray) dp = dp.lookup(idx);
          let pred = 1; if (dp instanceof PDFDict) { const pv = dp.lookup(N('Predictor')); pred = pv ? pv.asNumber() : 1; }
          if (pred >= 10) raw = unfilter(raw, W, H, comps); else if (pred !== 1) raw = null;
          if (raw && raw.length >= W * H * comps) {
            const rgba = new Uint8ClampedArray(W * H * 4);
            for (let i = 0, j = 0; i < W * H; i++, j += 4) {
              if (pal) { const pi = raw[i] * 3; rgba[j] = pal[pi]; rgba[j + 1] = pal[pi + 1]; rgba[j + 2] = pal[pi + 2]; }
              else if (comps === 3) { rgba[j] = raw[i * 3]; rgba[j + 1] = raw[i * 3 + 1]; rgba[j + 2] = raw[i * 3 + 2]; }
              else { rgba[j] = rgba[j + 1] = rgba[j + 2] = raw[i]; }
              rgba[j + 3] = 255;
            }
            const c = D.canvas(W, H); c.getContext('2d').putImageData(new ImageData(rgba, W, H), 0, 0);
            const b = await D.canvasBlob(c, 'image/png'); src = new Uint8Array(await b.arrayBuffer());
          }
        }
      }
    } catch (e) { src = null; }
    if (!src) continue;
    /* gambar ber-SMask jangan dijadikan JPEG besar-kecil tak jelas: tetap boleh (SMask terpisah) */
    const r = await recode(src, lv, { forceJpeg: true });
    if (!r || r.type !== 'jpeg') continue;
    if (r.data.length >= obj.contents.length * .92) continue;
    const nd = ctx.obj({}); for (const [key, val] of dict.entries()) { const kn = key.toString(); if (['/Length', '/Filter', '/DecodeParms', '/Decode', '/ColorSpace', '/Width', '/Height', '/BitsPerComponent', '/SMaskInData', '/Intent'].includes(kn)) continue; nd.set(key, val); }
    nd.set(N('Type'), N('XObject')); nd.set(N('Subtype'), N('Image')); nd.set(N('Width'), PDFNumber.of(r.w)); nd.set(N('Height'), PDFNumber.of(r.h)); nd.set(N('ColorSpace'), N('DeviceRGB')); nd.set(N('BitsPerComponent'), PDFNumber.of(8)); nd.set(N('Filter'), N('DCTDecode'));
    saved += obj.contents.length - r.data.length;
    ctx.assign(ref, PDFRawStream.of(nd, r.data));
  }
  /* buang objek yang tidak terjangkau dari katalog */
  if (onProg) await onProg(.85);
  try {
    const seen = new Set(); const stack = [];
    const push = o => { if (o instanceof PDFRef) { if (!seen.has(o.tag)) { seen.add(o.tag); stack.push(ctx.lookup(o)); } } else if (o) stack.push(o); };
    push(ctx.trailerInfo.Root); push(ctx.trailerInfo.Info); push(ctx.trailerInfo.Encrypt);
    while (stack.length) {
      const o = stack.pop(); if (!o) continue;
      if (o instanceof PDFDict) for (const v of o.values()) push(v);
      else if (o instanceof PDFArray) for (let i = 0; i < o.size(); i++) push(o.get(i));
      else if (o instanceof PDFStream) for (const v of o.dict.values()) push(v);
    }
    for (const [ref] of ctx.enumerateIndirectObjects()) if (!seen.has(ref.tag)) ctx.delete(ref);
  } catch (e) { /* abaikan; simpan apa adanya */ }
  if (lvName === 'high' || lvName === 'max') { try { const cat = pdf.catalog; cat.delete(N('Metadata')); for (const pg of pdf.getPages()) { pg.node.delete(N('Thumb')); pg.node.delete(N('PieceInfo')); } } catch (e) { /* abaikan */ } }
  const bytes = await pdf.save({ useObjectStreams: true, addDefaultPage: false });
  return new Blob([bytes], { type: 'application/pdf' });
};

/* PDF → render tiap halaman jadi JPEG + lapisan teks tak terlihat (teks tetap bisa dicari/disalin) */
D.compressPdfRaster = async function (u8, o, ctrl, onProg) {
  const dpi = o.dpi || 110, q = o.q || .6;
  const lib = await D.need('pdfjs'); await D.need('fonts');
  const pdf = await lib.getDocument({ data: u8.slice(), isEvalSupported: false }).promise;
  const doc = { pages: [] };
  for (let n = 1; n <= pdf.numPages; n++) {
    if (ctrl && ctrl.cancelled) throw Object.assign(new Error('Dibatalkan'), { cancel: true });
    if (onProg) await onProg(.05 + .8 * (n - 1) / pdf.numPages);
    const page = await pdf.getPage(n), vp1 = page.getViewport({ scale: 1 }), sc = dpi / 72, vp = page.getViewport({ scale: sc });
    const cv = document.createElement('canvas'); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: cx, canvas: cv, viewport: vp }).promise;
    const b = await D.canvasBlob(cv, 'image/jpeg', q); const img = new Uint8Array(await b.arrayBuffer());
    const els = [{ k: 'i', x: 0, y: 0, w: vp1.width, h: vp1.height, data: img, type: 'jpeg' }];
    const tc = await page.getTextContent();
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const m = lib.Util.transform(vp1.transform, it.transform), size = Math.hypot(m[0], m[1]) || 10;
      if (Math.abs(m[1]) > .01 * size) continue;
      els.push({ k: 't', x: m[4], y: m[5], s: it.str.replace(/[\uE000-\uF8FF]/g, '\u2022'), fn: 'Arial', size, w: it.width, inv: true });
    }
    doc.pages.push({ w: vp1.width, h: vp1.height, els }); page.cleanup();
  }
  try { await (pdf.loadingTask ? pdf.loadingTask.destroy() : pdf.destroy()); } catch (e) { /* abaikan */ }
  const bytes = await D.makePdf(doc, {});
  return new Blob([bytes], { type: 'application/pdf' });
};
})();
