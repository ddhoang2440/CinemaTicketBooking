import { getDb } from '../../config/database.js';

/**
 * SQL access for concessions.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export function listAvailableConcessions(): Promise<
  { id: string; name: string; unit_price_vnd: string; is_available: boolean }[]
> {
  return getDb()('core.concessions')
    .where({ is_available: true })
    .select('id', 'name', 'unit_price_vnd', 'is_available')
    .orderBy('name');
}
