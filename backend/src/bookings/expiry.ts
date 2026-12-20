import { pool } from '../shared/db.js';
import { releaseBooking } from './status.js';

// Safe to run on several servers at once, and safe to overlap with payments: the SELECT
// only finds candidates, and releaseBooking re-checks `status = 'pending'` in its own
// UPDATE. If a payment claimed the booking, or another server released it first, between
// our SELECT and that UPDATE, releaseBooking changes nothing and returns false.
export async function releaseExpiredHolds(): Promise<number> {
  const expired = await pool.query<{ id: string }>(
    `SELECT id FROM bookings WHERE status = 'pending' AND expires_at <= now()`,
  );
  let released = 0;
  for (const row of expired.rows) {
    if (await releaseBooking(row.id, 'pending')) {
      released += 1;
    }
  }
  return released;
}
