SERVER UPLOAD LINK: PEMASANGAN CEPAT
====================================
Server ini menyimpan file yang kamu unggah dan menyajikan halaman link (tombol Unduh dan Buka).
Hanya butuh Node.js 18+. Tidak ada yang perlu diinstal lewat npm.

LANGKAH (3 menit)
  1. Pasang Node.js (https://nodejs.org). Di Android pakai Termux:  pkg install nodejs
  2. Jalankan server:
       Windows           : klik dua kali  start.bat
       Linux/Mac/Termux  : ./start.sh        (kalau belum bisa: sh start.sh)
  3. Di layar muncul KODE PENGATURAN, contoh:
       https://nama-acak.trycloudflare.com#KunciKamu123
     Salin, buka aplikasi > alat "Upload Link", tempel di kolom server (kunci terisi otomatis),
     tekan "Tes server". Selesai.

  Kunci upload dibuat otomatis dan disimpan di folder data/, jadi tetap sama setiap kali server dijalankan.
  Ingin kunci sendiri? Jalankan dengan  UPLOAD_KEY=kata-sandi-kamu  (Windows: set UPLOAD_KEY=... sebelum node server.mjs).

KHUSUS TERMUX (ANDROID), LANGKAH DEMI LANGKAH
  1. pkg update && pkg install nodejs unzip
  2. termux-setup-storage            (izinkan akses penyimpanan; hanya perlu sekali)
  3. Salin zip dari Download ke folder rumah Termux, lalu ekstrak DI SANA:
       mkdir -p ~/multicompres && cp ~/storage/downloads/MultiCompres_Arts_v43.zip ~/multicompres && cd ~/multicompres && unzip MultiCompres_Arts_v43.zip
       (semua file langsung ada di folder ini, tidak ada subfolder)
     JANGAN menjalankan server dari ~/storage atau /sdcard: Android melarang eksekusi di sana
     (error "Permission denied"), dan folder data/ sering gagal ditulis.
  4. sh start.sh                     (pakai "sh", jadi tidak perlu chmod)
  5. Biarkan Termux terbuka. Agar tidak dimatikan Android saat layar mati:  termux-wake-lock
     (atau tarik notifikasi Termux dan tekan "Acquire wakelock"). Matikan penghemat baterai untuk Termux.

JIKA ERROR
  "Permission denied"          jalankan  sh start.sh  (bukan ./start.sh) dan pastikan foldernya di ~ (bukan /sdcard).
  "node: not found"            pkg install nodejs
  "Port 8788 sudah dipakai"    server lama masih jalan. Tutup (Ctrl+C) atau pakai  PORT=8789 sh start.sh
  "SyntaxError / Unexpected"   Node terlalu lama. Perbarui:  pkg upgrade nodejs  (butuh versi 18 atau lebih baru;
                               cek dengan  node -v)
  Tes server gagal di aplikasi alamat harus https:// bila aplikasi dibuka lewat https:// (lihat LINK HTTPS GRATIS).
  Error lain                   salin seluruh teks errornya dari terminal.

LINK HTTPS GRATIS (disarankan)
  Aplikasi yang dibuka lewat https:// hanya bisa memanggil server https://. Cara termudah tanpa domain:
  pasang "cloudflared" (Cloudflare Tunnel). Jika terpasang, start.bat / start.sh otomatis memakainya dan
  menampilkan alamat https://....trycloudflare.com di kode pengaturan.
    Windows : winget install Cloudflare.cloudflared
    Termux  : pkg install cloudflared     (jika paketnya tersedia di perangkatmu)
    Lainnya : https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
  Catatan: alamat tunnel gratis BERUBAH tiap server dijalankan ulang. Link file yang sudah dibagikan memakai
  alamat lama dan tidak akan terbuka lagi setelah itu. Untuk link tetap, pakai domain sendiri (lihat bawah).
  Selama server atau tunnel mati, semua link tidak bisa dibuka.

TANPA HTTPS (uji coba / satu Wi-Fi)
  Tanpa cloudflared, kode pengaturan memakai http://localhost:8788. Ini hanya berfungsi bila aplikasi juga
  dibuka dari perangkat yang sama lewat http://localhost atau http://. Link untuk orang lain tidak akan terbuka.

VPS / DOMAIN SENDIRI (link tetap)
  PUBLIC_URL=https://domain-kamu.com UPLOAD_KEY=kata-sandi node server.mjs
  Pasang HTTPS di depannya (Caddy atau Nginx). Jalankan terus-menerus dengan systemd atau pm2.

PENGATURAN OPSIONAL (variabel lingkungan)
  PORT (8788)   DATA (./data)   MAX_MB (2048, batas ukuran per file)
  ORIGIN        situs aplikasi yang boleh memanggil API, mis. https://app-kamu.com (default *)

JENIS LINK
  Link biasa            siapa pun yang punya link bisa Unduh/Buka.
  Pakai password        password disimpan sebagai hash (scrypt); 10 percobaan per 10 menit per alamat IP.
  Subscribe/Ikuti/Like  sampai 5 tugas (YouTube, TikTok, Instagram, Facebook, X, Telegram, WhatsApp, website).
                        Penerima menekan tombol tiap tugas (terbuka di tab baru), menunggu jeda, lalu file terbuka.
                        Jeda dicek server. PENTING: ini mekanisme klik-dan-tunggu. Platform tidak menyediakan cara
                        memastikan seseorang benar-benar subscribe/like, jadi akun tidak diverifikasi.
  Ketuk & hitung        penerima mengetuk tombol N kali lalu menunggu hitung mundur; waktu tunggu dicek server,
                        jumlah ketukan dihitung di sisi penerima.
  Masa berlaku          selamanya / 1 / 7 / 30 hari. Link kedaluwarsa dan upload terbengkalai dibersihkan otomatis.

KEAMANAN
  - Hanya pemegang kunci upload yang bisa mengunggah. Rahasiakan kode pengaturan (isinya kunci).
  - File hanya diterima bila ekstensinya sesuai kategori (HTML, JS, PHP, dll. ditolak). File selalu disajikan
    sebagai unduhan; hanya gambar, audio, video, dan PDF yang bisa dibuka langsung.
  - Tombol Hapus di aplikasi menghapus file dari server (memakai token pemilik di browser-mu). Jika data browser
    terhapus, hapus manual di folder data/.
  - Kategori "Aplikasi & Sistem" (apk, exe, dll.) berisiko disalahgunakan. Bagikan hanya file yang aman, dan
    periksa aturan penyedia hosting/tunnel yang kamu pakai.
