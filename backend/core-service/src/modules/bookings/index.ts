import type { ModuleDescriptor } from '../../common/types/index.js';

/**
 * Module: bookings
 * Owner: TV4
 * Responsibility: Customer and guest booking lifecycle, 120-minute cancellation cutoff (D-07, D-08)
 */
export const BOOKINGS_MODULE: ModuleDescriptor = {
  moduleName: 'bookings',
  owner: 'TV4',
  service: 'core-service',
  schema: 'core',
};
