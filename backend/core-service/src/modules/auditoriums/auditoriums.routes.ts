import { Router } from 'express';
import { authorize, scopeToCinema } from '../../common/middleware/authorize.js';
import { SeatsController } from '../seats/seats.controller.js';
import { SeatsService } from '../seats/seats.service.js';
import { AuditoriumsController } from './auditoriums.controller.js';
import { AuditoriumsService } from './auditoriums.service.js';

export function createAuditoriumsRouter(
  auditoriumsService: AuditoriumsService = new AuditoriumsService(),
  seatsService: SeatsService = new SeatsService(),
): Router {
  const router = Router();
  const auditoriumsController = new AuditoriumsController(auditoriumsService);
  const seatsController = new SeatsController(seatsService);

  // Public read endpoints
  router.get('/:auditoriumId', auditoriumsController.getAuditorium);
  router.get('/:auditoriumId/seats', seatsController.getSeatMap);

  // Protected management endpoints (Manager scoped to own cinema / Admin)
  router.post(
    '/',
    authorize('manager', 'admin'),
    scopeToCinema((req) => {
      const body = req.body as Record<string, unknown> | undefined;
      return typeof body?.cinemaId === 'string' ? body.cinemaId : undefined;
    }),
    auditoriumsController.createAuditorium,
  );
  router.patch('/:auditoriumId', authorize('manager', 'admin'), auditoriumsController.updateAuditorium);

  return router;
}

export const auditoriumsRouter = createAuditoriumsRouter();
