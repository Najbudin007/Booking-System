import type { Tier } from '../../../services/api';
import { Alert } from '../../../components/ui/Alert';
import { Spinner } from '../../../components/ui/Spinner';
import { TicketCard } from './TicketCard';
import './TicketList.css';

type Props = {
  tiers: Tier[];
  hasLoaded: boolean;
  loadError: string | null;
};

export function TicketList({ tiers, hasLoaded, loadError }: Props) {
  return (
    <section className="ticket-list" aria-labelledby="ticket-list-title">
      <div className="ticket-list-header">
        <h2 id="ticket-list-title">Available tickets</h2>
        <p>Counts refresh every 5 seconds.</p>
      </div>
      {loadError && <Alert tone="error">{loadError}</Alert>}
      {!hasLoaded && !loadError && (
        <div className="ticket-list-loading">
          <Spinner label="Loading tickets" />
          <span>Loading tickets...</span>
        </div>
      )}
      {tiers.map((tier) => (
        <TicketCard key={tier.id} tier={tier} />
      ))}
    </section>
  );
}
