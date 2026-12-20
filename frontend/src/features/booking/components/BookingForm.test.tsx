import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { booking, jsonResponse, tiers } from '../../../test/responses';
import { BookingForm } from './BookingForm';

function idempotencyKeyOf(call: unknown[]): string {
  const init = call[1] as RequestInit;
  return (init.headers as Record<string, string>)['Idempotency-Key'];
}

describe('BookingForm', () => {
  it('shows the live total and how many tickets the button will book', () => {
    render(<BookingForm tiers={tiers} userId="alice" onBooked={vi.fn()} />);
    const book = screen.getByRole<HTMLButtonElement>('button', { name: 'Select tickets to book' });
    expect(book.disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Add one VIP ticket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add one VIP ticket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add one Front Row ticket' }));

    expect(screen.getByText('$250.00')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Book 3 tickets' })).toBeTruthy();
  });

  it('resends the same idempotency key after a network failure, so a retry cannot book twice', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(jsonResponse(201, booking()));
    vi.stubGlobal('fetch', fetchMock);
    const onBooked = vi.fn();
    render(<BookingForm tiers={tiers} userId="alice" onBooked={onBooked} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add one VIP ticket' }));

    fireEvent.click(screen.getByRole('button', { name: 'Book 1 ticket' }));
    expect(await screen.findByText(/Could not reach the server/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Book 1 ticket' }));
    await vi.waitFor(() => expect(onBooked).toHaveBeenCalledWith(booking()));

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(idempotencyKeyOf(fetchMock.mock.calls[1])).toBe(idempotencyKeyOf(fetchMock.mock.calls[0]));
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)).toEqual({
      items: [{ tierId: 1, quantity: 1 }],
    });
  });

  it('uses a new key once the quantities change, because that is a different booking', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(409, { error: 'Not enough VIP tickets' }));
    vi.stubGlobal('fetch', fetchMock);
    render(<BookingForm tiers={tiers} userId="alice" onBooked={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add one VIP ticket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Book 1 ticket' }));
    expect(await screen.findByText('Not enough VIP tickets')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Add one VIP ticket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Book 2 tickets' }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    expect(idempotencyKeyOf(fetchMock.mock.calls[1])).not.toBe(idempotencyKeyOf(fetchMock.mock.calls[0]));
  });
});
