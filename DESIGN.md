# DESIGN.md — MorningTech (`0128_MorningTech_PWS`)

Dokumen arah visual ini memadukan preferensi pengguna (tampilan profesional bergaya dasbor SaaS minimalis yang bersih, cerah, dan transparan di atas foto latar asli) berdasarkan referensi yang diunggah, sambil tetap menjaga konsistensi kualitas dari [`miqdadbadjuber/anti-slop`](https://github.com/miqdadbadjuber/anti-slop).

---

## 1. Design Read & Identity
- **Produk**: **MorningTech** — dasbor briefing pagi berita IT, analisis Groq AI, dan asisten obrolan kontekstual.
- **Arah Visual**: *Luminous High-Key SaaS Dashboard* — kanvas terang *cool-alabaster* (`#F3F6FC`), *slim left icon rail* (`68px`), kartu mengambang transparan putih lembut dengan bayangan menyebar halus (*zero harsh black borders*), serta visualisasi data SVG tajam (*donut progress rings*, *smooth sparkline*, *segmented activity matrix*).
- **Dials**: `ENERGY 2 / RHYTHM 2 / MOTION 1`.

---

## 2. Visual System & Written Purpose
- **Kanvas & Latar Peta Dunia Asli (Non-AI)**:
  - Default menggunakan kartografi peta dunia domain publik asli dari Wikimedia Commons (`/assets/world-map.svg`) yang dipadukan dengan *sculptural globe halo* di tengah kanvas `#F2F5FB` dan 5 titik hub teknologi seragam dalam 1 warna aksen utama (`#5B6BFF`, variasi opasitas `0.42–0.68`, mematuhi `R-29`).
  - Mode latar alternatif (`data-photo="photo"`) menggunakan foto peta dunia abu-abu minimalis asli dari Unsplash (`photo-1569997768068-4dc032f4c509`) yang dapat diganti melalui tombol di icon rail kiri.
- **Anggaran Glassmorphism Ketat (`R-10`)**:
  - Efek `backdrop-filter: blur(...)` dibatasi **hanya pada 2 bidang arsitektural** (`.icon-rail` / `.mobile-bottom-nav` dan `.chat-panel`).
  - Seluruh kartu di dalam workspace (`.glass-card`, `.article-card`) menggunakan permukaan semi-transparan murni `rgba(255, 255, 255, 0.78)` (terang) / `rgba(23, 29, 49, 0.76)` (gelap) **tanpa** tumpukan `backdrop-filter`, sehingga ringan di GPU seluler dan kontur peta dunia tetap terlihat halus.
- **Palet Warna & Emblem (`R-01`, `R-29`)**:
  - Kanvas: `#F2F5FB` (terang) / `#0E1220` (gelap); Teks Deep Slate Navy `#252A4A` & `#1B203A`; Muted `#7C83A3`.
  - Aksen Utama: Cobalt `#5B6BFF` (emblem cincin menggunakan gradasi fungsional cobalt ke sky `#38BDF8` tanpa aksen ungu klise, mengacu pada siluet cincin referensi pengguna).
  - Status Semantik (khusus indikator data): Emerald (`Positif`), Amber (`Sedang`), Coral (`Negatif / Dampak Tinggi`).
- **Evidensi Data Nyata (`C-5`)**:
  - Seluruh angka KPI, *donut progress rings*, matriks aktivitas, dan **kurva sparkline 7 hari (`dailyTrend`)** dihitung langsung dari data PostgreSQL melalui `GET /api/dashboard/summary` — tidak ada kurva atau angka statistik buatan.
- **Tipografi & Ikonografi**:
  - `Plus Jakarta Sans` (angka tabular & judul bersih) + `IBM Plex Mono` (stempel waktu & label metrik kecil).
  - Ikon vektor SVG *thin-stroke* (`1.8px`) seragam di seluruh navigasi dan tombol — tanpa emoji dekoratif.

---

## 3. Responsive Reflow (Desktop, Tablet, Phone)
1. **Desktop (`> 1100px`)**: Slim left icon rail (`68px`) + ruang kerja utama + panel Asisten Groq mengambang di kanan (`368px`, sticky).
2. **Tablet (`700px – 1100px`)**: Slim left icon rail tetap aktif + ruang kerja terpusat + tombol **Asisten** membuka panel Groq sebagai *slide-over drawer* halus.
3. **Phone (`< 700px`)**: Rail kiri berubah menjadi *floating frosted bottom icon bar* (`Ringkas`, `Berita`, `Asisten`, `Simpan`, `Sumber`) dengan target sentuh >= `44px`, input `16px`, dan tab Asisten penuh layar.
