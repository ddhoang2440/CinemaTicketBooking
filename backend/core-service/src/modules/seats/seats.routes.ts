import { Router } from 'express';
import { uuidParam, validateParams } from '../../common/validators/index.js';
import { getShowtimeSeatsHandler } from './seats.controller.js';

export const seatsRouter = Router();

seatsRouter.get(
  '/:showtimeId/seats',
  validateParams(uuidParam('showtimeId')),
  getShowtimeSeatsHandler,
);
