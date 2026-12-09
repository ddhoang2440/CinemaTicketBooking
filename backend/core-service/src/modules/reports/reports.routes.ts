import { Router } from 'express';
import { authorize } from '../../common/middleware/authorize.js';
import { type ReportsController, reportsController } from './reports.controller.js';

export function createReportsRouter(controller: ReportsController = reportsController): Router {
  const router = Router();

  router.get('/revenue', authorize('manager', 'admin'), controller.revenue);
  router.get('/tickets', authorize('manager', 'admin'), controller.tickets);
  router.get('/occupancy', authorize('manager', 'admin'), controller.occupancy);

  return router;
}

export const reportsRouter = createReportsRouter();
