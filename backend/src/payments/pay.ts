import { getBooking, type Booking, type BookingStatus } from '../bookings/create.js';
import { claimForPayment, confirmBooking, releaseBooking } from '../bookings/status.js';
import { HttpError } from '../shared/errors.js';
import type { PaymentOutcome } from './schemas.js';

// Stands in for the network call to a real payment provider. It also keeps a payment in
// `paying` long enough that a double-click really arrives while the first is in progress.
const simulatedProviderDelayMs = 100;

export async function payForBooking(userId: string, bookingId: string, outcome: PaymentOutcome): Promise<Booking> {
  // Only one request can move the booking from pending to paying, so only one request
  // ever reaches chargeCard: a double-click can't charge twice.
  const claim = await claimForPayment(userId, bookingId);
  if (!claim.claimed) {
    return answerUnclaimed(userId, bookingId, claim.status);
  }

  // No transaction is open during the charge. A slow provider must not keep row locks
  // held, and a crash here leaves the booking in `paying` (a known limit in the README).
  const charged = await chargeCard(outcome);
  if (!charged) {
    await releaseBooking(bookingId, 'paying');
    throw new HttpError(402, 'Payment declined');
  }
  await confirmBooking(bookingId);
  return getBooking(userId, bookingId);
}

async function chargeCard(outcome: PaymentOutcome): Promise<boolean> {
  await new Promise((resolve) => setTimeout(resolve, simulatedProviderDelayMs));
  return outcome === 'success';
}

async function answerUnclaimed(
  userId: string,
  bookingId: string,
  status: Exclude<BookingStatus, 'pending'>,
): Promise<Booking> {
  switch (status) {
    case 'confirmed':
      // Paying for a booking that is already paid just shows the result. Nothing is charged.
      return getBooking(userId, bookingId);
    case 'paying':
      throw new HttpError(409, 'Payment already in progress');
    case 'failed':
      throw new HttpError(409, 'Booking already failed');
    case 'expired':
      throw new HttpError(410, 'Hold expired');
  }
}
