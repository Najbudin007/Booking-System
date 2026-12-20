import { pool } from '../shared/db.js';

export type TierAvailability = {
  id: number;
  name: string;
  priceCents: number;
  available: number;
  labels: string[];
};

// One statement sees one snapshot of the table, so `available` and `labels` always agree.
// No lock and no transaction: this is only a display, and the real availability check
// happens inside the booking transaction.
export async function getAvailableTickets(): Promise<TierAvailability[]> {
  // LEFT JOIN keeps a sold-out tier in the result with a count of 0. Without FILTER and
  // coalesce, that tier's labels would come back as [null] instead of [].
  const result = await pool.query<TierAvailability>(`
    SELECT tiers.id,
           tiers.name,
           tiers.price_cents AS "priceCents",
           count(tickets.id)::int AS available,
           coalesce(
             array_agg(tickets.label ORDER BY tickets.label) FILTER (WHERE tickets.id IS NOT NULL),
             '{}'
           ) AS labels
    FROM tiers
    LEFT JOIN tickets ON tickets.tier_id = tiers.id AND tickets.status = 'available'
    GROUP BY tiers.id
    ORDER BY tiers.price_cents DESC
  `);
  return result.rows;
}
