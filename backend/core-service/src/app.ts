import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { errorHandler } from './common/middleware/errorHandler.js';
import { notFoundHandler } from './common/middleware/notFound.js';
import { requestIdMiddleware } from './common/middleware/requestId.js';
import { env } from './config/env.js';
import { bookingsRouter, internalBookingsRouter } from './modules/bookings/bookings.routes.js';
import { concessionsRouter } from './modules/concessions/concessions.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { ticketsRouter } from './modules/tickets/tickets.routes.js';
import authRouter from './modules/auth/auth.route.js';
import userRouter from './modules/users/user.route.js';
import { createAuditoriumsRouter } from './modules/auditoriums/auditoriums.routes.js';
import type { AuditoriumsService } from './modules/auditoriums/auditoriums.service.js';
import { createCinemasRouter } from './modules/cinemas/cinemas.routes.js';
import type { CinemasService } from './modules/cinemas/cinemas.service.js';
import { createMoviesRouter } from './modules/movies/movies.routes.js';
import type { MoviesService } from './modules/movies/movies.service.js';
import type { SeatsService } from './modules/seats/seats.service.js';
import { pricingRouter } from './modules/pricing/index.js';
import { seatHoldsRouter } from './modules/seat-holds/index.js';
import { seatsRouter } from './modules/seats/index.js';
import { showtimesRouter } from './modules/showtimes/index.js';
import { checkinsRouter } from './modules/checkins/index.js';
import { reportsRouter } from './modules/reports/index.js';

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
  app.use(requestIdMiddleware);
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // Infrastructure health endpoints (/health, /health/live, /health/ready & /api/v1/health/*)
  app.use('/health', healthRouter);
  app.use('/api/v1/health', healthRouter);

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/users', userRouter);
  // Catalog & Seat Map endpoints (TV2: CA-02 & CA-04)
  app.use('/api/v1/movies', createMoviesRouter(deps.moviesService));
  app.use('/api/v1/cinemas', createCinemasRouter(deps.cinemasService, deps.auditoriumsService));
  app.use(
    '/api/v1/auditoriums',
    createAuditoriumsRouter(deps.auditoriumsService, deps.seatsService),
  );
  // TV3 — SH-02 Showtimes, Pricing & Seat availability; SH-03 Atomic seat holds
  app.use('/api/v1/showtimes', showtimesRouter, pricingRouter, seatsRouter);
  app.use('/api/v1/seat-holds', seatHoldsRouter);
  // TV4 — BO-02 Bookings, Tickets & Concessions
  app.use('/api/v1/bookings', bookingsRouter);
  app.use('/api/v1/tickets', ticketsRouter);
  app.use('/api/v1/concessions', concessionsRouter);
  app.use('/internal/bookings', internalBookingsRouter);

  // TV5 — OP-01 QR Check-in & Reports
  app.use('/api/v1/checkins', checkinsRouter);
  app.use('/api/v1/reports', reportsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
