import type { ModuleDescriptor } from '../../common/types/index.js';

/**
 * Module Boundary: seats
 * Owner: TV2
 * Responsibility: Physical seat map and couple-seat pair integrity (D-15)
 */
export const SEATS_MODULE: ModuleDescriptor = {
  moduleName: 'seats',
  owner: 'TV2',
  service: 'core-service',
  schema: 'core',
};

export { seatsRouter } from './seats.routes.js';
export { getShowtimeSeatsHandler } from './seats.controller.js';
export { SeatsService } from './seats.service.js';
export { SeatsRepository } from './seats.repository.js';
export * from './seats.types.js';
