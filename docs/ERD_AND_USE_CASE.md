# Dokumentasi ERD, RAT, dan Use Case Diagram (0128_MorningTech_PWS)

- Repository GitHub: https://github.com/ArgyTataMaulana/0128_MorningTech_PWS
- Aplikasi Web (Vercel): https://0128-morningtech-pws.vercel.app
- Swagger UI (API Docs): https://0128-morningtech-pws.vercel.app/api-docs

---

## 1. Gambaran Umum Sistem

MorningTech (0128_MorningTech_PWS) adalah layanan REST API dan aplikasi web responsif yang mengumpulkan berita IT terbaru setiap pagi dari Dev.to API, Hacker News API, dan RSS feed kustom. Pengguna dapat meringkas serta menganalisis artikel dalam bahasa Indonesia melalui Groq AI (sentimen, tingkat dampak, dan poin penting), memantau statistik bacaan pagi di dashboard, lalu berdiskusi lewat chatbot Groq yang mengacu pada artikel di PostgreSQL.

Akses aplikasi memakai satu role utama (`user`) dengan autentikasi JWT Access Token, Refresh Token Rotation, dan hashing password menggunakan bcrypt. Setiap permintaan ubah atau hapus memeriksa kepemilikan data di sisi server, sehingga akses ke data milik pengguna lain ditolak dengan status `403 Forbidden`.

Backend dibangun di atas Node.js dan Express.js 5 dengan database PostgreSQL di Supabase yang dikelola melalui Sequelize ORM (9 tabel berelasi 1:N dan M:N). Seluruh 36 operasi endpoint terdokumentasi dalam format OpenAPI 3.0.3 dan Swagger UI di `/api-docs`, sementara deployment serta penjadwalan sinkronisasi harian berjalan di Vercel.

### Cakupan fitur
- Pengelolaan sumber berita di `/api/sources` (CRUDS) untuk daftar sumber bawaan dan RSS feed kustom.
- Pengelolaan folder koleksi bacaan di `/api/collections` (CRUDS) milik masing-masing pengguna.
- Pengelolaan daftar bookmark di `/api/bookmarks` (CRUDS) lengkap dengan catatan pribadi dan status baca (`is_read`).
- Analisis artikel menggunakan Groq AI di `/api/analyses` (CRUDS) untuk ringkasan bahasa Indonesia, sentimen, impact level, poin penting, dan catatan pengguna.
- Sesi obrolan Groq Chatbot di `/api/chats` (CRUDS) beserta pengiriman pesan kontekstual berbasis artikel di PostgreSQL.
- Fitur pendukung yang meliputi autentikasi (`/api/auth`), sinkronisasi berita otomatis lewat Vercel Cron pukul 05.00 WIB serta auto-sync tiap 2 jam (`/api/articles/sync`), dan ringkasan metrik pagi di `GET /api/dashboard/summary`.

---

## 2. Entity Relationship Diagram (ERD)

Model konseptual MorningTech menggunakan notasi Chen untuk memetakan 9 entitas, atribut masing-masing (dengan primary key bergaris bawah), relasi antar entitas, dan kardinalitas 1 ke N.

![Entity Relationship Diagram MorningTech](images/erd_chen_morningtech.png)

---

## 3. Relasi Antar Tabel (RAT)

Rancangan fisik database PostgreSQL MorningTech terdiri dari 9 tabel lengkap dengan kolom primary key (`PK`), foreign key (`FK`), unique key (`UK`), tipe data, serta relasi antar tabel di Sequelize ORM.

![Relasi Antar Tabel MorningTech](images/rat_morningtech.png)

### Ringkasan entitas dan tabel database

| Nama Tabel | Kunci Utama dan Relasi | Peran dalam Sistem |
| --- | --- | --- |
| `users` | PK: `id`, UK: `email` | Data akun pengguna yang mencakup nama, alamat email unik, hash password bcrypt, dan role. |
| `refresh_tokens` | PK: `id`, FK: `user_id`, UK: `token` | Daftar refresh token JWT yang aktif, batas waktu kedaluwarsa, serta waktu pencabutan (`revoked_at`) saat rotasi token atau logout. |
| `sources` | PK: `id`, FK: `user_id` (nullable), UK: `url` | Sumber berita bawaan sistem (Dev.to, Hacker News) bersama feed RSS kustom yang ditambahkan pengguna. |
| `articles` | PK: `id`, FK: `source_id`, UK: `url` | Artikel berita IT hasil sinkronisasi beserta ringkasan awal, penulis, gambar sampul, tag (JSONB), dan tanggal terbit. |
| `collections` | PK: `id`, FK: `user_id` | Folder bacaan buatan pengguna untuk mengelompokkan artikel yang ditandai. |
| `bookmarks` | PK: `id`, FK: `user_id`, `article_id`, `collection_id`, UK: (`user_id`, `article_id`) | Catatan artikel tersimpan milik pengguna, opsional masuk ke satu folder koleksi, lengkap dengan catatan pribadi dan penanda status baca (`is_read`). |
| `analyses` | PK: `id`, FK: `user_id`, `article_id` | Hasil analisis Groq AI untuk sebuah artikel (`summary_id`, `sentiment`, `impact_level`, `key_points` JSONB, `model_used`) ditambah catatan pribadi pengguna. |
| `chat_sessions` | PK: `id`, FK: `user_id` | Induk sesi percakapan antara pengguna dan Groq Chatbot beserta judul tiap sesi. |
| `chat_messages` | PK: `id`, FK: `session_id` | Riwayat pesan masuk dan balasan (`user` atau `assistant`) beserta daftar ID artikel rujukan (`referenced_article_ids` JSONB). |

### Relasi Sequelize

Pada relasi One-to-Many (1:N), satu `User` dapat memiliki banyak `RefreshToken`, `Source`, `Collection`, `Bookmark`, `Analysis`, dan `ChatSession`. Selain itu, satu `Source` terhubung ke banyak `Article`, satu `Article` memiliki banyak `Bookmark` dan `Analysis`, satu `Collection` menaungi banyak `Bookmark`, dan satu `ChatSession` menampung banyak `ChatMessage`.

Pada relasi Many-to-Many (M:N), entitas `User` berelasi dengan `Article` melalui tabel penghubung `Bookmark` (alias `bookmarkedArticles` dan `bookmarkedByUsers`). Entitas `Collection` juga berelasi dengan `Article` melalui `Bookmark` (alias `articles` dan `collections`).

---

## 4. Use Case Diagram

MorningTech melibatkan pengguna (role `user`), jadwal otomatis Vercel Cron, serta dua kelompok layanan eksternal (sumber berita dan Groq AI) dalam 9 alur utama.

![Use Case Diagram MorningTech](images/use_case_morningtech.png)

### Daftar use case (UC1 sampai UC9)

| Kode | Nama Use Case | Aktor Terlibat | Ringkasan Proses dan Endpoint |
| --- | --- | --- | --- |
| UC1 | Registrasi, login, dan refresh token | Pengguna (`user`) | Pendaftaran akun baru, proses login untuk mendapat JWT Access dan Refresh Token, pembaruan token lewat rotasi, dan logout (`/api/auth/*`). |
| UC2 | Lihat dan cari berita IT terbaru | Pengguna (`user`) | Penelusuran daftar artikel terbaru, pencarian berdasarkan kata kunci atau sumber, serta pembacaan detail artikel (`/api/articles`). |
| UC3 | Sinkronisasi berita (manual dan auto-sync) | Pengguna, Vercel Cron, Dev.to / HN / RSS API | Penarikan artikel baru secara terjadwal pukul 05.00 WIB lewat Cron, auto-sync tiap 2 jam saat feed dibuka, atau pemicuan manual (`/api/articles/sync`). |
| UC4 | Lihat dashboard ringkasan pagi | Pengguna (`user`) | Tampilan metrik pagi dari database: jumlah berita hari ini, total analisis AI, bookmark belum dibaca, sebaran sentimen, dan artikel berdampak tinggi (`/api/dashboard/summary`). |
| UC5 | Kelola sumber feed kustom (CRUDS) | Pengguna (`user`) | Penambahan, pencarian, pembaruan nama atau status aktif, dan penghapusan sumber RSS feed kustom milik pengguna (`/api/sources`). |
| UC6 | Kelola folder koleksi (CRUDS) | Pengguna (`user`) | Pembuatan, pencarian, pengubahan nama atau deskripsi, dan penghapusan folder koleksi bacaan (`/api/collections`). |
| UC7 | Kelola bookmark dan status baca (CRUDS) | Pengguna (`user`) | Penyimpanan artikel ke daftar baca atau folder koleksi, pencarian bookmark, pembaruan catatan serta status `is_read`, dan penghapusan bookmark (`/api/bookmarks`). |
| UC8 | Analisis berita dengan Groq AI (CRUDS) | Pengguna (`user`), Groq AI API | Pembuatan ringkasan bahasa Indonesia, klasifikasi sentimen, tingkat dampak, dan poin penting lewat Groq AI, beserta pengelolaan catatan hasil analisis (`/api/analyses`). |
| UC9 | Diskusi berita lewat Groq Chatbot (CRUDS) | Pengguna (`user`), Groq AI API | Pengelolaan sesi percakapan (buat, cari, ubah judul, hapus) serta pengiriman pertanyaan ke Groq Chatbot dengan konteks artikel PostgreSQL (`/api/chats`). |
