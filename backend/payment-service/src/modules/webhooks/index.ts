import type { ModuleDescriptor } from '../../common/types/index.js';

/**
 * Module boundary: webhooks
 * Owner: TV4
 * Responsibility: HMAC-SHA256 webhook signature verification, replay protection, and event idempotency (D-09)
 * Implementation: webhook.signature.ts, webhook.service.ts (BO-03)
 */
export const WEBHOOKS_MODULE: ModuleDescriptor = {
  moduleName: 'webhooks',
  owner: 'TV4',
  service: 'payment-service',
  schema: 'payment',
};
