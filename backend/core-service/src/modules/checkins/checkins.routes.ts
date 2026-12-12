import { Router } from 'express';
import { authorize } from '../../common/middleware/authorize.js';
import { type CheckinsController, checkinsController } from './checkins.controller.js';

export function createCheckinsRouter(controller: CheckinsController = checkinsController): Router {
  const router = Router();

  router.post('/verify', authorize('staff', 'manager', 'admin'), controller.verify);
  router.post('/', authorize('staff', 'manager', 'admin'), controller.checkin);
  router.get(
    '/showtimes/:showtimeId/attendees',
    authorize('staff', 'manager', 'admin'),
    controller.listAttendees,
  );

  return router;
}

export const checkinsRouter = createCheckinsRouter();
