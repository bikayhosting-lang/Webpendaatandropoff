import mysql from 'mysql2/promise';

export function createPool() {
  return mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'bikay',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'bikay_dropoff',
    waitForConnections: true,
    connectionLimit: 10,
    timezone: '+07:00',
  });
}

export type Pool = ReturnType<typeof createPool>;
