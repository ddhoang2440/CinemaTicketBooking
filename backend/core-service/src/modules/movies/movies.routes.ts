import { Router } from 'express';
import { authorize } from '../../common/middleware/authorize.js';
import { MoviesController } from './movies.controller.js';
import { MoviesService } from './movies.service.js';

export function createMoviesRouter(service: MoviesService = new MoviesService()): Router {
  const router = Router();
  const controller = new MoviesController(service);

  // Public read & search endpoints
  router.get('/', controller.listMovies);
  router.get('/autocomplete', controller.autocompleteMovies);
  router.get('/:movieId', controller.getMovie);

  // Protected catalog management endpoints (Manager/Admin)
  router.post('/', authorize('manager', 'admin'), controller.createMovie);
  router.patch('/:movieId', authorize('manager', 'admin'), controller.updateMovie);
  router.delete('/:movieId', authorize('manager', 'admin'), controller.archiveMovie);

  return router;
}

export const moviesRouter = createMoviesRouter();
