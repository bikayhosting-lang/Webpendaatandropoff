import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import type { Pool, RowDataPacket } from 'mysql2/promise';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

export function generateToken(adminId: number, username: string): string {
  return jwt.sign({ admin_id: adminId, username }, JWT_SECRET, { expiresIn: '12h' });
}

declare module 'express-serve-static-core' {
  interface Request {
    admin?: { admin_id: number; username: string };
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Tidak terautentikasi.' });
  }
  try {
    const payload = jwt.verify(header.slice(7), JWT_SECRET) as { admin_id: number; username: string };
    req.admin = { admin_id: payload.admin_id, username: payload.username };
    next();
  } catch {
    return res.status(401).json({ error: 'Sesi berakhir. Silakan login kembali.' });
  }
}

export async function verifyAdminCredentials(pool: Pool, username: string, password: string) {
  const [rows] = await pool.execute<RowDataPacket[]>(
    'SELECT admin_id, username, password_hash FROM admins WHERE username = ? LIMIT 1',
    [username]
  );
  const admin = rows[0] as { admin_id: number; username: string; password_hash: string } | undefined;
  if (!admin) return null;
  const match = await bcrypt.compare(password, admin.password_hash);
  if (!match) return null;
  return { admin_id: admin.admin_id, username: admin.username };
}
