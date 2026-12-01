import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { errorHandler } from './common/middleware/errorHandler.js';
import { notFoundHandler } from './common/middleware/notFound.js';
import { requestIdMiddleware } from './common/middleware/requestId.js';
import { env } from './config/env.js';
import { createAuditoriumsRouter } from './modules/auditoriums/auditoriums.routes.js';
import type { AuditoriumsService } from './modules/auditoriums/auditoriums.service.js';
import { createCinemasRouter } from './modules/cinemas/cinemas.routes.js';
import type { CinemasService } from './modules/cinemas/cinemas.service.js';
import { healthRouter } from './modules/health/health.routes.js';
import { createMoviesRouter } from './modules/movies/movies.routes.js';
import type { MoviesService } from './modules/movies/movies.service.js';
import type { SeatsService } from './modules/seats/seats.service.js';

export interface CoreAppDependencies {
  moviesService?: MoviesService;
  cinemasService?: CinemasService;
  auditoriumsService?: AuditoriumsService;
  seatsService?: SeatsService;
}

/**
 * Creates the Express 5 application instance for core-service (TV1–TV5 (Modular Core Domain Service)).
 * Owned API paths: /api/v1/auth, /api/v1/users, /api/v1/movies, /api/v1/cinemas, /api/v1/auditoriums, /api/v1/showtimes, /api/v1/seat-holds, /api/v1/bookings, /api/v1/concessions, /api/v1/tickets, /api/v1/checkins, /api/v1/reports
 * Owned PostgreSQL schema: core
 */
export function createApp(deps: CoreAppDependencies = {}): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.WEB_ORIGIN,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(requestIdMiddleware);

  // Infrastructure health endpoints (/health, /health/live, /health/ready & /api/v1/health/*)
  app.use('/health', healthRouter);
  app.use('/api/v1/health', healthRouter);

  // Catalog & Seat Map endpoints (TV2: CA-02 & CA-04)
  app.use('/api/v1/movies', createMoviesRouter(deps.moviesService));
  app.use('/api/v1/cinemas', createCinemasRouter(deps.cinemasService, deps.auditoriumsService));
  app.use(
    '/api/v1/auditoriums',
    createAuditoriumsRouter(deps.auditoriumsService, deps.seatsService),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
