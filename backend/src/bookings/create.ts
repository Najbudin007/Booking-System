import type { PoolClient } from 'pg';
import { pool, withTransaction } from '../shared/db.js';
import { HttpError } from '../shared/errors.js';
import type { BookingItemRequest } from './schemas.js';

type Tier = {
  id: number;
  name: string;
  priceCents: number;
};

export type BookingStatus = 'pending' | 'paying' | 'confirmed' | 'failed' | 'expired';

type BookingItem = {
  tierId: number;
  quantity: number;
  unitPriceCents: number;
};

export type Booking = {
  id: string;
  status: BookingStatus;
  expiresAt: Date;
  secondsLeft: number;
  items: BookingItem[];
  tickets: string[];
};

export async function createBooking(
  userId: string,
  idempotencyKey: string,
  items: BookingItemRequest[],
): Promise<Booking> {
  // One short transaction at READ COMMITTED, the default. Everything below either
  // commits together or rolls back together, so a failure never leaves a booking
  // holding only some of its tickets.
  const bookingId = await withTransaction(async (client) => {
    const tiers = await findTiers(
      client,
      items.map((item) => item.tierId),
    );

    // The booking row is written before any ticket row is locked. Keeping that order
    // everywhere means two transactions never wait on each other in opposite orders.
    //
    // The unique (user_id, idempotency_key) constraint settles two requests with the same
    // key. If another transaction has inserted this key and not committed yet, this INSERT
    // waits for it. After its COMMIT we get no row back and reuse its booking. After its
    // ROLLBACK our row goes in as normal. Either way only one booking exists per key.
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO bookings (user_id, status, idempotency_key, expires_at)
       VALUES ($1, 'pending', $2, now() + interval '5 minutes')
       ON CONFLICT (user_id, idempotency_key) DO NOTHING
       RETURNING id`,
      [userId, idempotencyKey],
    );
    if (inserted.rows.length === 0) {
      return reuseExistingBooking(client, userId, idempotencyKey, items);
    }

    const newBookingId = inserted.rows[0].id;
    for (const [index, item] of items.entries()) {
      const tier = tiers[index];
      await holdTickets(client, newBookingId, tier, item.quantity);
      // The price is copied from the tier now, so the booking keeps it even if the tier's
      // price changes later.
      await client.query(
        `INSERT INTO booking_items (booking_id, tier_id, quantity, unit_price_cents)
         VALUES ($1, $2, $3, $4)`,
        [newBookingId, tier.id, item.quantity, tier.priceCents],
      );
    }
    return newBookingId;
  });

  return getBooking(userId, bookingId);
}

// Returns the tiers in the same order as tierIds, so tiers[i] belongs to items[i].
async function findTiers(client: PoolClient, tierIds: number[]): Promise<Tier[]> {
  const result = await client.query<Tier>(
    `SELECT id, name, price_cents AS "priceCents" FROM tiers WHERE id = ANY($1)`,
    [tierIds],
  );
  return tierIds.map((tierId) => {
    const tier = result.rows.find((row) => row.id === tierId);
    if (!tier) {
      throw new HttpError(400, `Unknown tier: ${tierId}`);
    }
    return tier;
  });
}

// A retry with the same key and the same items gets the original booking back. The same
// key with different items is almost certainly a client bug, so it is refused.
async function reuseExistingBooking(
  client: PoolClient,
  userId: string,
  idempotencyKey: string,
  items: BookingItemRequest[],
): Promise<string> {
  const existing = await client.query<{ id: string }>(
    `SELECT id FROM bookings WHERE user_id = $1 AND idempotency_key = $2`,
    [userId, idempotencyKey],
  );
  const bookingId = existing.rows[0].id;

  const saved = await client.query<{ tierId: number; quantity: number }>(
    `SELECT tier_id AS "tierId", quantity FROM booking_items WHERE booking_id = $1`,
    [bookingId],
  );
  if (describeItems(saved.rows) !== describeItems(items)) {
    throw new HttpError(422, 'This Idempotency-Key was already used with different items');
  }
  return bookingId;
}

// Sorted, so the same items in a different order still count as the same request.
function describeItems(items: { tierId: number; quantity: number }[]): string {
  return items
    .map((item) => `${item.tierId}x${item.quantity}`)
    .sort()
    .join(',');
}

async function holdTickets(
  client: PoolClient,
  bookingId: string,
  tier: Tier,
  quantity: number,
): Promise<void> {
  // FOR UPDATE locks the rows we pick until our transaction ends, so no other booking
  // can pick the same tickets: this is what stops two users getting the same ticket.
  // SKIP LOCKED makes another booking pass over our locked rows instead of waiting for
  // us, so parallel bookings take different tickets at the same time. The cost: rows
  // locked by a transaction that later rolls back are missed for that moment, so we can
  // briefly undersell, but never oversell.
  const free = await client.query<{ id: number }>(
    `SELECT id FROM tickets
     WHERE tier_id = $1 AND status = 'available'
     ORDER BY id
     LIMIT $2
     FOR UPDATE SKIP LOCKED`,
    [tier.id, quantity],
  );
  if (free.rows.length < quantity) {
    // Throwing rolls back the whole transaction: tickets already held for earlier tiers
    // and the booking row itself, which also frees the idempotency key for a retry.
    throw new HttpError(409, `Not enough ${tier.name} tickets`);
  }

  // Second safety net, kept as a separate statement from the SELECT. If the lock above
  // were ever removed, two bookings could pick the same rows. The first UPDATE would then
  // lock them, the second would wait, and once the first commits Postgres re-checks
  // `status = 'available'` for the second, finds it false and skips those rows. The
  // row count turns that into a 409 instead of a booking with missing tickets.
  const held = await client.query(
    `UPDATE tickets SET status = 'held', booking_id = $1
     WHERE id = ANY($2) AND status = 'available'`,
    [bookingId, free.rows.map((row) => row.id)],
  );
  if (held.rowCount !== quantity) {
    throw new HttpError(409, `Not enough ${tier.name} tickets`);
  }
}

export async function getBooking(userId: string, bookingId: string): Promise<Booking> {
  // secondsLeft is worked out on the database clock, so the browser can count down from it
  // without trusting the device's clock, which may be set to the wrong time or time zone.
  const booking = await pool.query<{ id: string; status: BookingStatus; expiresAt: Date; secondsLeft: number }>(
    `SELECT id, status, expires_at AS "expiresAt",
            greatest(0, ceil(extract(epoch FROM expires_at - now())))::int AS "secondsLeft"
     FROM bookings
     WHERE id = $1 AND user_id = $2`,
    [bookingId, userId],
  );
  if (booking.rows.length === 0) {
    // The same answer whether the booking doesn't exist or belongs to someone else, so a
    // user can't find out which booking ids exist.
    throw new HttpError(404, 'Booking not found');
  }

  const items = await pool.query<BookingItem>(
    `SELECT tier_id AS "tierId", quantity, unit_price_cents AS "unitPriceCents"
     FROM booking_items
     WHERE booking_id = $1
     ORDER BY tier_id`,
    [bookingId],
  );
  const tickets = await pool.query<{ label: string }>(
    `SELECT label FROM tickets WHERE booking_id = $1 ORDER BY label`,
    [bookingId],
  );

  return {
    ...booking.rows[0],
    items: items.rows,
    tickets: tickets.rows.map((row) => row.label),
  };
}

// The user's bookings that still matter to them: paid ones, ones being paid, and holds that
// haven't run out. A pending hold past its deadline is left out even before the expiry timer
// has released it, because it can no longer be paid for. Newest first.
export async function listBookings(userId: string): Promise<Booking[]> {
  const ids = await pool.query<{ id: string }>(
    `SELECT id FROM bookings
     WHERE user_id = $1
       AND (status IN ('paying', 'confirmed') OR (status = 'pending' AND expires_at > now()))
     ORDER BY created_at DESC, id`,
    [userId],
  );
  // getBooking per booking is three small queries each. A user has a handful of bookings, so
  // reusing it keeps one definition of what a booking looks like.
  return Promise.all(ids.rows.map((row) => getBooking(userId, row.id)));
}
