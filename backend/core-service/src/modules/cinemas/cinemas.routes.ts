import { Router } from 'express';
import { authorize } from '../../common/middleware/authorize.js';
import { AuditoriumsController } from '../auditoriums/auditoriums.controller.js';
import { AuditoriumsService } from '../auditoriums/auditoriums.service.js';
import { CinemasController } from './cinemas.controller.js';
import { CinemasService } from './cinemas.service.js';

export function createCinemasRouter(
  cinemasService: CinemasService = new CinemasService(),
  auditoriumsService: AuditoriumsService = new AuditoriumsService(),
): Router {
  const router = Router();
  const cinemasController = new CinemasController(cinemasService);
  const auditoriumsController = new AuditoriumsController(auditoriumsService);

  // Public read endpoints
  router.get('/', cinemasController.listCinemas);
  router.get('/:cinemaId', cinemasController.getCinema);
  router.get('/:cinemaId/auditoriums', auditoriumsController.listByCinema);

  // Protected management endpoints (Admin only)
  router.post('/', authorize('admin'), cinemasController.createCinema);
  router.patch('/:cinemaId', authorize('admin'), cinemasController.updateCinema);

  return router;
}

export const cinemasRouter = createCinemasRouter();
