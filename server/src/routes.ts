import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import { getSellersHandler, getLocationsHandler } from './handlers/sellers';
import { checkDuplicatesHandler } from './handlers/duplicates';
import { submitTransactionHandler } from './handlers/submit';
import { adminLoginHandler, adminPackagesHandler, adminExportExcelHandler, adminSellersHandler } from './handlers/admin';
import { requireAuth } from './auth';

export function createRouter(pool: Pool) {
  const router = Router();

  router.get('/locations', getLocationsHandler(pool));
  router.get('/sellers', getSellersHandler(pool));
  router.post('/packages/check-duplicates', checkDuplicatesHandler(pool));
  router.post('/transactions', submitTransactionHandler(pool));

  router.post('/admin/login', adminLoginHandler(pool));
  router.get('/admin/packages', requireAuth, adminPackagesHandler(pool));
  router.get('/admin/export/excel', requireAuth, adminExportExcelHandler(pool));
  router.get('/admin/sellers', requireAuth, adminSellersHandler(pool));

  return router;
}
