import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { Request, Response } from 'express';

export function checkDuplicatesHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const { awb_numbers } = req.body as { awb_numbers?: unknown };
    if (!Array.isArray(awb_numbers) || awb_numbers.length === 0) {
      return res.json({ ok: true, duplicates: [] });
    }
    const list = awb_numbers
      .map((n) => String(n).trim().toUpperCase())
      .filter(Boolean)
      .slice(0, 500);
    if (list.length === 0) return res.json({ ok: true, duplicates: [] });

    try {
      const placeholders = list.map(() => '?').join(',');
      const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT p.awb_number AS awb, l.location_name, s.seller_name, p.scanned_at
         FROM packages p
         JOIN locations l ON p.location_id = l.location_id
         JOIN sellers s ON p.seller_id = s.seller_id
         WHERE p.awb_number IN (${placeholders})
         LIMIT 1`,
        list
      );
      res.json({ ok: true, duplicates: rows });
    } catch {
      res.status(500).json({ error: 'Gagal memeriksa duplikat.' });
    }
  };
}
