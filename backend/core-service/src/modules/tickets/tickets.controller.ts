import type { Request, Response } from 'express';
import { bookingAccess } from '../bookings/bookings.identity.js';
import { parseInput, uuidSchema } from '../bookings/bookings.schemas.js';
import { getTicket } from './tickets.service.js';

/**
 * HTTP handler for GET /api/v1/tickets/:ticketId.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export async function getTicketHandler(req: Request, res: Response): Promise<void> {
  const ticketId = parseInput(uuidSchema, req.params.ticketId);
  const ticket = await getTicket(ticketId, bookingAccess(req));
  res.status(200).json({ data: ticket, meta: { requestId: req.requestId } });
}
