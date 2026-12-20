import { useEffect, useState } from 'react';
import { fetchTickets, type Tier } from '../../../services/api';

const ticketRefreshMs = 5000;

export function useTickets() {
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  function refreshTickets() {
    fetchTickets()
      .then((latest) => {
        setTiers(latest);
        setHasLoaded(true);
        setLoadError(null);
      })
      .catch(() => setLoadError('Could not load tickets. Trying again in a few seconds.'));
  }

  // Polling keeps the counts close to the truth while other users book. The booking itself is
  // still checked by the server, so a count that is a few seconds old can't cause an oversell.
  useEffect(() => {
    refreshTickets();
    const timer = setInterval(refreshTickets, ticketRefreshMs);
    return () => clearInterval(timer);
  }, []);

  return { tiers, hasLoaded, loadError, refreshTickets };
}
