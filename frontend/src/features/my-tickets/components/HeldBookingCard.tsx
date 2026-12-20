import type { Booking, Tier } from '../../../services/api';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { formatCountdown } from '../../../utils/countdown';
import { BookingSummary } from '../../booking/components/BookingSummary';
import { bookingLines } from '../../booking/summaryLines';
import { useSecondsLeft } from '../../checkout/hooks/useSecondsLeft';

type Props = {
  booking: Booking;
  tiers: Tier[];
  resuming: boolean;
  onResume: (bookingId: string) => void;
};

export function HeldBookingCard({ booking, tiers, resuming, onResume }: Props) {
  const secondsLeft = useSecondsLeft(booking.secondsLeft);
  const paying = booking.status === 'paying';
  const runOut = !paying && secondsLeft === 0;

  return (
    <Card
      title={`Booking ${booking.id.slice(0, 8)}`}
      subtitle={paying ? 'Payment in progress' : `Held for you: ${booking.tickets.join(', ')}`}
      aside={
        paying ? (
          <Badge tone="neutral">Paying</Badge>
        ) : (
          <Badge tone={runOut ? 'danger' : 'warning'}>{runOut ? 'Expired' : formatCountdown(secondsLeft)}</Badge>
        )
      }
    >
      <BookingSummary lines={bookingLines(booking, tiers)} />
      {!paying && (
        <Button fullWidth onClick={() => onResume(booking.id)} loading={resuming} disabled={runOut}>
          {runOut ? 'This hold has run out' : 'Resume checkout'}
        </Button>
      )}
    </Card>
  );
}
