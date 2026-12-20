import { Router } from 'express';
import { createBooking, getBooking, listBookings } from './create.js';
import {
  bookingParamsSchema,
  createBookingBodySchema,
  createBookingHeadersSchema,
  userHeadersSchema,
} from './schemas.js';

export const bookingsRouter = Router();

// A parse failure throws a ZodError, which the error handler in app.ts answers with 400.
bookingsRouter.post('/api/bookings', async (req, res) => {
  const headers = createBookingHeadersSchema.parse(req.headers);
  const body = createBookingBodySchema.parse(req.body);
  const booking = await createBooking(headers['x-user-id'], headers['idempotency-key'], body.items);
  // 201 for a repeat with the same key too, so a retry gets the same status and booking the first call got.
  res.status(201).json(booking);
});

bookingsRouter.get('/api/bookings', async (req, res) => {
  const headers = userHeadersSchema.parse(req.headers);
  res.json(await listBookings(headers['x-user-id']));
});

bookingsRouter.get('/api/bookings/:id', async (req, res) => {
  const headers = userHeadersSchema.parse(req.headers);
  const params = bookingParamsSchema.parse(req.params);
  res.json(await getBooking(headers['x-user-id'], params.id));
});
