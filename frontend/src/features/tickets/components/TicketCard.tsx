import type { Tier } from '../../../services/api';
import { formatUsd } from '../../../utils/currency';
import { TicketAvailability } from './TicketAvailability';
import './TicketCard.css';

type Props = {
  tier: Tier;
};

export function TicketCard({ tier }: Props) {
  return (
    <article className="ticket-card" data-tier={tier.name} data-sold-out={tier.available === 0}>
      <div className="ticket-card-top">
        <div className="ticket-card-title">
          <span className="tier-dot" aria-hidden="true" />
          <h3>{tier.name}</h3>
        </div>
        <p className="ticket-card-price">
          {formatUsd(tier.priceCents)}
          <span> per ticket</span>
        </p>
      </div>
      <TicketAvailability available={tier.available} labels={tier.labels} />
    </article>
  );
}
