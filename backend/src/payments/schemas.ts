import { z } from 'zod';

// Payments are simulated, so the client says how the charge should end.
export const paymentBodySchema = z.object({
  outcome: z.enum(['success', 'decline']),
});

export type PaymentOutcome = z.infer<typeof paymentBodySchema>['outcome'];
