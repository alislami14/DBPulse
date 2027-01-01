# DBPulse

**Centralized Supabase Database Monitoring & Keep-Alive Platform**

DBPulse adalah aplikasi SaaS single-administrator untuk mengelola banyak proyek Supabase dari satu dashboard, menjalankan pemeriksaan koneksi read-only otomatis dan manual, serta mengurangi risiko proyek Supabase Free mengalami pause akibat aktivitas rendah.

## Fitur Utama

- **Single Administrator Auth:** Login menggunakan Supabase Auth tanpa registrasi publik.
- **Project Management:** Tambah, edit, hapus (tanpa menghapus proyek asli Supabase), search, filter, pagination, bulk actions, dan halaman detail proyek.
- **Supabase Integration:** Hubungkan akun Supabase via Personal Access Token (PAT) terenkripsi AES-256-GCM, test connection, import selektif/semua proyek, sinkronisasi manual dan otomatis (default 24 jam, tidak menghapus proyek lokal).
- **Read-Only Monitoring Engine:** Pemeriksaan `rest_rpc` (PostgREST/RPC read-only) atau `postgres` (`SELECT 1`), timeout 15 detik, retry maks 3x dengan exponential backoff + jitter. Status `paused` hanya ditetapkan jika terverifikasi oleh Supabase Management API.
- **Scheduler & Background Worker:** Antrean job PostgreSQL dengan locking, deduplication, retry, recovery lock kedaluwarsa, dan batas concurrency.
- **Activity Logs & Analytics:** Rekam 14 tipe event operasional (tanpa secret), grafik Recharts, filter 24h/7d/30d/90d/Custom, serta ekspor Excel (`.xlsx`) dan PDF (`.pdf`).
- **Notifications:** Notifikasi kegagalan, pemulihan, latensi tinggi, dan kredensial invalid dengan deduplication dan cooldown window.
- **Theme & Timezone:** Light Mode, Dark Mode, System Theme, Bahasa Indonesia, zona waktu `Asia/Jakarta` (WIB).

## Struktur Proyek

```text
DBPulse/
  frontend/        # React + Vite + Tailwind CSS v4 + Recharts + SheetJS + jsPDF
  backend/         # Express.js REST API + Worker + Scheduler + AES-256-GCM Crypto
  database/
    migrations/    # 001_initial_schema.sql (11 tabel + RLS + trigger + indexes)
    seed.sql/      # default_settings.sql
  deployment/
    worker/        # Dockerfile & render.yaml
    scheduler/     # GitHub Actions Cron workflow (dbpulse-cron.yml)
  .env.example
  .gitignore
  README.md
```

## Setup & Instalasi Lokal

### 1. Siapkan Database DBPulse (Supabase)
1. Buat 1 proyek Supabase khusus untuk DBPulse.
2. Buka **SQL Editor** lalu jalankan:
   - `database/migrations/001_initial_schema.sql`
   - `database/seed.sql/default_settings.sql`
3. Buat akun Single Administrator di **Authentication -> Users -> Add user** (centang *Auto Confirm User*).
4. Daftarkan UUID user tersebut ke tabel `public.users`:
   ```sql
   INSERT INTO public.users (id, email, full_name, role, is_active)
   VALUES ('<UUID_AUTH_USER>', 'admin@domain-anda.com', 'Administrator', 'admin', true);
   ```

### 2. Konfigurasi Environment
Salin `.env.example` menjadi `backend/.env` lalu isi:
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `ADMIN_EMAIL`
- `ENCRYPTION_KEY`: generate dengan `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- `SCHEDULER_SECRET`: generate dengan `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`

### 3. Jalankan Aplikasi
```bash
# Terminal 1: Backend API (http://localhost:4000)
cd backend
npm install
npm run dev

# Terminal 2: Background Worker (opsional saat lokal)
cd backend
npm run worker

# Terminal 3: Frontend (http://localhost:5175)
cd frontend
npm install
npm run dev
```

### 4. Pengujian
```bash
cd backend
npm test

cd ../frontend
npm run build
```

## Deployment Gratis (Jujur terhadap Keterbatasan)

- **Frontend:** Deploy folder `frontend/` ke **Vercel** (set `VITE_API_BASE_URL` ke URL backend).
- **Backend API:** Deploy folder `backend/` ke **Render** menggunakan `deployment/worker/render.yaml`.
  - *Catatan:* Web service gratis Render akan sleep setelah 15 menit idle dan tidak menyediakan background worker 24/7 gratis tanpa sleep.
- **Scheduler Eksternal:** Salin `deployment/scheduler/dbpulse-cron.yml` ke `.github/workflows/dbpulse-cron.yml` lalu set GitHub Secrets `DBPULSE_API_URL` dan `DBPULSE_SCHEDULER_SECRET`.
  - *Catatan:* GitHub Actions Cron memiliki interval minimum 5 menit dan jadwalnya bersifat *best-effort* (dapat tertunda beberapa menit saat beban GitHub tinggi).
- Jangan pernah mengklaim SLA monitoring 24 jam penuh selama masih memakai tier gratis dengan batasan di atas.

## Keamanan
- Seluruh PAT, API key proyek target, dan connection string PostgreSQL dienkripsi menggunakan **AES-256-GCM** di backend sebelum disimpan ke database.
- Kredensial tidak pernah dikirim balik dalam bentuk plaintext ke frontend dan otomatis disensor dari log.
- Tidak ada endpoint registrasi publik (`/api/auth/register` mengembalikan `404`).
- Menghapus proyek di DBPulse **tidak pernah** menghapus proyek asli di Supabase.
