import { formatUsd } from '../../../utils/currency';
import { totalCents, type SummaryLine } from '../summaryLines';
import './BookingSummary.css';

type Props = {
  lines: SummaryLine[];
};

export function BookingSummary({ lines }: Props) {
  return (
    <div className="booking-summary">
      {lines.length === 0 ? (
        <p className="booking-summary-empty">No tickets selected yet.</p>
      ) : (
        <ul className="booking-summary-lines">
          {lines.map((line) => (
            <li key={line.tierId} data-tier={line.tierName}>
              <span className="booking-summary-item">
                <span className="tier-dot" aria-hidden="true" />
                {line.quantity} x {line.tierName}
                <span className="booking-summary-unit">at {formatUsd(line.unitPriceCents)}</span>
              </span>
              <span className="booking-summary-amount">{formatUsd(line.unitPriceCents * line.quantity)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="booking-summary-total">
        <span>Total</span>
        <span aria-live="polite">{formatUsd(totalCents(lines))}</span>
      </p>
    </div>
  );
}
