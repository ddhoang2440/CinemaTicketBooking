import type { ModuleDescriptor } from '../../common/types/index.js';

/**
 * Module: tickets
 * Owner: TV4
 * Responsibility: E-ticket issuance and opaque QR token hashes after seat allocation confirmation
 */
export const TICKETS_MODULE: ModuleDescriptor = {
  moduleName: 'tickets',
  owner: 'TV4',
  service: 'core-service',
  schema: 'core',
};
