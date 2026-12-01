# Buku Kas v2 — panduan update

## Yang berubah
- **Keamanan.** Enkripsi baru (AES-GCM + PBKDF2 600.000×). PIN tidak lagi disimpan di perangkat. Server meminta token turunan PIN untuk membaca dan menulis. Server juga menolak penyimpanan dari perangkat yang datanya sudah kedaluwarsa, jadi HP dan laptop tidak saling menimpa.
- **Saldo.** Tombol **⚖ Cocokkan** per akun. Di ledger, setiap transaksi menampilkan saldo akunnya setelah transaksi itu. Ringkasan bulan sekarang berupa "Arus bersih", bukan saldo palsu.
- **Impor.** Tombol **⤓ IMPOR** di Ledger menerima:
  - CSV PayPay
  - CSV JCB
  - CSV Yuchou Direct
  - teks tempel (`2026-12-01 Lawson -342`)

  Ada pratinjau, deteksi duplikat, dan tombol **Batalkan** per impor.
- **Kategori baru:** Sewa, Langganan, Transport, Travel, Pendidikan, Kirim uang, Kiriman, Penyesuaian. Di tab Stats ada tombol untuk memindahkan transaksi lama.
- **Statistik:**
  - rata-rata pengeluaran
  - pengeluaran tetap vs tidak tetap
  - tingkat tabungan
  - net worth per bulan (dicatat otomatis)

## Urutan pemasangan
1. **Merge Pull Request ini.** Aplikasi baru tetap berjalan dengan Apps Script lama, dengan banner peringatan "Server belum diamankan".
2. Buka aplikasi sekali di HP dan masukkan PIN seperti biasa. Data otomatis di-upgrade ke enkripsi baru.
3. **Apps Script:**
   1. Buka project Apps Script (yang punya `API_URL`).
   2. Ganti seluruh isi `Kode.gs` dengan file `apps-script/Kode.gs` dari repo ini.
   3. Klik **Terapkan → Kelola deployment → ✎ edit → Versi: Versi baru → Terapkan**.

   Gunakan deployment yang sama supaya URL tidak berubah.
4. **Segera** buka aplikasi di HP. Perangkat pertama yang membuka aplikasi akan mendaftarkan token PIN di server.
5. Buka di perangkat lain: masukkan PIN sekali.

## Lupa PIN
Data tidak bisa dibuka tanpa PIN. Ini sengaja, agar tetap terenkripsi. Backup harian versi terenkripsi ada di Google Drive dengan nama `BukuKas_Backup_YYYY-MM-DD.txt`.
