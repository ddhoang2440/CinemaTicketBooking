import type { Request, Response } from 'express';
import type { ApiSuccessResponse } from '@cinema/shared-types';
import { PricingService } from './pricing.service.js';
import type {
  SeatQuoteDto,
  TicketPriceDto,
  UpsertTicketPricesInput,
} from './pricing.types.js';

const pricingService = new PricingService();

export async function getShowtimePricesHandler(
  req: Request,
  res: Response<ApiSuccessResponse<TicketPriceDto[]>>,
): Promise<void> {
  const showtimeId = String(req.params['showtimeId']);
  const prices = await pricingService.getShowtimePrices(showtimeId);
  res.status(200).json({
    data: prices,
    meta: {
      requestId: req.requestId,
    },
  });
}

export async function upsertShowtimePricesHandler(
  req: Request,
  res: Response<ApiSuccessResponse<TicketPriceDto[]>>,
): Promise<void> {
  const showtimeId = String(req.params['showtimeId']);
  const body = req.body as UpsertTicketPricesInput;
  const prices = await pricingService.upsertShowtimePrices(showtimeId, body.prices, req.auth);
  res.status(200).json({
    data: prices,
    meta: {
      requestId: req.requestId,
    },
  });
}

export async function calculateSeatQuoteHandler(
  req: Request,
  res: Response<ApiSuccessResponse<SeatQuoteDto>>,
): Promise<void> {
  const showtimeId = String(req.params['showtimeId']);
  const body = req.body as { seatIds: string[] };
  const quote = await pricingService.calculateSeatQuote(showtimeId, body.seatIds);
  res.status(200).json({
    data: quote,
    meta: {
      requestId: req.requestId,
    },
  });
}
