import { Router } from 'express';
import { getTicketHandler } from './tickets.controller.js';

export const ticketsRouter = Router();

ticketsRouter.get('/:ticketId', getTicketHandler);
