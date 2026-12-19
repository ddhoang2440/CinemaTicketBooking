import type { ModuleDescriptor } from '../../common/types/index.js';

/**
 * Module boundary: payments
 * Owner: TV4
 * Responsibility: Mock payment adapter, payment intent initiation, and status queries (D-09, D-18)
 * Implementation: payments.routes.ts, payments.service.ts, mock.service.ts, core.client.ts (BO-03)
 */
export const PAYMENTS_MODULE: ModuleDescriptor = {
  moduleName: 'payments',
  owner: 'TV4',
  service: 'payment-service',
  schema: 'payment',
};
