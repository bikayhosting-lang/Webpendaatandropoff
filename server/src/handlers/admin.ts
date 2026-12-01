import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { Request, Response } from 'express';
import ExcelJS from 'exceljs';
import { generateToken, verifyAdminCredentials } from '../auth';

function logActivity(pool: Pool, adminId: number, action: string, description: string) {
  pool
    .execute('INSERT INTO activity_logs (admin_id, action, description, created_at) VALUES (?, ?, ?, NOW())', [
      adminId,
      action,
      description,
    ])
    .catch(() => undefined);
}

export function adminLoginHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const { username, password } = req.body as { username?: string; password?: string };
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      return res.status(400).json({ error: 'Username dan password wajib diisi.' });
    }
    try {
      const admin = await verifyAdminCredentials(pool, username.trim(), password);
      if (!admin) {
        return res.status(401).json({ error: 'Username atau password salah.' });
      }
      logActivity(pool, admin.admin_id, 'LOGIN', `Admin ${admin.username} berhasil login`);
      res.json({ ok: true, token: generateToken(admin.admin_id, admin.username) });
    } catch {
      res.status(500).json({ error: 'Gagal memproses login.' });
    }
  };
}

type PackageRow = RowDataPacket & {
  package_id: number;
  transaction_reference: string;
  location_name: string;
  location_type: string;
  mdp_name: string | null;
  seller_name: string;
  whatsapp_number: string;
  backup_phone: string | null;
  seller_address: string;
  awb_number: string;
  scanned_at: string;
  submitted_at: string;
};

function buildFilters(req: Request): { where: string[]; params: string[] } {
  const where: string[] = [];
  const params: string[] = [];
  const q = String(req.query.q ?? '').trim();
  if (q) {
    where.push('(p.awb_number LIKE ? OR s.seller_name LIKE ? OR s.whatsapp_number LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  const location = String(req.query.location ?? '').trim();
  if (location) {
    where.push('l.location_type = ?');
    params.push(location);
  }
  const seller = String(req.query.seller ?? '').trim();
  if (seller) {
    where.push('s.seller_id = ?');
    params.push(seller);
  }
  const dateFrom = String(req.query.date_from ?? '').trim();
  if (dateFrom) {
    where.push('DATE(p.scanned_at) >= ?');
    params.push(dateFrom);
  }
  const dateTo = String(req.query.date_to ?? '').trim();
  if (dateTo) {
    where.push('DATE(p.scanned_at) <= ?');
    params.push(dateTo);
  }
  return { where, params };
}

function selectQuery(whereClause: string): string {
  return `SELECT p.package_id, t.transaction_reference, l.location_name, l.location_type, t.mdp_name,
           s.seller_name, s.whatsapp_number, s.backup_phone, s.seller_address,
           p.awb_number, p.scanned_at, t.submitted_at
         FROM packages p
         JOIN transactions t ON p.transaction_id = t.transaction_id
         JOIN dropoff_locations l ON p.location_id = l.location_id
         JOIN sellers s ON p.seller_id = s.seller_id
         ${whereClause}
         ORDER BY p.scanned_at DESC, p.package_id DESC`;
}

export function adminPackagesHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    try {
      const { where, params } = buildFilters(req);
      const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const [rows] = await pool.execute<PackageRow[]>(selectQuery(whereClause), params);
      res.json({ ok: true, rows });
    } catch {
      res.status(500).json({ error: 'Gagal memuat data paket.' });
    }
  };
}

export function adminSellersHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    try {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT seller_id, seller_code, seller_name, whatsapp_number, backup_phone, seller_address, created_at, updated_at
         FROM sellers ORDER BY created_at DESC`
      );
      res.json({ ok: true, sellers: rows });
    } catch {
      res.status(500).json({ error: 'Gagal memuat data seller.' });
    }
  };
}

export function adminExportExcelHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
  try {
    const { where, params } = buildFilters(req);
    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await pool.execute<PackageRow[]>(selectQuery(whereClause), params);

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Pendataan Paket');
    sheet.columns = [
      { header: 'No', key: 'no', width: 6 },
      { header: 'Lokasi Dropoff', key: 'lokasi', width: 22 },
      { header: 'Nama Seller', key: 'seller', width: 25 },
      { header: 'Nomor WA', key: 'wa', width: 18 },
      { header: 'Nomor Cadangan', key: 'cadangan', width: 18 },
      { header: 'Alamat Seller', key: 'alamat', width: 40 },
      { header: 'Nomor Resi', key: 'resi', width: 25 },
      { header: 'Tanggal Scan', key: 'tgl_scan', width: 14 },
      { header: 'Jam Scan', key: 'jam_scan', width: 12 },
      { header: 'Tanggal Kirim', key: 'tgl_kirim', width: 14 },
      { header: 'Nomor Transaksi', key: 'trx', width: 28 },
    ];
    rows.forEach((row, i) => {
      sheet.addRow({
        no: i + 1,
        lokasi: row.location_type === 'MDP' && row.mdp_name ? `${row.location_name} - ${row.mdp_name}` : row.location_name,
        seller: row.seller_name,
        wa: row.whatsapp_number,
        cadangan: row.backup_phone ?? '',
        alamat: row.seller_address,
        resi: row.awb_number,
        tgl_scan: new Date(row.scanned_at).toLocaleDateString('id-ID'),
        jam_scan: new Date(row.scanned_at).toLocaleTimeString('id-ID'),
        tgl_kirim: new Date(row.submitted_at).toLocaleDateString('id-ID'),
        trx: row.transaction_reference,
      });
    });
    sheet.getRow(1).font = { bold: true };

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="pendataan-paket.xlsx"');
    await workbook.xlsx.write(res);
    res.end();
    } catch {
      res.status(500).json({ error: 'Gagal membuat file Excel.' });
    }
  };
}
