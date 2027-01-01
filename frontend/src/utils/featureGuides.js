export const FEATURE_GUIDES = {
  dashboard: {
    title: 'Ringkasan Monitoring',
    summary:
      'Halaman utama untuk memantau kesehatan seluruh proyek Supabase, status aplikasi web aktif, dan aktivitas pengecekan dalam satu layar.',
    points: [
      'Melihat jumlah proyek sehat, peringatan, gagal dijangkau, serta total pemeriksaan hari ini.',
      'Menjalankan pemeriksaan manual cepat ke seluruh proyek monitoring aktif.',
      'Memantau tren pemeriksaan 14 hari terakhir dan distribusi status kesehatan proyek.',
      'Mengakses pintasan cepat menuju aplikasi web yang sudah terdaftar di DBPulse.',
    ],
    tip: 'Pengecekan otomatis 24 jam penuh baru berjalan setelah backend worker dan cron cloud dideploy.',
  },
  apps: {
    title: 'Daftar Aplikasi Web',
    summary:
      'Direktori sekaligus launcher untuk mengumpulkan seluruh link aplikasi web Anda (Vercel atau domain lain) lengkap dengan ikon otomatis dari situs masing-masing.',
    points: [
      'Menambah, mengedit, menghapus, dan menandai aplikasi favorit agar muncul di Dashboard.',
      'Menghubungkan aplikasi web ke proyek database Supabase yang digunakannya.',
      'Menjalankan Website Uptime Check untuk memastikan link web aktif (HTTP 200) atau sedang error.',
      'Membuka aplikasi langsung ke tab baru dengan satu klik.',
    ],
    tip: 'Ikon diambil otomatis dari favicon/manifest URL aplikasi. Jika ikon gagal dimuat, gunakan tombol edit untuk mengganti URL ikon manual.',
  },
  projects: {
    title: 'Projects',
    summary:
      'Tempat mengelola daftar seluruh proyek Supabase target yang dipantau oleh DBPulse beserta status koneksi dan jadwal pemeriksaannya.',
    points: [
      'Menambah proyek Supabase secara manual atau mengedit konfigurasi endpoint ping.',
      'Mengaktifkan atau menonaktifkan monitoring per proyek tanpa menghapus proyek aslinya di Supabase.',
      'Menjalankan pemeriksaan manual satu per satu atau mencari dan memfilter proyek berdasarkan status.',
      'Membuka halaman detail proyek untuk melihat riwayat log, latensi, webhook, dan status kredensial.',
    ],
    tip: 'Menghapus proyek di DBPulse hanya menghapus data lokal monitoring dan tidak pernah menghapus database asli Anda di Supabase.',
  },
  projectDetail: {
    title: 'Detail Proyek',
    summary:
      'Ringkasan lengkap satu proyek Supabase, termasuk status kesehatan, grafik response time, kredensial, webhook real-time, dan riwayat pemeriksaan.',
    points: [
      'Memeriksa koneksi proyek saat ini dan melihat waktu pemeriksaan terakhir serta jadwal berikutnya.',
      'Melihat grafik tren latensi dan log error terbaru secara terperinci.',
      'Menyalin URL webhook real-time dan mengatur secret webhook untuk menerima event dari Supabase.',
      'Melompat langsung ke Table Explorer khusus proyek tersebut.',
    ],
    tip: 'Semua kredensial rahasia dienkripsi AES-256-GCM di backend dan tidak pernah ditampilkan kembali secara utuh.',
  },
  integration: {
    title: 'Supabase Integration',
    summary:
      'Menghubungkan akun Supabase Anda melalui Management API menggunakan Personal Access Token (PAT) untuk mengimpor dan menyinkronkan daftar proyek secara otomatis.',
    points: [
      'Menyimpan dan menguji koneksi PAT akun Supabase secara aman di backend.',
      'Mengimpor proyek tertentu atau seluruh proyek dari akun Supabase ke DBPulse.',
      'Menjalankan sinkronisasi manual maupun mengatur interval sinkronisasi otomatis.',
      'Melihat riwayat hasil sinkronisasi akun yang pernah dilakukan.',
    ],
    tip: 'Sinkronisasi tidak pernah menghapus proyek lokal secara otomatis jika proyek tersebut tidak ditemukan di akun.',
  },
  scheduler: {
    title: 'Scheduler & Queue',
    summary:
      'Mengatur jadwal pemeriksaan otomatis yang bekerja independen di luar browser menggunakan backend worker dan antrean job (queue).',
    points: [
      'Memilih interval global atau per proyek (5 menit hingga 24 jam atau interval kustom).',
      'Menjeda, melanjutkan, atau menjalankan seluruh jadwal pemeriksaan sekarang juga.',
      'Memantau status antrean job: menunggu, sedang berjalan, selesai, atau gagal.',
      'Melihat mekanisme deduplikasi dan retry agar job tidak menumpuk ganda.',
    ],
    tip: 'Untuk keep-alive 24/7 tanpa komputer menyala, aktifkan GitHub Actions Cron atau worker hosting cloud sesuai panduan deployment.',
  },
  monitoring: {
    title: 'Monitoring',
    summary:
      'Panel kontrol untuk menjalankan, menjeda, dan memantau hasil pemeriksaan read-only langsung ke database target.',
    points: [
      'Memicu pemeriksaan manual langsung ke proyek tertentu atau semua proyek aktif.',
      'Melihat status aktual tiap proyek: Healthy, Warning, Unreachable, Unknown, atau Disabled.',
      'Memantau status HTTP, waktu respons (ms), dan pesan error dari setiap pengecekan.',
      'Menghentikan sementara atau mengaktifkan ulang proses monitoring.',
    ],
    tip: 'Pemeriksaan dilakukan secara read-only ringan dan tidak menyimpulkan proyek paused hanya karena satu request gagal.',
  },
  dataActivity: {
    title: 'Aktivitas Data',
    summary:
      'Melacak perubahan data yang masuk ke database setiap proyek melalui dua metode: perbandingan statistik tabel dan event webhook real-time.',
    points: [
      'Tab Statistik Tabel: mendeteksi delta INSERT, UPDATE, dan DELETE antar snapshot dari fungsi dbpulse_table_stats().',
      'Tab Webhook Real-Time: menampilkan event instan dari Supabase Database Webhook begitu user menambah atau mengubah data.',
      'Menyalin URL endpoint webhook dan memantau proyek mana yang sudah terhubung RPC atau webhook.',
      'Memfilter riwayat perubahan data per proyek atau jenis aktivitas.',
    ],
    tip: 'Pastikan secret webhook dikonfigurasi pada Detail Proyek agar setiap payload yang masuk terverifikasi keasliannya.',
  },
  explorer: {
    title: 'Table Explorer',
    summary:
      'Penampil tabel database khusus administrator dalam mode read-only untuk memeriksa baris terbaru di proyek Supabase pilihan Anda.',
    points: [
      'Melihat daftar tabel publik dan perkiraan jumlah baris pada proyek yang sudah diberi kunci akses.',
      'Menampilkan isi data terbaru dengan paginasi yang ringan langsung dari database target.',
      'Menyimpan atau menghapus kunci akses read-only (service_role key) khusus per proyek.',
      'Memverifikasi apakah data hasil pengujian aplikasi Anda sudah benar-benar masuk ke tabel.',
    ],
    tip: 'Kunci akses disimpan terenkripsi AES-256-GCM di backend. Hanya isi untuk proyek yang benar-benar ingin Anda inspeksi.',
  },
  activityLogs: {
    title: 'Activity Logs',
    summary:
      'Catatan audit seluruh aktivitas operasional DBPulse, mulai dari perubahan proyek, pemeriksaan, sinkronisasi, hingga webhook yang diterima.',
    points: [
      'Mencari dan memfilter log berdasarkan jenis aktivitas, status, atau rentang tanggal.',
      'Memeriksa jejak perubahan konfigurasi proyek dan jadwal monitoring.',
      'Mengekspor laporan log aktivitas ke format Excel (.xlsx) atau PDF.',
    ],
    tip: 'Seluruh isi log disanitasi agar tidak pernah menyimpan password, PAT, service_role key, atau token rahasia.',
  },
  notifications: {
    title: 'Notifications',
    summary:
      'Pusat peringatan otomatis saat terjadi kegagalan pemeriksaan, pemulihan koneksi, lonjakan latensi, atau event penting lainnya.',
    points: [
      'Melihat daftar notifikasi belum dibaca maupun seluruh riwayat notifikasi.',
      'Menandai satu atau semua notifikasi sebagai sudah dibaca.',
      'Mengaktifkan notifikasi browser agar peringatan tetap terlihat saat tab DBPulse tidak aktif.',
    ],
    tip: 'Sistem memakai deduplication dan cooldown agar tidak membanjiri Anda dengan peringatan berulang untuk kendala yang sama.',
  },
  analytics: {
    title: 'Analytics',
    summary:
      'Analisis historis performa dan keandalan database berdasarkan seluruh data pemeriksaan nyata yang tercatat di DBPulse.',
    points: [
      'Melihat total pemeriksaan, tingkat keberhasilan, tingkat kegagalan, serta rata-rata latensi.',
      'Membandingkan jumlah pemeriksaan sukses dan gagal per hari atau per proyek.',
      'Mengubah rentang waktu analisis (24 jam, 7 hari, 30 hari, atau 90 hari).',
      'Mengekspor ringkasan performa ke Excel atau PDF.',
    ],
    tip: 'Data di halaman ini berasal langsung dari log pemeriksaan di database, bukan angka simulasi.',
  },
  settings: {
    title: 'Settings',
    summary:
      'Pengaturan global DBPulse untuk tampilan, parameter default monitoring, notifikasi, keamanan akun administrator, dan retensi log.',
    points: [
      'Mengubah nama aplikasi, bahasa, zona waktu, dan format tanggal.',
      'Memilih tema Light Mode, Dark Mode, atau mengikuti preferensi sistem.',
      'Menyesuaikan interval default, timeout, jumlah retry, batas concurrency, dan ambang peringatan latensi.',
      'Mengelola preferensi notifikasi, sesi login, dan informasi keamanan kredensial.',
    ],
    tip: 'Perubahan nilai default monitoring akan memengaruhi perhitungan status peringatan dan perilaku pemeriksaan berikutnya.',
  },
};
