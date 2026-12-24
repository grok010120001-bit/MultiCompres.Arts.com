File pendukung untuk pemakaian offline penuh tanpa internet sama sekali.

Letakkan file berikut di folder yang sama dengan index.html:

  lame.min.js   -> encoder MP3 (lamejs 1.2.1)
                   https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js

Jika file ini ada, aplikasi memakainya lebih dulu dan tidak perlu mengunduh dari internet.
Jika tidak ada, aplikasi mengunduhnya otomatis satu kali saat online lalu menyimpannya di browser.

Format WAV, FLAC, AAC, Opus, dan OGG tidak butuh file tambahan.

--- Fitur dokumen (Kompres Dokumen & Konversi Dokumen) ---
File berikut dimuat otomatis saat fitur dokumen dipakai, tidak butuh internet:
  pdf-lib.min.js   penyusun/pengompres PDF
  pdfjs.js         pembaca PDF (pdf.js, versi skrip klasik agar jalan juga dari file://)
  pdfjs.worker.js  mesin pdf.js
  fonts.js         font setara (Carlito=Calibri, Liberation=Arial/Times/Courier, Caladea=Cambria, DejaVu cadangan)
Jangan hapus file-file ini bila ingin memakai alat dokumen.
