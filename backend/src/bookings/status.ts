import { pool, withTransaction } from '../shared/db.js';
import { HttpError } from '../shared/errors.js';
import type { BookingStatus } from './create.js';

type ClaimResult =
  | { claimed: true }
  | { claimed: false; status: Exclude<BookingStatus, 'pending'> };

// Every status change below is one conditional UPDATE that only moves a booking out of the
// status the caller expects. When two actors race for the same booking (two payment clicks,
// or a payment and the expiry timer), Postgres row-locks the booking for the first UPDATE.
// The second waits, then re-checks its WHERE against the committed row, finds the status has
// moved on, and changes nothing. So exactly one of them wins, without any lock in our code.

export async function claimForPayment(userId: string, bookingId: string): Promise<ClaimResult> {
  // `expires_at > now()` makes the deadline itself decide, even if the expiry timer hasn't
  // released the hold yet. A payment can never start on a hold that has run out.
  const claimed = await pool.query(
    `UPDATE bookings SET status = 'paying'
     WHERE id = $1 AND user_id = $2 AND status = 'pending' AND expires_at > now()`,
    [bookingId, userId],
  );
  if (claimed.rowCount === 1) {
    return { claimed: true };
  }

  const current = await pool.query<{ status: BookingStatus }>(
    `SELECT status FROM bookings WHERE id = $1 AND user_id = $2`,
    [bookingId, userId],
  );
  if (current.rows.length === 0) {
    throw new HttpError(404, 'Booking not found');
  }
  const { status } = current.rows[0];
  // A booking that is still pending but couldn't be claimed has passed its deadline: the
  // timer just hasn't got to it yet. To the user that is the same as expired.
  return { claimed: false, status: status === 'pending' ? 'expired' : status };
}

export async function confirmBooking(bookingId: string): Promise<void> {
  await withTransaction(async (client) => {
    // The booking row first, then its tickets: the same lock order as createBooking, so
    // a confirm and another transaction never wait on each other in opposite orders.
    const booking = await client.query(
      `UPDATE bookings SET status = 'confirmed' WHERE id = $1 AND status = 'paying'`,
      [bookingId],
    );
    if (booking.rowCount !== 1) {
      // Only the request that claimed the booking can move it out of `paying`, and expiry
      // only touches `pending`, so this would mean a bug, not a race. Rolling back keeps
      // the tickets exactly as they were.
      throw new Error(`Booking ${bookingId} was not in paying when it was confirmed`);
    }
    await client.query(`UPDATE tickets SET status = 'sold' WHERE booking_id = $1`, [bookingId]);
  });
}

// Releasing a pending booking means its hold expired. Releasing a paying one means the
// payment was declined.
const releasedStatus = { pending: 'expired', paying: 'failed' } as const;

// Returns false when the booking had already left `from`, which means someone else won the
// race (for example the payment claimed it a moment before the timer got here).
export async function releaseBooking(bookingId: string, from: 'pending' | 'paying'): Promise<boolean> {
  return withTransaction(async (client) => {
    const booking = await client.query(`UPDATE bookings SET status = $2 WHERE id = $1 AND status = $3`, [
      bookingId,
      releasedStatus[from],
      from,
    ]);
    if (booking.rowCount === 0) {
      return false;
    }
    await client.query(`UPDATE tickets SET status = 'available', booking_id = NULL WHERE booking_id = $1`, [
      bookingId,
    ]);
    return true;
  });
}
