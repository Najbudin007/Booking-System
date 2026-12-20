import { Router } from 'express';
import { bookingParamsSchema, userHeadersSchema } from '../bookings/schemas.js';
import { payForBooking } from './pay.js';
import { paymentBodySchema } from './schemas.js';

export const paymentsRouter = Router();

paymentsRouter.post('/api/bookings/:id/pay', async (req, res) => {
  const headers = userHeadersSchema.parse(req.headers);
  const params = bookingParamsSchema.parse(req.params);
  const body = paymentBodySchema.parse(req.body);
  res.json(await payForBooking(headers['x-user-id'], params.id, body.outcome));
});
