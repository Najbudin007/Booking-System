import { useState } from 'react';
import { ApiError, payForBooking, type Booking, type PaymentOutcome, type Tier } from '../../../services/api';
import { Alert } from '../../../components/ui/Alert';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { BookingSummary } from '../../booking/components/BookingSummary';
import { bookingLines } from '../../booking/summaryLines';
import { formatCountdown } from '../../../utils/countdown';
import { useSecondsLeft } from '../hooks/useSecondsLeft';
import './Checkout.css';

const lowSeconds = 60;

type Props = {
  booking: Booking;
  userId: string;
  tiers: Tier[];
  onPaymentFinished: () => void;
  onPaid: () => void;
  onViewTickets: () => void;
  onDone: () => void;
};

export function Checkout({
  booking: initialBooking,
  userId,
  tiers,
  onPaymentFinished,
  onPaid,
  onViewTickets,
  onDone,
}: Props) {
  const [booking, setBooking] = useState(initialBooking);
  const [message, setMessage] = useState<string | null>(null);
  // Which button was pressed, so only that one shows a spinner.
  const [payingWith, setPayingWith] = useState<PaymentOutcome | null>(null);
  const secondsLeft = useSecondsLeft(initialBooking.secondsLeft);

  const expired = booking.status === 'expired' || (booking.status === 'pending' && secondsLeft === 0);
  const lines = bookingLines(booking, tiers);

  async function pay(outcome: PaymentOutcome) {
    setPayingWith(outcome);
    setMessage(null);
    try {
      const paid = await payForBooking(userId, booking.id, outcome);
      setBooking(paid);
      if (paid.status === 'confirmed') {
        onPaid();
      }
    } catch (caught) {
      // 402 and 410 mean the server already released the tickets, so show that as the result.
      if (caught instanceof ApiError && caught.status === 402) {
        setBooking({ ...booking, status: 'failed', tickets: [] });
      } else if (caught instanceof ApiError && caught.status === 410) {
        setBooking({ ...booking, status: 'expired', tickets: [] });
      } else {
        setMessage(
          caught instanceof ApiError
            ? caught.message
            : 'Could not reach the server. Try again: you will not be charged twice.',
        );
      }
    } finally {
      setPayingWith(null);
      onPaymentFinished();
    }
  }

  return (
    <Card title="Checkout" subtitle={`Booking ${booking.id.slice(0, 8)}`} aside={statusBadge(booking, expired, secondsLeft)}>
      {booking.status === 'pending' && !expired && (
        <Alert tone="success" title="Your tickets are held">
          Pay before the timer runs out to keep them. After that they go back on sale.
        </Alert>
      )}
      {booking.status === 'confirmed' && (
        <div className="checkout-success">
          <span className="checkout-success-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M6 12.5 10 16.5 18 8" fill="none" stroke="currentColor" strokeWidth="2.25" />
            </svg>
          </span>
          <h3>Payment complete</h3>
          <p>
            You're going to the concert. Your {booking.tickets.length === 1 ? 'ticket and its QR code are' : 'tickets and their QR codes are'}{' '}
            saved in My tickets.
          </p>
        </div>
      )}
      {booking.status === 'failed' && (
        <Alert tone="error" title="Payment declined">
          Your tickets were released. You have not been charged.
        </Alert>
      )}
      {expired && (
        <Alert tone="error" title="Your hold expired">
          These tickets are going back on sale. Please book again.
        </Alert>
      )}

      <BookingSummary lines={lines} />

      {booking.tickets.length > 0 && (
        <div className="checkout-tickets">
          <h3>{booking.status === 'confirmed' ? 'Your tickets' : 'Held for you'}</h3>
          <ul className="seat-chips">
            {booking.tickets.map((label) => (
              <li key={label} className="seat-chip">
                {label}
              </li>
            ))}
          </ul>
        </div>
      )}

      {message && <Alert tone="error">{message}</Alert>}

      {booking.status === 'pending' && !expired && (
        <div className="checkout-actions">
          <Button size="lg" fullWidth onClick={() => pay('success')} loading={payingWith === 'success'} disabled={payingWith !== null}>
            {payingWith === 'success' ? 'Paying...' : 'Pay now'}
          </Button>
          <Button
            variant="secondary"
            fullWidth
            onClick={() => pay('decline')}
            loading={payingWith === 'decline'}
            disabled={payingWith !== null}
          >
            Pay with a card that gets declined
          </Button>
        </div>
      )}

      {booking.status === 'confirmed' && (
        <div className="checkout-actions">
          <Button size="lg" fullWidth onClick={onViewTickets}>
            View my tickets
          </Button>
          <Button variant="secondary" fullWidth onClick={onDone}>
            Book more tickets
          </Button>
        </div>
      )}

      {(booking.status === 'failed' || expired) && (
        <Button size="lg" fullWidth onClick={onDone}>
          Book again
        </Button>
      )}
    </Card>
  );
}

function statusBadge(booking: Booking, expired: boolean, secondsLeft: number) {
  if (booking.status === 'confirmed') {
    return <Badge tone="success">Paid</Badge>;
  }
  if (booking.status === 'failed') {
    return <Badge tone="danger">Declined</Badge>;
  }
  if (expired) {
    return <Badge tone="danger">Expired</Badge>;
  }
  return (
    <Badge tone={secondsLeft <= lowSeconds ? 'warning' : 'neutral'}>
      <span className="visually-hidden">Time left </span>
      {formatCountdown(secondsLeft)}
    </Badge>
  );
}
