import type { Request, Response } from 'express';
import { listConcessions } from './concessions.service.js';

/**
 * HTTP handler for GET /api/v1/concessions.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export async function listConcessionsHandler(req: Request, res: Response): Promise<void> {
  res.status(200).json({ data: await listConcessions(), meta: { requestId: req.requestId } });
}
