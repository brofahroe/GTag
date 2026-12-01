# GTag

**GTag** adalah aplikasi web (PWA) survey dan tagging peta lapangan berbasis *offline-first* yang dibangun dengan React, TypeScript, Vite, dan Leaflet.

## Fitur Utama

- **Peta Interaktif Multi-Layer**: Beralih antara peta OpenStreetMap, Citra Satelit (Esri World Imagery), dan Topografi (OpenTopoMap).
- **Penandaan & Tagging Lapangan**:
  - Tambah titik dengan klik langsung di peta atau tangkap otomatis dari koordinat GPS perangkat (*Tag di GPS*).
  - Geser posisi pin terpilih langsung di peta.
  - Kelola kategori kustom beserta warna pin, status survey (`Perlu Verifikasi`, `Terverifikasi`, `Temuan / Kendala`, `Arsip`), tag, atribut kustom (*key-value*), dan catatan.
- **Dokumentasi Foto**: Unggah dan kompresi foto dokumentasi langsung di browser dengan tampilan pratinjau.
- **Pencarian & Filter**: Filter titik berdasarkan kata kunci, kategori, status, dan tag.
- **Impor & Ekspor Data**: Mendukung format **GeoJSON** (`.geojson`, `.json`), **KML** (`.kml`), dan **CSV** (`.csv`).
- **Offline-First & Installable PWA**: Data disimpan secara lokal di IndexedDB (`gtag-db`) dan tile peta di-cache melalui Service Worker sehingga dapat diinstal di perangkat mobile maupun desktop.

## Tech Stack

- [React 19](https://react.dev/) & [TypeScript](https://www.typescriptlang.org/)
- [Vite](https://vite.dev/) + [vite-plugin-pwa](https://vite-pwa-org.netlify.app/)
- [Leaflet](https://leafletjs.com/)
- [IndexedDB (`idb`)](https://github.com/jakearchibald/idb)
- [Lucide React](https://lucide.dev/)

## Menjalankan Secara Lokal

### Prasyarat

- [Node.js](https://nodejs.org/) v18 atau lebih baru
- npm

### Instalasi

```bash
git clone https://github.com/brofahroe/GTag.git
cd GTag
npm install
```

### Mode Pengembangan

```bash
npm run dev
```

> **Catatan**: Server pengembangan menggunakan HTTPS (*self-signed certificate* melalui `@vitejs/plugin-basic-ssl`) agar fitur GPS/Geolocation dan PWA dapat diuji di perangkat mobile.

### Build Produksi & Preview

```bash
npm run build
npm run preview
```

### Linting

```bash
npm run lint
```
