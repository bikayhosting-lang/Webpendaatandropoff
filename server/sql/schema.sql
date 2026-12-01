-- =============================================
-- BI KAY — Pendataan Seller & Scan Paket Dropoff
-- Schema MariaDB/MySQL
-- =============================================

CREATE DATABASE IF NOT EXISTS bikay_dropoff
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE bikay_dropoff;

-- 1. Lokasi Dropoff
CREATE TABLE IF NOT EXISTS dropoff_locations (
  location_id   INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  location_type ENUM('DC_SENEN','MDP') NOT NULL,
  location_name VARCHAR(100) NOT NULL,
  mdp_name      VARCHAR(100) NULL,
  is_active     TINYINT(1) NOT NULL DEFAULT 1,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Sellers
CREATE TABLE IF NOT EXISTS sellers (
  seller_id       BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  seller_code     VARCHAR(40) NOT NULL,
  seller_name     VARCHAR(150) NOT NULL,
  whatsapp_number VARCHAR(20) NOT NULL,
  backup_phone    VARCHAR(20) NULL,
  seller_address  VARCHAR(500) NOT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_seller_code (seller_code),
  KEY idx_seller_name (seller_name),
  KEY idx_seller_wa (whatsapp_number)
) ENGINE=InnoDB;

-- 3. Transactions
CREATE TABLE IF NOT EXISTS transactions (
  transaction_id        BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transaction_reference VARCHAR(40) NOT NULL,
  seller_id             BIGINT UNSIGNED NOT NULL,
  location_id           INT UNSIGNED NOT NULL,
  mdp_name              VARCHAR(100) NULL,
  submitted_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  total_packages        INT UNSIGNED NOT NULL DEFAULT 0,
  status                ENUM('SUBMITTED','DUPLICATE_ALLOWED','CANCELLED') NOT NULL DEFAULT 'SUBMITTED',
  CONSTRAINT fk_trx_seller FOREIGN KEY (seller_id) REFERENCES sellers(seller_id),
  CONSTRAINT fk_trx_location FOREIGN KEY (location_id) REFERENCES dropoff_locations(location_id),
  UNIQUE KEY uq_transaction_reference (transaction_reference),
  KEY idx_trx_submitted (submitted_at)
) ENGINE=InnoDB;

-- 4. Packages
CREATE TABLE IF NOT EXISTS packages (
  package_id     BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transaction_id BIGINT UNSIGNED NOT NULL,
  seller_id      BIGINT UNSIGNED NOT NULL,
  location_id    INT UNSIGNED NOT NULL,
  awb_number     VARCHAR(60) NOT NULL,
  scanned_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_pkg_transaction FOREIGN KEY (transaction_id) REFERENCES transactions(transaction_id),
  CONSTRAINT fk_pkg_seller FOREIGN KEY (seller_id) REFERENCES sellers(seller_id),
  CONSTRAINT fk_pkg_location FOREIGN KEY (location_id) REFERENCES dropoff_locations(location_id),
  UNIQUE KEY uq_awb (awb_number),
  KEY idx_pkg_scanned (scanned_at),
  KEY idx_pkg_transaction (transaction_id)
) ENGINE=InnoDB;

-- 5. Admins
CREATE TABLE IF NOT EXISTS admins (
  admin_id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(50) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_admin_username (username)
) ENGINE=InnoDB;

-- 6. Activity Logs
CREATE TABLE IF NOT EXISTS activity_logs (
  log_id      BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  admin_id    INT UNSIGNED NOT NULL,
  action      VARCHAR(50) NOT NULL,
  description VARCHAR(500) NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_log_admin FOREIGN KEY (admin_id) REFERENCES admins(admin_id),
  KEY idx_log_admin (admin_id),
  KEY idx_log_created (created_at)
) ENGINE=InnoDB;

-- Data awal lokasi
INSERT INTO dropoff_locations (location_type, location_name, is_active) VALUES
  ('DC_SENEN', 'DC Senen', 1),
  ('MDP', 'MDP', 1);
