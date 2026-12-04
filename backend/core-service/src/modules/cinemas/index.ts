import type { ModuleDescriptor } from '../../common/types/index.js';

export const CINEMAS_MODULE: ModuleDescriptor = {
  moduleName: 'cinemas',
  owner: 'TV2',
  service: 'core-service',
  schema: 'core',
};

export * from './cinemas.validators.js';
export * from './cinemas.repository.js';
export * from './cinemas.service.js';
export * from './cinemas.controller.js';
export * from './cinemas.routes.js';
