import { Router } from 'express';
import { requireAuth, requireRolePermissions, requireRoles } from '../../common/middleware/auth.js';
import {
  uuidParam,
  validateBody,
  validateParams,
  validateQuery,
} from '../../common/validators/index.js';
import {
  cancelShowtimeHandler,
  createShowtimeHandler,
  getShowtimeByIdHandler,
  listShowtimesHandler,
  updateShowtimeHandler,
  updateShowtimeStateHandler,
} from './showtimes.controller.js';
import {
  cancelShowtimeBodySchema,
  createShowtimeBodySchema,
  listShowtimesQuerySchema,
  updateShowtimeBodySchema,
  updateShowtimeStateBodySchema,
} from './showtimes.validators.js';

export const showtimesRouter = Router();

showtimesRouter.get('/', validateQuery(listShowtimesQuerySchema), listShowtimesHandler);

showtimesRouter.post(
  '/',
  requireAuth,
  requireRolePermissions('staff', 'manager', 'admin'),
  validateBody(createShowtimeBodySchema),
  requireRoles('staff', 'manager', 'admin'),
  createShowtimeHandler,
);

showtimesRouter.get(
  '/:showtimeId',
  validateParams(uuidParam('showtimeId')),
  getShowtimeByIdHandler,
);

showtimesRouter.patch(
  '/:showtimeId',
  requireAuth,
  requireRoles('staff', 'manager', 'admin'),
  validateParams(uuidParam('showtimeId')),
  validateBody(updateShowtimeBodySchema),
  updateShowtimeHandler,
);

showtimesRouter.patch(
  '/:showtimeId/state',
  requireAuth,
  requireRoles('staff', 'manager', 'admin'),
  validateParams(uuidParam('showtimeId')),
  validateBody(updateShowtimeStateBodySchema),
  updateShowtimeStateHandler,
);

showtimesRouter.post(
  '/:showtimeId/cancel',
  requireAuth,
  requireRoles('staff', 'manager', 'admin'),
  validateParams(uuidParam('showtimeId')),
  validateBody(cancelShowtimeBodySchema),
  cancelShowtimeHandler,
);
