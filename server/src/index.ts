import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import cors from 'cors';
import { createPool } from './db';
import { createRouter } from './routes';
import { rateLimit } from './rateLimit';

const app = express();
app.use(express.json({ limit: '100kb' }));
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));

const pool = createPool();
app.use('/api', rateLimit(60_000, 120), createRouter(pool));

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'Terjadi kesalahan server.' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`BI KAY backend running on port ${PORT}`);
});
