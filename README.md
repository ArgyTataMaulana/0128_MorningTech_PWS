# 0128_MorningTech_PWS — MorningTech IT News & Groq Assistant

Backend REST API dan tampilan web responsif (HP, tablet, desktop) untuk mengumpulkan berita IT terbaru secara otomatis setiap pagi (Dev.to API, Hacker News API, dan RSS kustom), menganalisis artikel dengan **Groq AI**, memantau metrik pagi di **Dashboard**, serta berdiskusi melalui **Groq Chatbot** berbasis data PostgreSQL.

- **Aplikasi Web & Chatbot**: https://0128-morningtech-pws.vercel.app
- **Swagger UI (API Docs)**: https://0128-morningtech-pws.vercel.app/api-docs
- **OpenAPI Spec JSON**: https://0128-morningtech-pws.vercel.app/openapi.json

---

## Fitur Utama
- **Authentication & Authorization**: Register, Login, **JWT Access Token**, **Refresh Token Rotation**, Logout (pencabutan token di PostgreSQL), role `user`, dan validasi kepemilikan data (*ownership check* -> `403 Forbidden`).
- **Auto-Sync Berita IT (API Consumption)**:
  - **Vercel Cron Harian** (`0 22 * * *` UTC / 05:00 WIB) untuk menarik berita pagi otomatis.
  - **Smart Auto-Sync (2 jam)** saat feed dibuka agar berita tetap segar sepanjang hari tanpa melanggar batas Vercel Hobby Plan.
- **Dashboard Ringkasan Pagi (`GET /api/dashboard/summary`)**: Metrik nyata dari database PostgreSQL (berita hari ini, total analisis Groq, bookmark belum dibaca, sebaran sentimen, tingkat dampak, sumber, dan sorotan berdampak tinggi).
- **5 Fitur CRUDS Lengkap** (*Create, Read, Update, Delete, Search*):
  1. **Sources (`/api/sources`)** — Kelola sumber berita bawaan & RSS feed kustom.
  2. **Collections (`/api/collections`)** — Kelola folder koleksi bacaan.
  3. **Bookmarks (`/api/bookmarks`)** — Simpan berita, catatan pribadi, dan tandai status baca.
  4. **Analyses (`/api/analyses`)** — Generate ringkasan Bahasa Indonesia, sentimen, dampak, dan poin penting via **Groq API** + catatan pribadi.
  5. **Chats (`/api/chats`)** — Kelola sesi obrolan dan kirim pesan ke **Groq Chatbot** dengan konteks artikel di PostgreSQL.
- **Swagger / OpenAPI 3.0.3**: Tersedia online di `/api-docs` dan `/openapi.json` (seluruh 36 operasi terdokumentasi 1-to-1).
- **Tampilan Web & UI Chatbot**: Tersedia langsung di `/` dengan antarmuka responsif (HP, tablet, desktop) dan panel Asisten MorningTech.

---

## Tech Stack & Arsitektur
- **Runtime & Framework**: Node.js, Express.js 5
- **Database & ORM**: PostgreSQL (Supabase) + Sequelize ORM (9 tabel, relasi 1:N dan M:N)
- **Security**: `bcrypt`, `jsonwebtoken` (Access + Refresh Token), `authMiddleware`, `roleMiddleware`, `errorHandler`
- **External APIs**: Dev.to API, Hacker News Firebase API, RSS/Atom Feed Parser, Groq API (`openai/gpt-oss-20b`)
- **Documentation & Testing**: OpenAPI 3.0.3, Swagger UI CDN, Node.js native test runner (`node --test`)

```text
0128_MorningTech_PWS/
├── config/           # Konfigurasi Sequelize & koneksi PostgreSQL + seeding default sources
├── controller/       # Business logic Auth, Dashboard, Articles, dan 5 fitur CRUDS
├── docs/             # openapi.json (36 operasi), swagger.js, ERD_AND_USE_CASE.md
├── middleware/       # JWT auth, role authorization, centralized error handler
├── models/           # 9 model Sequelize + relasi 1:N & M:N
├── public/           # Frontend responsif (HP, tablet, desktop) + Groq Chatbot UI
├── routes/           # Definisi seluruh endpoint /api
├── services/         # newsSyncService (Dev.to/HN/RSS) & groqService (Analisis/Chat)
├── tests/            # Smoke test parity OpenAPI, 401/403, validasi 400, UI statis
├── utils/            # Helper respons JSON konsisten
├── index.js          # Entrypoint Express (lokal & Vercel serverless)
└── vercel.json       # Konfigurasi Cron Job harian 05:00 WIB
```

---

## Menjalankan di Lokal
1. Instal dependensi:
   ```bash
   npm install
   ```
2. Salin `.env.example` menjadi `.env`, lalu isi minimal:
   - `POSTGRES_URL` (connection string Pooler dari Supabase, atau konfigurasi PG lokal)
   - `JWT_SECRET` dan `JWT_REFRESH_SECRET`
   - `GROQ_API_KEY` (dapatkan gratis di https://console.groq.com/keys)
3. Jalankan smoke test (tidak membutuhkan koneksi database aktif):
   ```bash
   npm test
   ```
4. Jalankan server lokal:
   ```bash
   npm run dev
   ```
5. Buka di browser:
   - Aplikasi & Chatbot UI: `http://localhost:3000/`
   - Swagger UI: `http://localhost:3000/api-docs`
   - OpenAPI Spec JSON: `http://localhost:3000/openapi.json`

---

## Pengujian Cepat Melalui Swagger UI (`/api-docs`)
1. Jalankan `POST /auth/register` untuk membuat akun baru (`role: "user"`).
2. Jalankan `POST /auth/login` dan salin `data.accessToken` serta `data.refreshToken`.
3. Klik tombol **Authorize** di pojok kanan atas Swagger UI, masukkan `accessToken` (tanpa awalan `Bearer `), lalu klik **Authorize**.
4. Jalankan `POST /articles/sync` untuk menarik berita IT terbaru dari Dev.to & Hacker News ke PostgreSQL.
5. Uji seluruh 5 fitur CRUDS (`/sources`, `/collections`, `/bookmarks`, `/analyses`, `/chats`) beserta `GET /dashboard/summary` dan `POST /auth/refresh`.

---

## Deployment ke Vercel + Supabase
1. Buat project PostgreSQL di **Supabase** dan salin Connection String (mode **Session/Transaction Pooler**).
2. Push repository `0128_MorningTech_PWS` ke GitHub secara bertahap (minimal 25 commit).
3. Import repo ke **Vercel**, lalu tambahkan *Environment Variables* berikut di Vercel Project Settings:
   - `NODE_ENV=production`
   - `POSTGRES_URL`
   - `JWT_SECRET`, `JWT_EXPIRES=15m`
   - `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES=7d`
   - `GROQ_API_KEY`, `GROQ_MODEL=openai/gpt-oss-20b`
   - `CRON_SECRET`
   - `SYNC_INTERVAL_HOURS=2`
4. Deploy. Akses `https://<domain-vercel>/` untuk UI & Chatbot, dan `https://<domain-vercel>/api-docs` untuk Swagger UI.

---

## Dokumen Pendukung Pengumpulan
- **ERD, Use Case Diagram, & SRS Ringkas**: lihat [docs/ERD_AND_USE_CASE.md](docs/ERD_AND_USE_CASE.md) (siap dipindahkan ke Google Docs).

---

## Log Progress Mingguan
| Tahap | Tanggal | Progress yang Dikerjakan | Status |
| --- | --- | --- | --- |
| Tahap 1 | 27 Des 2026 | Inisialisasi repo `0128_MorningTech_PWS`, desain database 9 model Sequelize (relasi 1:N & M:N), middleware JWT/Role/Error Handler, layanan sinkronisasi berita (Dev.to, Hacker News, RSS) & Groq AI, 36 endpoint CRUDS + Dashboard, dokumentasi OpenAPI 3.0.3 / Swagger UI, tampilan web responsif + Groq Chatbot, dan smoke test otomatis. | Selesai |
| Tahap 2 | 27–28 Des 2026 | Integrasi model aktif Groq `openai/gpt-oss-20b`, redesign UI dashboard (grid simetris, sparkline 7 hari dari PostgreSQL, carousel sorotan, panel Asisten MorningTech dengan render markdown lengkap, latar peta dunia), dan verifikasi seluruh endpoint. | Selesai |
| Tahap 3 | 28–29 Des 2026 | Deployment backend & frontend ke Vercel (`https://0128-morningtech-pws.vercel.app`), konfigurasi database cloud Supabase dan Cron 05:00 WIB, verifikasi Swagger UI online (`/api-docs`), serta penyusunan dokumen final ERD (notasi Chen), RAT, dan Use Case Diagram untuk pengumpulan Google Docs. | Selesai |
