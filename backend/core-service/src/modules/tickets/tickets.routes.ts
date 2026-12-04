import { Router } from 'express';
import { requireAuth } from '../../common/middleware/auth.js';
import { getTicketHandler } from './tickets.controller.js';

export const ticketsRouter = Router();

ticketsRouter.get('/:ticketId', requireAuth, getTicketHandler);
