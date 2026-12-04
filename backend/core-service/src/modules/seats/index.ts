import type { ModuleDescriptor } from '../../common/types/index.js';

/**
 * Module Boundary: seats
 * Owner: TV2
 * Responsibility: Physical seat map, couple-seat pair integrity (D-15), and showtime seat availability
 */
export const SEATS_MODULE: ModuleDescriptor = {
  moduleName: 'seats',
  owner: 'TV2',
  service: 'core-service',
  schema: 'core',
};

export * from './seats.validators.js';
export * from './seats.repository.js';
export * from './seats.service.js';
export * from './seats.controller.js';
export { seatsRouter } from './seats.routes.js';
export * from './seats.types.js';
