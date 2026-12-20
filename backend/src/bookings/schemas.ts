import { z } from 'zod';

// Shape only. Whether a tier exists and whether tickets are free are answered inside the
// booking transaction, because any answer given here could be out of date by then.
export const createBookingBodySchema = z.object({
  items: z
    .array(
      z.object({
        tierId: z.int().positive(),
        quantity: z.int().min(1).max(8),
      }),
    )
    .min(1)
    .refine((items) => new Set(items.map((item) => item.tierId)).size === items.length, {
      error: 'Each tier may appear only once',
    }),
});

export type BookingItemRequest = z.infer<typeof createBookingBodySchema>['items'][number];

// Node lower-cases header names, so these keys match whatever case the client sent.
export const userHeadersSchema = z.object({
  'x-user-id': z.string().min(1),
});

export const createBookingHeadersSchema = userHeadersSchema.extend({
  'idempotency-key': z.string().min(1).max(100),
});

// Checked here so a malformed id is a 400, not a Postgres "invalid input syntax for type uuid" 500.
export const bookingParamsSchema = z.object({
  id: z.uuid(),
});
