import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { app } from '../src/app.js';
import { pool } from '../src/shared/db.js';

export type TestServer = {
  baseUrl: string;
  close: () => Promise<void>;
};

// Port 0 lets the operating system pick a free port, so tests never clash with a running dev server.
export async function startTestServer(): Promise<TestServer> {
  const server = app.listen(0);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://localhost:${port}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

// Every test file shares the test database, so each test puts it back to the seeded state.
// The order matters: the foreign keys from tickets.booking_id and booking_items.booking_id
// stop a booking from being deleted while anything still points at it.
export async function resetBookings(): Promise<void> {
  await pool.query(`UPDATE tickets SET status = 'available', booking_id = NULL WHERE booking_id IS NOT NULL`);
  await pool.query('DELETE FROM booking_items');
  await pool.query('DELETE FROM bookings');
}
