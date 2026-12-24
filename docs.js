/* MultiCompres.Arts — API dokumen (kompres & konversi PDF · DOCX · PPTX · XLSX), semua di perangkat */
(function () {
'use strict';
window.makeDocs = function (deps) {
  const D = window.__docs, L = deps.L;
  const kindOf = f => {
    const n = (f.name || '').toLowerCase();
    if (/\.pdf$/.test(n) || f.type === 'application/pdf') return 'pdf';
    if (/\.docx$/.test(n)) return 'docx'; if (/\.pptx$/.test(n)) return 'pptx'; if (/\.xlsx$/.test(n)) return 'xlsx';
    if (/\.(doc|ppt|xls)$/.test(n)) return 'legacy';
    return null;
  };
  const legacyMsg = () => L('Format lama (.doc/.xls/.ppt) belum bisa dibaca. Buka di Word/Excel/PowerPoint lalu “Simpan sebagai” .docx/.xlsx/.pptx.', 'Old formats (.doc/.xls/.ppt) cannot be read. Open the file in Word/Excel/PowerPoint and “Save as” .docx/.xlsx/.pptx.');
  const ctlCheck = ctrl => { if (ctrl && ctrl.cancelled) throw Object.assign(new Error('cancel'), { cancel: true }); };
  const warnTxt = w => ({
    chart: L('Grafik/chart tidak bisa digambar ulang; diganti kotak penanda.', 'Charts cannot be redrawn; a placeholder box was used.'),
    textbox: L('Kotak teks/bentuk melayang di DOCX belum dibaca; isinya tidak ikut.', 'Floating text boxes/shapes in DOCX are not read; their content is missing.'),
    shape: L('Sebagian bentuk/gambar vektor tidak didukung dan dilewati.', 'Some shapes/vector drawings are unsupported and skipped.'),
    scan: L('Halaman PDF berupa gambar hasil pindai: hasil berisi gambar halaman, bukan teks (tanpa OCR).', 'PDF pages are scanned images: output holds page images, not text (no OCR).')
  })[w] || w;

  const friendly = e => {
    if (!e || e.cancel) return e; const m = String(e.message || e);
    if (/No PDF header|Failed to parse|invalid PDF|Invalid PDF|XRef|Missing PDF|trailer/i.test(m)) e.message = L('File PDF rusak, terpotong, atau bukan PDF yang valid. Coba unduh/ekspor ulang filenya.', 'The PDF is damaged, truncated or not a valid PDF. Try downloading/exporting it again.');
    else if (/encrypt/i.test(m)) e.message = L('PDF ini terenkripsi/dikunci. Buka kuncinya dulu (cetak ke PDF baru tanpa kata sandi).', 'This PDF is encrypted/locked. Remove the password first (print to a new PDF).');
    else if (/out of memory|Array buffer allocation|Invalid array length/i.test(m)) e.message = L('Memori browser habis untuk file sebesar ini. Tutup tab lain atau proses file satu per satu.', 'The browser ran out of memory for a file this large. Close other tabs or process files one at a time.');
    return e;
  };
  async function compress(file, o, onProg, ctrl) { try { return await compress0(file, o, onProg, ctrl); } catch (e) { throw friendly(e); } }
  async function convert(file, o, onProg, ctrl) { try { return await convert0(file, o, onProg, ctrl); } catch (e) { throw friendly(e); } }
  async function compress0(file, o, onProg, ctrl) {
    const kind = kindOf(file); if (kind === 'legacy') D.fail(legacyMsg()); if (!kind) D.fail(L('Jenis file tidak didukung.', 'Unsupported file type.'));
    D.lang = deps.lang(); const u8 = await D.bytes(file);
    let fellBack = false;
    const run = async (lv) => {
      const rast = () => D.compressPdfRaster(u8, { dpi: ({ light: 150, medium: 120, high: 96, max: 72 })[lv], q: ({ light: .78, medium: .66, high: .55, max: .45 })[lv] }, ctrl, onProg);
      if (kind === 'pdf' && !o.raster) { try { return await D.compressPdf(u8, lv, ctrl, onProg); } catch (e) { if (e && e.cancel || /encrypt|password/i.test(String(e && e.message))) throw e; console.warn('Kompres struktur gagal, pakai mode gambar:', e); fellBack = true; return await rast(); } }
      if (kind === 'pdf') { if (o.raster) return D.compressPdfRaster(u8, { dpi: ({ light: 150, medium: 120, high: 96, max: 72 })[lv], q: ({ light: .78, medium: .66, high: .55, max: .45 })[lv] }, ctrl, onProg); return D.compressPdf(u8, lv, ctrl, onProg); }
      return D.compressOoxml(u8, lv, ctrl, onProg);
    };
    const order = D.LEVELS, start = Math.max(0, order.indexOf(o.level)); let lvUsed = order[start], blob = await run(lvUsed); const target = o.targetBytes || 0; const warns = [];
    if (target) { for (let i = start + 1; i < order.length && blob.size > target; i++) { ctlCheck(ctrl); lvUsed = order[i]; if (onProg) await onProg(.1 + i * .2); blob = await run(lvUsed); } if (blob.size > target) warns.push(L('Target ukuran belum tercapai walau tingkat terkuat dipakai.', 'Target size not reached even at the strongest level.')); }
    let info = kind.toUpperCase() + ' · ' + ({ light: L('Ringan', 'Light'), medium: L('Sedang', 'Medium'), high: L('Tinggi', 'High'), max: L('Maksimal', 'Maximum') })[lvUsed] + (o.raster && kind === 'pdf' ? L(' · halaman jadi gambar, teks tetap bisa dicari', ' · pages as images, text stays searchable') : '');
    if (kind === 'pdf' && !o.raster && !fellBack && blob.size >= file.size * .9 && (lvUsed === 'high' || lvUsed === 'max' || target)) {
      /* PDF berisi teks/vektor saja: tidak ada gambar yang bisa dikecilkan, jadi jadikan gambar agar benar-benar mengecil */
      try { const b2 = await D.compressPdfRaster(u8, { dpi: ({ light: 150, medium: 120, high: 96, max: 72 })[lvUsed], q: ({ light: .78, medium: .66, high: .55, max: .45 })[lvUsed] }, ctrl, onProg); if (b2.size < blob.size * .9) { blob = b2; fellBack = true; } } catch (e) { if (e && e.cancel) throw e; }
    }
    if (fellBack) warns.push(L('Struktur PDF ini tidak bisa dioptimalkan langsung, jadi halamannya dijadikan gambar (teks tetap bisa dicari).', 'This PDF structure could not be optimised directly, so pages were turned into images (text stays searchable).'));
    if (blob.size >= file.size * .98) { warns.push(L('Tidak ada gambar yang bisa dikecilkan di file ini (isinya teks/vektor), jadi file asli dipertahankan. ' + (kind === 'pdf' ? 'Coba tingkat Tinggi/Maksimal atau aktifkan “PDF: jadikan gambar” agar ukurannya turun.' : 'Teks dan tata letak sengaja tidak diubah.'), 'No images in this file can be reduced (it is text/vector), so the original was kept. ' + (kind === 'pdf' ? 'Try High/Maximum or enable “PDF: flatten to images” to shrink it.' : 'Text and layout are intentionally left unchanged.'))); blob = file; }
    return { blob, ext: kind, info, warns };
  }

  async function toDoc(file, kind, o, onProg, ctrl) {
    const u8 = await D.bytes(file);
    if (u8[0] === 0xD0 && u8[1] === 0xCF) D.fail(legacyMsg());
    const prog = async p => { if (onProg) await onProg(p * .6); ctlCheck(ctrl); };
    if (kind === 'pdf') return D.readPdf(u8, {}, prog, ctrl);
    const z = await D.unzip(u8);
    if (kind === 'docx') { if (!z.has('word/document.xml')) D.fail(L('Berkas ini bukan DOCX yang valid.', 'This is not a valid DOCX.')); return D.readDocx(z, prog); }
    if (kind === 'pptx') { if (!z.has('ppt/presentation.xml')) D.fail(L('Berkas ini bukan PPTX yang valid.', 'This is not a valid PPTX.')); return D.readPptx(z, prog); }
    if (!z.has('xl/workbook.xml')) D.fail(L('Berkas ini bukan XLSX yang valid.', 'This is not a valid XLSX.')); return D.readXlsx(z, prog);
  }
  async function convert0(file, o, onProg, ctrl) {
    const kind = kindOf(file); if (kind === 'legacy') D.fail(legacyMsg()); if (!kind) D.fail(L('Jenis file tidak didukung.', 'Unsupported file type.'));
    const to = o.to; if (kind === to) D.fail(L('Format asal dan tujuan sama. Pilih format tujuan lain.', 'Source and target formats are the same. Pick another target.'));
    D.lang = deps.lang();
    const doc = await toDoc(file, kind, o, onProg, ctrl); ctlCheck(ctrl);
    if (onProg) await onProg(.65);
    const base = (file.name || 'dokumen').replace(/\.[^.]+$/, '');
    let blob, mode = null;
    if (to === 'pdf') { const u = await D.makePdf(doc, { title: base }); blob = new Blob([u], { type: D.MIME.pdf }); }
    else if (to === 'pptx') blob = await D.writePptx(doc, { title: base });
    else if (to === 'docx') { mode = o.mode || (kind === 'pptx' ? 'exact' : 'flow'); blob = await D.writeDocx(doc, { title: base, mode }); }
    else if (to === 'xlsx') blob = await D.writeXlsx(doc, { title: base });
    const warns = Array.from(doc.warns || []).map(warnTxt);
    if (to === 'xlsx' && kind !== 'xlsx') warns.push(L('XLSX dari dokumen: tabel dan teks dipetakan ke sel berdasarkan posisinya.', 'XLSX from a document: tables and text are mapped to cells by position.'));
    const info = kind.toUpperCase() + ' → ' + to.toUpperCase() + ' · ' + doc.pages.length + L(' halaman', ' pages') + (mode ? ' · ' + (mode === 'flow' ? L('mengalir (mudah diedit)', 'flowing (easy to edit)') : L('posisi persis', 'exact positions')) : '');
    return { blob, ext: to, info, warns };
  }
  return { kindOf, compress, convert };
};
})();
