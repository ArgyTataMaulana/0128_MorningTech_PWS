# DESIGN.md — MorningTech (`0128_MorningTech_PWS`)

Dokumen arah visual ini memadukan preferensi pengguna (tampilan profesional bergaya dasbor SaaS minimalis yang bersih, cerah, dan transparan di atas foto latar asli) berdasarkan referensi yang diunggah, sambil tetap menjaga konsistensi kualitas dari [`miqdadbadjuber/anti-slop`](https://github.com/miqdadbadjuber/anti-slop).

---

## 1. Design Read & Identity
- **Produk**: **MorningTech** — dasbor briefing pagi berita IT, analisis Groq AI, dan asisten obrolan kontekstual.
- **Arah Visual**: *Luminous High-Key SaaS Dashboard* — kanvas terang *cool-alabaster* (`#F3F6FC`), *slim left icon rail* (`68px`), kartu mengambang transparan putih lembut dengan bayangan menyebar halus (*zero harsh black borders*), serta visualisasi data SVG tajam (*donut progress rings*, *smooth sparkline*, *segmented activity matrix*).
- **Dials**: `ENERGY 2 / RHYTHM 2 / MOTION 1`.

---

## 2. Visual System & Written Purpose
- **Kanvas & Foto Latar Asli (Non-AI)**:
  - Menggunakan 2 foto arsitektur matahari pagi asli dari Unsplash yang dipadukan secara *high-key* (`opacity: 0.24` + *radial luminous veil*) sehingga nuansa fotografi tetap terasa halus tanpa pernah membuat teks keruh.
- **Permukaan Transparan Bersih**:
  - Kartu utama dan panel Asisten Groq menggunakan `rgba(255, 255, 255, 0.84)` (terang) / `rgba(23, 29, 49, 0.80)` (gelap) dengan `backdrop-filter: blur(18px)` dan bayangan lembut `0 14px 36px -10px rgba(35, 45, 92, 0.08)`.
- **Palet Warna (Mengacu Referensi Pengguna)**:
  - Kanvas: `#F3F6FC` (terang) / `#0E1220` (gelap).
  - Teks: Deep Slate Navy `#252A4A` & `#1B203A` (terang), `#E8ECFF` (gelap); Muted `#7C83A3`.
  - Aksen Semantik: Cobalt `#5B6BFF`, Sky `#38BDF8`, Emerald `#22C55E`, Amber `#F59E0B`, Coral `#F43F5E`.
- **Tipografi & Ikonografi**:
  - `Plus Jakarta Sans` (angka tabular & judul bersih) + `IBM Plex Mono` (stempel waktu & label metrik kecil).
  - Ikon vektor SVG *thin-stroke* (`1.8px`) seragam di seluruh navigasi dan tombol — tanpa emoji dekoratif.

---

## 3. Responsive Reflow (Desktop, Tablet, Phone)
1. **Desktop (`> 1100px`)**: Slim left icon rail (`68px`) + ruang kerja utama + panel Asisten Groq mengambang di kanan (`368px`, sticky).
2. **Tablet (`700px – 1100px`)**: Slim left icon rail tetap aktif + ruang kerja terpusat + tombol **Asisten** membuka panel Groq sebagai *slide-over drawer* halus.
3. **Phone (`< 700px`)**: Rail kiri berubah menjadi *floating frosted bottom icon bar* (`Ringkas`, `Berita`, `Asisten`, `Simpan`, `Sumber`) dengan target sentuh >= `44px`, input `16px`, dan tab Asisten penuh layar.
