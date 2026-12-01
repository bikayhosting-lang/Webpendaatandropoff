/*
# BI KAY — Skema Pendataan Seller & Scan Paket Dropoff

1. Tabel Baru
- `dropoff_locations`  : lokasi dropoff (DC Senen / MDP), termasuk nama MDP bila jenis lokasi MDP.
- `sellers`            : data seller (nama, WhatsApp, telepon cadangan, alamat) dengan kode seller unik.
- `transactions`       : pengiriman pendataan, punya nomor referensi unik, terhubung ke seller & lokasi.
- `packages`           : satu baris per paket/resi (AWB), terhubung ke transaksi, seller, dan lokasi.
- `admins`             : akun admin dengan hash password (bcrypt).
- `activity_logs`      : catatan aktivitas admin (audit log).

2. Keamanan (RLS)
- Semua tabel mengaktifkan Row Level Security.
- Tabel `dropoff_locations` boleh dibaca anon (halaman pendataan publik memerlukan daftar lokasi).
- Tabel lainnya tidak punya kebijakan anon: hanya service_role (API backend) yang boleh mengakses.
- Halaman admin tidak mengakses database langsung; semua melalui API yang memeriksa login admin.

3. Catatan
- `packages.awb_number` unik: mencegah resi yang sama tercatat dua kali, termasuk saat pengiriman bersamaan.
- Admin awal: username `admin`, password `123456789` (disimpan sebagai hash bcrypt).
*/

-- 1. Lokasi dropoff
CREATE TABLE IF NOT EXISTS dropoff_locations (
  location_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  location_type TEXT NOT NULL CHECK (location_type IN ('DC_SENEN','MDP')),
  location_name TEXT NOT NULL,
  mdp_name      TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Sellers
CREATE TABLE IF NOT EXISTS sellers (
  seller_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  seller_code     TEXT NOT NULL UNIQUE,
  seller_name     TEXT NOT NULL,
  whatsapp_number TEXT NOT NULL,
  backup_phone    TEXT,
  seller_address  TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sellers_name ON sellers (seller_name);
CREATE INDEX IF NOT EXISTS idx_sellers_wa ON sellers (whatsapp_number);

-- 3. Transactions
CREATE TABLE IF NOT EXISTS transactions (
  transaction_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_reference TEXT NOT NULL UNIQUE,
  seller_id             BIGINT NOT NULL REFERENCES sellers(seller_id),
  location_id           BIGINT NOT NULL REFERENCES dropoff_locations(location_id),
  mdp_name              TEXT,
  submitted_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  total_packages        INTEGER NOT NULL DEFAULT 0,
  status                TEXT NOT NULL DEFAULT 'SUBMITTED'
);
CREATE INDEX IF NOT EXISTS idx_transactions_submitted ON transactions (submitted_at DESC);

-- 4. Packages
CREATE TABLE IF NOT EXISTS packages (
  package_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_id BIGINT NOT NULL REFERENCES transactions(transaction_id),
  seller_id      BIGINT NOT NULL REFERENCES sellers(seller_id),
  location_id    BIGINT NOT NULL REFERENCES dropoff_locations(location_id),
  awb_number     TEXT NOT NULL,
  scanned_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_packages_awb ON packages (lower(awb_number));
CREATE INDEX IF NOT EXISTS idx_packages_scanned ON packages (scanned_at DESC);
CREATE INDEX IF NOT EXISTS idx_packages_transaction ON packages (transaction_id);

-- 5. Admins
CREATE TABLE IF NOT EXISTS admins (
  admin_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Activity logs
CREATE TABLE IF NOT EXISTS activity_logs (
  log_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id    BIGINT NOT NULL REFERENCES admins(admin_id),
  action      TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- RLS: kunci semua tabel
ALTER TABLE dropoff_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE sellers            ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions       ENABLE ROW LEVEL SECURITY;
ALTER TABLE packages           ENABLE ROW LEVEL SECURITY;
ALTER TABLE admins             ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_logs      ENABLE ROW LEVEL SECURITY;

-- Lokasi boleh dibaca publik (halaman pendataan butuh daftar lokasi)
DROP POLICY IF EXISTS "Public can read active locations" ON dropoff_locations;
CREATE POLICY "Public can read active locations"
ON dropoff_locations FOR SELECT
TO anon, authenticated
USING (is_active = true);

-- Tabel lain tidak diberi kebijakan anon/authenticated:
-- akses hanya lewat service_role (API backend yang memvalidasi login admin).

-- Grant minimal untuk Data API
GRANT SELECT ON dropoff_locations TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON sellers TO service_role;
GRANT SELECT, INSERT ON transactions, packages TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON admins, activity_logs TO service_role;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
