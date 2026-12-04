import type { ModuleDescriptor } from '../../common/types/index.js';

/**
 * Module Boundary: showtimes
 * Owner: TV3
 * Responsibility: Showtime scheduling and 15-minute auditorium turnover buffer (D-11)
 */
export const SHOWTIMES_MODULE: ModuleDescriptor = {
  moduleName: 'showtimes',
  owner: 'TV3',
  service: 'core-service',
  schema: 'core',
};

export { showtimesRouter } from './showtimes.routes.js';
export { ShowtimesService } from './showtimes.service.js';
export { ShowtimesRepository } from './showtimes.repository.js';
export * from './showtimes.types.js';
