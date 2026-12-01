import type { Request, Response } from 'express';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import { generateToken, verifyAdminCredentials } from '../auth';

export function getLocationsHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    try {
      const [rows] = await pool.query<RowDataPacket[]>(
        'SELECT location_id, location_type, location_name, mdp_name FROM dropoff_locations WHERE is_active = 1'
      );
      res.json({ locations: rows });
    } catch {
      res.status(500).json({ error: 'Gagal memuat lokasi.' });
    }
  };
}

export function getSellersHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) {
      return res.json({ sellers: [] });
    }
    try {
      const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT seller_id, seller_code, seller_name, whatsapp_number, backup_phone, seller_address
         FROM sellers
         WHERE seller_name LIKE ? OR whatsapp_number LIKE ? OR backup_phone LIKE ?
         LIMIT 10`,
        [`%${q}%`, `%${q}%`, `%${q}%`]
      );
      res.json({ sellers: rows });
    } catch {
      res.status(500).json({ error: 'Gagal mencari seller.' });
    }
  };
}
