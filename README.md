# 0128_MorningTech_PWS — MorningTech v2.0 (IT News Intelligence & Groq Assistant)

Backend REST API production-grade (**v2.0.0**) dan aplikasi web **PWA** responsif (HP, tablet, desktop) untuk mengumpulkan berita IT terbaru secara otomatis setiap pagi (Dev.to API, Hacker News API, dan RSS/Atom kustom), menilai relevansi berdasarkan watchlist teknologi pengguna, menganalisis artikel secara mendalam dengan **Groq AI**, mengirim **Morning Briefing** ke Discord/Slack/Telegram, serta berdiskusi secara *real-time* melalui **Groq Chatbot (SSE Streaming)** berbasis PostgreSQL.

- **Aplikasi Web & Chatbot (PWA)**: https://0128-morningtech-pws.vercel.app
- **Swagger UI (API Docs v2.0.0)**: https://0128-morningtech-pws.vercel.app/api-docs
- **OpenAPI Spec JSON**: https://0128-morningtech-pws.vercel.app/openapi.json
- **Healthcheck**: https://0128-morningtech-pws.vercel.app/api/health

---

## Fitur Utama (v2.0 Production-Grade)

### 1. Security Hardening & Observability
- **Authentication & Authorization**: Register, Login, **JWT Access Token**, **Refresh Token Rotation** dengan penyimpanan **SHA-256 Hash** di PostgreSQL, Logout (pencabutan token), role `user`, dan ownership check (`403 Forbidden`).
- **SSRF Guard (`utils/urlGuard.js`)**: Memblokir IP privat/loopback/metadata (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.169.254`, `::1`, `fc00::/7`, dll.) dan protokol non-HTTP pada custom RSS, webhook notifikasi, serta ekstraktor konten/OG image.
- **Tiered Rate Limiting**: Pembatasan trafik berjenjang (`apiLimiter` 120/m, `authLimiter` 25/15m, `aiLimiter` 20/5m) dengan header `RateLimit-*` dan `Retry-After`.
- **Helmet, CORS Allowlist & Structured Logger**: Header keamanan HTTP via `helmet`, allowlist berbasis `CORS_ORIGINS`, pelacakan `X-Request-Id` dalam log JSON terstruktur, fail-closed `CRON_SECRET` (`crypto.timingSafeEqual`), dan `GET /api/health`.

### 2. Data Quality, Search & Performance
- **PostgreSQL Full-Text Search & GIN Index**: Pencarian artikel dan konteks chatbot menggunakan `to_tsvector` + `plainto_tsquery` + `ts_rank` (dengan fallback `ILIKE`).
- **URL Canonicalization & Deduplication**: Menghapus parameter tracking (`utm_*`, `fbclid`, `gclid`, `ref`, fragment) serta menyaring duplikasi judul lintas sumber (Dev.to, HN, RSS).
- **Database Migrations & Query Optimization**: Script `npm run migrate` dengan index PostgreSQL, guard `DB_AUTO_SYNC` di production, penghapusan query N+1 pada dashboard (`GROUP BY`), dan HTTP caching (`ETag` + `304 Not Modified` + `Cache-Control`).
- **RSS Validator & Preview (`POST /api/sources/validate`)**: Validasi keamanan dan pratinjau 3 artikel terbaru sebelum menyimpan feed RSS/Atom kustom.

### 3. Solutif & Applied AI (Groq)
- **Tech Watchlist & Personalized Feed (`PUT /api/auth/preferences` & `?mode=for_you`)**: Pengguna menetapkan minat stack (mis. `nodejs`, `postgres`, `security`, `ai`) untuk menghitung `relevance_score` dan mengurutkan feed "For You".
- **Deep Article Extraction & 24h AI Cache**: Mengekstrak isi artikel bersih (`services/contentExtractor.js`) untuk analisis Groq yang lebih akurat dan memakai ulang cache analisis 24 jam agar hemat kuota API.
- **SSE Real-Time Chatbot Streaming (`POST /api/chats/:id/messages/stream`)**: Streaming token jawaban Groq secara *real-time* menggunakan Server-Sent Events dengan retrieval artikel berbasis PostgreSQL FTS.
- **Executive Morning Briefing (`POST /api/briefings/generate`)**: Menghasilkan ringkasan eksekutif Top 5 berita berdampak tinggi lengkap dengan *why it matters* dan *action items*.

### 4. Distribusi Lapangan, Sharing & PWA
- **6 Fitur CRUDS Lengkap** (*Create, Read, Update, Delete, Search*):
  1. **Sources (`/api/sources`)** — Kelola sumber berita bawaan, validasi RSS, & RSS feed kustom.
  2. **Collections (`/api/collections`)** — Folder koleksi bacaan, **public shareable digest link** (`GET /api/collections/public/:slug`), dan ekspor Markdown/JSON.
  3. **Bookmarks (`/api/bookmarks`)** — Simpan berita, catatan pribadi, dan status baca.
  4. **Analyses (`/api/analyses`)** — Analisis artikel Groq AI + cache 24 jam + ekspor Markdown/JSON (`/api/analyses/export`).
  5. **Chats (`/api/chats`)** — Sesi obrolan Groq Chatbot (reguler & SSE streaming).
  6. **Notifications (`/api/notifications`)** — Kelola channel push pagi (**Discord**, **Slack**, **Telegram**) + test ping (`POST /api/notifications/:id/test`) & distribusi otomatis di `/api/cron/sync`.
- **PWA & Offline Reader**: Dilengkapi `manifest.json` dan Service Worker (`sw.js`) untuk instalasi di HP serta fallback offline untuk feed & bookmark.
- **Swagger / OpenAPI 3.0.3 (v2.0.0)**: Seluruh **50 operasi REST API** terdokumentasi 1-to-1 dan terverifikasi otomatis oleh test suite + **GitHub Actions CI**.

---

## Tech Stack & Arsitektur
- **Runtime & Framework**: Node.js 20+, Express.js 5, Helmet, CORS
- **Database & ORM**: PostgreSQL (Supabase) + Sequelize ORM (10 model, relasi 1:N & M:N, SQL migrations + GIN/B-Tree indexes)
- **Security**: `bcrypt`, `jsonwebtoken`, SHA-256 token hashing, SSRF DNS/IP Guard, Tiered Rate Limiter
- **External APIs**: Dev.to API, Hacker News Firebase API, RSS/Atom Parser, Groq API (`openai/gpt-oss-20b`), Discord/Slack Webhooks, Telegram Bot API
- **Documentation, Testing & CI**: OpenAPI 3.0.3 (50 operasi), Swagger UI, Node.js native test runner (`tests/api.test.js` & `tests/unit.test.js`), GitHub Actions CI

```text
0128_MorningTech_PWS/
├── .github/workflows/ # GitHub Actions CI (npm ci + npm test di Node 20)
├── config/            # Konfigurasi Sequelize, koneksi PostgreSQL + seeding default sources
├── controller/        # Business logic Auth, Health, Dashboard, Articles, Briefings, dan 6 CRUDS
├── docs/              # openapi.json (v2.0.0, 50 operasi), swagger.js, ERD_AND_USE_CASE.md
├── middleware/        # JWT auth, role, rateLimiter, requestLogger, errorHandler
├── migrations/        # Migrasi SQL idempoten (core indexes, FTS GIN, interests, notifications, sharing)
├── models/            # 10 model Sequelize + relasi 1:N & M:N
├── public/            # Frontend PWA responsif (manifest.json, sw.js, icon.svg) + Chatbot UI
├── routes/            # Definisi seluruh 50 endpoint /api
├── scripts/           # Runner migrasi database (npm run migrate)
├── services/          # newsSyncService, groqService, contentExtractor, notificationService
├── tests/             # API contract & OpenAPI parity test + unit test suite
├── utils/             # response, urlGuard, urlNormalizer, relevanceScorer, httpCache, markdownExporter
├── index.js           # Entrypoint Express (lokal & Vercel serverless)
└── vercel.json        # Konfigurasi Cron Job harian 05:00 WIB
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
   - Opsional production: `CORS_ORIGINS`, `DB_AUTO_SYNC=false`, `CRON_SECRET`, `TELEGRAM_BOT_TOKEN`
3. Jalankan migrasi database (disarankan di production):
   ```bash
   npm run migrate
   ```
4. Jalankan seluruh test suite (API parity + unit tests):
   ```bash
   npm test
   ```
5. Jalankan server lokal:
   ```bash
   npm run dev
   ```
6. Buka di browser:
   - Aplikasi & Chatbot UI (PWA): `http://localhost:3000/`
   - Swagger UI: `http://localhost:3000/api-docs`
   - OpenAPI Spec JSON: `http://localhost:3000/openapi.json`
   - Healthcheck: `http://localhost:3000/api/health`

---

## Log Progress Pengembangan
| Tahap | Tanggal | Progress yang Dikerjakan | Status |
| --- | --- | --- | --- |
| Tahap 1 | 27 Des 2026 | Inisialisasi repo `0128_MorningTech_PWS`, desain database 9 model Sequelize, middleware JWT/Role/Error Handler, layanan sinkronisasi berita & Groq AI, 36 endpoint CRUDS + Dashboard, dokumentasi OpenAPI 3.0.3, tampilan web responsif, dan smoke test otomatis. | Selesai |
| Tahap 2 | 27–28 Des 2026 | Integrasi model aktif Groq `openai/gpt-oss-20b`, redesign UI dashboard (grid simetris, sparkline 7 hari dari PostgreSQL, carousel sorotan, panel Asisten MorningTech dengan render markdown lengkap), dan verifikasi seluruh endpoint. | Selesai |
| Tahap 3 | 28–29 Des 2026 | Deployment ke Vercel (`https://0128-morningtech-pws.vercel.app`), konfigurasi Supabase & Cron 05:00 WIB, verifikasi Swagger UI online (`/api-docs`), serta dokumen final ERD, RAT, dan Use Case Diagram. | Selesai |
| Tahap 4 (v2.0) | 2 Jan 2027 | Upgrade 25 commit menuju arsitektur production-grade: Helmet + CORS allowlist + `/api/health`, SSRF Guard, Tiered Rate Limiter, SHA-256 Refresh Token & fail-closed Cron Auth, SQL Migrations + Indexes, Dashboard N+1 refactor + Structured Logger, PostgreSQL FTS, URL Canonicalization, Article Content Extractor, RSS Validator, ETag HTTP Caching, User Tech Watchlist & "For You" Relevance Scoring, FTS Chatbot Retrieval + SSE Streaming, Executive Morning Briefing, 24h AI Cache, Notification Channels (Discord/Slack/Telegram) + Cron Push, Public Shareable Collection Digest, Markdown/JSON Export, PWA Offline Reader, Unit Tests, dan GitHub Actions CI (50 operasi OpenAPI v2.0.0). | Selesai |
