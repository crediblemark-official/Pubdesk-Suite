#### ✨ Fitur Baru

- **Template Excel Input Massal Dinamis Sesuai Profil Invoice Aktif (`pub-billing`)**
  - Menghapus daftar kolom percetakan statis dan membangun kolom **Sheet 1 (`Template Item`)** secara otomatis mengikuti kolom `Profil / Jenis Invoice` (dan layout tabel) yang sedang aktif, ditambah kolom `Ongkos Kirim` (bila profil memakai ongkir global) serta kolom opsional `Biaya Lain-lain`.
  - Menyertakan **2 baris contoh** langsung di dalam template: contoh **Harga Paket** (`Jumlah = 1`, `Harga = 750000`) dan contoh **Harga Satuan / per pcs** (`Jumlah = 5`, `Harga = 35000`, `Diskon = 10000`).
  - Menambahkan **Sheet 2 (`Panduan`)** berisi petunjuk ringkas cara pengisian harga paket vs harga satuan dan kolom opsional (aman saat diimpor karena impor hanya membaca Sheet 1).
  - Menyesuaikan nama file unduhan secara otomatis sesuai profil aktif (contoh: `Template_Input_Massal_Cetak_Buku_Ongkir.xlsx`).
- **Dukungan `Biaya Lain-lain (Global)` pada Impor Massal**
  - Menambahkan pemetaan target kolom `Biaya Lain-lain (Global)` di `BulkItemsModal` yang otomatis masuk ke biaya tambahan global (`addAdditionalFee('Biaya Lain-lain', ...)`) saat item ditambahkan ke invoice.

#### 🎨 Penyempurnaan UI/UX

- **Alur Input Massal Lebih Natural di Pembuat Invoice (`pub-billing`)**
  - Memindahkan tombol **📋 Input Massal** dari sebelah judul `Pembuat Invoice` ke tepat di sebelah kanan dropdown **Profil / Jenis Invoice** pada `MetadataSection`, sehingga alur kerja menjadi jelas (*pilih profil terlebih dahulu → klik Input Massal*).
  - Menampilkan nama profil aktif langsung pada judul modal (`📋 Input Item Massal — <Nama Profil>`).
- **Tabel Preview & Pemetaan Header Lebih Akurat (`BulkItemsModal`)**
  - Menampilkan kolom kustom dari profil aktif serta kolom `Diskon` pada tabel Preview, dan menghitung `Subtotal` per baris setelah potongan diskon.
  - Memperbaiki deteksi dan auto-mapping header agar selalu memetakan berdasarkan nama kolom saat baris header terdeteksi (termasuk untuk tabel dengan `<= 3` kolom).

#### 🔧 Perbaikan Teknis

- **Perbaikan Tipe Union `AccordionSection` di Seluruh Aplikasi**
  - Mengubah definisi props `AccordionSection` dari generik menjadi *union type* (`number[]` | `number | null`) pada `shared-ui`, `pub-admin`, `pub-billing`, `pub-files`, dan `pub-ops` untuk menghilangkan error TypeScript (`TS2322`) pada `onToggle={setExpandedSection}` saat pengecekan tipe ketat maupun `tsconfig.app.json`.
