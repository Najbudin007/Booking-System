import { useState } from 'react';
import { Badge } from '../../../components/ui/Badge';
import './TicketAvailability.css';

const previewCount = 12;
const fewLeft = 5;

type Props = {
  available: number;
  labels: string[];
};

export function TicketAvailability({ available, labels }: Props) {
  const [showAll, setShowAll] = useState(false);

  if (available === 0) {
    return (
      <div className="ticket-availability">
        <Badge tone="danger">Sold out</Badge>
      </div>
    );
  }

  // GA has 100 labels. Showing a dozen keeps the cards the same height until someone asks for all.
  const shownLabels = showAll ? labels : labels.slice(0, previewCount);
  const hiddenCount = labels.length - shownLabels.length;

  return (
    <div className="ticket-availability">
      <Badge tone={available <= fewLeft ? 'warning' : 'success'}>{available} left</Badge>
      <ul className="seat-chips" aria-label="Available ticket labels">
        {shownLabels.map((label) => (
          <li key={label} className="seat-chip">
            {label}
          </li>
        ))}
      </ul>
      {labels.length > previewCount && (
        <button type="button" className="ticket-availability-toggle" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show fewer' : `Show ${hiddenCount} more`}
        </button>
      )}
    </div>
  );
}
