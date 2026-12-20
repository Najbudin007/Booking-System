import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { pool, withTransaction } from '../src/shared/db.js';
import { resetBookings } from './helpers.js';

afterAll(async () => {
  await pool.end();
});

// The commit test leaves a real booking behind. Without this it would still be there for the
// next test file, and for anything run against tickets_test afterwards.
afterEach(resetBookings);

async function countBookingsWithKey(idempotencyKey: string): Promise<number> {
  const result = await pool.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM bookings WHERE idempotency_key = $1',
    [idempotencyKey],
  );
  return result.rows[0].count;
}

describe('seed', () => {
  it('has 10 VIP, 20 Front Row and 100 GA tickets, all available, at the right prices', async () => {
    const result = await pool.query(`
      SELECT tiers.name, tiers.price_cents, count(*)::int AS available
      FROM tickets
      JOIN tiers ON tiers.id = tickets.tier_id
      WHERE tickets.status = 'available'
      GROUP BY tiers.name, tiers.price_cents
      ORDER BY tiers.price_cents DESC
    `);

    expect(result.rows).toEqual([
      { name: 'VIP', price_cents: 10000, available: 10 },
      { name: 'Front Row', price_cents: 5000, available: 20 },
      { name: 'GA', price_cents: 1000, available: 100 },
    ]);
  });
});

describe('withTransaction', () => {
  it('rolls back every change and rethrows when the work throws', async () => {
    const work = withTransaction(async (client) => {
      await client.query(
        `INSERT INTO bookings (user_id, status, idempotency_key, expires_at)
         VALUES ('alice', 'pending', 'rollback-test', now() + interval '5 minutes')`,
      );
      throw new Error('something failed after the insert');
    });

    await expect(work).rejects.toThrow('something failed after the insert');
    expect(await countBookingsWithKey('rollback-test')).toBe(0);
  });

  it('commits the changes and returns the result when the work succeeds', async () => {
    const bookingId = await withTransaction(async (client) => {
      const result = await client.query<{ id: string }>(
        `INSERT INTO bookings (user_id, status, idempotency_key, expires_at)
         VALUES ('alice', 'pending', 'commit-test', now() + interval '5 minutes')
         RETURNING id`,
      );
      return result.rows[0].id;
    });

    expect(bookingId).toMatch(/^[0-9a-f-]{36}$/);
    expect(await countBookingsWithKey('commit-test')).toBe(1);
  });
});
