import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { booking, jsonResponse, tiers } from '../../../test/responses';
import { Checkout } from './Checkout';

function renderCheckout() {
  const callbacks = { onPaymentFinished: vi.fn(), onPaid: vi.fn(), onViewTickets: vi.fn(), onDone: vi.fn() };
  render(<Checkout booking={booking()} userId="alice" tiers={tiers} {...callbacks} />);
  return callbacks;
}

describe('Checkout', () => {
  it('shows the held tickets, the total and the time left', () => {
    renderCheckout();

    expect(screen.getByText('Your tickets are held')).toBeTruthy();
    expect(screen.getByText('$210.00')).toBeTruthy();
    expect(screen.getByText('5:00')).toBeTruthy();
    expect(screen.getByText('VIP-01')).toBeTruthy();
  });

  it('shows a success screen, links to My tickets, and tells the app after a payment succeeds', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(200, booking({ status: 'confirmed' }))));
    const callbacks = renderCheckout();

    fireEvent.click(screen.getByRole('button', { name: 'Pay now' }));

    expect(await screen.findByText('Payment complete')).toBeTruthy();
    expect(screen.getByText('Paid')).toBeTruthy();
    expect(callbacks.onPaid).toHaveBeenCalledTimes(1);
    expect(callbacks.onPaymentFinished).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'View my tickets' }));
    expect(callbacks.onViewTickets).toHaveBeenCalledTimes(1);
  });

  it('shows a declined card as released tickets (402), without announcing a payment', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(402, { error: 'Payment declined' })));
    const callbacks = renderCheckout();

    fireEvent.click(screen.getByRole('button', { name: 'Pay with a card that gets declined' }));

    expect(await screen.findByText('Payment declined')).toBeTruthy();
    expect(screen.queryByText('VIP-01')).toBeNull();
    expect(callbacks.onPaid).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Book again' })).toBeTruthy();
  });

  it('shows an expired hold when the server answers 410', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(410, { error: 'This hold has expired' })));
    renderCheckout();

    fireEvent.click(screen.getByRole('button', { name: 'Pay now' }));

    expect(await screen.findByText('Your hold expired')).toBeTruthy();
    expect(screen.getByText('Expired')).toBeTruthy();
  });
});
