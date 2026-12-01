-- Buat admin pertama. Ganti password saat pertama kali digunakan.
-- Hash di bawah adalah untuk password "admin123" — WAJIB diganti.
-- Gunakan: bcryptjs untuk menghasilkan hash baru:
--   node -e "console.log(require('bcryptjs').hashSync('PASSWORD_BARU', 10))"

USE bikay_dropoff;

INSERT INTO admins (username, password_hash) VALUES
  ('admin', '$2a$10$CwTycUXWue0Thq9StjUM0uJ8oXtTQ9eQ0Z8F5uR5G5mS3sV6AqY7e');
