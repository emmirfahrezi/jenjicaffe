# Dokumen Use Case Bisnis — Jenji Cafe Web, POS & Operasional

| Atribut | Detail |
|---|---|
| **Nama Proyek** | Jenji Cafe — Website Cafe, POS Offline-First, Inventory AI & Purchasing |
| **Versi Dokumen** | `v1.0` |
| **Referensi Utama** | [PRD_JENJICAFE_BE_FE.md](file:///d:/myproject/jenjicafe/docs/PRD_JENJICAFE_BE_FE.md) |
| **Tujuan Dokumen** | Menjelaskan skenario interaksi bisnis secara lengkap (*step-by-step*) antara aktor dan sistem, termasuk alur alternatif, pengecualian (*exception*), dan aturan bisnis untuk menyamakan pemahaman Klien, SA, BE, FE, dan QA. |

---

## 1. Daftar Aktor

### A. Aktor Utama (Human Actors)
| Kode | Aktor | Deskripsi & Peran Bisnis |
|---|---|---|
| `ACT-01` | **Customer (Pelanggan)** | Pengunjung cafe (online maupun *dine-in*) yang melihat menu/ketersediaan meja atau memesan mandiri via QR di meja. |
| `ACT-02` | **Kasir / Waiter (`STAFF`)** | Staf operasional harian yang membuka/menutup shift, melayani pesanan POS, mengelola meja, dan mengajukan void (dengan otorisasi atasan). |
| `ACT-03` | **Head Kitchen (`HEAD_KITCHEN`)** | Kepala divisi dapur yang bertanggung jawab atas stok menu makanan/*limited pastry*, bahan baku dapur, pengajuan purchasing dapur, dan otorisasi PIN void item dapur. |
| `ACT-04` | **Head Bar (`HEAD_BAR`)** | Kepala divisi bar yang bertanggung jawab atas stok minuman/*limited drink*, bahan baku bar (kopi, susu, sirup), pengajuan purchasing bar, dan otorisasi PIN void item bar. |
| `ACT-05` | **Owner / Manajemen (`OWNER` / `MANAGEMENT`)** | Pemilik dan jajaran manajemen atas yang memantau omzet, laporan harian, arus kas, audit trail, mengelola akun staff (unlimited), menyetujui PO over-budget (> Rp 5 juta/bulan), serta otorisasi void penuh. |

### B. Aktor Pendukung / Sistem Eksternal (System Actors)
| Kode | Sistem Eksternal | Peran |
|---|---|---|
| `SYS-01` | **Midtrans Payment Gateway** | Membuat kode QRIS Dinamis (expiry 15 menit) dan mengirim notifikasi webhook pelunasan (`settlement`). |
| `SYS-02` | **Gemini AI Service** | Menganalisis tren pemakaian stok menipis & sisa budget untuk menghasilkan estimasi hari habis dan rekomendasi restock. |
| `SYS-03` | **POS PWA Local Engine (IndexedDB)** | Menyimpan data master, antrean transaksi offline, dan memverifikasi PIN approver secara lokal saat koneksi internet terputus. |

---

## 2. Diagram Use Case Bisnis (UML Style — Mermaid)

```mermaid
flowchart LR
    %% Aktor Kiri
    CUST["👤 Customer"]:::actor
    KASIR["👤 Kasir / Waiter"]:::actor

    %% System Boundary
    subgraph SYS["System: Jenji Cafe & POS"]
        direction TB
        UC_LOGIN(["Login & Logout"]):::uc

        UC_WEB(["Lihat Web, Menu & Status Meja"]):::uc
        UC_QR(["QR Self-Order di Meja"]):::uc
        UC_QRIS(["Bayar QRIS Dinamis (Midtrans)"]):::uc

        UC_SHIFT(["Buka Shift (Modal Rp 200rb)"]):::uc
        UC_POS(["Transaksi POS (Pay First & Open Bill)"]):::uc
        UC_TABLE(["Kelola Meja (Non-Smoking / Smoking)"]):::uc
        UC_OFFLINE(["Operasional Offline Mode"]):::uc
        UC_SYNC(["Sinkronisasi Offline ke Online"]):::uc
        UC_PETTY(["Catat Kas Keluar Laci"]):::uc
        UC_CLOSE(["Tutup Shift & Rekonsiliasi Kas"]):::uc

        UC_VOID(["Void Item / Transaksi"]):::uc
        UC_PIN(["Otorisasi PIN & Void Stok (Return / Waste)"]):::uc

        UC_STOCK(["Restock Limited Item & Opname Bahan"]):::uc
        UC_AI(["AI Warning Stok (BE ke Gemini AI)"]):::uc
        UC_PO(["Purchasing (Budget Rp 5 Juta/Bulan)"]):::uc
        UC_PO_APP(["Approval PO Over-Budget"]):::uc
        UC_PO_REC(["Terima Barang (Stock In & Cash Out)"]):::uc

        UC_REPORT(["Dashboard & Laporan Harian"]):::uc
        UC_CASH(["Arus Kas & Export CSV/Excel"]):::uc
        UC_AUDIT(["Pantau Audit Trail"]):::uc
        UC_USER(["Kelola Staff Unlimited & PIN"]):::uc

        %% Relasi <<include>> dan <<extend>>
        UC_QR -. "«include»" .-> UC_QRIS
        UC_POS -. "«include»" .-> UC_SHIFT
        UC_POS -. "«extend»" .-> UC_TABLE
        UC_POS -. "«extend»" .-> UC_OFFLINE
        UC_OFFLINE -. "«include»" .-> UC_SYNC
        UC_CLOSE -. "«extend»" .-> UC_PETTY
        UC_VOID -. "«include»" .-> UC_PIN
        UC_STOCK -. "«extend»" .-> UC_AI
        UC_PO -. "«extend»" .-> UC_PO_APP
        UC_PO -. "«include»" .-> UC_PO_REC
        UC_REPORT -. "«include»" .-> UC_CASH
        UC_REPORT -. "«extend»" .-> UC_AUDIT
    end

    %% Aktor Kanan
    OWNER["👤 Owner / Manajemen"]:::actor
    HK["👤 Head Kitchen"]:::actor
    HB["👤 Head Bar"]:::actor

    %% Asosiasi Aktor Kiri
    CUST --- UC_WEB
    CUST --- UC_QR

    KASIR --- UC_LOGIN
    KASIR --- UC_SHIFT
    KASIR --- UC_POS
    KASIR --- UC_TABLE
    KASIR --- UC_OFFLINE
    KASIR --- UC_CLOSE
    KASIR --- UC_VOID

    %% Asosiasi Aktor Kanan
    UC_LOGIN --- OWNER
    UC_TABLE --- OWNER
    UC_PIN --- OWNER
    UC_PO_APP --- OWNER
    UC_REPORT --- OWNER
    UC_AUDIT --- OWNER
    UC_USER --- OWNER

    UC_LOGIN --- HK
    UC_PIN --- HK
    UC_STOCK --- HK
    UC_AI --- HK
    UC_PO --- HK
    UC_PO_REC --- HK

    UC_LOGIN --- HB
    UC_PIN --- HB
    UC_STOCK --- HB
    UC_AI --- HB
    UC_PO --- HB
    UC_PO_REC --- HB

    classDef actor fill:#FFFFFF,stroke:#854D0E,stroke-width:1.5px,color:#0F172A
    classDef uc fill:#FFFBEB,stroke:#92400E,stroke-width:1.5px,color:#1E293B
    style SYS fill:#FEF9C3,stroke:#854D0E,stroke-width:2px,color:#422006
```

---

## 3. Katalog Ringkasan Use Case

| ID | Nama Use Case | Aktor Utama | Prioritas | Referensi Wawancara / Fitur |
|---|---|---|---|---|
| `UC-01` | Melihat Website Cafe, Menu Real-Time & Ketersediaan Meja | Customer | Tinggi | Fitur `#1`, `#2`, `#7`, `#18`, *Biru Statement*, *Non-Smoking* |
| `UC-02` | Pemesanan Mandiri via QR Meja & Bayar QRIS Dinamis | Customer, Midtrans | Tinggi | Fitur `#4`, `#5`, `#8` |
| `UC-03` | Buka Shift Kasir & Pencatatan Modal Awal Rp 200.000 | Kasir | Kritis | Wawancara `#4` |
| `UC-04` | Pencatatan Kas Keluar Darurat (Petty Cash Out) | Kasir | Menengah | Wawancara `#3`, `#4` |
| `UC-05` | Tutup Shift & Rekonsiliasi Selisih Kas | Kasir | Kritis | Wawancara `#3`, `#4` |
| `UC-06` | Transaksi POS — Bayar di Awal (*Pay First*) | Kasir | Kritis | Fitur `#3`, `#4`, `#5` |
| `UC-07` | Transaksi POS — *Open Bill*, Tambah Batch & Pindah Meja | Kasir | Kritis | Fitur `#3`, `#5`, `#6`, `#7` |
| `UC-08` | Pelunasan *Open Bill* & Pembaruan Status Meja | Kasir, Midtrans | Kritis | Fitur `#5`, `#7`, `#8` |
| `UC-09` | Pengelolaan Zona (*Non-Smoking/Smoking*), Denah & QR Meja | Owner, Kasir | Tinggi | Fitur `#6`, `#7`, Wawancara `#12` |
| `UC-10` | Operasional Kasir Saat *Offline Mode* | Kasir, PWA | Kritis | Fitur `#10`, `#11`, `#17`, Wawancara `#11` |
| `UC-11` | Sinkronisasi *Offline → Online* & Resolusi Konflik | Kasir, PWA | Kritis | Fitur `#12`, Wawancara `#11` |
| `UC-12` | Otorisasi Void via PIN & Void Stok (*Return* vs *Waste*) | Kasir, Head Kitchen/Bar, Owner | Kritis | Fitur `#13`, `#14`, Wawancara `#6` |
| `UC-13` | Pemantauan *Audit Trail* & Aktivitas Sensitif | Owner / Manajemen | Tinggi | Fitur `#13` |
| `UC-14` | Restock *Limited Item* & Pemakaian/Opname Bahan Baku | Head Kitchen, Head Bar, Owner | Tinggi | Wawancara `#1`, `#8` |
| `UC-15` | Analisis & Peringatan Dini Stok Menipis (BE → Gemini AI) | Head Kitchen, Head Bar, Owner, Gemini AI | Tinggi | Wawancara `#1` |
| `UC-16` | Pengajuan Purchasing & Pengaman Budget Rp 5 Juta/Bulan | Head Kitchen, Head Bar, Owner | Tinggi | Fitur `#9`, Wawancara `#2` |
| `UC-17` | Penerimaan Barang Purchasing (*Stock In* & *Cash Out*) | Head Kitchen, Head Bar, Owner | Tinggi | Fitur `#9`, Wawancara `#2`, `#10` |
| `UC-18` | Dashboard Admin, Laporan Harian, Arus Kas & Export CSV | Owner / Manajemen, Head Divisi | Tinggi | Fitur `#15`, `#16`, Wawancara `#3`, `#10` |
| `UC-19` | Manajemen Akun Staff *Unlimited*, Role/Station & PIN | Owner / Manajemen | Tinggi | Wawancara `#8`, `#9` |

---

## 4. Spesifikasi Detail Business Use Case

---

### UC-01: Melihat Website Cafe, Menu Real-Time & Ketersediaan Meja
- **Aktor:** Customer (Primary)
- **Tujuan Bisnis:** Memudahkan calon pengunjung mengenal brand Jenji Cafe (*Biru Statement*), memeriksa ketersediaan meja **Non-Smoking vs Smoking**, serta mengecek menu dan ketersediaan *Limited Item* sebelum atau saat berkunjung.
- **Preconditions:** Website cafe online dan data master zona, meja, serta menu telah terisi.
- **Trigger:** Customer membuka alamat website cafe dari pencarian Google (SEO) atau media sosial.
- **Main Success Scenario:**
  1. Customer membuka halaman utama (`/`) bertema *Biru Statement*.
  2. Sistem menampilkan profil cafe, jam operasional, ringkasan ketersediaan meja real-time per zona (misal *Non-Smoking: 3/4 meja kosong*, *Smoking: 2/3 meja kosong*), dan highlight menu.
  3. Customer membuka halaman katalog menu (`/menu`) dan memfilter berdasarkan kategori atau pencarian nama menu.
  4. Sistem menampilkan daftar menu beserta harga IDR dan badge ketersediaan real-time (`AVAILABLE`, `LIMITED` sisa X, atau `SOLD_OUT`).
  5. Customer membuka detail menu (`/menu/[slug]`) untuk melihat deskripsi lengkap.
- **Alternative Flows:**
  - *A1 (Semua meja di area Non-Smoking penuh):* Sistem menampilkan *"0 meja kosong di Area Non-Smoking"* namun tetap memperlihatkan area *Smoking* yang masih tersedia.
- **Exception Flows:**
  - *E1 (Slug menu tidak ditemukan / sudah dihapus):* Sistem menampilkan halaman `404` ramah dengan tombol kembali ke daftar menu.
- **Postconditions:** Tidak ada perubahan data transaksi; pengunjung memperoleh informasi akurat secara real-time.

---

### UC-02: Pemesanan Mandiri via QR Meja & Pembayaran QRIS Dinamis
- **Aktor:** Customer (Primary), Midtrans Payment Gateway (Secondary)
- **Tujuan Bisnis:** Mengurangi antrean kasir dengan memungkinkan pelanggan memesan langsung dari meja dan membayar secara otomatis menggunakan QRIS Dinamis.
- **Preconditions:** Meja berstatus aktif dan memiliki stiker `qr_token` valid; koneksi internet cafe online.
- **Trigger:** Customer memindai stiker QR Code yang tertempel di meja cafe menggunakan kamera HP.
- **Main Success Scenario:**
  1. Browser HP membuka `/q/[qrToken]`; sistem memvalidasi token dan menampilkan identitas meja (contoh: *"Meja NS-01 • Area Non-Smoking Indoor"*).
  2. Customer memilih item menu, mengatur jumlah & catatan khusus (*"Less sugar"*), mengisi nama singkat, lalu menekan **Checkout & Bayar QRIS**.
  3. Sistem memvalidasi ketersediaan stok *Limited Item*, menghitung Subtotal + Service Charge + PB1, membuat Order berstatus `PENDING_PAYMENT`, lalu memanggil **Midtrans Core API** untuk membuat QRIS Dinamis berlaku **15 menit**.
  4. HP Customer menampilkan gambar QRIS, nominal exact, dan *countdown timer* 15 menit.
  5. Customer membayar menggunakan e-wallet/m-banking.
  6. Midtrans mengirim callback webhook `settlement` ke BE; BE memverifikasi tanda tangan `SHA-512`.
  7. BE secara atomik mengubah Payment & Order menjadi `PAID`, memotong stok *Limited Item* (via row lock), mengubah status meja menjadi `OCCUPIED`, dan mencatat `CashFlowEntry` (`CASH_IN`).
  8. Layar HP Customer otomatis berubah menjadi **"Pembayaran Berhasil"** disertai nomor invoice, dan pesanan tampil di daftar order POS/dapur/bar.
- **Alternative Flows:**
  - *A1 (Webhook Midtrans terkirim ulang / duplikat):* BE mendeteksi pembayaran sudah `PAID` dan langsung membalas `200 OK` secara idempotent tanpa memotong stok dua kali.
- **Exception Flows:**
  - *E1 (Customer tidak membayar dalam 15 menit):* Midtrans mengirim status `expire` (atau sweeper menandai kadaluarsa); Order & Payment berubah menjadi `EXPIRED`, stok tidak terpotong.
  - *E2 (Stok Limited Item habis selama jeda 15 menit bayar):* Karena uang customer sudah masuk, BE tetap menyimpan Order `PAID`, menandai `SYNCED_WITH_CONFLICT` (`NEEDS_STAFF_ATTENTION`) dan menulis Audit Trail agar kasir segera menawarkan pengganti/refund ke meja tersebut.
  - *E3 (Server / internet cafe sedang offline):* Halaman menampilkan pesan untuk memesan melalui kasir/waiter.
- **Postconditions:** Order berstatus `PAID`, stok *Limited Item* terpotong, meja `OCCUPIED`, pendapatan tercatat di arus kas.

---

### UC-03: Buka Shift Kasir & Pencatatan Modal Awal (Rp 200.000)
- **Aktor:** Kasir / Waiter (Primary)
- **Tujuan Bisnis:** Mencatat uang kembalian (*opening float*) sebesar **Rp 200.000** sejak awal operasional sebelum ada pemasukan tunai, tanpa mencampurnya ke angka omzet penjualan.
- **Preconditions:** Kasir sudah login ke aplikasi POS PWA dan belum memiliki shift berstatus `OPEN`.
- **Trigger:** Kasir memulai jam kerja / membuka laci kasir.
- **Main Success Scenario:**
  1. Kasir membuka halaman POS; sistem mendeteksi belum ada shift aktif dan menampilkan form **Buka Shift**.
  2. Sistem menampilkan nilai default `opening_cash = Rp 200.000` (diambil dari `SystemSetting`).
  3. Kasir memverifikasi uang fisik di laci (Rp 200.000), menambahkan catatan opsional (*"Shift pagi"*), dan menekan **Buka Shift**.
  4. Sistem membuat entri `CashierShift` berstatus `OPEN` dengan `opening_cash = 200000` dan mencatat `AuditLog` (`SHIFT_OPEN`).
  5. Kasir diarahkan masuk ke layar transaksi POS.
- **Alternative Flows:**
  - *A1 (Modal hari itu berbeda dari Rp 200.000):* Kasir mengubah angka modal awal sebelum submit; nilai baru tercatat jelas di `AuditLog`.
  - *A2 (Permintaan terkirim ulang karena sinyal putus-nyambung):* Sistem mengecek `client_shift_id` dan mengembalikan shift yang sama secara idempotent.
- **Exception Flows:**
  - *E1 (Kasir sudah punya shift OPEN):* Sistem menolak pembukaan shift ganda (`SHIFT_ALREADY_OPEN`) dan langsung memuat shift aktif yang ada.
- **Postconditions:** Shift kasir berstatus `OPEN`; modal Rp 200.000 tercatat sebagai float laci (bukan omzet).

---

### UC-04: Pencatatan Kas Keluar Darurat dari Laci (Petty Cash Out)
- **Aktor:** Kasir (Primary)
- **Tujuan Bisnis:** Memastikan setiap pengambilan uang tunai dari laci kasir untuk kebutuhan mendadak (misal beli es batu/galon) tercatat rapi agar tidak menimbulkan selisih kas fiktif saat tutup shift.
- **Preconditions:** Kasir memiliki shift berstatus `OPEN`.
- **Trigger:** Kasir perlu mengambil uang tunai dari laci di tengah shift.
- **Main Success Scenario:**
  1. Kasir memilih menu **Kas Keluar Laci (Petty Cash Out)**.
  2. Kasir menginput nominal (misal `Rp 20.000`) dan keterangan wajib (*"Beli es batu darurat 2 pack"*).
  3. Sistem menambah `total_cash_out` pada shift aktif, membuat `CashFlowEntry` bertipe `CASH_OUT` (`PETTY_CASH_EXPENSE`), dan mencatat `AuditLog`.
- **Exception Flows:**
  - *E1 (Shift sudah ditutup):* Sistem menolak pencatatan kas keluar pada shift `CLOSED`.
- **Postconditions:** Kas yang diharapkan di laci (`expected_closing_cash`) otomatis berkurang sesuai nominal pengeluaran.

---

### UC-05: Tutup Shift & Rekonsiliasi Selisih Kas (Closing Shift)
- **Aktor:** Kasir (Primary), Owner / Manajemen (Reviewer)
- **Tujuan Bisnis:** Melakukan rekonsiliasi transparan antara uang tunai fisik di laci dengan perhitungan sistem (`Modal Rp 200.000 + Penjualan Cash - Kas Keluar`) serta mencegah kebocoran kas.
- **Preconditions:** Kasir memiliki shift berstatus `OPEN`.
- **Trigger:** Pergantian shift atau cafe akan tutup di akhir hari.
- **Main Success Scenario:**
  1. Kasir membuka menu **Tutup Shift**.
  2. Sistem mengecek apakah masih ada transaksi `OPEN` (*Open Bill*) yang terikat pada shift ini.
  3. Sistem menghitung ulang seluruh transaksi tunai dan non-tunai pada shift tersebut dan menghitung:
     `Expected Closing Cash = Modal Awal (Rp 200.000) + Total Penjualan Cash - Total Kas Keluar/Refund Cash`.
  4. Kasir menghitung uang fisik di laci dan memasukkan nominal `actual_closing_cash`.
  5. Sistem menghitung `variance = actual_closing_cash - expected_closing_cash`.
  6. Jika `variance = 0`, kasir menekan **Konfirmasi Tutup Shift**; sistem mengubah status shift menjadi `CLOSED`, menyimpan hasil rekonsiliasi, dan menulis `AuditLog` (`SHIFT_CLOSE`).
- **Alternative Flows:**
  - *A1 (Masih ada Open Bill yang belum selesai karena pergantian shift):* Kasir mencentang opsi **Serah Terima Open Bill (`handover_open_bills`)** agar shift bisa ditutup sementara bill dilanjutkan shift berikutnya.
  - *A2 (Terdapat selisih kas `variance != 0`):* Kasir **wajib** mengisi kolom catatan alasan selisih sebelum tombol konfirmasi dapat diproses.
- **Exception Flows:**
  - *E1 (Selisih kas tanpa catatan alasan):* Sistem menolak (`VARIANCE_NOTE_REQUIRED`).
  - *E2 (Ada Open Bill aktif tanpa flag handover):* Sistem menolak (`OPEN_BILLS_EXIST`).
- **Postconditions:** Shift terkunci berstatus `CLOSED` dan hasilnya langsung tampil pada Laporan Harian (Daily Closing Report).

---

### UC-06: Membuat Pesanan POS — Bayar di Awal (Pay First)
- **Aktor:** Kasir (Primary), Customer (Pembayar), Midtrans (jika QRIS Dinamis)
- **Tujuan Bisnis:** Melayani transaksi cepat (*takeaway* maupun *dine-in* bayar di depan) dengan pemotongan stok *Limited Item* akurat.
- **Preconditions:** Kasir telah melakukan Buka Shift (`OPEN`).
- **Trigger:** Customer memesan dan langsung membayar di meja kasir.
- **Main Success Scenario:**
  1. Kasir memilih item menu ke keranjang, menentukan tipe (`DINE_IN` + pilih meja, atau `TAKEAWAY`), memilih mode `PAY_FIRST`, dan memasukkan catatan item bila ada.
  2. Sistem menghitung Subtotal, Diskon, Service Charge, PB1, dan Grand Total secara otomatis.
  3. Kasir memilih metode bayar (misal `CASH`) dan memasukkan jumlah uang diterima (`cash_received`).
  4. Sistem mengunci baris stok *Limited Item* (`FOR UPDATE`), memvalidasi kecukupan stok, membuat Order `PAID` + Payment `PAID`, memotong stok + mencatat `StockLedger` (`ORDER_DEDUCT`), menandai meja `OCCUPIED` (jika dine-in), menambah `total_cash_sales` shift, mencatat `CashFlowEntry` (`CASH_IN`), dan mencatat `AuditLog`.
  5. Sistem menampilkan uang kembalian (`change_amount`) dan mencetak struk.
- **Alternative Flows:**
  - *A1 (Customer membayar dengan `QRIS_DYNAMIC`):* Order dibuat `PENDING_PAYMENT`, layar kasir menampilkan QR Midtrans untuk dipindai customer; pelunasan diproses otomatis lewat webhook Midtrans.
  - *A2 (Customer membayar dengan `EDC`, `BANK_TRANSFER`, atau `QRIS_STATIC`):* Order langsung `PAID` dan masuk counter `total_non_cash_sales` shift.
- **Exception Flows:**
  - *E1 (Belum Buka Shift):* Ditolak (`SHIFT_NOT_OPEN`).
  - *E2 (Stok Limited Item tidak cukup):* Ditolak (`INSUFFICIENT_STOCK`) beserta sisa stok aktual.
  - *E3 (Uang tunai kurang dari Grand Total):* Ditolak oleh validasi pembayaran.
- **Postconditions:** Transaksi lunas tercatat, stok berkurang, kas shift & arus kas ter-update.

---

### UC-07: Membuat & Mengelola Pesanan Open Bill (Tambah Item Batch & Pindah Meja)
- **Aktor:** Kasir / Waiter (Primary), Customer (Pemesan)
- **Tujuan Bisnis:** Mendukung kebiasaan pelanggan cafe yang duduk lama dan menambah pesanan berkali-kali sebelum membayar di akhir, termasuk berpindah meja (misal dari area Smoking ke Non-Smoking).
- **Preconditions:** Kasir memiliki shift `OPEN`; meja tujuan tersedia.
- **Trigger:** Customer *dine-in* memesan dengan pembayaran di akhir.
- **Main Success Scenario:**
  1. Kasir memilih meja, memilih item pesanan awal, lalu memilih mode `OPEN_BILL` dan menyimpan pesanan.
  2. Sistem memotong stok *Limited Item* langsung saat order disimpan (mencegah *overselling*), membuat Order berstatus `OPEN` (`batch_number = 1`), dan mengubah status meja menjadi `OCCUPIED`.
  3. Beberapa waktu kemudian, customer memesan tambahan menu; kasir membuka bill meja tersebut dan menambahkan item baru.
  4. Sistem menyimpan item baru sebagai **`batch_number = 2`**, memotong stok tambahan, dan menghitung ulang Grand Total order.
  5. Jika customer ingin pindah meja (misal ke area *Non-Smoking*), kasir memilih **Pindah Meja** dan memilih meja kosong tujuan.
  6. Sistem memindahkan `table_id`, mengubah meja baru menjadi `OCCUPIED`, dan membebaskan meja lama menjadi `AVAILABLE`.
- **Exception Flows:**
  - *E1 (Meja tujuan pindah sedang terisi/tidak tersedia):* Sistem menolak (`TABLE_NOT_AVAILABLE`).
  - *E2 (Menambah item pada order yang sudah `PAID` atau `VOIDED`):* Sistem menolak.
- **Postconditions:** Seluruh batch pesanan terakumulasi rapi dalam satu Open Bill di meja terkini.

---

### UC-08: Pelunasan Open Bill & Pengosongan Meja
- **Aktor:** Kasir (Primary), Midtrans (opsional)
- **Tujuan Bisnis:** Menutup tagihan *Open Bill* dengan akurat dan mengarahkan meja ke status pembersihan (`CLEANING`) sebelum dipakai tamu berikutnya.
- **Preconditions:** Terdapat Order berstatus `OPEN` dan shift kasir `OPEN`.
- **Trigger:** Pelanggan meminta nota/bill untuk membayar.
- **Main Success Scenario:**
  1. Kasir membuka bill meja terkait dan menekan **Bayar Bill**.
  2. Kasir memilih metode bayar (Cash / QRIS Dinamis / Transfer / EDC) dan memproses pembayaran.
  3. Sistem mencatat `Payment` (`PAID`), mengubah Order menjadi `PAID`, mengubah status meja menjadi `CLEANING`, memperbarui counter penjualan shift, dan mencatat `CashFlowEntry` (`CASH_IN`).
  4. Setelah waiter membersihkan meja, staf menekan tombol **Tandai Tersedia (`AVAILABLE`)** pada meja tersebut.
- **Alternative Flows:**
  - *A1 (Bayar dengan `QRIS_DYNAMIC`):* Status meja berubah ke `BILLING`, Order ke `PENDING_PAYMENT`, QR Midtrans tampil; setelah webhook `settlement`, meja berubah ke `CLEANING` dan Order `PAID`.
- **Postconditions:** Open Bill selesai dan meja siap dipakai pelanggan berikutnya.

---

### UC-09: Pengelolaan Zona (Non-Smoking / Smoking), Denah & Status Meja
- **Aktor:** Owner / Manajemen (Master Denah), Kasir / Waiter (Status Harian)
- **Tujuan Bisnis:** Menyediakan peta ketersediaan meja yang akurat antara area **Non-Smoking** dan **Smoking** baik untuk operasional kasir maupun tampilan publik website.
- **Preconditions:** Pengguna login dengan permission `TABLE.*`.
- **Main Success Scenario:**
  1. Manajemen membuat atau memperbarui zona (`NON_SMOKING`, `SMOKING`, `VIP`, `OUTDOOR`) serta mengatur meja (`code`, `capacity`, koordinat `pos_x`, `pos_y`).
  2. Sistem secara otomatis menghasilkan `qr_token` unik untuk setiap meja agar dapat dicetak menjadi stiker QR.
  3. Dalam operasional harian, kasir/waiter mengubah status meja (`AVAILABLE`, `RESERVED`, `OCCUPIED`, `BILLING`, `CLEANING`).
- **Exception Flows:**
  - *E1 (Staf mencoba mengubah meja ke `AVAILABLE` padahal masih ada Open Bill aktif):* Sistem menolak (`409 Conflict`) demi mencegah bill terlupakan.
- **Postconditions:** Denah meja ter-update di POS dan ringkasan ketersediaan publik langsung berubah.

---

### UC-10: Operasional Kasir Saat Offline Mode
- **Aktor:** Kasir (Primary), Head Kitchen / Head Bar / Owner (jika ada Void PIN), POS PWA Local Engine (Secondary)
- **Tujuan Bisnis:** Menjamin cafe tetap beroperasi lancar tanpa gangguan dan **tidak ada menu nyangkut** meskipun Wi-Fi cafe sedang mati total.
- **Preconditions:** POS PWA sudah pernah login online sebelumnya sehingga `master_cache` (menu, harga, meja, settings) dan `offline_approvers` (PBKDF2 verifier) sudah tersimpan di IndexedDB.
- **Trigger:** Koneksi internet perangkat POS terputus.
- **Main Success Scenario:**
  1. Header POS otomatis berubah menampilkan indikator **"Mode Offline — Transaksi disimpan lokal"**.
  2. Opsi pembayaran `QRIS_DYNAMIC` otomatis dinonaktifkan; metode `CASH`, `EDC`, dan `QRIS_STATIC` tetap aktif.
  3. Kasir tetap dapat melakukan Buka Shift, membuat order, dan menerima pembayaran tunai.
  4. PWA membuat `client_order_id` (UUID) dan nomor nota lokal unik (`OFF-{DEVICE}-{SEQ}`), menyimpannya ke `pending_events` (antrean FIFO di IndexedDB), dan mencetak struk lokal.
  5. Jika perlu melakukan Void saat offline, atasan memasukkan PIN 6 digit di layar kasir; PWA memverifikasi PIN secara lokal memakai **Web Crypto PBKDF2** terhadap `offline_approvers` (tanpa menyimpan PIN mentah) dan menambahkan event `ORDER_VOID` (`approved_offline: true`) ke antrean FIFO.
- **Postconditions:** Seluruh transaksi aman di IndexedDB perangkat dan siap disinkronkan otomatis begitu internet menyala.

---

### UC-11: Sinkronisasi Transaksi Offline → Online & Resolusi Konflik Stok
- **Aktor:** Kasir / POS PWA (Primary), Owner / Manajemen (Reviewer Konflik)
- **Tujuan Bisnis:** Memastikan seluruh transaksi offline masuk ke server secara berurutan, bebas duplikat, dan **tidak pernah menghilangkan omzet** meski terjadi konflik stok antar perangkat.
- **Preconditions:** Terdapat event di `pending_events` IndexedDB dan koneksi internet telah pulih.
- **Trigger:** Event browser `online` terpicu atau kasir menekan tombol **Sinkronkan Sekarang**.
- **Main Success Scenario:**
  1. PWA mengirim seluruh antrean secara berurutan (FIFO: `SHIFT_OPEN` → `ORDER_CREATE` → `ORDER_VOID` → `SHIFT_CLOSE`) ke `POST /api/v1/sync/batch`.
  2. Untuk setiap event, BE mengecek Idempotency Key (`client_shift_id`, `client_order_id`, `client_void_id`).
  3. Event baru disimpan ke PostgreSQL dalam transaksi ACID, stok dipotong, arus kas dicatat, dan BE mengembalikan `status: SYNCED` beserta `order_number` resmi.
  4. PWA menghapus event yang sukses dari antrean pending dan memperbarui status koneksi menjadi hijau (*Online*).
- **Alternative Flows:**
  - *A1 (Koneksi putus di tengah response lalu PWA mengirim ulang batch yang sama):* BE mengenali `client_*_id` yang sudah ada dan membalas `ALREADY_SYNCED` tanpa membuat data ganda.
  - *A2 (Konflik Stok — stok Limited Item di server sudah habis saat sync):* BE menerapkan prinsip **Never Drop Revenue**: transaksi tetap disimpan (`PAID`), stok diizinkan minus sementara untuk penyesuaian, order ditandai `SYNCED_WITH_CONFLICT` disertai catatan konflik, dan dicatat di `AuditLog` (`SYNC_CONFLICT`) agar muncul di Dashboard Admin.
- **Exception Flows:**
  - *E1 (Event offline memaksa metode `QRIS_DYNAMIC`):* BE menolak khusus event tersebut (`FAILED: QRIS_DYNAMIC_NOT_ALLOWED_OFFLINE`) tanpa menggagalkan event lain di batch yang sama.
- **Postconditions:** Data lokal dan server konsisten 100%, nol transaksi hilang, dan konflik tercatat transparan.

---

### UC-12: Otorisasi Void via PIN & Void Stok (Return to Stock vs Waste)
- **Aktor:** Kasir (Pemohon), Head Kitchen / Head Bar / Owner (Approver PIN)
- **Tujuan Bisnis:** Mencegah kecurangan (*fraud*) pembatalan sepihak oleh kasir dan membedakan secara akurat apakah barang yang dibatalkan masih bisa dijual kembali (*Return Stock*) atau menjadi kerugian operasional (*Waste*).
- **Preconditions:** Order berstatus `OPEN` atau `PAID`.
- **Trigger:** Pelanggan membatalkan menu, terjadi kesalahan input kasir, atau minuman/makanan tumpah/rusak.
- **Main Success Scenario:**
  1. Kasir memilih item (atau seluruh order) yang akan di-void.
  2. Kasir memilih perlakuan **Void Stok**:
     - `RETURN_STOCK` (belum dibuat dapur/bar → stok kembali), atau
     - `WASTE` (sudah dibuat/tumpah/rusak → stok tidak kembali, dicatat sebagai kerugian).
  3. Kasir memilih alasan (`CUSTOMER_CANCEL`, `WRONG_INPUT`, `OUT_OF_STOCK`, `QUALITY_ISSUE`, `OTHER`) dan catatan.
  4. Sistem menampilkan layar **Input PIN Otorisasi 6 Digit** sesuai divisi:
     - Item `KITCHEN` → PIN *Head Kitchen* / *Manajemen* / *Owner*.
     - Item `BAR` → PIN *Head Bar* / *Manajemen* / *Owner*.
     - `FULL_ORDER` → PIN *Owner* / *Manajemen*.
  5. Atasan memasukkan PIN 6 digit langsung di layar kasir.
  6. Sistem memverifikasi PIN & kecocokan divisi, memperbarui status item/order, menghitung ulang Grand Total, memproses mutasi stok (`VOID_RETURN` atau `WASTE_LOSS`), mencatat `VoidLog`, dan menulis `AuditLog` lengkap dengan identitas pemohon dan approver.
- **Alternative Flows:**
  - *A1 (Full Void pada Order yang sudah dibayar tunai `PAID`):* Sistem otomatis mengubah Payment menjadi `REFUNDED`, mencatat `CashFlowEntry` (`CASH_OUT` / `REFUND`), dan menambah `total_cash_out` shift agar rekonsiliasi kas tetap akurat.
- **Exception Flows:**
  - *E1 (PIN salah atau Head Bar mencoba meng-approve void item Kitchen):* Sistem menolak (`403 INVALID_APPROVER_PIN`).
- **Postconditions:** Void terekam permanen beserta dampaknya ke stok, kerugian waste, dan kas shift.

---

### UC-13: Memantau Audit Trail & Riwayat Aktivitas Sensitif
- **Aktor:** Owner / Manajemen (Primary)
- **Tujuan Bisnis:** Memberikan visibilitas penuh dan tidak dapat dimanipulasi (*immutable*) atas seluruh aktivitas kritis (buka/tutup shift, selisih kas, void, ubah harga menu, restock, approval PO, dan konflik offline).
- **Preconditions:** Pengguna login sebagai `OWNER` atau `MANAGEMENT`.
- **Main Success Scenario:**
  1. Manajemen membuka halaman **Audit Trail** (`/admin/audit-logs`).
  2. Manajemen memfilter berdasarkan aksi (`ORDER_VOID`, `SHIFT_CLOSE`, `SYNC_CONFLICT`, `MENU_PRICE_UPDATE`, `PO_APPROVE`), staf, atau flag *offline event*.
  3. Manajemen membuka detail satu entri untuk membandingkan snapshot data `before_data` vs `after_data`, siapa eksekutor (`actor`), siapa approver PIN (`approver`), waktu kejadian, dan ID perangkat (`device_id`).
- **Postconditions:** Data audit bersifat *read-only* (tidak ada fitur edit atau hapus).

---

### UC-14: Restock Harian Menu Limited Item & Pemakaian/Opname Bahan Baku
- **Aktor:** Head Kitchen (`KITCHEN`), Head Bar (`BAR`), Owner / Manajemen (`ALL`)
- **Tujuan Bisnis:** Menjaga akurasi stok harian *Limited Item* (misal Croissant baru keluar oven) dan bahan baku utama per divisi tanpa saling tumpang tindih antar divisi.
- **Preconditions:** Pengguna login dengan permission `MENU.MANAGE_STOCK` atau `INVENTORY.ADJUST`.
- **Main Success Scenario:**
  1. **Restock Limited Item:** Head Kitchen membuka daftar menu divisi Kitchen, memilih *Butter Croissant*, lalu memilih mode `ADD` (+10 pcs) atau `SET` (15 pcs) dan mengisi catatan *"Batch panggang pagi"*.
  2. Sistem memperbarui `current_stock` menu (otomatis memperbarui badge di Web Publik & POS) dan mencatat `StockLedger` (`MANUAL_RESTOCK`).
  3. **Opname / Pemakaian Bahan Baku:** Head Bar membuka daftar bahan baku Bar, memilih *Susu Fresh Milk 1L*, lalu menginput mode `USAGE` (misal terpakai `3.5` liter) atau `OPNAME_SET` (hasil hitung fisik akhir hari).
  4. Sistem memperbarui `raw_materials.current_stock` dan mencatat `StockLedger` (`STOCK_OPNAME`).
  5. Jika stok baru menyentuh atau di bawah `min_stock_threshold`, sistem langsung memicu analisis AI secara *asynchronous* (`UC-15`).
- **Exception Flows:**
  - *E1 (Head Bar mencoba mengubah stok item/bahan milik Kitchen):* Sistem menolak (`403 Station mismatch`).
- **Postconditions:** Saldo stok akurat dan terekam di kartu stok permanen.

---

### UC-15: Deteksi & Peringatan Dini Stok Menipis Berbasis AI (BE → Gemini AI)
- **Aktor:** Head Kitchen, Head Bar, Owner / Manajemen (Penerima Alert), Gemini AI Service (Secondary)
- **Tujuan Bisnis:** Mencegah kehabisan menu *Limited Item* atau bahan baku saat jam ramai dengan prediksi berbasis data pemakaian aktual dan rekomendasi kuantitas belanja yang sadar anggaran.
- **Preconditions:** Ada *Limited Item* atau Bahan Baku yang stoknya `≤ threshold`, atau kepala divisi/manajemen menekan trigger analisis manual.
- **Trigger:** Stok turun menyentuh threshold (otomatis non-blocking) atau klik manual **"Analisis Stok AI"**.
- **Main Success Scenario:**
  1. BE mengumpulkan daftar item di bawah threshold, menghitung rata-rata pemakaian 14 hari terakhir dari `StockLedger`, dan mengambil sisa budget purchasing bulan berjalan.
  2. BE mengirim payload terstruktur ke **Gemini AI** (timeout 8 detik).
  3. Gemini AI mengembalikan JSON: tingkat urgensi (`HIGH`/`MEDIUM`/`LOW`), estimasi sisa hari (`estimated_days_left`), rekomendasi jumlah belanja (`recommended_restock_qty`), dan ringkasan operasional dalam bahasa Indonesia (`ai_summary`).
  4. BE menyimpan peringatan ke `ai_stock_alerts` (dengan *cooldown* 12 jam agar tidak spam alert ganda) dan menampilkannya di Dashboard sesuai divisi.
  5. Head Kitchen/Head Bar membaca alert lalu menekan **Acknowledge** atau langsung klik **Buat PO** (`UC-16`).
- **Alternative Flows:**
  - *A1 (Gemini API timeout / kuota habis / API key belum diset):* BE otomatis beralih ke **Rule-Based Fallback** (perhitungan matematis `stok / rata_rata_harian` + target stok 7 hari) dan menyimpan alert berlabel `RULE_BASED_FALLBACK` sehingga operasional tidak pernah terganggu.
- **Postconditions:** Peringatan stok tercatat, dapat ditindaklanjuti ke Purchasing, dan tidak pernah memperlambat transaksi kasir.

---

### UC-16: Pengajuan Purchasing & Pengaman Budget Rp 5.000.000/Bulan
- **Aktor:** Head Kitchen, Head Bar (Pemohon), Owner / Manajemen (Approver Over-Budget)
- **Tujuan Bisnis:** Mengendalikan belanja bahan baku bulanan agar sesuai plafon **Rp 5.000.000/bulan**, memberi peringatan dini saat mencapai 80%, dan mewajibkan persetujuan Owner jika melebihi batas.
- **Preconditions:** Pengguna memiliki permission `PURCHASING.CREATE`.
- **Trigger:** Stok bahan baku/limited item menipis (termasuk dari rekomendasi `UC-15`).
- **Main Success Scenario (Dalam Budget ≤ Rp 5.000.000):**
  1. Head Bar membuka halaman Purchasing, melihat sisa budget bulan WIB berjalan (misal terpakai Rp 2.500.000 / Rp 5.000.000).
  2. Head Bar mengisi nama supplier dan daftar item belanja (qty, satuan, harga satuan).
  3. Sistem menghitung `projected_used = used_amount + total_amount`. Karena `≤ Rp 5.000.000`, PO otomatis berstatus `APPROVED` (bila proyeksi ≥ 80%, sistem menampilkan *Budget Warning*).
- **Alternative Flows:**
  - *A1 (Melebihi Budget > Rp 5.000.000):* Sistem di sisi server **memaksa** status PO menjadi **`PENDING_OWNER_APPROVAL`** dan menandai `is_over_budget = true` serta mencatat `AuditLog` (`PO_CREATE_OVER_BUDGET`).
  - *A2 (Review oleh Owner/Manajemen):* Owner membuka tab *Menunggu Approval*, memeriksa rincian belanja, lalu memilih **Approve** (PO berubah ke `APPROVED`) atau **Reject** (PO menjadi `REJECTED` dengan catatan).
- **Exception Flows:**
  - *E1 (Head Kitchen mencoba membuat PO untuk divisi Bar):* Ditolak (`403 Station mismatch`).
  - *E2 (Staf/Head Divisi mencoba memanggil endpoint Approve):* Ditolak oleh `PermissionsGuard`.
- **Postconditions:** PO tercatat rapi dalam kontrol plafon budget bulanan.

---

### UC-17: Penerimaan Barang Purchasing (Auto Stock In & Cash Out)
- **Aktor:** Head Kitchen, Head Bar, Owner / Manajemen
- **Tujuan Bisnis:** Memastikan stok bertambah dan pengeluaran keuangan tercatat hanya ketika barang benar-benar sudah diterima disertai bukti nota.
- **Preconditions:** Purchase Order berstatus `APPROVED`.
- **Trigger:** Barang kiriman supplier tiba di cafe dan sudah dicek fisik.
- **Main Success Scenario:**
  1. Head Kitchen/Head Bar membuka PO berstatus `APPROVED`, menekan **Terima Barang**, dan melampirkan foto/URL bukti nota supplier (`receipt_image_url`).
  2. Sistem secara atomik:
     - Mengubah status PO menjadi `RECEIVED`.
     - Menambah `current_stock` pada setiap Bahan Baku / *Limited Item* dan memperbarui `last_unit_cost`.
     - Menulis `StockLedger` bertipe `PURCHASE_IN`.
     - Mengubah `AiStockAlert` yang berstatus `OPEN`/`ACKNOWLEDGED` untuk item terkait menjadi **`RESOLVED`**.
     - Mencatat `CashFlowEntry` bertipe `CASH_OUT` kategori `PURCHASING`.
     - Menulis `AuditLog` (`PO_RECEIVE`).
- **Exception Flows:**
  - *E1 (Mencoba menerima PO yang masih `PENDING_OWNER_APPROVAL` atau `REJECTED`):* Ditolak oleh sistem.
- **Postconditions:** Stok bertambah, peringatan AI tertutup otomatis, dan pengeluaran masuk Laporan Harian & Arus Kas.

---

### UC-18: Dashboard Admin, Laporan Harian, Arus Kas & Export CSV/Excel
- **Aktor:** Owner / Manajemen (Full Access), Head Kitchen / Head Bar (Dashboard Divisi)
- **Tujuan Bisnis:** Memberikan ringkasan performa operasional harian secara instan tanpa rekap manual dan menyediakan file siap olah untuk kebutuhan akuntansi/pajak.
- **Preconditions:** Pengguna login dengan permission `REPORT.*`.
- **Main Success Scenario:**
  1. Owner membuka **Dashboard Admin** untuk memantau omzet hari ini, jumlah transaksi, keterisian meja, AI alert aktif, progress budget purchasing bulanan, serta peringatan void & konflik sync.
  2. Di akhir hari, Owner membuka **Laporan Harian (`Daily Closing Report`)** berdasarkan tanggal WIB untuk mengecek Gross/Net Sales, PB1, rincian metode bayar, **tabel rekonsiliasi shift (termasuk Modal Rp 200.000 & selisih kas)**, kerugian *Waste*, total purchasing hari itu, dan Top 10 Menu.
  3. Owner membuka **Laporan Arus Kas (`Cash Flow`)** untuk rentang tanggal tertentu guna melihat `Total Cash In`, `Total Cash Out`, dan `Net Cash Flow`.
  4. Owner menekan **Export CSV (Excel)** untuk mengunduh data `daily`, `transactions`, atau `cashflow` dalam format UTF-8 BOM CSV.
- **Postconditions:** Manajemen memperoleh laporan akurat berbasis WIB dan file siap serah ke tim finance/accounting.

---

### UC-19: Manajemen Akun Staff Unlimited, Role/Station & PIN Otorisasi
- **Aktor:** Owner / Manajemen (Primary)
- **Tujuan Bisnis:** Menghilangkan batasan maksimal 5 user (kendala Moka POS) sehingga setiap pegawai memiliki akun pribadi untuk akuntabilitas Audit Trail, serta mengatur PIN 6 digit bagi kepala divisi dan manajemen.
- **Preconditions:** Pengguna login sebagai `OWNER` atau `MANAGEMENT`.
- **Main Success Scenario:**
  1. Owner membuka menu **Manajemen Staff** (`/admin/users`) dan menekan **Tambah Staff**.
  2. Owner mengisi nama, email, password, memilih Posisi (`Owner`, `Manajemen`, `Head Kitchen`, `Head Bar`, `Pegawai / Kasir`), dan Station (otomatis mengikuti posisi).
  3. Untuk posisi berwenang (Head Kitchen, Head Bar, Manajemen, Owner), Owner mengisi **PIN Otorisasi 6 Digit**.
  4. Sistem meng-hash password (bcrypt) dan meng-hash PIN menjadi dua bentuk aman (`pin_hash` untuk verifikasi online + `offline_pin_verifier` PBKDF2 untuk PWA offline), lalu menyimpan akun.
  5. Bila pegawai resign, Owner menonaktifkan akun (`is_active = false` / *soft delete*) tanpa menghapus riwayat transaksi atau audit log miliknya.
- **Postconditions:** Staff baru dapat langsung login sesuai hak aksesnya tanpa batasan jumlah akun; data PIN tidak pernah terekspos dalam response API.
