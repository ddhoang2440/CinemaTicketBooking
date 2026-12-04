import type { ModuleDescriptor } from '../../common/types/index.js';

export const AUDITORIUMS_MODULE: ModuleDescriptor = {
  moduleName: 'auditoriums',
  owner: 'TV2',
  service: 'core-service',
  schema: 'core',
};

export * from './auditoriums.validators.js';
export * from './auditoriums.repository.js';
export * from './auditoriums.service.js';
export * from './auditoriums.controller.js';
export * from './auditoriums.routes.js';
