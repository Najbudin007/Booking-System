import { useState, type FormEvent } from 'react';
import { ApiError, createBooking, type Booking, type Tier } from '../../../services/api';
import { Alert } from '../../../components/ui/Alert';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import type { SummaryLine } from '../summaryLines';
import { BookingSummary } from './BookingSummary';
import { TicketQuantitySelector } from './TicketQuantitySelector';
import './BookingForm.css';

type Props = {
  tiers: Tier[];
  userId: string;
  onBooked: (booking: Booking) => void;
};

export function BookingForm({ tiers, userId, onBooked }: Props) {
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  // One key per booking attempt. Pressing Book again after a network failure resends the same
  // key, so the server returns the booking it may already have made instead of a second one.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lines: SummaryLine[] = tiers
    .filter((tier) => (quantities[tier.id] ?? 0) > 0)
    .map((tier) => ({
      tierId: tier.id,
      tierName: tier.name,
      quantity: quantities[tier.id],
      unitPriceCents: tier.priceCents,
    }));
  const ticketCount = lines.reduce((sum, line) => sum + line.quantity, 0);

  function changeQuantity(tierId: number, quantity: number) {
    setQuantities({ ...quantities, [tierId]: quantity });
    // Different items are a different attempt. Reusing the key would get a 422 from the server.
    setIdempotencyKey(crypto.randomUUID());
    setError(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const items = lines.map((line) => ({ tierId: line.tierId, quantity: line.quantity }));
      const booking = await createBooking(userId, idempotencyKey, items);
      setQuantities({});
      setIdempotencyKey(crypto.randomUUID());
      onBooked(booking);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Could not reach the server. Press Book again to retry: you will not be booked twice.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card title="Book tickets" subtitle="Up to 8 per tier. We hold them for 5 minutes while you pay.">
      <form className="booking-form" onSubmit={submit}>
        <div>
          {tiers.map((tier) => (
            <TicketQuantitySelector
              key={tier.id}
              tier={tier}
              quantity={quantities[tier.id] ?? 0}
              onChange={(quantity) => changeQuantity(tier.id, quantity)}
            />
          ))}
        </div>
        <BookingSummary lines={lines} />
        {error && (
          <Alert tone="error" title="Booking failed">
            {error}
          </Alert>
        )}
        <Button type="submit" size="lg" fullWidth loading={submitting} disabled={ticketCount === 0}>
          {bookButtonText(submitting, ticketCount)}
        </Button>
      </form>
    </Card>
  );
}

function bookButtonText(submitting: boolean, ticketCount: number): string {
  if (submitting) {
    return 'Holding your tickets...';
  }
  if (ticketCount === 0) {
    return 'Select tickets to book';
  }
  return ticketCount === 1 ? 'Book 1 ticket' : `Book ${ticketCount} tickets`;
}
