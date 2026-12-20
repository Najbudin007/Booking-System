import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/shared/db.js';
import type { TierAvailability } from '../src/tickets/availability.js';
import { resetBookings, startTestServer, type TestServer } from './helpers.js';

// What the API sends: the same as the Booking type, except that JSON turns the Date into a string.
type BookingResponse = {
  id: string;
  status: string;
  expiresAt: string;
  secondsLeft: number;
  items: { tierId: number; quantity: number; unitPriceCents: number }[];
  tickets: string[];
};

let testServer: TestServer;
const tierIds = { vip: 0, frontRow: 0, ga: 0 };

beforeAll(async () => {
  testServer = await startTestServer();
  const tiers = await pool.query<{ id: number; name: string }>('SELECT id, name FROM tiers');
  const idOf = (name: string) => tiers.rows.find((tier) => tier.name === name)?.id ?? 0;
  tierIds.vip = idOf('VIP');
  tierIds.frontRow = idOf('Front Row');
  tierIds.ga = idOf('GA');
});

afterAll(async () => {
  await testServer.close();
  await pool.end();
});

afterEach(resetBookings);

function postBooking(
  body: unknown,
  headers: Record<string, string> = { 'X-User-Id': 'alice', 'Idempotency-Key': randomUUID() },
): Promise<Response> {
  return fetch(`${testServer.baseUrl}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    // A string is sent as it is, so a test can send a body that isn't valid JSON.
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function getBookingAs(userId: string, bookingId: string): Promise<Response> {
  return fetch(`${testServer.baseUrl}/api/bookings/${bookingId}`, { headers: { 'X-User-Id': userId } });
}

async function availableCount(tierName: string): Promise<number | undefined> {
  const response = await fetch(`${testServer.baseUrl}/api/tickets`);
  const tiers = (await response.json()) as TierAvailability[];
  return tiers.find((tier) => tier.name === tierName)?.available;
}

function withoutSecondsLeft(booking: unknown): unknown {
  const { secondsLeft, ...rest } = booking as BookingResponse;
  expect(secondsLeft).toEqual(expect.any(Number));
  return rest;
}

async function countBookings(): Promise<number> {
  const result = await pool.query<{ count: number }>('SELECT count(*)::int AS count FROM bookings');
  return result.rows[0].count;
}

describe('POST /api/bookings', () => {
  it('holds the requested tickets for 5 minutes and saves the items at the current price', async () => {
    const response = await postBooking({
      items: [
        { tierId: tierIds.vip, quantity: 2 },
        { tierId: tierIds.ga, quantity: 3 },
      ],
    });

    expect(response.status).toBe(201);
    const booking = (await response.json()) as BookingResponse;
    expect(booking).toEqual({
      id: expect.any(String),
      status: 'pending',
      expiresAt: expect.any(String),
      secondsLeft: expect.any(Number),
      items: [
        { tierId: tierIds.vip, quantity: 2, unitPriceCents: 10000 },
        { tierId: tierIds.ga, quantity: 3, unitPriceCents: 1000 },
      ],
      tickets: ['GA-001', 'GA-002', 'GA-003', 'VIP-01', 'VIP-02'],
    });

    const secondsUntilExpiry = (Date.parse(booking.expiresAt) - Date.now()) / 1000;
    expect(secondsUntilExpiry).toBeGreaterThan(290);
    expect(secondsUntilExpiry).toBeLessThanOrEqual(300);
    expect(booking.secondsLeft).toBeGreaterThan(290);
    expect(booking.secondsLeft).toBeLessThanOrEqual(300);

    const held = await pool.query<{ label: string }>(
      `SELECT label FROM tickets WHERE booking_id = $1 AND status = 'held' ORDER BY label`,
      [booking.id],
    );
    expect(held.rows.map((row) => row.label)).toEqual(booking.tickets);
    expect(await availableCount('VIP')).toBe(8);
    expect(await availableCount('GA')).toBe(97);
  });

  it('holds nothing when one tier is short, even the tiers that had enough', async () => {
    const bobs = await postBooking(
      { items: [{ tierId: tierIds.vip, quantity: 8 }] },
      { 'X-User-Id': 'bob', 'Idempotency-Key': randomUUID() },
    );
    expect(bobs.status).toBe(201);

    // GA comes first, so its 2 tickets are already held when VIP turns out to be short.
    const response = await postBooking({
      items: [
        { tierId: tierIds.ga, quantity: 2 },
        { tierId: tierIds.vip, quantity: 3 },
      ],
    });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'Not enough VIP tickets' });
    expect(await availableCount('GA')).toBe(100);
    expect(await availableCount('VIP')).toBe(2);
    const alices = await pool.query(`SELECT id FROM bookings WHERE user_id = 'alice'`);
    expect(alices.rows).toHaveLength(0);
    const items = await pool.query(`SELECT 1 FROM booking_items WHERE tier_id = $1`, [tierIds.ga]);
    expect(items.rows).toHaveLength(0);
  });

  const badRequests: { name: string; body: unknown; headers?: Record<string, string>; error: string }[] = [
    { name: 'an unknown tier', body: { items: [{ tierId: 999, quantity: 1 }] }, error: 'Unknown tier: 999' },
    {
      name: 'the same tier twice',
      body: {
        items: [
          { tierId: 1, quantity: 1 },
          { tierId: 1, quantity: 2 },
        ],
      },
      error: 'Invalid request',
    },
    { name: 'a quantity of 0', body: { items: [{ tierId: 1, quantity: 0 }] }, error: 'Invalid request' },
    { name: 'a quantity of 9', body: { items: [{ tierId: 1, quantity: 9 }] }, error: 'Invalid request' },
    { name: 'a quantity of 1.5', body: { items: [{ tierId: 1, quantity: 1.5 }] }, error: 'Invalid request' },
    { name: 'no items', body: { items: [] }, error: 'Invalid request' },
    { name: 'no body', body: '', error: 'Invalid request' },
    { name: 'a body that is not valid JSON', body: '{"items": [', error: 'Request body is not valid JSON' },
    {
      name: 'no X-User-Id header',
      body: { items: [{ tierId: 1, quantity: 1 }] },
      headers: { 'Idempotency-Key': 'key-1' },
      error: 'Invalid request',
    },
    {
      name: 'no Idempotency-Key header',
      body: { items: [{ tierId: 1, quantity: 1 }] },
      headers: { 'X-User-Id': 'alice' },
      error: 'Invalid request',
    },
  ];

  it.each(badRequests)('answers 400 and books nothing for $name', async ({ body, headers, error }) => {
    const response = await postBooking(body, headers);

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error });
    expect(await countBookings()).toBe(0);
  });

  it('names the field that failed validation', async () => {
    const response = await postBooking({ items: [{ tierId: 1, quantity: 9 }] });

    expect(await response.json()).toEqual({
      error: 'Invalid request',
      issues: [{ path: 'items.0.quantity', message: expect.any(String) }],
    });
  });
});

describe('idempotency', () => {
  it('returns the original booking when the same key is sent again, even with the items reordered', async () => {
    const headers = { 'X-User-Id': 'alice', 'Idempotency-Key': 'retry-key' };
    const first = await postBooking(
      {
        items: [
          { tierId: tierIds.vip, quantity: 1 },
          { tierId: tierIds.ga, quantity: 2 },
        ],
      },
      headers,
    );
    const second = await postBooking(
      {
        items: [
          { tierId: tierIds.ga, quantity: 2 },
          { tierId: tierIds.vip, quantity: 1 },
        ],
      },
      headers,
    );

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    // secondsLeft can tick down by one between the two calls, so compare everything else.
    expect(withoutSecondsLeft(await second.json())).toEqual(withoutSecondsLeft(await first.json()));
    expect(await countBookings()).toBe(1);
    expect(await availableCount('VIP')).toBe(9);
    expect(await availableCount('GA')).toBe(98);
  });

  it('refuses the same key with different items and leaves the original booking alone', async () => {
    const headers = { 'X-User-Id': 'alice', 'Idempotency-Key': 'retry-key' };
    const first = (await (
      await postBooking({ items: [{ tierId: tierIds.vip, quantity: 1 }] }, headers)
    ).json()) as BookingResponse;

    const second = await postBooking({ items: [{ tierId: tierIds.vip, quantity: 2 }] }, headers);

    expect(second.status).toBe(422);
    expect(await second.json()).toEqual({ error: 'This Idempotency-Key was already used with different items' });
    expect(await countBookings()).toBe(1);
    expect(first.tickets).toEqual(['VIP-01']);
    expect(await availableCount('VIP')).toBe(9);
  });

  it('lets a key be used again after its request failed with 409', async () => {
    await postBooking(
      { items: [{ tierId: tierIds.vip, quantity: 8 }] },
      { 'X-User-Id': 'bob', 'Idempotency-Key': randomUUID() },
    );
    const headers = { 'X-User-Id': 'alice', 'Idempotency-Key': 'retry-key' };

    const tooMany = await postBooking({ items: [{ tierId: tierIds.vip, quantity: 3 }] }, headers);
    const fewer = await postBooking({ items: [{ tierId: tierIds.vip, quantity: 2 }] }, headers);

    expect(tooMany.status).toBe(409);
    expect(fewer.status).toBe(201);
  });

  it('treats the same key from two different users as two bookings', async () => {
    const body = { items: [{ tierId: tierIds.vip, quantity: 1 }] };

    const alices = await postBooking(body, { 'X-User-Id': 'alice', 'Idempotency-Key': 'shared-key' });
    const bobs = await postBooking(body, { 'X-User-Id': 'bob', 'Idempotency-Key': 'shared-key' });

    expect(alices.status).toBe(201);
    expect(bobs.status).toBe(201);
    expect(await countBookings()).toBe(2);
  });
});

describe('GET /api/bookings/:id', () => {
  it('returns the booking to its owner', async () => {
    const created = (await (
      await postBooking({ items: [{ tierId: tierIds.frontRow, quantity: 2 }] })
    ).json()) as BookingResponse;

    const response = await getBookingAs('alice', created.id);

    expect(response.status).toBe(200);
    expect(withoutSecondsLeft(await response.json())).toEqual(withoutSecondsLeft(created));
  });

  it("answers 404 for someone else's booking, the same as for one that doesn't exist", async () => {
    const created = (await (
      await postBooking({ items: [{ tierId: tierIds.frontRow, quantity: 2 }] })
    ).json()) as BookingResponse;

    const asBob = await getBookingAs('bob', created.id);
    const unknown = await getBookingAs('alice', randomUUID());

    expect(asBob.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(await asBob.json()).toEqual(await unknown.json());
  });

  it('answers 400 for an id that is not a UUID, or a missing X-User-Id', async () => {
    const badId = await getBookingAs('alice', 'not-a-uuid');
    const noUser = await fetch(`${testServer.baseUrl}/api/bookings/${randomUUID()}`);

    expect(badId.status).toBe(400);
    expect(noUser.status).toBe(400);
  });
});

describe('GET /api/bookings', () => {
  function listAs(userId: string): Promise<Response> {
    return fetch(`${testServer.baseUrl}/api/bookings`, { headers: { 'X-User-Id': userId } });
  }

  function pay(bookingId: string, outcome: 'success' | 'decline'): Promise<Response> {
    return fetch(`${testServer.baseUrl}/api/bookings/${bookingId}/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': 'alice' },
      body: JSON.stringify({ outcome }),
    });
  }

  async function book(quantity: number): Promise<BookingResponse> {
    const response = await postBooking({ items: [{ tierId: tierIds.ga, quantity }] });
    return (await response.json()) as BookingResponse;
  }

  it("returns the user's paid bookings and live holds, newest first, and nothing else", async () => {
    const paid = await book(1);
    expect((await pay(paid.id, 'success')).status).toBe(200);
    const declined = await book(2);
    expect((await pay(declined.id, 'decline')).status).toBe(402);
    const pastDeadline = await book(3);
    await pool.query(`UPDATE bookings SET expires_at = now() - interval '1 second' WHERE id = $1`, [pastDeadline.id]);
    const held = await book(4);
    await postBooking(
      { items: [{ tierId: tierIds.vip, quantity: 1 }] },
      { 'X-User-Id': 'bob', 'Idempotency-Key': randomUUID() },
    );

    const response = await listAs('alice');
    const bookings = (await response.json()) as BookingResponse[];

    expect(response.status).toBe(200);
    expect(bookings.map((booking) => [booking.id, booking.status])).toEqual([
      [held.id, 'pending'],
      [paid.id, 'confirmed'],
    ]);
    expect(bookings[1].tickets).toEqual(paid.tickets);
    expect(withoutSecondsLeft(bookings[0])).toEqual(withoutSecondsLeft(held));
  });

  it('returns an empty list for a user with no bookings, and 400 without X-User-Id', async () => {
    const empty = await listAs('carol');
    const noUser = await fetch(`${testServer.baseUrl}/api/bookings`);

    expect(await empty.json()).toEqual([]);
    expect(noUser.status).toBe(400);
  });
});
