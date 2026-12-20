import type { Booking, Tier } from '../../../services/api';
import { formatUsd } from '../../../utils/currency';
import { bookingLines, totalCents } from '../../booking/summaryLines';
import './TicketStats.css';

type Props = {
  paid: Booking[];
  held: Booking[];
  tiers: Tier[];
};

export function TicketStats({ paid, held, tiers }: Props) {
  const ticketCount = paid.reduce((sum, booking) => sum + booking.tickets.length, 0);
  const paidCents = paid.reduce((sum, booking) => sum + totalCents(bookingLines(booking, tiers)), 0);

  return (
    <dl className="ticket-stats">
      <div className="ticket-stat">
        <dt>Tickets ready</dt>
        <dd>{ticketCount}</dd>
      </div>
      <div className="ticket-stat">
        <dt>Total paid</dt>
        <dd>{formatUsd(paidCents)}</dd>
      </div>
      <div className="ticket-stat">
        <dt>Waiting for payment</dt>
        <dd>{held.length}</dd>
      </div>
    </dl>
  );
}
