import { useCallback, useState } from 'react';
import { ApiError, fetchBooking, type Booking } from '../services/api';
import { Footer } from '../components/layout/Footer';
import { Header, type Page } from '../components/layout/Header';
import { Toast, type ToastMessage } from '../components/ui/Toast';
import { BookingForm } from '../features/booking/components/BookingForm';
import { Checkout } from '../features/checkout/components/Checkout';
import { MyTicketsPage } from '../features/my-tickets/components/MyTicketsPage';
import { TicketList } from '../features/tickets/components/TicketList';
import { useTickets } from '../features/tickets/hooks/useTickets';
import './App.css';

// Users are mocked: the chosen name is sent as the X-User-Id header.
const mockedUsers = ['alice', 'bob', 'carol'];

export function App() {
  const [userId, setUserId] = useState(mockedUsers[0]);
  const [page, setPage] = useState<Page>('book');
  const [booking, setBooking] = useState<Booking | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [resumingId, setResumingId] = useState<string | null>(null);
  const { tiers, hasLoaded, loadError, refreshTickets } = useTickets();

  // Stable, so the toast's own timer isn't restarted every time App re-renders.
  const closeToast = useCallback(() => setToast(null), []);

  function showToast(message: Omit<ToastMessage, 'id'>) {
    setToast({ ...message, id: Date.now() });
  }

  // A message belongs to the page it was shown on, so moving to another page closes it.
  function goTo(nextPage: Page) {
    setPage(nextPage);
    setToast(null);
  }

  function switchUser(nextUserId: string) {
    setUserId(nextUserId);
    // A booking belongs to the user who made it, and the API would answer 404 to anyone else.
    setBooking(null);
    setToast(null);
  }

  function finishBooking(created: Booking) {
    setBooking(created);
    refreshTickets();
    const count = created.tickets.length;
    showToast({
      tone: 'success',
      title: count === 1 ? '1 ticket held for you' : `${count} tickets held for you`,
      message: `${created.tickets.join(', ')}. Pay within 5 minutes to make them yours.`,
    });
  }

  function announcePayment() {
    showToast({
      tone: 'success',
      title: 'Payment complete',
      message: 'Your tickets and their QR codes are ready in My tickets.',
      action: { label: 'View my tickets', onClick: viewMyTickets },
    });
  }

  function viewMyTickets() {
    setBooking(null);
    goTo('my-tickets');
  }

  // Fetches the booking again rather than reusing the list's copy, so the countdown starts
  // from the server's time left now, not from when the list was loaded.
  async function resumeCheckout(bookingId: string) {
    setResumingId(bookingId);
    try {
      setBooking(await fetchBooking(userId, bookingId));
      goTo('book');
    } catch (caught) {
      showToast({
        tone: 'error',
        title: 'Could not open checkout',
        message: caught instanceof ApiError ? caught.message : 'Could not reach the server. Try again.',
      });
    } finally {
      setResumingId(null);
    }
  }

  return (
    <div className="app">
      <Header page={page} onChangePage={goTo} userId={userId} users={mockedUsers} onSwitchUser={switchUser} />
      <main className="container app-main">
        {page === 'book' ? (
          <>
            <div className="page-intro">
              <h1>Choose your tickets</h1>
              <p>Pick a tier, choose how many, and pay within 5 minutes. All prices are in US dollars.</p>
            </div>
            <div className="booking-layout">
              <TicketList tiers={tiers} hasLoaded={hasLoaded} loadError={loadError} />
              <div className="booking-panel">
                {booking ? (
                  <Checkout
                    key={booking.id}
                    booking={booking}
                    userId={userId}
                    tiers={tiers}
                    onPaymentFinished={refreshTickets}
                    onPaid={announcePayment}
                    onViewTickets={viewMyTickets}
                    onDone={() => setBooking(null)}
                  />
                ) : (
                  <BookingForm key={userId} tiers={tiers} userId={userId} onBooked={finishBooking} />
                )}
              </div>
            </div>
          </>
        ) : (
          <MyTicketsPage
            key={userId}
            userId={userId}
            tiers={tiers}
            resumingId={resumingId}
            onResume={resumeCheckout}
            onBookTickets={() => goTo('book')}
          />
        )}
      </main>
      <Footer />
      {toast && <Toast key={toast.id} toast={toast} onClose={closeToast} />}
    </div>
  );
}
