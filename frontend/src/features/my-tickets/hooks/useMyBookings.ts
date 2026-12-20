import { useEffect, useState } from 'react';
import { fetchMyBookings, type Booking } from '../../../services/api';

export function useMyBookings(userId: string) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Bumping this number re-runs the effect, which is how "Try again" reloads the list.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    fetchMyBookings(userId)
      .then((latest) => {
        setBookings(latest);
        setHasLoaded(true);
        setLoadError(null);
      })
      .catch(() => setLoadError('Could not load your bookings.'));
  }, [userId, attempt]);

  return { bookings, hasLoaded, loadError, reload: () => setAttempt(attempt + 1) };
}
