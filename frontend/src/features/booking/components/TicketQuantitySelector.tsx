import type { Tier } from '../../../services/api';
import { formatUsd } from '../../../utils/currency';
import './TicketQuantitySelector.css';

// The API rejects more than 8 of one tier in a booking, so the stepper stops there too.
const maxPerTier = 8;

type Props = {
  tier: Tier;
  quantity: number;
  onChange: (quantity: number) => void;
};

export function TicketQuantitySelector({ tier, quantity, onChange }: Props) {
  const max = Math.min(maxPerTier, tier.available);
  const soldOut = tier.available === 0;

  return (
    <div className="quantity-row" data-tier={tier.name}>
      <div className="quantity-info">
        <span className="quantity-name">
          <span className="tier-dot" aria-hidden="true" />
          {tier.name}
        </span>
        <span className="quantity-hint">{quantityHint(tier, quantity, max)}</span>
      </div>
      <div className="quantity-stepper" role="group" aria-label={`${tier.name} quantity`}>
        <button
          type="button"
          onClick={() => onChange(quantity - 1)}
          disabled={quantity === 0}
          aria-label={`Remove one ${tier.name} ticket`}
        >
          &minus;
        </button>
        <output aria-live="polite">{quantity}</output>
        <button
          type="button"
          onClick={() => onChange(quantity + 1)}
          disabled={soldOut || quantity >= max}
          aria-label={`Add one ${tier.name} ticket`}
        >
          +
        </button>
      </div>
    </div>
  );
}

function quantityHint(tier: Tier, quantity: number, max: number): string {
  if (tier.available === 0) {
    return 'Sold out';
  }
  if (quantity > 0 && quantity >= max) {
    return max === maxPerTier ? `${formatUsd(tier.priceCents)} each, limit ${maxPerTier} per tier` : `Only ${max} left`;
  }
  return `${formatUsd(tier.priceCents)} each`;
}
