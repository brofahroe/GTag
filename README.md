# GTag

**GTag** adalah aplikasi web (PWA) survey dan tagging peta lapangan berbasis *offline-first* yang dibangun dengan React, TypeScript, Vite, dan Leaflet.

## Fitur Utama

- **Autentikasi Google & Role-Based Access Control (Firebase Auth + Firestore)**:
  - Login menggunakan **Google OAuth** melalui Firebase Authentication (`gtag-16922`).
  - Mendukung 4 role pengguna yang tersimpan di koleksi Firestore `users`:
    - **Surveyor**: Tambah & edit Titik/Pole & Cluster, tagging GPS, dan unggah foto dokumentasi (nama surveyor terisi otomatis dari akun Google).
    - **Permit**: Tinjau seluruh titik/cluster, ubah status verifikasi/perizinan, tambah catatan/tags/foto, dan ekspor data.
    - **Manager**: Akses penuh data titik/cluster, hapus data, kelola kategori, impor/ekspor, dan ubah role Surveyor/Permit.
    - **Admin**: Akses penuh termasuk manajemen semua role pengguna (`Surveyor`, `Permit`, `Manager`, `Admin`) dan reset data.
  - Pengguna pertama yang login otomatis menjadi **Admin** (atau tentukan lewat `VITE_ADMIN_EMAILS` di `.env`).
- **Peta Interaktif Multi-Layer**: Beralih antara peta OpenStreetMap, Citra Satelit (Esri World Imagery), dan Topografi (OpenTopoMap) dengan default zoom skala **50 m** (zoom 18) dan auto-center ke **lokasi GPS aktual** beserta dot & lingkaran radius akurasi GPS.
- **Tab Titik / Pole**:
  - Tambah titik dengan klik langsung di peta atau tangkap otomatis dari koordinat GPS perangkat (*Tag di GPS*).
  - Geser posisi pin terpilih langsung di peta.
  - Kelola kategori kustom beserta warna pin, status survey (`Perlu Verifikasi`, `Terverifikasi`, `Temuan / Kendala`, `Arsip`), tag, atribut kustom (*key-value*), foto dokumentasi, dan catatan.
- **Tab Tag HomePass (Auto-Grab Nomor Rumah dari Peta)**:
  - Klik rumah di peta (atau gunakan **Tag HP di GPS**) untuk menandai titik HomePass — otomatis mengambil **nomor rumah** (`addr:housenumber`) & nama jalan dari peta OpenStreetMap (Nominatim + Overpass fallback) langsung menjadi **judul titik** (`title`), lengkap dengan tombol **Grab No. Rumah** untuk ambil ulang.
  - Dilengkapi jenis bangunan (`Rumah`, `Ruko / Toko`, `Kantor`, `Apartemen`, `Kos / Kontrakan`, `Lainnya`), deteksi **Cluster** otomatis jika berada di dalam boundary, kolom **FAT / ODP Terdekat**, foto dokumentasi, serta label nomor rumah langsung di peta.
  - Mendukung sinkronisasi otomatis ke Firestore (`homepasses`) dan impor/ekspor GeoJSON, KML, serta CSV.
- **Tab Poligon Boundary Cluster**:
  - Gambar poligon batas wilayah cluster langsung dengan klik di peta (atau rekam sudut batas dari koordinat GPS aktual), dilengkapi tombol **Undo**, **Selesai**, dan pratinjau luas real-time.
  - Hitung otomatis **Luas Area** (`m²` / `ha`), **Keliling** (`m`), serta jumlah **Titik & HomePass di dalam boundary**.
  - Edit bentuk poligon langsung di peta dengan menggeser titik sudut, atur warna & transparansi area, kode cluster/FDT, target **Homepass (HP)**, status, tags, dan catatan.
  - Sinkronisasi otomatis ke Firestore (`clusters`), serta impor/ekspor **GeoJSON Polygon**, **KML Polygon** (Google Earth/QGIS), dan **CSV**.
- **Penyimpanan & Sinkronisasi Cloud / Database**:
  - **Offline-first Lokal**: IndexedDB (`gtag-db`) menyimpan seluruh data Titik, Cluster, dan foto secara lokal.
  - **Database Online Terpusat**:
    - **Firebase (Cloud Firestore)** *(Default)*: Auto-sync otomatis & sinkronisasi manual untuk koleksi `markers` dan `clusters` (foto dokumentasi disimpan di sub-koleksi `photos` agar tetap aman di Spark Plan gratis).
    - **Supabase (PostgreSQL)**: Upsert & tarik data langsung ke tabel `gtag_markers` dan `gtag_clusters` (SQL setup tersedia 1-klik di dalam menu *Sync*).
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
