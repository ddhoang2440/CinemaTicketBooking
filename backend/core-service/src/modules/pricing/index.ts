import type { ModuleDescriptor } from '../../common/types/index.js';

/**
 * Module Boundary: pricing
 * Owner: TV3
 * Responsibility: Server-authoritative ticket pricing by showtime and seat type (D-18)
 */
export const PRICING_MODULE: ModuleDescriptor = {
  moduleName: 'pricing',
  owner: 'TV3',
  service: 'core-service',
  schema: 'core',
};

export { pricingRouter } from './pricing.routes.js';
export {
  PricingService,
  getShowtimePrices,
  upsertShowtimePrices,
  calculateSeatQuote,
} from './pricing.service.js';
export { PricingRepository, toSafeVndInt } from './pricing.repository.js';
export * from './pricing.types.js';
