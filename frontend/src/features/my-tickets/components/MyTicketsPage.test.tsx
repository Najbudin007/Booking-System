import { fireEvent, render, screen } from '@testing-library/react';
import QRCode from 'qrcode';
import { describe, expect, it, vi } from 'vitest';
import { booking, jsonResponse, tiers } from '../../../test/responses';
import { ticketQrPayload } from '../hooks/useTicketQr';
import { MyTicketsPage } from './MyTicketsPage';

// The QR library draws on a canvas, which jsdom doesn't have. The tests check what we ask it to
// encode and what we do with the picture, not the QR maths itself.
vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn((text: string) => Promise.resolve(`data:image/png;base64,${btoa(text)}`)) },
}));

const paid = booking({ id: 'aaaaaaaa-1111-4222-8333-444455556666', status: 'confirmed' });
const held = booking({
  id: 'bbbbbbbb-1111-4222-8333-444455556666',
  status: 'pending',
  secondsLeft: 120,
  items: [{ tierId: 2, quantity: 1, unitPriceCents: 5000 }],
  tickets: ['FR-01'],
});

function renderPage(bookings: unknown[]) {
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, bookings));
  vi.stubGlobal('fetch', fetchMock);
  const onResume = vi.fn();
  const onBookTickets = vi.fn();
  render(
    <MyTicketsPage userId="alice" tiers={tiers} resumingId={null} onResume={onResume} onBookTickets={onBookTickets} />,
  );
  return { fetchMock, onResume, onBookTickets };
}

describe('MyTicketsPage', () => {
  it("asks the API for this user's bookings", async () => {
    const { fetchMock } = renderPage([]);
    await screen.findByText('No tickets yet');

    expect(fetchMock).toHaveBeenCalledWith('/api/bookings', { headers: { 'X-User-Id': 'alice' } });
  });

  it('shows the totals for paid tickets and how many holds wait for payment', async () => {
    renderPage([held, paid]);

    expect(await screen.findByText('Tickets ready')).toBeTruthy();
    const stats = screen.getAllByRole('definition').map((value) => value.textContent);
    expect(stats).toEqual(['3', '$210.00', '1']);
  });

  it('gives every paid ticket its own QR code and a PNG download named after the ticket', async () => {
    renderPage([paid]);

    const image = await screen.findByAltText('QR code for ticket VIP-01');
    const expected = `data:image/png;base64,${btoa(ticketQrPayload(paid.id, 'VIP-01'))}`;
    expect(image.getAttribute('src')).toBe(expected);
    const downloads = await screen.findAllByRole('link', { name: 'Download QR' });
    expect(downloads).toHaveLength(3);
    const vipDownload = downloads.find((link) => link.getAttribute('download') === 'encore-ticket-VIP-01.png');
    expect(vipDownload?.getAttribute('href')).toBe(expected);
    expect(vi.mocked(QRCode.toDataURL)).toHaveBeenCalledWith(`ENCORE|${paid.id}|VIP-01`, expect.any(Object));
  });

  it('lets a held booking be resumed, and does not give it QR codes yet', async () => {
    const { onResume } = renderPage([held]);

    fireEvent.click(await screen.findByRole('button', { name: 'Resume checkout' }));

    expect(onResume).toHaveBeenCalledWith(held.id);
    expect(screen.getByText('2:00')).toBeTruthy();
    expect(screen.queryByAltText('QR code for ticket FR-01')).toBeNull();
    expect(screen.getByText(/No paid tickets yet/)).toBeTruthy();
  });

  it('offers a way back to booking when there is nothing yet', async () => {
    const { onBookTickets } = renderPage([]);

    fireEvent.click(await screen.findByRole('button', { name: 'Book tickets' }));

    expect(onBookTickets).toHaveBeenCalledTimes(1);
  });

  it('shows an error and loads again on Try again', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(jsonResponse(200, [paid]));
    vi.stubGlobal('fetch', fetchMock);
    render(<MyTicketsPage userId="alice" tiers={tiers} resumingId={null} onResume={vi.fn()} onBookTickets={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByAltText('QR code for ticket VIP-01')).toBeTruthy();
  });
});
