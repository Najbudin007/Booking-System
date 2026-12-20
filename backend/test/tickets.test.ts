import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/shared/db.js';
import type { TierAvailability } from '../src/tickets/availability.js';
import { resetBookings, startTestServer, type TestServer } from './helpers.js';

let testServer: TestServer;

beforeAll(async () => {
  testServer = await startTestServer();
});

afterAll(async () => {
  await testServer.close();
  await pool.end();
});

afterEach(resetBookings);

// Written straight to the database, not through POST /api/bookings: this file is about
// what the tickets endpoint shows, not how tickets get held.
async function markTicketsHeld(labels: string[]): Promise<void> {
  const booking = await pool.query<{ id: string }>(
    `INSERT INTO bookings (user_id, status, idempotency_key, expires_at)
     VALUES ('tickets-test', 'pending', $1, now() + interval '5 minutes')
     RETURNING id`,
    [randomUUID()],
  );
  await pool.query(`UPDATE tickets SET status = 'held', booking_id = $1 WHERE label = ANY($2)`, [
    booking.rows[0].id,
    labels,
  ]);
}

async function fetchTickets(): Promise<TierAvailability[]> {
  const response = await fetch(`${testServer.baseUrl}/api/tickets`);
  expect(response.status).toBe(200);
  return (await response.json()) as TierAvailability[];
}

function numberedLabels(prefix: string, count: number, digits: number): string[] {
  return Array.from({ length: count }, (_, i) => `${prefix}-${String(i + 1).padStart(digits, '0')}`);
}

describe('GET /api/tickets', () => {
  it('returns every tier with its price, count and labels, most expensive first', async () => {
    const tiers = await fetchTickets();

    expect(tiers).toEqual([
      { id: expect.any(Number), name: 'VIP', priceCents: 10000, available: 10, labels: numberedLabels('VIP', 10, 2) },
      { id: expect.any(Number), name: 'Front Row', priceCents: 5000, available: 20, labels: numberedLabels('FR', 20, 2) },
      { id: expect.any(Number), name: 'GA', priceCents: 1000, available: 100, labels: numberedLabels('GA', 100, 3) },
    ]);
  });

  it('leaves out a held ticket', async () => {
    await markTicketsHeld(['VIP-01']);

    const vip = (await fetchTickets()).find((tier) => tier.name === 'VIP');

    expect(vip?.available).toBe(9);
    expect(vip?.labels).not.toContain('VIP-01');
    expect(vip?.labels).toHaveLength(9);
  });

  it('still lists a sold-out tier, with a count of 0 and no labels', async () => {
    await markTicketsHeld(numberedLabels('VIP', 10, 2));

    const vip = (await fetchTickets()).find((tier) => tier.name === 'VIP');

    expect(vip).toEqual({ id: expect.any(Number), name: 'VIP', priceCents: 10000, available: 0, labels: [] });
  });
});
