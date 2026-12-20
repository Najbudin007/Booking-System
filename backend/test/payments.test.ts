import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { releaseExpiredHolds } from '../src/bookings/expiry.js';
import { releaseBooking } from '../src/bookings/status.js';
import { pool } from '../src/shared/db.js';
import type { TierAvailability } from '../src/tickets/availability.js';
import { resetBookings, startTestServer, type TestServer } from './helpers.js';

type BookingResponse = { id: string; status: string; items: unknown[]; tickets: string[] };

let testServer: TestServer;
let vipTierId = 0;

beforeAll(async () => {
  testServer = await startTestServer();
  const vip = await pool.query<{ id: number }>(`SELECT id FROM tiers WHERE name = 'VIP'`);
  vipTierId = vip.rows[0].id;
});

afterAll(async () => {
  await testServer.close();
  await pool.end();
});

afterEach(resetBookings);

async function bookVip(quantity: number, userId = 'alice'): Promise<BookingResponse> {
  const response = await fetch(`${testServer.baseUrl}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-User-Id': userId, 'Idempotency-Key': randomUUID() },
    body: JSON.stringify({ items: [{ tierId: vipTierId, quantity }] }),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as BookingResponse;
}

function pay(bookingId: string, outcome: unknown, userId = 'alice'): Promise<Response> {
  return fetch(`${testServer.baseUrl}/api/bookings/${bookingId}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-User-Id': userId },
    body: JSON.stringify({ outcome }),
  });
}

async function getBooking(bookingId: string): Promise<BookingResponse> {
  const response = await fetch(`${testServer.baseUrl}/api/bookings/${bookingId}`, {
    headers: { 'X-User-Id': 'alice' },
  });
  return (await response.json()) as BookingResponse;
}

async function ticketStatuses(bookingId: string): Promise<string[]> {
  const result = await pool.query<{ status: string }>(`SELECT status FROM tickets WHERE booking_id = $1`, [bookingId]);
  return result.rows.map((row) => row.status);
}

async function availableVip(): Promise<number | undefined> {
  const response = await fetch(`${testServer.baseUrl}/api/tickets`);
  const tiers = (await response.json()) as TierAvailability[];
  return tiers.find((tier) => tier.name === 'VIP')?.available;
}

// Written straight to the database: the only other way to an expired hold is to wait 5 minutes.
async function expireHold(bookingId: string): Promise<void> {
  await pool.query(`UPDATE bookings SET expires_at = now() - interval '1 second' WHERE id = $1`, [bookingId]);
}

describe('POST /api/bookings/:id/pay', () => {
  it('confirms the booking and sells its tickets when the payment succeeds', async () => {
    const booking = await bookVip(2);

    const response = await pay(booking.id, 'success');

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: booking.id, status: 'confirmed', tickets: ['VIP-01', 'VIP-02'] });
    expect(await ticketStatuses(booking.id)).toEqual(['sold', 'sold']);
    expect(await availableVip()).toBe(8);
  });

  it('marks the booking failed and puts its tickets back on sale when the payment is declined', async () => {
    const booking = await bookVip(2);

    const response = await pay(booking.id, 'decline');

    expect(response.status).toBe(402);
    expect(await response.json()).toEqual({ error: 'Payment declined' });
    // The items stay, so the booking still says what was asked for; the tickets are gone.
    expect(await getBooking(booking.id)).toMatchObject({ status: 'failed', items: [expect.anything()], tickets: [] });
    expect(await availableVip()).toBe(10);
  });

  it('charges once when two payments for the same booking arrive in parallel', async () => {
    const booking = await bookVip(2);

    const responses = await Promise.all([pay(booking.id, 'success'), pay(booking.id, 'success')]);

    const statuses = responses.map((response) => response.status).sort();
    expect(statuses).toEqual([200, 409]);
    const loser = responses.find((response) => response.status === 409);
    expect(await loser?.json()).toEqual({ error: 'Payment already in progress' });
    expect((await getBooking(booking.id)).status).toBe('confirmed');
    expect(await ticketStatuses(booking.id)).toEqual(['sold', 'sold']);
  });

  it('shows the confirmed booking again, without charging, when an already paid booking is paid again', async () => {
    const booking = await bookVip(1);
    await pay(booking.id, 'success');

    const again = await pay(booking.id, 'success');

    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ status: 'confirmed' });
  });

  it('answers 409 when paying for a booking whose payment already failed', async () => {
    const booking = await bookVip(1);
    await pay(booking.id, 'decline');

    const again = await pay(booking.id, 'success');

    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: 'Booking already failed' });
  });

  it('answers 410 for a hold past its deadline, even before the expiry timer has run', async () => {
    const booking = await bookVip(1);
    await expireHold(booking.id);

    const response = await pay(booking.id, 'success');

    expect(response.status).toBe(410);
    expect(await response.json()).toEqual({ error: 'Hold expired' });
    expect((await getBooking(booking.id)).status).toBe('pending');
  });

  it("answers 404 for someone else's booking and 400 for an unknown outcome", async () => {
    const booking = await bookVip(1);

    const asBob = await pay(booking.id, 'success', 'bob');
    const badOutcome = await pay(booking.id, 'maybe');

    expect(asBob.status).toBe(404);
    expect(badOutcome.status).toBe(400);
    expect((await getBooking(booking.id)).status).toBe('pending');
  });
});

describe('releaseExpiredHolds', () => {
  it('releases pending holds past their deadline and leaves everything else alone', async () => {
    const expired = await bookVip(2);
    const stillValid = await bookVip(1);
    const beingPaid = await bookVip(1);
    await expireHold(expired.id);
    // A payment in progress whose deadline passed mid-charge must not lose its tickets.
    await pool.query(`UPDATE bookings SET status = 'paying', expires_at = now() - interval '1 second' WHERE id = $1`, [
      beingPaid.id,
    ]);

    const released = await releaseExpiredHolds();

    expect(released).toBe(1);
    expect(await getBooking(expired.id)).toMatchObject({ status: 'expired', tickets: [] });
    expect((await getBooking(stillValid.id)).status).toBe('pending');
    expect((await getBooking(beingPaid.id)).status).toBe('paying');
    expect(await availableVip()).toBe(8);

    const payAfterRelease = await pay(expired.id, 'success');
    expect(payAfterRelease.status).toBe(410);
  });

  it('releases nothing the second time, as a second server running the timer would see', async () => {
    const booking = await bookVip(1);
    await expireHold(booking.id);

    const [first, second] = await Promise.all([releaseExpiredHolds(), releaseExpiredHolds()]);

    expect(first + second).toBe(1);
    expect(await availableVip()).toBe(10);
  });
});

describe('payment racing expiry', () => {
  it('has exactly one winner every time, and leaves the tickets matching the winner', async () => {
    for (let round = 0; round < 20; round += 1) {
      const booking = await bookVip(1);

      // releaseBooking is what the timer calls after its SELECT found this booking. Calling it
      // directly, in parallel with the payment, recreates "the timer picked it just as the user
      // clicked pay" on purpose instead of waiting for the clock.
      const [payment, released] = await Promise.all([pay(booking.id, 'success'), releaseBooking(booking.id, 'pending')]);

      const paymentWon = payment.status === 200;
      expect(paymentWon).not.toBe(released);
      if (paymentWon) {
        expect((await getBooking(booking.id)).status).toBe('confirmed');
        expect(await ticketStatuses(booking.id)).toEqual(['sold']);
      } else {
        expect(payment.status).toBe(410);
        expect(await getBooking(booking.id)).toMatchObject({ status: 'expired', tickets: [] });
      }
      await resetBookings();
    }
  });
});
