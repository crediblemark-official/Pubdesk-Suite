#### ✨ Fitur Baru

- **Built-in App Switcher & Single-Instance Focusing**
  - Menambahkan komponen **App Switcher** langsung di sidebar keempat aplikasi (`pub-admin`, `pub-billing`, `pub-files`, `pub-ops`) dan menghapus aplikasi launcher terpisah (`pub-launcher`).
  - Menambahkan mekanisme single-instance TCP listener lokal (port `47821–47824`) di `shared-db-rust` agar berpindah antar aplikasi langsung memfokuskan jendela yang sudah berjalan atau meluncurkannya secara lintas platform.
- **Auto-Refresh Lintas Aplikasi & Sinkronisasi Sesi Kerja**
  - Menambahkan pembaruan data otomatis (dengan throttle 800 ms) saat jendela aplikasi kembali fokus (`focus`, `visibilitychange`, dan event `app-focused`) pada `AppContext`, `DataMasterContext`, `WorkflowContext`, `ActivityLog`, serta `WorkSessionTimer` (termasuk sinkronisasi reset timer / mode baca-saja saat sesi dihentikan dari aplikasi lain).
  - Melengkapi aksi tombol refresh manual di TopBar untuk memuat ulang data `books` (`pub-ops`) serta `penulis`, `penerbit`, dan `naskah` (`pub-billing`).
- **Integrasi Form Lintas Aplikasi (*Cari → Pilih → Tambah Baru di Tempat*)**
  - Menambahkan komponen `MitraPenerbitField` (pencarian, pemilihan, dan tambah penerbit mitra langsung) untuk menggantikan `<select>` biasa pada `CustomerSection`, `PelangganForm`, dan `PenulisForm`.
  - Mengintegrasikan data `contacts` dan `books` beserta aksi tambah cepat inline (`+ Tim Baru`, `+ Naskah Baru`, `+ Tambah Penulis "<nama>"`) pada `NaskahOrderForm`, `LegalitasForm`, `TaskFormPage`, `TaskModal`, dan `ItemsSection`.

#### 🔧 Perbaikan & Integrasi Data

- **Relasi Pelanggan, Kontak & Mitra Penerbit**
  - Memperbaiki filter kategori kontak (`customer_mitra` / `mitra` / `both`) serta menjaga preservasi field `institution` pada `PenulisManager`, `PenulisPreviewPanel`, `PelangganManager`, `PelangganPreviewPanel`, dan `DashboardMasterData`.
  - Menambahkan deteksi relasi `penerbit_id:` dua arah pada `CustomerSection` dan `PelangganForm`, serta menampilkan bagian **Kontak / PIC Mitra** pada `PenerbitPreviewPanel`.
- **Manajemen Karya / Buku di Order Naskah (`pub-ops`)**
  - Memperbaiki preview (`NaskahPreviewPanel`), edit (`updateBook`), hapus (`deleteBook`), dan fallback nama penulis dari `contacts` untuk data Karya / Buku (`id >= 1000000`) pada `NaskahOrdersManager`.

#### 🎨 Penyempurnaan UI/UX

- **Form Pembuat Invoice (`pub-billing`)**
  - Menghapus parser teks chat WhatsApp di `CustomerSection` dan tombol toggle `Urutan`.
  - Menyematkan switch `[💼 Layanan | 📖 Karya]` langsung di dalam kolom pencarian item saat mengetik item/karya baru yang belum terdaftar.
  - Menyeragamkan lebar field input item (`flex: 2, minWidth: 160px`) agar proporsional saat berganti mode.
  - Memindahkan tombol **Input Massal** menjadi tombol ikon ringkas tepat di sebelah judul `Pembuat Invoice`.
- **Sidebar Default Terbuka (*Expanded*)**
  - Mengubah status default sidebar pada `MainLayout` di keempat aplikasi (`pub-admin`, `pub-billing`, `pub-files`, `pub-ops`) agar langsung terbuka penuh saat aplikasi dijalankan.
- **Accordion Multi-Open**
  - Memperbarui `AccordionSection` dan seluruh form multi-section (`InvoiceGenerator`, `InvoiceSettings`, `BulkItemsModal`, `NaskahOrderForm`, `PenerbitForm`) menggunakan state `number[]`, sehingga membuka section di bagian bawah tidak lagi menutup section yang sudah dibuka di bagian atas.
