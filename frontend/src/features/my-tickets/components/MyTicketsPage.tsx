import type { Tier } from '../../../services/api';
import { Alert } from '../../../components/ui/Alert';
import { Button } from '../../../components/ui/Button';
import { Spinner } from '../../../components/ui/Spinner';
import { useMyBookings } from '../hooks/useMyBookings';
import { HeldBookingCard } from './HeldBookingCard';
import { PaidBookingCard } from './PaidBookingCard';
import { TicketStats } from './TicketStats';
import './MyTicketsPage.css';

type Props = {
  userId: string;
  tiers: Tier[];
  resumingId: string | null;
  onResume: (bookingId: string) => void;
  onBookTickets: () => void;
};

export function MyTicketsPage({ userId, tiers, resumingId, onResume, onBookTickets }: Props) {
  const { bookings, hasLoaded, loadError, reload } = useMyBookings(userId);
  const paid = bookings.filter((booking) => booking.status === 'confirmed');
  const held = bookings.filter((booking) => booking.status === 'pending' || booking.status === 'paying');

  return (
    <div className="my-tickets">
      <div className="page-intro">
        <h1>My tickets</h1>
        <p>Show the QR code of each ticket at the venue entrance. Download them to have them ready offline.</p>
      </div>

      {loadError && (
        <Alert tone="error" title="Something went wrong">
          {loadError}{' '}
          <button type="button" className="my-tickets-retry" onClick={reload}>
            Try again
          </button>
        </Alert>
      )}

      {!hasLoaded && !loadError && (
        <div className="my-tickets-loading">
          <Spinner label="Loading your tickets" />
          <span>Loading your tickets...</span>
        </div>
      )}

      {hasLoaded && bookings.length === 0 && (
        <div className="my-tickets-empty">
          <h2>No tickets yet</h2>
          <p>Tickets you pay for appear here, each with a QR code for the entrance.</p>
          <Button onClick={onBookTickets}>Book tickets</Button>
        </div>
      )}

      {hasLoaded && bookings.length > 0 && (
        <>
          <TicketStats paid={paid} held={held} tiers={tiers} />

          {held.length > 0 && (
            <section className="my-tickets-section" aria-labelledby="held-title">
              <h2 id="held-title">Waiting for payment</h2>
              <div className="my-tickets-held">
                {held.map((booking) => (
                  <HeldBookingCard
                    key={booking.id}
                    booking={booking}
                    tiers={tiers}
                    resuming={resumingId === booking.id}
                    onResume={onResume}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="my-tickets-section" aria-labelledby="paid-title">
            <h2 id="paid-title">Your tickets</h2>
            {paid.length === 0 ? (
              <p className="my-tickets-none">No paid tickets yet. Finish a checkout above to get your QR codes.</p>
            ) : (
              paid.map((booking) => <PaidBookingCard key={booking.id} booking={booking} tiers={tiers} />)
            )}
          </section>
        </>
      )}
    </div>
  );
}
