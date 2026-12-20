import type { Booking, Tier } from '../../../services/api';
import { Badge } from '../../../components/ui/Badge';
import { Card } from '../../../components/ui/Card';
import { formatUsd } from '../../../utils/currency';
import { bookingLines, totalCents } from '../../booking/summaryLines';
import { TicketPass } from './TicketPass';
import './PaidBookingCard.css';

type Props = {
  booking: Booking;
  tiers: Tier[];
};

export function PaidBookingCard({ booking, tiers }: Props) {
  const lines = bookingLines(booking, tiers);
  const what = lines.map((line) => `${line.quantity} x ${line.tierName}`).join(', ');

  return (
    <Card
      title={`Booking ${booking.id.slice(0, 8)}`}
      subtitle={`${what}, ${formatUsd(totalCents(lines))} paid`}
      aside={<Badge tone="success">Paid</Badge>}
    >
      <div className="ticket-pass-grid">
        {booking.tickets.map((label) => (
          <TicketPass key={label} bookingId={booking.id} label={label} />
        ))}
      </div>
    </Card>
  );
}
