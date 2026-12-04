import type { ModuleDescriptor } from '../../common/types/index.js';

/**
 * Module Boundary: seat-holds
 * Owner: TV3
 * Responsibility: Authoritative seat holds (300s TTL, max 8 seats) and atomic seat allocations (D-05, D-06, D-12)
 */
export const SEAT_HOLDS_MODULE: ModuleDescriptor = {
  moduleName: 'seat-holds',
  owner: 'TV3',
  service: 'core-service',
  schema: 'core',
};

export { seatHoldsRouter } from './seat-holds.routes.js';
export {
  SeatHoldsService,
  cleanupExpiredSeatHolds,
  computeSeatHoldPayloadHash,
  confirmSeatHoldForBookingInTx,
  seatHoldsService,
} from './seat-holds.service.js';
export {
  IDEMPOTENCY_KEY_MAX_LENGTH,
  IDEMPOTENCY_KEY_MIN_LENGTH,
  confirmSeatHoldBodySchema,
  createSeatHoldBodySchema,
  extractValidatedIdempotencyKey,
  holdIdParamSchema,
  idempotencyKeySchema,
} from './seat-holds.schemas.js';
export type {
  ConfirmSeatHoldBody,
  CreateSeatHoldBody,
  HoldIdParams,
} from './seat-holds.schemas.js';
export type {
  ConfirmSeatHoldForBookingInput,
  CreateSeatHoldInput,
  CreateSeatHoldResult,
  ExpiredSeatHoldCleanupResult,
  SeatHoldConfirmationDto,
  SeatHoldDto,
  SeatHoldStatus,
} from './seat-holds.types.js';
