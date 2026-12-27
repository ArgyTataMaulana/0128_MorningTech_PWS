# ERD, Use Case Diagram, dan SRS Ringkas — MorningTech (`0128_MorningTech_PWS`)

Dokumen ini disiapkan sebagai acuan langsung untuk dipindahkan ke **Google Docs** sesuai komponen pengumpulan Final Project PWS (Slide 17).

---

## 1. Ringkasan SRS (Software Requirements Specification)
- **Nama Sistem**: MorningTech (`0128_MorningTech_PWS`)
- **Tujuan**: Menyediakan layanan REST API dan tampilan web responsif untuk mengumpulkan berita IT terbaru secara otomatis (Dev.to API, Hacker News API, dan RSS kustom), menganalisis artikel secara cepat menggunakan Groq AI (ringkasan Bahasa Indonesia, sentimen, tingkat dampak, poin penting), memantau metrik pagi di Dashboard, serta berdiskusi melalui Groq Chatbot berbasis konteks berita database.
- **Role Pengguna**: 1 role utama (`user`) dilengkapi validasi kepemilikan data (*ownership authorization*) agar setiap pengguna hanya dapat mengubah/menghapus data pribadinya (`403 Forbidden` jika mengakses milik pengguna lain).
- **Fitur Wajib (5 CRUDS Lengkap + Pendukung)**:
  1. **Sources (`/api/sources`)** — CRUDS sumber berita & RSS feed kustom.
  2. **Collections (`/api/collections`)** — CRUDS folder koleksi bacaan.
  3. **Bookmarks (`/api/bookmarks`)** — CRUDS daftar bacaan tersimpan beserta status baca & catatan.
  4. **Analyses (`/api/analyses`)** — CRUDS hasil analisis berita oleh Groq AI beserta catatan pribadi.
  5. **Chat Sessions (`/api/chats`)** — CRUDS sesi obrolan Groq Chatbot + pengiriman pesan kontekstual.
  6. **Pendukung**: Auth (Register, Login, JWT Access + Refresh Token Rotation, Logout), Articles Auto-Sync (Cron 05:00 WIB + Smart Auto-Sync 2 jam), serta Dashboard Ringkasan Pagi (`GET /api/dashboard/summary`).

---

## 2. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    USERS ||--o{ REFRESH_TOKENS : "memiliki"
    USERS ||--o{ SOURCES : "menambahkan kustom"
    USERS ||--o{ COLLECTIONS : "membuat"
    USERS ||--o{ BOOKMARKS : "menyimpan"
    USERS ||--o{ ANALYSES : "menghasilkan"
    USERS ||--o{ CHAT_SESSIONS : "memulai"
    SOURCES ||--o{ ARTICLES : "mempublikasikan"
    ARTICLES ||--o{ BOOKMARKS : "ditandai dalam"
    ARTICLES ||--o{ ANALYSES : "dianalisis pada"
    COLLECTIONS ||--o{ BOOKMARKS : "mengelompokkan"
    CHAT_SESSIONS ||--o{ CHAT_MESSAGES : "berisi"

    USERS {
        int id PK
        string nama
        string email UK
        string password
        string role
        datetime created_at
        datetime updated_at
    }

    REFRESH_TOKENS {
        int id PK
        int user_id FK
        text token UK
        datetime expires_at
        datetime revoked_at
        datetime created_at
    }

    SOURCES {
        int id PK
        int user_id FK "nullable untuk sumber sistem"
        string name
        text url UK
        enum type "devto|hackernews|rss|custom"
        boolean is_active
        datetime last_synced_at
    }

    ARTICLES {
        int id PK
        int source_id FK
        string title
        text summary
        text url UK
        string author
        text image_url
        jsonb tags
        datetime published_at
    }

    COLLECTIONS {
        int id PK
        int user_id FK
        string name
        text description
    }

    BOOKMARKS {
        int id PK
        int user_id FK "UK bersama article_id"
        int article_id FK "UK bersama user_id"
        int collection_id FK "nullable"
        text note
        boolean is_read
    }

    ANALYSES {
        int id PK
        int user_id FK
        int article_id FK
        text summary_id
        enum sentiment "positive|neutral|negative"
        enum impact_level "low|medium|high"
        jsonb key_points
        text user_note
        string model_used
    }

    CHAT_SESSIONS {
        int id PK
        int user_id FK
        string title
    }

    CHAT_MESSAGES {
        int id PK
        int session_id FK
        enum sender "user|assistant"
        text content
        jsonb referenced_article_ids
    }
```

### Catatan Relasi Sequelize
- **One-to-Many (1:N)**:
  - `User` -> `RefreshToken`, `Source`, `Collection`, `Bookmark`, `Analysis`, `ChatSession`
  - `Source` -> `Article`
  - `Article` -> `Bookmark`, `Analysis`
  - `Collection` -> `Bookmark`
  - `ChatSession` -> `ChatMessage`
- **Many-to-Many (M:N)**:
  - `User` <-> `Article` melalui tabel penghubung `Bookmark` (`bookmarkedArticles` / `bookmarkedByUsers`)
  - `Collection` <-> `Article` melalui tabel penghubung `Bookmark` (`articles` / `collections`)

---

## 3. Use Case Diagram

```mermaid
flowchart LR
    User(["Pengguna (Role: user)"])
    Cron(["Vercel Cron (05:00 WIB)"])
    ExtNews(["Dev.to / Hacker News / RSS API"])
    Groq(["Groq AI API"])

    subgraph MorningTech["Sistem MorningTech REST API & Web UI"]
        UC1["Registrasi, Login & Refresh Token"]
        UC2["Lihat & Cari Berita IT Terbaru"]
        UC3["Sinkronisasi Berita (Manual / Auto-Sync)"]
        UC4["Lihat Dashboard Ringkasan Pagi"]
        UC5["Kelola Sumber Feed Kustom (CRUDS)"]
        UC6["Kelola Folder Koleksi (CRUDS)"]
        UC7["Kelola Bookmark & Status Baca (CRUDS)"]
        UC8["Analisis Berita dengan Groq AI (CRUDS)"]
        UC9["Diskusi Berita via Groq Chatbot (CRUDS)"]
    end

    User --> UC1
    User --> UC2
    User --> UC3
    User --> UC4
    User --> UC5
    User --> UC6
    User --> UC7
    User --> UC8
    User --> UC9

    Cron --> UC3
    UC3 --> ExtNews
    UC8 --> Groq
    UC9 --> Groq
```
