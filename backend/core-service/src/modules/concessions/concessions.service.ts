import { listAvailableConcessions } from './concessions.repository.js';

/**
 * Concession catalog read model.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export async function listConcessions() {
  const rows = await listAvailableConcessions();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    unitPriceVnd: Number(row.unit_price_vnd),
    isAvailable: row.is_available,
  }));
}
