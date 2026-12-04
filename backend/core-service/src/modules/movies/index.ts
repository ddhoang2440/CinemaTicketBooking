import type { ModuleDescriptor } from '../../common/types/index.js';

export const MOVIES_MODULE: ModuleDescriptor = {
  moduleName: 'movies',
  owner: 'TV2',
  service: 'core-service',
  schema: 'core',
};

export * from './movies.validators.js';
export * from './movies.repository.js';
export * from './movies.service.js';
export * from './movies.controller.js';
export * from './movies.routes.js';
