# GTag

**GTag** adalah aplikasi web (PWA) survey dan tagging peta lapangan berbasis *offline-first* yang dibangun dengan React, TypeScript, Vite, dan Leaflet.

## Fitur Utama

- **Peta Interaktif Multi-Layer**: Beralih antara peta OpenStreetMap, Citra Satelit (Esri World Imagery), dan Topografi (OpenTopoMap) dengan default zoom skala **50 m** (zoom 18) dan auto-center ke **lokasi GPS aktual** beserta dot & lingkaran radius akurasi GPS.
- **Tab Titik / Pole**:
  - Tambah titik dengan klik langsung di peta atau tangkap otomatis dari koordinat GPS perangkat (*Tag di GPS*).
  - Geser posisi pin terpilih langsung di peta.
  - Kelola kategori kustom beserta warna pin, status survey (`Perlu Verifikasi`, `Terverifikasi`, `Temuan / Kendala`, `Arsip`), tag, atribut kustom (*key-value*), foto dokumentasi, dan catatan.
- **Tab Tagging Kabel**:
  - Kategori kabel bawaan: **C24**, **C36**, **C48**, **C96**, dan **C144** dengan penanda badge warna khusus di peta.
  - Kolom lengkap: **Panjang (m)**, **Start**, **End** (dengan saran otomatis dari daftar Titik/Pole), **Lokasi** (otomatis terisi koordinat & dapat diedit manual), **Foto Aktual**, status, surveyor, tag, dan catatan.
  - Mendukung filter per kategori kabel, pencarian, geser posisi pin di peta, serta impor/ekspor GeoJSON, KML, dan CSV.
- **Penyimpanan & Sinkronisasi Cloud / Database**:
  - **Offline-first Lokal**: IndexedDB (`gtag-db`) menyimpan seluruh data Titik, Kabel, dan foto secara lokal.
  - **Database Online Terpusat**:
    - **Firebase (Cloud Firestore)** *(Default)*: Auto-sync otomatis & sinkronisasi manual untuk koleksi `markers` dan `cables` (foto aktual disimpan di sub-koleksi `photos` agar tetap aman di Spark Plan gratis).
    - **Supabase (PostgreSQL)**: Upsert & tarik data langsung ke tabel `gtag_markers` dan `gtag_cables` (SQL setup tersedia 1-klik di dalam menu *Sync*).
    - **REST API Custom**: Kirim (`POST`) & muat (`GET`) payload JSON dengan dukungan Bearer Token.
  - **Nextcloud (WebDAV)**: Backup & restore file JSON langsung ke folder Nextcloud menggunakan App Password.
  - **Google Drive**: Mendukung **Google Drive API (OAuth 2.0)** maupun **Google Apps Script Web App**.
- **Impor & Ekspor Data**: Mendukung format **GeoJSON** (`.geojson`, `.json`), **KML** (`.kml`), dan **CSV** (`.csv`).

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

### Konfigurasi Opsional (`.env`)

Salin `.env.example` menjadi `.env` jika ingin mengisi default URL/key untuk Supabase, REST API, Nextcloud, atau Google Drive (seluruh pengaturan juga bisa diisi langsung melalui menu **Sync / Cloud / DB** di aplikasi).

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
