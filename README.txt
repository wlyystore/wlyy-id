SHERAA ID - LINK IN BIO
======================

Jalankan di Termux:
1. Install Node.js: pkg update && pkg upgrade -y
2. pkg install nodejs-lts unzip -y
3. Ekstrak ZIP, masuk ke folder sheraa-id
4. Jalankan: npm start
5. Buka: http://127.0.0.1:8080
6. Admin: http://127.0.0.1:8080/admin.html

Saat pertama kali membuka admin, buat username dan password.
Password minimal 8 karakter. Simpan dengan aman.

Data tersimpan di data/db.json. Backup file ini secara berkala.
Untuk menghentikan server: CTRL + C

Catatan:
- Server lokal hanya dapat diakses dari perangkat sendiri melalui 127.0.0.1.
- Agar bisa diakses publik dengan HTTPS, deploy ke hosting yang mendukung Node.js.
- Data JSON lokal bukan database cloud; jangan hapus folder data.
- Untuk penggunaan publik/produksi, gunakan hosting HTTPS, backup rutin,
  password unik, dan tambahkan proteksi keamanan sebelum menerima trafik besar.
