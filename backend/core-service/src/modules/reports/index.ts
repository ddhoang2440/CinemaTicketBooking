import type { ModuleDescriptor } from '../../common/types/index.js';

/**
 * Module Boundary Placeholder: reports
 * Owner: TV5
 * Responsibility: Revenue, ticket sales and occupancy rate reports
 * Note: Do not implement business logic during project scaffolding.
 */
export const REPORTS_MODULE: ModuleDescriptor = {
  moduleName: 'reports',
  owner: 'TV5',
  service: 'core-service',
  schema: 'core',
};

export * from './reports.types.js';
export * from './reports.schemas.js';
export * from './reports.repository.js';
export * from './reports.service.js';
export * from './reports.controller.js';
export * from './reports.routes.js';
