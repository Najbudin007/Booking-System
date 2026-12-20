import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/shared/db.js';
import { resetBookings, startTestServer, type TestServer } from './helpers.js';

type BookingResult = {
  status: number;
  body: { id?: string; tickets?: string[]; items?: { tierId: number; quantity: number }[]; error?: string };
};

let testServer: TestServer;
const tierIds = { vip: 0, ga: 0 };

beforeAll(async () => {
  testServer = await startTestServer();
  const tiers = await pool.query<{ id: number; name: string }>('SELECT id, name FROM tiers');
  tierIds.vip = tiers.rows.find((tier) => tier.name === 'VIP')?.id ?? 0;
  tierIds.ga = tiers.rows.find((tier) => tier.name === 'GA')?.id ?? 0;
});

afterAll(async () => {
  await testServer.close();
  await pool.end();
});

afterEach(resetBookings);

async function book(
  userId: string,
  idempotencyKey: string,
  items: { tierId: number; quantity: number }[],
): Promise<BookingResult> {
  const response = await fetch(`${testServer.baseUrl}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-User-Id': userId, 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({ items }),
  });
  return { status: response.status, body: (await response.json()) as BookingResult['body'] };
}

// Starts every request before awaiting any of them, so they really overlap on the server.
function inParallel<T>(count: number, request: (index: number) => Promise<T>): Promise<T[]> {
  return Promise.all(Array.from({ length: count }, (_, index) => request(index)));
}

function countStatus(results: BookingResult[], status: number): number {
  return results.filter((result) => result.status === status).length;
}

async function heldCount(tierId: number): Promise<number> {
  const result = await pool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM tickets WHERE tier_id = $1 AND status = 'held'`,
    [tierId],
  );
  return result.rows[0].count;
}

describe('under concurrent load', () => {
  it('200 parallel requests for the last 50 GA tickets: exactly 50 succeed, all with different tickets', async () => {
    // Hold GA-051 to GA-100 first, so exactly 50 GA tickets are left to fight over.
    const setup = await pool.query<{ id: string }>(
      `INSERT INTO bookings (user_id, status, idempotency_key, expires_at)
       VALUES ('setup', 'pending', 'setup', now() + interval '5 minutes') RETURNING id`,
    );
    await pool.query(
      `UPDATE tickets SET status = 'held', booking_id = $1
       WHERE tier_id = $2 AND label >= 'GA-051'`,
      [setup.rows[0].id, tierIds.ga],
    );

    const results = await inParallel(200, (index) =>
      book(`user-${index}`, randomUUID(), [{ tierId: tierIds.ga, quantity: 1 }]),
    );

    expect(countStatus(results, 201)).toBe(50);
    expect(countStatus(results, 409)).toBe(150);
    const labels = results.flatMap((result) => result.body.tickets ?? []);
    expect(labels).toHaveLength(50);
    expect(new Set(labels).size).toBe(50);
    expect(await heldCount(tierIds.ga)).toBe(100);
  });

  it('the same idempotency key sent 10 times in parallel makes one booking', async () => {
    const results = await inParallel(10, () =>
      book('alice', 'same-key', [
        { tierId: tierIds.vip, quantity: 1 },
        { tierId: tierIds.ga, quantity: 2 },
      ]),
    );

    expect(countStatus(results, 201)).toBe(10);
    expect(new Set(results.map((result) => result.body.id)).size).toBe(1);
    const bookings = await pool.query(`SELECT id FROM bookings WHERE user_id = 'alice'`);
    expect(bookings.rows).toHaveLength(1);
    expect(await heldCount(tierIds.vip)).toBe(1);
    expect(await heldCount(tierIds.ga)).toBe(2);
  });

  it('the same key with two different item lists in parallel: one booking, the other list gets 422', async () => {
    const results = await inParallel(10, (index) =>
      book('alice', 'same-key', [{ tierId: tierIds.vip, quantity: index % 2 === 0 ? 1 : 2 }]),
    );

    expect(countStatus(results, 201)).toBe(5);
    expect(countStatus(results, 422)).toBe(5);
    const bookings = await pool.query(`SELECT id FROM bookings WHERE user_id = 'alice'`);
    expect(bookings.rows).toHaveLength(1);
    const winnerQuantity = results.find((result) => result.status === 201)?.body.items?.[0].quantity;
    expect(await heldCount(tierIds.vip)).toBe(winnerQuantity);
  });

  it('mixed tiers where VIP runs short under load: every booking holds all of its tickets or none', async () => {
    // 15 requests want 2 VIP each, but there are only 10 VIP. Each also wants 3 GA, of which
    // there are plenty, so any GA held by a failed request would show up as extra GA below.
    const results = await inParallel(15, (index) =>
      book(`user-${index}`, randomUUID(), [
        { tierId: tierIds.ga, quantity: 3 },
        { tierId: tierIds.vip, quantity: 2 },
      ]),
    );

    const succeeded = countStatus(results, 201);
    expect(succeeded).toBeGreaterThan(0);
    expect(succeeded).toBeLessThanOrEqual(5);
    expect(countStatus(results, 409)).toBe(15 - succeeded);

    expect(await heldCount(tierIds.vip)).toBe(2 * succeeded);
    expect(await heldCount(tierIds.ga)).toBe(3 * succeeded);
    const bookings = await pool.query<{ count: number }>('SELECT count(*)::int AS count FROM bookings');
    expect(bookings.rows[0].count).toBe(succeeded);

    // Each surviving booking holds exactly what its items say, tier by tier.
    const mismatches = await pool.query(`
      SELECT booking_items.booking_id
      FROM booking_items
      LEFT JOIN tickets
        ON tickets.booking_id = booking_items.booking_id AND tickets.tier_id = booking_items.tier_id
      GROUP BY booking_items.booking_id, booking_items.tier_id, booking_items.quantity
      HAVING count(tickets.id) <> booking_items.quantity
    `);
    expect(mismatches.rows).toHaveLength(0);
  });
});
