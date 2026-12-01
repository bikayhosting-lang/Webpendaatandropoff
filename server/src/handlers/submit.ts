import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { Request, Response } from 'express';

type SubmitBody = {
  location_id?: unknown;
  mdp_name?: unknown;
  seller?: {
    seller_id?: unknown;
    seller_name?: unknown;
    whatsapp_number?: unknown;
    backup_phone?: unknown;
    seller_address?: unknown;
  };
  awb_numbers?: unknown;
};

function digits(value: string): string {
  return value.replace(/\D/g, '');
}

export function submitTransactionHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const body = req.body as SubmitBody;
    const locationId = Number(body.location_id);
    const mdpName = typeof body.mdp_name === 'string' ? body.mdp_name.trim() : '';
    const seller = body.seller;
    const awbNumbers = Array.isArray(body.awb_numbers)
      ? body.awb_numbers.map((n) => String(n).trim().toUpperCase()).filter(Boolean).slice(0, 500)
      : [];

    if (!Number.isInteger(locationId) || locationId <= 0) {
      return res.status(400).json({ error: 'Lokasi dropoff tidak valid.', field: 'location' });
    }
    if (!seller || typeof seller.seller_name !== 'string' || seller.seller_name.trim().length === 0) {
      return res.status(400).json({ error: 'Nama seller wajib diisi.', field: 'seller_name' });
    }
    const wa = typeof seller.whatsapp_number === 'string' ? digits(seller.whatsapp_number) : '';
    if (wa.length < 9 || wa.length > 15) {
      return res.status(400).json({ error: 'Nomor WhatsApp tidak valid.', field: 'whatsapp_number' });
    }
    const backup = typeof seller.backup_phone === 'string' && seller.backup_phone ? digits(seller.backup_phone) : null;
    if (backup && (backup.length < 9 || backup.length > 15)) {
      return res.status(400).json({ error: 'Nomor cadangan tidak valid.', field: 'backup_phone' });
    }
    if (typeof seller.seller_address !== 'string' || seller.seller_address.trim().length === 0) {
      return res.status(400).json({ error: 'Alamat seller wajib diisi.', field: 'seller_address' });
    }
    if (awbNumbers.length === 0) {
      return res.status(400).json({ error: 'Tidak ada paket yang dipindai.', field: 'packages' });
    }
    const uniqueAwbs = Array.from(new Set(awbNumbers));
    if (uniqueAwbs.length !== awbNumbers.length) {
      return res.status(400).json({ error: 'Ada nomor resi duplikat dalam daftar.', field: 'packages' });
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const [locationRows] = await connection.execute<RowDataPacket[]>(
        'SELECT location_id, location_type, location_name FROM dropoff_locations WHERE location_id = ? AND is_active = 1',
        [locationId]
      );
      const location = locationRows[0] as { location_id: number; location_type: string; location_name: string } | undefined;
      if (!location) {
        await connection.rollback();
        return res.status(400).json({ error: 'Lokasi dropoff tidak ditemukan.', field: 'location' });
      }
      if (location.location_type === 'MDP' && mdpName.length === 0) {
        await connection.rollback();
        return res.status(400).json({ error: 'Nama MDP wajib diisi untuk lokasi MDP.', field: 'mdp_name' });
      }

      let sellerId = typeof seller.seller_id === 'number' ? seller.seller_id : null;
      if (sellerId) {
        const [existing] = await connection.execute<RowDataPacket[]>(
          'SELECT seller_id FROM sellers WHERE seller_id = ?',
          [sellerId]
        );
        if (!existing[0]) {
          sellerId = null;
        } else {
          await connection.execute(
            'UPDATE sellers SET seller_name = ?, whatsapp_number = ?, backup_phone = ?, seller_address = ?, updated_at = NOW() WHERE seller_id = ?',
            [seller.seller_name.trim(), wa, backup, seller.seller_address.trim(), sellerId]
          );
        }
      }

      if (!sellerId) {
        const [result] = await connection.execute(
          `INSERT INTO sellers (seller_code, seller_name, whatsapp_number, backup_phone, seller_address, created_at, updated_at)
           VALUES (UUID_SHORT(), ?, ?, ?, ?, NOW(), NOW())`,
          [seller.seller_name.trim(), wa, backup, seller.seller_address.trim()]
        );
        sellerId = (result as { insertId: number }).insertId;
      }

      const duplicates = uniqueAwbs.length > 0 ? uniqueAwbs : [];
      if (duplicates.length > 0) {
        const placeholders = duplicates.map(() => '?').join(',');
        const [dupRows] = await connection.execute<RowDataPacket[]>(
          `SELECT p.awb_number AS awb, l.location_name, s.seller_name, p.scanned_at
           FROM packages p
           JOIN dropoff_locations l ON p.location_id = l.location_id
           JOIN sellers s ON p.seller_id = s.seller_id
           WHERE p.awb_number IN (${placeholders})
           LIMIT 1`,
          duplicates
        );
        if (dupRows.length > 0) {
          await connection.rollback();
          return res.status(409).json({
            error: 'Resi sudah terdaftar sebelumnya.',
            duplicates: dupRows,
          });
        }
      }

      const transactionReference = `TRX-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const [trxResult] = await connection.execute(
        `INSERT INTO transactions (transaction_reference, seller_id, location_id, mdp_name, submitted_at, total_packages, status)
         VALUES (?, ?, ?, ?, NOW(), ?, 'SUBMITTED')`,
        [transactionReference, sellerId, locationId, mdpName || null, uniqueAwbs.length]
      );
      const transactionId = (trxResult as { insertId: number }).insertId;

      for (const awb of uniqueAwbs) {
        await connection.execute(
          `INSERT INTO packages (transaction_id, seller_id, location_id, awb_number, scanned_at, created_at)
           VALUES (?, ?, ?, ?, NOW(), NOW())`,
          [transactionId, sellerId, locationId, awb]
        );
      }

      await connection.commit();
      res.json({ ok: true, transaction_reference: transactionReference, total_packages: uniqueAwbs.length });
    } catch (err) {
      await connection.rollback();
      const code = (err as { code?: string }).code;
      if (code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: 'Resi sudah terdaftar. Periksa kembali nomor resi.' });
      }
      res.status(500).json({ error: 'Gagal menyimpan transaksi. Coba lagi.' });
    } finally {
      connection.release();
    }
  };
}
