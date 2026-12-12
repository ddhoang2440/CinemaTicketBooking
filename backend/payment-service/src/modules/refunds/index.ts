import type { ModuleDescriptor } from '../../common/types/index.js';

/**
 * Module boundary: refunds
 * Owner: TV4
 * Responsibility: Mock refund execution and late-payment compensation workflows (D-07, D-09)
 * Implementation: refunds.service.ts (BO-03)
 */
export const REFUNDS_MODULE: ModuleDescriptor = {
  moduleName: 'refunds',
  owner: 'TV4',
  service: 'payment-service',
  schema: 'payment',
};
