# DESIGN.md — MorningTech (`0128_MorningTech_PWS`)

Dokumen arah visual ini disusun berdasarkan arahan pengguna, referensi visual yang diunggah (*warm stone + translucent chrome + crisp ink black + tangerine accent*), serta difilter menggunakan aturan [`miqdadbadjuber/anti-slop`](https://github.com/miqdadbadjuber/anti-slop) (`antislop-ui`, `antislop-copywriting`, `antislop-human`, dan `antislop-layoutmobile`).

---

## 1. Design Read & Identity
- **Produk**: **MorningTech** — ruang baca pagi harian untuk memantau berita IT terbaru (Dev.to, Hacker News, RSS), menganalisis dampak/sentimen dengan Groq AI, serta berdiskusi singkat lewat Groq Chatbot.
- **Kepribadian**: Tenang, editorial, rapi, dan fungsional — terasa seperti duduk di meja kerja pagi hari diterangi cahaya matahari alami, bukan dasbor neon yang bising.
- **Dials**:
  - `ENERGY: 2` — tenang dengan satu aksen hangat yang terarah.
  - `RHYTHM: 2` — kontras jelas antara ruang baca editorial dan panel asisten, tanpa kartu seragam kaku.
  - `MOTION: 1` — transisi halus hanya untuk interaksi fungsional (drawer, modal, pergantian tab, loading skeleton).

---

## 2. Visual System & Written Purpose
- **Background Fotografi Asli (Non-AI)**:
  - Menggunakan 2 foto asli resolusi tinggi dari Unsplash (pengguna dapat beralih kapan saja):
    1. *Sunlit Architectural Interior* (`photo-1767530311849-10d89a7d24e9`) — cahaya pagi hangat menyinari ruang arsitektur minimalis.
    2. *Morning Window Shadows* (`photo-1773625680521-24296b61ba25`) — bayangan garis jendela pagi di meja kerja minimalis.
  - **Alasan**: Menghadirkan nuansa pagi yang harmonis dan organik sesuai permintaan pengguna (*"transparan dan background visual gambar asli bukan ai"*), dilapisi *atmospheric veil* tipis (`16%–34%` light / `36%–56%` dark) agar foto arsitektur matahari pagi tetap bernapas di belakang antarmuka.
- **Airy Translucent Planes & Borderless Editorial Rows (`R-10`)**:
  - Efek `backdrop-filter: blur(22px) saturate(1.15)` diterapkan hanya pada **2 bidang arsitektural** (*floating top pill bar* dan *main workspace shell* / panel asisten) dengan opasitas ringan (`36%–44%` light, `44%–50%` dark) dan garis tepi halus.
  - Di dalam shell, daftar artikel dan riwayat **tidak dibungkus kotak opak berlapis** — artikel tampil sebagai baris editorial terbuka berlatar transparan yang dipisahkan garis rambut `1px` dengan *ghost action* bersih, sehingga kontras teks tetap tajam tanpa kebisingan visual (*box-in-box*).
- **Palette (3 Core Neutrals + 1 Accent — `R-29`)**:
  - Light mode: Canvas Veil `#E8E6E0`, Surface `#F6F5F1`, Ink `#111111`, Muted Ink `#52514B`.
  - Dark mode: Canvas Veil `#121210`, Surface `#1B1B18`, Ink `#F3F2EC`, Muted Ink `#B2B0A6`.
  - Single Accent: **Warm Tangerine `#EA6A1A`** (hover `#CF5910`) — dipakai secara selektif untuk indikator aktif, aksi utama analisis/kirim, dan sorotan dampak tinggi.
  - Tanpa gradasi biru/ungu, tanpa efek neon/orb, tanpa bayangan mengambang seragam.
- **Typography (`R-06`)**:
  - `Plus Jakarta Sans`: tampilan geometris modern untuk judul editorial dan teks baca pagi yang mudah dipindai.
  - `IBM Plex Mono`: khusus untuk angka indeks `[01/12]`, stempel waktu, badge sumber, dan indikator sentimen/dampak (ukuran kompak 11–13px, bukan teks raksasa).
- **Identity Motif**:
  - Penomoran indeks editorial `[01/12]` di sudut kiri berita dan pemisah garis rambut `1px` tajam, terinspirasi langsung dari ritme editorial referensi pengguna.

---

## 3. Responsive Reflow Strategy (`antislop-layoutmobile`)
Breakpoints ditentukan berdasarkan titik kenyamanan konten, bukan daftar merek perangkat:

1. **Phone (`< 700px`)**:
   - Layout 1 kolom penuh dengan *bottom navigation bar* tetap di bawah (`Berita`, `Dashboard`, `Chat`, `Simpan`, `Sumber`) untuk operasi satu jempol.
   - Semua *tap target* minimal `44x44px`, font input `16px` (mencegah auto-zoom iOS/Android).
   - Chatbot Groq tampil sebagai layar penuh (bukan terjepit di sebelah feed) dengan kolom ketik menempel rapi di atas tab bawah.
2. **Tablet (`700px – 1080px`)**:
   - Workspace terpusat (`max-width: 820px`) agar panjang baris baca tetap ideal (`60–72ch`).
   - Navigasi pindah ke *floating translucent pill* di atas.
   - Chatbot Groq dibuka melalui **slide-over drawer** di sisi kanan dengan latar peredup dan dukungan tombol `Esc`.
3. **Desktop (`> 1080px`)**:
   - *Split workspace* 2 kolom proporsional (`62%` area baca/dashboard/koleksi/sumber di kiri + `38%` panel Groq Chatbot *sticky* di kanan).

---

## 4. Copywriting & Anti-Slop Delivery Gate
- **Bahasa**: Bahasa Indonesia yang ringkas, jelas, dan langsung ke fungsi — tanpa buzzword klise (*"AI Powered"*, *"Revolutionary"*, *"Seamless"*), tanpa tombol generik (*"Get Started"*, *"Learn More"*), dan tanpa ikon dekoratif acak (sparkle, robot, petir).
- **Evidensi Data (`C-5`)**: Seluruh angka di Dashboard (`Berita Hari Ini`, `Dianalisis`, `Belum Dibaca`, sentimen, dampak) bersumber langsung dari PostgreSQL melalui `GET /api/dashboard/summary` — tidak ada statistik palsu/hardcoded.
- **State Completeness (`C-4`)**: Loading skeleton, empty state, error state, status belum login, serta Light/Dark mode ditangani secara eksplisit.
