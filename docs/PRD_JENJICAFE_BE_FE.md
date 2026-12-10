# Product Requirements Document (PRD) — Jenji Cafe Web, POS & Operations (Backend & Frontend)

| Atribut | Detail |
|---|---|
| **Nama Proyek** | Jenji Cafe — Website Cafe, POS Offline-First, Inventory AI & Purchasing |
| **Versi Dokumen** | `v2.0` (Fullstack BE + FE — Sinkron dengan Implementasi Backend v1.0) |
| **Target Pembaca** | Frontend Engineer (FE), Backend Engineer (BE), UI/UX Designer, QA, Owner/Manajemen |
| **Status Backend** | ✅ Fase 1 (MVP) Terimplementasi di `jenjicafe` (NestJS 11 + Prisma 7 + PostgreSQL) |
| **Rekomendasi Frontend** | Next.js (App Router + TypeScript + Tailwind CSS + PWA/Service Worker + IndexedDB/Dexie) |
| **Identitas Brand** | **Biru Statement** (`#1D4ED8` Primary, `#0F172A` Slate Dark, `#38BDF8` Sky Accent) |

---

## 1. Latar Belakang, Tujuan Bisnis & Ruang Lingkup

### 1.1 Masalah Bisnis yang Diselesaikan (Dari Hasil Wawancara Klien)
1. **Keterbatasan Lisensi POS Lama (Moka POS):** Dibatasi maksimal **5 akun** berdasarkan paket langganan → Digantikan sistem *in-house* dengan **unlimited staff account** dan pembagian hak akses granular lintas divisi (`Owner`, `Manajemen`, `Head Kitchen`, `Head Bar`, `Pegawai/Kasir`).
2. **Transaksi / Menu Nyangkut Saat Koneksi Putus:** Internet cafe tidak selalu stabil → Diselesaikan dengan arsitektur **PWA Offline-First (IndexedDB + FIFO Sync Queue + Idempotency Key)** yang tidak pernah menghilangkan transaksi maupun membuat transaksi ganda.
3. **Kontrol Kebocoran Void & Selisih Kas:** Dibutuhkan otorisasi ketat untuk pembatalan transaksi/item (**PIN 6 digit** sesuai divisi Kitchen/Bar/Manajemen), pemisahan **Void Stok** (*Return to Stock* vs *Waste*), pencatatan **Modal Awal Laci Rp 200.000** terpisah dari omzet, dan **Immutable Audit Trail**.
4. **Kontrol Stok Limited Item & Budget Belanja Rp 5 Juta/Bulan:** Dibutuhkan peringatan dini stok menipis berbasis **BE → Gemini AI** (*prediksi hari habis & rekomendasi belanja*) serta pengaman **Purchasing** otomatis (warning ≥ 80%, wajib approval Owner jika > Rp 5.000.000/bulan).
5. **Pengalaman Pelanggan Modern:** Website cafe SEO-friendly bertema **Biru Statement**, preview ketersediaan meja area **Non-Smoking & Smoking**, dan **QR Self-Order + Midtrans QRIS Dinamis** di meja.

### 1.2 Penguncian Scope: Fase 1 (MVP) vs Fase 2
| Kategori | In-Scope Fase 1 (Wajib Go-Live) | Out-of-Scope (Masuk Fase 2) |
|---|---|---|
| **Web & Customer** | Landing Page (`#1`), Menu Real-Time (`#2`), QR Meja + QRIS Dinamis (`#8`), PWA (`#17`), SEO (`#18`) | Program Loyalty/Member, Voucher Promo kompleks, Integrasi GoFood/GrabFood |
| **POS & Meja** | POS Kasir (`#3`), Keranjang (`#4`), Pay First & Open Bill (`#5`), Denah Meja Smoking/Non-Smoking (`#6`, `#7`), Shift Kasir Modal Rp 200rb | Split Bill per item kompleks, Kitchen Display System (KDS) layar khusus |
| **Offline Mode** | Offline Mode (`#10`), Local Storage/IndexedDB (`#11`), FIFO Sync Offline → Online (`#12`), Offline PIN Verification | Sinkronisasi Peer-to-Peer lokal antar tablet tanpa internet |
| **Kontrol & Audit** | Unlimited User RBAC, Otorisasi Void PIN + Void Stok (`#14`), Audit Trail (`#13`) | Integrasi Absensi Biometrik **IRIS / eyeRIS** & HR Payroll |
| **Stok, AI & Finance** | Hybrid Inventory (Limited Item + Raw Materials), BE → Gemini AI Warning Stok, Purchasing Guardrail Rp 5jt/bln (`#9`), Dashboard (`#15`), Transaksi (`#16`), Laporan Harian, Arus Kas & Export CSV/Excel | Full Accounting (COA, Jurnal Umum, Buku Besar, Neraca), Full BOM/Recipe gramasi otomatis per cangkir, Multi-Outlet |

---

## 2. Design System, Branding & Arsitektur Aplikasi Frontend (FE)

### 2.1 Identitas Visual: **Biru Statement**
- **Palette Utama:**
  - `Primary (Statement Blue)`: `#1D4ED8` (CTA utama, header highlight, badge aktif, ikon PWA)
  - `Primary Hover / Deep`: `#1E40AF`
  - `Dark Surface / Text`: `#0F172A`
  - `Accent Sky`: `#38BDF8` (indikator online, status *Available*)
  - `Background Clean`: `#F8FAFC` / `#FFFFFF`
- **Semantic Status Colors (Wajib Konsisten di POS & Admin):**
  - `AVAILABLE` / `PAID` / `SYNCED` / `ONLINE`: Emerald (`#10B981`)
  - `LIMITED` / `BILLING` / `PENDING_SYNC` / `BUDGET_WARNING`: Amber (`#F59E0B`)
  - `SOLD_OUT` / `OCCUPIED` / `VOIDED` / `OVER_BUDGET` / `OFFLINE` / `SYNC_CONFLICT`: Rose/Red (`#EF4444`)
  - `RESERVED` / `CLEANING` / `OPEN_BILL`: Indigo/Blue (`#3B82F6`)

### 2.2 Target Perangkat & Breakpoints FE
1. **Customer Web & QR Self-Order:** Mobile-first (`360px – 430px`) dengan tombol aksi bawah (*sticky bottom cart bar*), tetap responsif di desktop (`1280px+`) untuk Landing Page.
2. **POS Kasir PWA:** Dioptimalkan untuk **Tablet Landscape (`1024px – 1366px`)** & Desktop POS: layout 2 kolom (kiri: grid kategori & menu touch-friendly minimal target klik `48x48px`, kanan: keranjang pesanan & tombol bayar).
3. **Backoffice Admin / Head Kitchen / Head Bar:** Desktop-first (`1280px+`) dan tetap fungsional di mobile (`390px`) agar Owner bisa approve PO over-budget dari HP.

### 2.3 Sitemap & Zona Aplikasi Frontend

```mermaid
flowchart TD
    ROOT["Jenji Cafe Web & PWA"] --> PUB["Zona 1: Public Web & QR Self-Order"]
    ROOT --> POS["Zona 2: POS Kasir PWA (Offline-First)"]
    ROOT --> ADM["Zona 3: Backoffice & Divisi Dashboard"]

    PUB --> P1["/ (Landing Page Biru Statement + SEO)"]
    PUB --> P2["/menu & /menu/[slug] (Katalog Real-Time)"]
    PUB --> P3["/q/[qrToken] (QR Meja Self-Order + QRIS Dinamis)"]

    POS --> O1["/pos/shift (Open/Close Shift Modal Rp 200rb)"]
    POS --> O2["/pos (Kasir: Pay First & Open Bill)"]
    POS --> O3["/pos/tables (Denah Meja Smoking/Non-Smoking)"]
    POS --> O4["/pos/open-bills (Daftar Bill Aktif & Void PIN)"]
    POS --> O5["/pos/sync (Antrean Transaksi Offline & Status Sync)"]

    ADM --> A1["/admin/dashboard (KPI sesuai Role/Station)"]
    ADM --> A2["/admin/orders (Manajemen Data Transaksi)"]
    ADM --> A3["/admin/menus & /admin/tables (Master Data)"]
    ADM --> A4["/admin/inventory & /admin/ai-alerts (Stok & AI Warning)"]
    ADM --> A5["/admin/purchasing (PO & Budget Rp 5 Juta/Bulan)"]
    ADM --> A6["/admin/voids & /admin/audit-logs (Kontrol Internal)"]
    ADM --> A7["/admin/reports (Laporan Harian, Cash Flow, Export CSV)"]
    ADM --> A8["/admin/users (Unlimited Staff, Role & PIN 6 Digit)"]
```

---

## 3. Aktor, Role, Station & Matriks Akses (FE Route + BE RBAC)

### 3.1 Pembagian 5 Role + Customer Publik
| Position Code | Station Default | Akses Aplikasi FE | Akun Seeder Default (Password: `password123`) |
|---|---|---|---|
| `OWNER` | `ALL` | Full POS + Full Admin + Approve PO Over-Budget + Void All | `owner@jenjicafe.com` (PIN: `111111`) |
| `MANAGEMENT` | `ALL` | Full POS + Full Admin + Laporan Harian/Finance + Void All | `manajemen@jenjicafe.com` (PIN: `222222`) |
| `HEAD_KITCHEN` | `KITCHEN` | Dashboard Kitchen, Restock Menu Kitchen, Bahan Baku Kitchen, AI Alert Kitchen, PO Kitchen, Void History Kitchen, **PIN Void Kitchen** | `headkitchen@jenjicafe.com` (PIN: `333333`) |
| `HEAD_BAR` | `BAR` | Dashboard Bar, Restock Menu Bar, Bahan Baku Bar, AI Alert Bar, PO Bar, Void History Bar, **PIN Void Bar** | `headbar@jenjicafe.com` (PIN: `444444`) |
| `STAFF` | `NONE` | POS Kasir, Shift Open/Close, Denah Meja, Open Bill, Offline Sync, Request Void (wajib PIN atasan) | `kasir@jenjicafe.com` (Tanpa PIN Void) |
| `CUSTOMER` | — | Landing Page, Menu Publik, Status Meja Publik, QR Self-Order + QRIS Dinamis (tanpa login) | Publik |

### 3.2 Aturan Proteksi FE & BE
- **FE:** Sembunyikan menu navigasi yang tidak dimiliki `user.permissions` (dari `GET /api/v1/auth/me` atau response login) dan redirect ke halaman default role (`STAFF` → `/pos`, `HEAD_*` / `OWNER` / `MANAGEMENT` → `/admin/dashboard`).
- **BE:** Seluruh endpoint non-publik dijaga global oleh `JwtAuthGuard` + `PermissionsGuard` + `StationGuard`. BE tidak pernah mempercayai filter dari FE — pemisahan `KITCHEN` vs `BAR` dipaksa langsung di level query & service BE.

---

## 4. Kontrak Integrasi Global BE ↔ FE

### 4.1 Base URL, Versioning & Headers
- **Base URL:** `{API_ORIGIN}/api/v1` (Swagger UI tersedia di `{API_ORIGIN}/api/docs`)
- **Autentikasi:**
  - Kirim `Authorization: Bearer <access_token>` (disarankan utama untuk PWA/SPA) dan/atau `credentials: 'include'` (HttpOnly cookie `Authentication`).
  - Saat menerima HTTP `401 Unauthorized`, FE interceptor otomatis memanggil `POST /api/v1/auth/refresh` dengan `refresh_token`, menyimpan token baru (*token rotation*), lalu mengulang request awal (gunakan *single-flight queue* agar tidak memanggil refresh berkali-kali secara paralel).
- **Header `X-Device-Id`:** FE POS PWA wajib membuat 1 UUID permanen per perangkat (disimpan di `localStorage` sebagai `jenji_device_id`, misal `POS-TAB-9F2A`) dan mengirimkannya di header `X-Device-Id` pada semua request Login, Shift, Order, Void, dan Offline Sync.

### 4.2 Format Response & Error Envelope (Aktual di BE)
```json
// Success (TransformInterceptor)
{
  "statusCode": 200,
  "message": "Data retrieved successfully",
  "data": { }
}

// Error (HttpExceptionFilter)
{
  "statusCode": 400,
  "message": "SHIFT_NOT_OPEN: Kasir wajib melakukan Open Shift (Modal Rp 200.000) sebelum membuat transaksi",
  "data": null,
  "errors": null
}
```

### 4.3 Aturan Mata Uang & Tanggal (Wajib Sama di FE & BE)
- **Uang (IDR):** BE selalu mengirim & menerima **integer Rupiah** (misal `28000`, `200000`, `5000000`) tanpa desimal. FE memformat tampilan menggunakan `Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })` → `Rp 28.000`.
- **Zona Waktu:** Semua timestamp API berbentuk **ISO-8601 UTC**. FE menampilkan jam operasional ke user dalam **WIB (`Asia/Jakarta`, `UTC+7`)**. Query tanggal laporan (`?date=YYYY-MM-DD`, `?from=...&to=...`) dikirim dalam tanggal lokal WIB.

---

## 5. Spesifikasi Detail per Modul (Backend + Frontend)

---

### Modul 1: Website Cafe Publik, Menu Digital, SEO & PWA
*(Mencakup Fitur `#1`, `#2`, `#17`, `#18` + `Biru Statement`)*

#### A. Kebutuhan Frontend (FE)
1. **Landing Page (`/`):**
   - Hero section bertema **Biru Statement**, tagline, jam buka, alamat, peta, highlight menu unggulan, serta widget **Live Table Availability** (menampilkan jumlah meja kosong per area: *Non-Smoking Indoor* vs *Smoking Outdoor*).
   - Wajib menggunakan SSR/SSG (Next.js) agar mesin pencari mengindeks konten dengan optimal.
2. **Halaman Katalog Menu (`/menu`) & Detail SEO (`/menu/[slug]`):**
   - Filter berdasarkan kategori (`Signature Coffee`, `Artisan Pastry`, `Main Course`), station (`BAR`/`KITCHEN`), dan pencarian teks.
   - Menampilkan badge stok real-time dari field `availability_status`:
     - `AVAILABLE` → badge hijau (atau tanpa badge)
     - `LIMITED` → badge kuning *"Terbatas • Sisa `{current_stock}`"*
     - `SOLD_OUT` → card sedikit redup + badge merah *"Habis"*
3. **SEO Checklist FE:**
   - Dynamic `<title>`, `<meta name="description">`, Open Graph (`og:title`, `og:image`), canonical URL, `sitemap.xml`, `robots.txt`, dan `<script type="application/ld+json">` bertipe `CafeOrCoffeeShop` & `MenuItem`.
4. **PWA Checklist FE:**
   - `manifest.json` (`theme_color: "#1D4ED8"`, `display: "standalone"`, ikon 192px & 512px) + Service Worker caching untuk shell UI POS & aset statis.
   - Banner/tombol *"Install Aplikasi POS"* di browser tablet kasir.

#### B. Kebutuhan Backend (BE — Terimplementasi)
- `GET /api/v1/public/cafe-info` (`@Public`) → info cafe, tema *Biru Statement*, tarif pajak/service, metadata SEO.
- `GET /api/v1/public/menus?category_id=&station=&search=` (`@Public`) → daftar kategori aktif + item menu dengan `availability_status` terhitung otomatis.
- `GET /api/v1/public/menus/:slug` (`@Public`) → detail menu SEO-friendly.
- `GET /api/v1/public/tables/availability` (`@Public`) → agregasi meja kosong & kursi tersedia per zona tanpa membocorkan data transaksi/pelanggan.

#### C. Acceptance Criteria
- [ ] Halaman `/`, `/menu`, dan `/menu/[slug]` memiliki skor Lighthouse SEO ≥ 90 dan dapat diakses tanpa login.
- [ ] Saat *Butter Croissant* (Limited Item) stoknya menyentuh batas minimum (`≤ 3`), badge `LIMITED` otomatis muncul di web publik; saat `0`, muncul `SOLD_OUT`.
- [ ] Aplikasi dapat di-install ke home screen tablet/HP sebagai PWA standalone.

---

### Modul 2: Table Management (Non-Smoking / Smoking) & QRIS di Meja
*(Mencakup Fitur `#6`, `#7`, `#8` + `Area Non-Smoking`)*

#### A. Kebutuhan Frontend (FE)
1. **Denah Meja POS (`/pos/tables`) & Admin (`/admin/tables`):**
   - Tab/filter zona: **Semua**, **Non-Smoking**, **Smoking**, **VIP/Outdoor**.
   - Toggle tampilan **Visual Denah (Grid Koordinat `pos_x`, `pos_y`)** dan **Daftar Kartu Meja**.
   - Warna kartu mencerminkan status (`AVAILABLE`, `RESERVED`, `OCCUPIED`, `BILLING`, `CLEANING`).
   - Klik meja `OCCUPIED` menampilkan preview `active_order` (nomor nota, nama tamu, grand total) dengan tombol cepat: *Tambah Pesanan*, *Pindah Meja*, *Bayar Bill*, atau *Tandai Bersih (`AVAILABLE`)*.
   - Di halaman Admin: tombol **Download / Cetak Stiker QR Meja** (generate QR dari URL `{WEB_ORIGIN}/q/{qr_token}`) + tombol *Regenerate QR Token*.
2. **Customer QR Self-Order (`/q/[qrToken]`):**
   - Header otomatis menampilkan lokasi meja: contoh **"Meja NS-01 • Area Non-Smoking Indoor"**.
   - Pelanggan pilih menu (item `SOLD_OUT` tidak bisa ditambahkan; kuantitas *Limited Item* dibatasi maksimal `current_stock`), masukkan nama opsional & catatan per item (misal *"Less ice"*), lalu klik **Bayar dengan QRIS**.
   - **Layar Pembayaran QRIS (`/q/[qrToken]/payment/[orderId]`):**
     - Menampilkan gambar/canvas QRIS dari `qris_url` / `qris_string`, nominal exact `grand_total`, tombol *Download QR*, dan **countdown timer 15 menit** (`expired_at`).
     - FE melakukan polling ringan ke `GET /api/v1/public/orders/:orderId/payment-status` setiap **3 detik** hingga status berubah menjadi `PAID` (tampilkan layar sukses + nomor nota) atau `EXPIRED` (tampilkan tombol pesan ulang).
   - Jika koneksi server gagal/offline, tampilkan layar ramah: *"Pemesanan mandiri sedang tidak tersedia, silakan pesan melalui kasir."*

#### B. Kebutuhan Backend (BE — Terimplementasi)
- `GET/POST/PATCH /api/v1/zones` (CRUD Zona `NON_SMOKING`, `SMOKING`, `VIP`, `OUTDOOR`)
- `GET/POST/PATCH /api/v1/tables`, `PATCH /api/v1/tables/:id/status`, `POST /api/v1/tables/:id/regenerate-qr`
  - Guard: menolak perubahan status ke `AVAILABLE` jika masih ada Open Bill aktif (`409 Conflict`).
- `GET /api/v1/public/tables/:qrToken` (`@Public`) → validasi QR meja aktif.
- `POST /api/v1/public/tables/:qrToken/orders` (`@Public`) → buat order `PENDING_PAYMENT` + charge **Midtrans Core API QRIS Dinamis** (expiry 15 menit).
- `GET /api/v1/public/orders/:orderId/payment-status` (`@Public`) → cek status settlement.
- `POST /api/v1/webhooks/midtrans` (`@Public`, verifikasi `SHA-512` signature & idempotent) → auto-`PAID`, potong stok *Limited Item* via `FOR UPDATE`, update meja `OCCUPIED`, catat `CashFlowEntry`.

#### C. Acceptance Criteria
- [ ] Customer scan QR meja `NS-01` → muncul label Non-Smoking → checkout menghasilkan QRIS Dinamis valid dengan countdown 15 menit.
- [ ] Setelah webhook Midtrans `settlement` masuk, layar HP customer otomatis berpindah ke *Pembayaran Berhasil* dalam ≤ 5 detik, stok terpotong, dan status meja berubah `OCCUPIED`.
- [ ] Kasir tidak dapat mengubah meja ke `AVAILABLE` bila masih ada Open Bill belum lunas.

---

### Modul 3: Shift Kasir (Modal Awal Rp 200.000) & Rekonsiliasi Kas
*(Mencakup Wawancara `#4` + Dasar Laporan Harian `#3`)*

#### A. Kebutuhan Frontend (FE)
1. **Shift Gate di POS (`/pos`):**
   - Setiap kali kasir membuka `/pos`, FE cek `GET /api/v1/shifts/current` (atau `local_shift` di IndexedDB saat offline).
   - Jika belum ada shift `OPEN`, tampilkan modal/halaman wajib **Buka Shift Kasir** sebelum kasir bisa masuk layar transaksi:
     - Input **Modal Awal Laci (Float)** otomatis terisi `Rp 200.000` (dari `settings.DEFAULT_OPENING_CASH`), bisa diedit jika ada kondisi khusus, ditambah info jelas: *"Modal awal tidak dihitung sebagai omzet penjualan."*
2. **Menu Kas Keluar Darurat (Petty Cash Out):**
   - Tombol *"Catat Kas Keluar Laci"* di sidebar POS (misal beli es batu Rp 20.000) → input nominal & keterangan wajib.
3. **Layar Tutup Shift / Closing (`/pos/shift`):**
   - Menampilkan ringkasan non-tunai & ringkasan kas yang diharapkan sistem (`Modal Awal + Penjualan Cash - Kas Keluar`).
   - Kasir menginput **Uang Fisik Aktual di Laci** (opsional: bantu dengan kalkulator pecahan uang kertas/koin).
   - Sistem menampilkan **Selisih Kas (`variance`)** secara live. Jika `variance !== 0`, kolom **Alasan Selisih Kas** otomatis menjadi **wajib diisi** sebelum tombol *Tutup Shift* aktif.
   - Jika masih ada Open Bill aktif, tampilkan peringatan dengan opsi *Selesaikan Dulu* atau centang *Serah Terima Open Bill ke Shift Berikutnya (`handover_open_bills: true`)*.

#### B. Kebutuhan Backend (BE — Terimplementasi)
- `GET /api/v1/shifts/current`
- `POST /api/v1/shifts/open` (idempotent via `client_shift_id`, default `opening_cash = 200000`, tolak double shift `409 SHIFT_ALREADY_OPEN`, **tidak** memasukkan modal ke `cash_flow_entries`)
- `POST /api/v1/shifts/:id/petty-cash-out` (increment `total_cash_out` + catat `CashFlowEntry` `CASH_OUT/PETTY_CASH_EXPENSE`)
- `POST /api/v1/shifts/:id/close` (hitung ulang dari settled payments, validasi `OPEN_BILLS_EXIST`, wajibkan `notes` saat `variance != 0` → `VARIANCE_NOTE_REQUIRED`)
- `GET /api/v1/shifts` (riwayat semua shift & selisih kas khusus Owner/Manajemen)

#### C. Acceptance Criteria
- [ ] Kasir tanpa shift `OPEN` tidak bisa membuat transaksi POS (ditolak baik di UI maupun BE dengan `SHIFT_NOT_OPEN`).
- [ ] Modal Rp 200.000 masuk ke `expected_closing_cash` namun **tidak menambah** angka omzet/penjualan harian.
- [ ] Jika `actual_closing_cash != expected_closing_cash` tanpa mengisi alasan, submit ditolak.

---

### Modul 4: POS Kasir, Keranjang Pesanan, Pay First & Open Bill
*(Mencakup Fitur `#3`, `#4`, `#5`)*

#### A. Kebutuhan Frontend (FE)
1. **Layar Utama Kasir (`/pos`):**
   - **Panel Kiri (Katalog):** Filter kategori cepat, search bar, badge stok *Limited Item* real-time, klik kartu langsung tambah ke keranjang.
   - **Panel Kanan (Keranjang Pesanan):**
     - Pilih tipe: **Dine-In** (pilih meja dari dropdown/modal denah) atau **Takeaway**.
     - Pilih mode tagihan: **Bayar Langsung (`PAY_FIRST`)** atau **Open Bill (`OPEN_BILL`)**.
     - Edit qty (`+`/`-`), tambah catatan per item, input nama pelanggan opsional, diskon manual (jika berwenang).
     - Live kalkulasi: `Subtotal`, `Diskon`, `Service Charge`, `Pajak PB1 (10%)`, dan `Grand Total` (harus memakai formula pembulatan integer yang sama persis dengan `OrdersService.computeTotals` di BE!).
2. **Modal Pembayaran (Pay First & Pelunasan Open Bill):**
   - Pilihan metode bayar: **Tunai (`CASH`)**, **QRIS Dinamis (`QRIS_DYNAMIC`)**, **QRIS Statis (`QRIS_STATIC`)**, **Transfer (`BANK_TRANSFER`)**, **EDC (`EDC`)**.
   - **Saat Offline:** Opsi `QRIS_DYNAMIC` otomatis **dinonaktifkan (disabled)** dengan tooltip *"Butuh koneksi internet"*.
   - **Saat Cash:** Shortcut nominal cepat (*Uang Pas*, *Rp 50.000*, *Rp 100.000*) + tampilkan **Kembalian** secara real-time.
   - **Cetak Struk:** Tombol print struk thermal (`58mm` / `80mm` via CSS `@media print` atau Web Bluetooth/ESC-POS).
3. **Daftar Open Bill Aktif (`/pos/open-bills`):**
   - Menampilkan semua transaksi `status = OPEN` dikelompokkan per meja.
   - Aksi pada tiap Open Bill: **Tambah Item (Batch Baru)**, **Pindah Meja**, **Void Item/Bill (PIN)**, dan **Bayar & Tutup Bill**.

#### B. Kebutuhan Backend (BE — Terimplementasi)
- `POST /api/v1/orders` (idempotent via `client_order_id`, row-lock `FOR UPDATE` saat potong stok *Limited Item*, support `PAY_FIRST` & `OPEN_BILL`)
- `POST /api/v1/orders/:id/items` (tambah item dengan `batch_number` berurutan & hitung ulang total)
- `PATCH /api/v1/orders/:id/move-table` (pindah meja & sinkronkan status meja lama/baru)
- `POST /api/v1/orders/:id/pay` (lunasi Open Bill; untuk `QRIS_DYNAMIC` mengubah meja → `BILLING` dan generate QR Midtrans)
- `GET /api/v1/orders` & `GET /api/v1/orders/:id`

#### C. Acceptance Criteria
- [ ] Kasir dapat membuat order *Pay First* (Cash & QRIS Dinamis) dan *Open Bill* (tambah item batch #2, pindah meja, lalu lunasi).
- [ ] Pembelian melebihi sisa stok *Limited Item* saat online ditolak dengan pesan `INSUFFICIENT_STOCK`.

---

### Modul 5: Otorisasi Void via PIN, Void Stok & Audit Trail
*(Mencakup Fitur `#13`, `#14` + `Void Stok`)*

#### A. Kebutuhan Frontend (FE)
1. **Modal Void Transaksi / Item (Di Layar POS / Open Bills / Detail Transaksi):**
   - Langkah 1: Pilih cakupan (**Void Item Tertentu** + qty, atau **Void Seluruh Transaksi**).
   - Langkah 2: Pilih perlakuan **Void Stok** (wajib untuk *Limited Item*):
     - **`RETURN_STOCK`** — *"Belum dibuat dapur/bar (Stok dikembalikan)"*
     - **`WASTE`** — *"Sudah terlanjur dibuat / tumpah / rusak (Stok tidak kembali, dicatat sebagai Waste)"*
   - Langkah 3: Pilih alasan (`CUSTOMER_CANCEL`, `WRONG_INPUT`, `OUT_OF_STOCK`, `QUALITY_ISSUE`, `OTHER`) + catatan tambahan.
   - Langkah 4: **Numpad Input PIN 6 Digit Atasan** (masked `••••••`) dengan label dinamis sesuai divisi item:
     - Item `KITCHEN` → *"Masukkan PIN Head Kitchen atau Manajemen/Owner"*
     - Item `BAR` → *"Masukkan PIN Head Bar atau Manajemen/Owner"*
     - `FULL_ORDER` → *"Masukkan PIN Owner / Manajemen"*
   - Jika PIN salah atau divisi tidak berwenang (`403 INVALID_APPROVER_PIN`), tampilkan shake animation + pesan error jelas tanpa menutup form.
2. **Halaman Riwayat Void (`/admin/voids`) & Audit Trail (`/admin/audit-logs`):**
   - Tabel riwayat void menampilkan siapa pemohon, siapa approver PIN, tag `OFFLINE` jika diotorisasi saat offline, badge `RETURN_STOCK` vs `WASTE`, dan estimasi nilai kerugian waste.
   - Tabel Audit Trail (khusus Owner/Manajemen) dengan filter `action`, `entity_type`, `actor`, `is_offline_event`, serta modal diff JSON (`before_data` vs `after_data`).

#### B. Kebutuhan Backend (BE — Terimplementasi)
- `POST /api/v1/auth/verify-pin` & `GET /api/v1/auth/offline-approvers`
- `POST /api/v1/orders/:id/void` (validasi PIN per station, update stok `VOID_RETURN` vs `WASTE_LOSS`, refund cash flow bila order sudah `PAID`, immutable `VoidLog` & `AuditLog`)
- `GET /api/v1/voids` (otomatis terfilter station untuk Head Kitchen/Head Bar)
- `GET /api/v1/audit-logs` (Owner/Manajemen only)

#### C. Acceptance Criteria
- [ ] Head Bar (`444444`) **gagal** mengotorisasi void item `KITCHEN` (`403`), namun **berhasil** untuk item `BAR`; Owner (`111111`) berhasil untuk semua.
- [ ] Void `RETURN_STOCK` menambah saldo stok +1 di `StockLedger`; Void `WASTE` tidak menambah stok dan tercatat nilainya di Laporan Harian.

---

### Modul 6: Offline Mode, Penyimpanan Lokal & Sinkronisasi (Anti "Menu Nyangkut")
*(Mencakup Fitur `#10`, `#11`, `#12` + Wawancara `#11`)*

#### A. Kebutuhan Frontend (FE — Arsitektur IndexedDB & Sync Worker)
1. **Status Bar Koneksi Permanen di Header POS:**
   - Hijau: `● Online — Semua data tersinkron`
   - Kuning: `● Menyinkronkan (3 transaksi tertunda)...`
   - Merah: `● Mode Offline — Transaksi disimpan lokal (3 tertunda)`
2. **Skema IndexedDB (Disarankan pakai `Dexie.js`):**
   - `master_cache`: hasil dari `GET /api/v1/sync/bootstrap` (zones, tables, categories, menus, settings, server_time) — di-refresh setiap login, buka shift, dan setiap 15 menit saat online.
   - `offline_approvers`: daftar `{ user_id, full_name, position_code, station, can_approve_all, can_approve_kitchen, can_approve_bar, pin_salt, offline_pin_verifier, pbkdf2_iterations }`.
   - `pending_events`: antrean FIFO `{ seq (autoIncrement), event_id (UUID), type, client_created_at, payload, retry_count, status }`.
   - `local_orders` & `local_shift`: state operasional lokal agar kasir tetap bisa lihat riwayat & cetak ulang struk bernomor `OFF-{DEVICE}-{SEQ}` saat offline.
3. **Verifikasi PIN Offline di Browser (Web Crypto API — 100% Kompatibel dengan BE `PinUtil`):**
   - Saat offline, FE memvalidasi 6 digit PIN menggunakan `window.crypto.subtle.importKey('raw', pinBytes, 'PBKDF2', false, ['deriveBits'])` dengan `{ name: 'PBKDF2', salt: utf8Bytes(approver.pin_salt), iterations: approver.pbkdf2_iterations (10000), hash: 'SHA-256' }` lalu bandingkan hex 32-byte hasilnya dengan `approver.offline_pin_verifier` serta cek flag `can_approve_kitchen` / `can_approve_bar` / `can_approve_all`!
4. **Auto-Sync Worker & Halaman Antrean (`/pos/sync`):**
   - Listen `window.addEventListener('online', runSync)` + interval cek tiap 30 detik bila `pending_events.length > 0`.
   - Kirim batch ke `POST /api/v1/sync/batch` secara FIFO.
   - Hapus event dari `pending_events` jika response item berstatus `SYNCED`, `ALREADY_SYNCED`, atau `SYNCED_WITH_CONFLICT`.
   - Jika `SYNCED_WITH_CONFLICT`, tampilkan notifikasi toast kuning + catat di tab *"Perlu Review"* agar admin mengecek penyesuaian stok.
   - Tombol **"Sinkronkan Sekarang"** manual tersedia di `/pos/sync`.

#### B. Kebutuhan Backend (BE — Terimplementasi)
- `GET /api/v1/sync/bootstrap`
- `POST /api/v1/sync/batch` (`SHIFT_OPEN`, `ORDER_CREATE`, `ORDER_VOID`, `SHIFT_CLOSE`)
  - Idempotent pada `client_shift_id`, `client_order_id`, `client_void_id`.
  - **Never Drop Revenue:** jika stok *Limited Item* minus saat sync, transaksi tetap disimpan dengan `sync_status = SYNCED_WITH_CONFLICT` + `AuditLog(SYNC_CONFLICT)`.
  - Menolak `QRIS_DYNAMIC` offline pada level per-event tanpa membatalkan event lain di batch.

#### C. Acceptance Criteria
- [ ] Matikan Wi-Fi di tablet kasir → kasir tetap bisa buka shift, input order Cash, void item dengan PIN Head Kitchen/Bar, dan cetak struk `OFF-...`.
- [ ] Nyalakan Wi-Fi kembali → antrean otomatis tersinkron ke server tanpa ada menu nyangkut atau transaksi ganda meski tombol sync ditekan berkali-kali.

---

### Modul 7: Hybrid Inventory (Limited Item & Bahan Baku) + AI Warning Stok
*(Mencakup Wawancara `#1`)*

#### A. Kebutuhan Frontend (FE)
1. **Stok Menu Jadi (*Limited Item*) di `/admin/menus`:**
   - Filter *"Hanya Limited Item"* & *"Stok Menipis"*.
   - Tombol cepat **Restock** (modal pilih mode `Tambah (+)` atau `Set Stok Harian (=)`, isi jumlah & catatan). Head Kitchen hanya melihat/mengedit item `KITCHEN`; Head Bar hanya `BAR`.
2. **Stok Bahan Baku (`/admin/inventory`):**
   - Tabel bahan baku per divisi (`unit`, `current_stock`, `min_stock_threshold`, `last_unit_cost`, badge merah bila `is_low_stock = true`).
   - Tombol **Catat Pemakaian / Stock Opname** (`USAGE`, `ADD`, `OPNAME_SET`).
   - Tab **Kartu Stok (Stock Ledger)** untuk menelusuri seluruh histori masuk/keluar/waste.
3. **Panel AI Warning Stok (`/admin/ai-alerts` & Widget Dashboard):**
   - Kartu peringatan dikelompokkan berdasarkan urgensi (`HIGH` merah, `MEDIUM` kuning, `LOW` biru), menampilkan:
     - Nama item & divisi, sisa stok, rata-rata pemakaian harian, **estimasi habis (`estimated_days_left` hari)**, **rekomendasi kuantitas belanja (`recommended_restock_qty`)**, ringkasan analisis bahasa Indonesia (`ai_summary`), dan badge sumber (`Gemini AI` vs `Rule-Based Fallback`).
   - Tombol aksi cepat: **Buat PO Langsung** (prefill form Purchasing dengan item & `recommended_restock_qty`!) dan **Tandai Dibaca (`Acknowledge`)**.
   - Tombol **"Analisis Stok Sekarang (AI)"** untuk trigger manual.

#### B. Kebutuhan Backend (BE — Terimplementasi)
- `POST /api/v1/menus/:id/restock`
- `GET/POST/PATCH /api/v1/inventory/materials`
- `POST /api/v1/inventory/materials/:id/adjust` (auto-trigger async AI check bila stok `<= min_stock_threshold`)
- `GET /api/v1/inventory/ledgers`
- `GET /api/v1/ai-alerts`, `POST /api/v1/ai-alerts/trigger`, `PATCH /api/v1/ai-alerts/:id/acknowledge`

#### C. Acceptance Criteria
- [ ] Saat Head Bar mengurangi stok Susu UHT hingga di bawah batas minimum, sistem otomatis memunculkan peringatan AI (atau fallback matematis jika API key belum terpasang) lengkap dengan estimasi hari habis & saran restock.
- [ ] Klik *Buat PO Langsung* dari kartu AI Alert mengisi item & kuantitas otomatis di form Purchasing.

---

### Modul 8: Purchasing & Budget Guardrail Rp 5.000.000/Bulan
*(Mencakup Fitur `#9` + Wawancara `#2`)*

#### A. Kebutuhan Frontend (FE)
1. **Header Progress Bar Budget Bulanan (`/admin/purchasing`):**
   - Menampilkan progress bar besar: **`Rp 3.500.000 / Rp 5.000.000 (70%)`** + sisa budget bulan berjalan + total PO yang sedang menunggu approval Owner.
   - Warna bar: Biru/Hijau (`< 80%`), Kuning dengan banner peringatan (`80% – 100%`), Merah (`> 100%`).
2. **Form Buat Purchase Order (PO):**
   - Pilih divisi (otomatis terkunci untuk Head Kitchen/Head Bar), nama supplier, daftar item (pilih dari Bahan Baku atau *Limited Item* + qty, unit, harga satuan).
   - **Live Budget Simulator:** Saat user mengetik item, tampilkan estimasi *"Jika PO ini dibuat, total belanja bulan ini menjadi Rp X (Y%)"*. Jika > 100%, tampilkan banner informatif: *"Melebihi plafon Rp 5.000.000/bulan — PO akan masuk antrean Approval Owner."*
3. **Alur Approval & Penerimaan Barang:**
   - Tab **"Menunggu Approval Owner"**: Khusus `OWNER`/`MANAGEMENT` menampilkan tombol **Approve** & **Reject** dengan catatan.
   - Tab **"Siap Diterima (`APPROVED`)"**: Tombol **Terima Barang (`Receive`)** + upload/input URL foto bukti nota belanja → otomatis menambah stok & menyelesaikan AI alert.

#### B. Kebutuhan Backend (BE — Terimplementasi)
- `GET /api/v1/purchasing/budget-summary?budget_month=YYYY-MM`
- `GET /api/v1/purchasing`
- `POST /api/v1/purchasing` (server-side guardrail: `> budget_limit` memaksa `PENDING_OWNER_APPROVAL` + `is_over_budget = true`)
- `PATCH /api/v1/purchasing/:id/approve` (`APPROVE_OVER_BUDGET_PURCHASING` — Owner/Manajemen only)
- `PATCH /api/v1/purchasing/:id/receive` (auto `StockLedger: PURCHASE_IN`, auto `AiStockAlert: RESOLVED`, auto `CashFlowEntry: CASH_OUT/PURCHASING`)

#### C. Acceptance Criteria
- [ ] PO yang mendorong akumulasi bulan berjalan melebihi Rp 5.000.000 **wajib** berstatus `PENDING_OWNER_APPROVAL` dan tidak dapat diterima (`receive`) sebelum disetujui Owner/Manajemen.
- [ ] Saat PO berstatus `APPROVED` dikonfirmasi `RECEIVED`, stok bahan baku langsung bertambah dan nominal belanja muncul di Laporan Harian & Cash Flow.

---

### Modul 9: Dashboard Admin, Manajemen Transaksi, Laporan Harian & Finance Dasar
*(Mencakup Fitur `#15`, `#16` + Wawancara `#3`, `#10`)*

#### A. Kebutuhan Frontend (FE)
1. **Dashboard Admin (`/admin/dashboard`):**
   - *Owner / Manajemen:* 4 KPI Cards (Omzet Bersih Hari Ini, Jumlah Transaksi & AOV, Meja Terisi/Tersedia, Progress Budget Purchasing), plus panel Alert (AI Warning Stok, Void Hari Ini, Konflik Sync Offline).
   - *Head Kitchen / Head Bar:* Fokus operasional divisi (AI Warning Stok divisi, daftar bahan baku menipis, void divisi hari ini, progress budget).
2. **Manajemen Data Transaksi (`/admin/orders`):**
   - Filter lengkap (tanggal, status `PAID`/`OPEN`/`VOIDED`/`EXPIRED`, status sync `SYNCED_WITH_CONFLICT`, meja, search nomor nota/customer) + drawer/modal detail lengkap (item per batch, pembayaran, riwayat void, tombol print ulang struk).
3. **Laporan Harian (`/admin/reports` — Tab Harian):**
   - Date picker WIB (default hari ini).
   - Bagian 1: Ringkasan Penjualan (Gross Sales, Diskon, PB1, Net Sales).
   - Bagian 2: Breakdown per Metode Pembayaran (Cash, QRIS Dinamis, Transfer, EDC).
   - Bagian 3: Tabel **Rekonsiliasi Shift Kasir** (Modal Awal Rp 200.000, Cash Sales, Kas Keluar, Expected Cash, Actual Cash, Variance & Catatan).
   - Bagian 4: Ringkasan Void, Kerugian *Waste*, Purchasing Diterima Hari Ini, & Top 10 Menu Terlaris.
4. **Arus Kas (`/admin/reports` — Tab Cash Flow) & Export:**
   - Filter rentang tanggal `from` – `to` → KPI `Total Cash In`, `Total Cash Out`, `Net Cash Flow`, rincian per kategori, dan tabel mutasi arus kas.
   - Tombol **Export Excel / CSV** (memicu download file dari `GET /api/v1/reports/export` untuk `daily`, `transactions`, atau `cashflow`).

#### B. Kebutuhan Backend (BE — Terimplementasi)
- `GET /api/v1/dashboard/summary`
- `GET /api/v1/reports/daily?date=YYYY-MM-DD`
- `GET /api/v1/reports/cash-flow?from=YYYY-MM-DD&to=YYYY-MM-DD`
- `GET /api/v1/reports/export?type=daily|transactions|cashflow&from=...&to=...` (UTF-8 BOM CSV)

#### C. Acceptance Criteria
- [ ] Laporan harian menampilkan pemisahan tegas antara Modal Awal Rp 200.000 dengan Omzet Penjualan Cash.
- [ ] File hasil klik *Export CSV* dapat dibuka langsung di Microsoft Excel tanpa karakter rusak dan kolom nominal bersih.

---

### Modul 10: Manajemen User (Unlimited Staff) & Pengaturan PIN
*(Mencakup Wawancara `#8`, `#9`)*

#### A. Kebutuhan Frontend (FE)
- Halaman `/admin/users` (Owner/Manajemen):
  - Daftar semua pegawai tanpa batas kuota user (search, filter aktif/non-aktif, filter posisi).
  - Form Tambah/Edit Staff: Nama, Email, Password, Posisi (`Owner`, `Manajemen`, `Head Kitchen`, `Head Bar`, `Pegawai / Kasir`), Station (`ALL`/`KITCHEN`/`BAR`/`NONE`), serta field **Set / Reset PIN Otorisasi 6 Digit** (tampilkan status badge *"PIN Aktif"* tanpa pernah menampilkan nilai PIN).
  - Toggle non-aktifkan akun (soft delete / inactive) sehingga riwayat audit trail staff lama tetap utuh.

#### B. Kebutuhan Backend (BE — Terimplementasi)
- `GET/POST/PATCH/DELETE /api/v1/users` (unlimited staff, hash password & 6-digit PIN + `offline_pin_verifier`, field sensitif `@Exclude` di response)
- `PATCH /api/v1/users/:id/position`, `POST /api/v1/users/:id/permissions/assign`, `POST /api/v1/users/:id/permissions/revoke`

---

## 6. Quick Reference Seluruh API Endpoint (BE ↔ FE)

| Modul | Method & Endpoint (`/api/v1/...`) | Akses / Permission |
|---|---|---|
| **Auth** | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `GET /auth/offline-approvers`, `POST /auth/verify-pin` | Public (login/refresh) / Auth |
| **Users** | `GET/POST /users`, `GET/PATCH/DELETE /users/:id`, `PATCH /users/:id/position` | `VIEW/ADD/UPDATE/DELETE_USER` |
| **Public Web** | `GET /public/cafe-info`, `GET /public/menus`, `GET /public/menus/:slug`, `GET /public/tables/availability`, `GET /public/tables/:qrToken`, `POST /public/tables/:qrToken/orders`, `GET /public/orders/:orderId/payment-status` | `@Public` |
| **Tables** | `GET/POST/PATCH /zones`, `GET/POST/PATCH /tables`, `PATCH /tables/:id/status`, `POST /tables/:id/regenerate-qr` | `TABLE.*` |
| **Menus** | `GET/POST/PATCH /menus/categories`, `GET/POST/PATCH/DELETE /menus`, `POST /menus/:id/restock` | `MENU.*` (restock station-scoped) |
| **Shifts** | `GET /shifts/current`, `POST /shifts/open`, `POST /shifts/:id/petty-cash-out`, `POST /shifts/:id/close`, `GET /shifts` | `SHIFT.*` |
| **Orders** | `POST /orders`, `GET /orders`, `GET /orders/:id`, `POST /orders/:id/items`, `PATCH /orders/:id/move-table`, `POST /orders/:id/pay` | `ORDER.*` |
| **Webhook** | `POST /webhooks/midtrans` | `@Public` (SHA-512 Signed) |
| **Voids** | `POST /orders/:id/void`, `GET /voids` | `VOID.REQUEST`, `VOID.VIEW` |
| **Sync PWA** | `GET /sync/bootstrap`, `POST /sync/batch` | `ORDER.SYNC_OFFLINE` |
| **Inventory** | `GET/POST/PATCH /inventory/materials`, `POST /inventory/materials/:id/adjust`, `GET /inventory/ledgers` | `INVENTORY.*` (station-scoped) |
| **AI Alerts** | `GET /ai-alerts`, `POST /ai-alerts/trigger`, `PATCH /ai-alerts/:id/acknowledge` | `AI_ALERT.*` (station-scoped) |
| **Purchasing** | `GET /purchasing/budget-summary`, `GET/POST /purchasing`, `PATCH /purchasing/:id/approve`, `PATCH /purchasing/:id/receive` | `PURCHASING.*` |
| **Reports** | `GET /dashboard/summary`, `GET /reports/daily`, `GET /reports/cash-flow`, `GET /reports/export` | `REPORT.*` |
| **Audit** | `GET /audit-logs` | `AUDIT.VIEW` (Owner/Manajemen) |

---

## 7. Non-Functional Requirements (NFR) — BE & FE

| Dimensi | Requirement Backend (BE) | Requirement Frontend (FE) |
|---|---|---|
| **Performance** | API transaksi POS p95 `< 300ms`; panggilan Gemini AI berjalan async non-blocking dengan timeout 8 detik + fallback | LCP Landing Page `< 2.5s`, interaksi klik keranjang POS `< 100ms` (optimistic/local state) |
| **Reliability** | Transaksi DB ACID (`prisma.$transaction` + `FOR UPDATE`), webhook & offline sync 100% idempotent | IndexedDB persisten saat browser refresh/crash; retry sync dengan exponential backoff |
| **Security** | JWT + Refresh Token rotation, bcrypt password & PIN, SHA-512 webhook check, RBAC + Station Guard server-side | Tidak pernah menyimpan PIN mentah di browser; auto-clear sensitive state saat logout; sanitasi XSS |
| **Auditability** | Append-only `stock_ledgers`, `void_logs`, `audit_logs`, `cash_flow_entries` (tanpa hard delete) | Selalu tampilkan konfirmasi eksplisit pada aksi sensitif (Close Shift, Void, Approve PO Over-Budget) |

---

## 8. Rencana Sprint Integrasi FE ↔ BE (Karena BE Fase 1 Sudah Siap!)

1. **Sprint 1 — Fondasi FE, Design System & Public Web (Minggu 1):**
   - Setup proyek Next.js + Tailwind tema *Biru Statement* + PWA Manifest + Auth/Refresh Interceptor + `X-Device-Id`.
   - Integrasi Landing Page (`/`), Menu Publik (`/menu`, `/menu/[slug]`), Ketersediaan Meja Non-Smoking/Smoking, dan QR Self-Order + Layar Countdown Midtrans QRIS Dinamis (`/q/[qrToken]`).
2. **Sprint 2 — POS Kasir, Shift Modal Rp 200rb & Denah Meja (Minggu 2):**
   - Integrasi Open/Close Shift (Modal Rp 200rb & Petty Cash Out), Denah Meja, layar POS (*Pay First* & *Open Bill* + tambah item + pindah meja), dan print struk thermal.
3. **Sprint 3 — Offline-First PWA & Void PIN (Minggu 3):**
   - Implementasi IndexedDB (`Dexie.js`), `GET /sync/bootstrap`, Web Crypto PBKDF2 offline PIN verifier, Modal Void PIN + Void Stok (`RETURN_STOCK` vs `WASTE`), dan FIFO Auto-Sync Worker (`POST /sync/batch`).
4. **Sprint 4 — Backoffice Inventory, AI Warning, Purchasing 5jt & Reports (Minggu 4):**
   - Integrasi Restock Limited Item, Bahan Baku & Opname, Kartu AI Warning Stok (dengan shortcut *Buat PO*), Purchasing + Progress Bar Budget Rp 5 Juta + Approval Owner, Dashboard KPI, Laporan Harian, Cash Flow, Export CSV, Audit Trail, dan Manajemen User Unlimited.
