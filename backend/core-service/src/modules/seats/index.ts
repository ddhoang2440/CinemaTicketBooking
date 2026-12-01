import type { ModuleDescriptor } from '../../common/types/index.js';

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
