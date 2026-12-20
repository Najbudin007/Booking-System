import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { tiers } from '../../../test/responses';
import { TicketQuantitySelector } from './TicketQuantitySelector';

const [vip, frontRow, ga] = tiers;

describe('TicketQuantitySelector', () => {
  it('adds and removes one ticket at a time', () => {
    const onChange = vi.fn();
    render(<TicketQuantitySelector tier={vip} quantity={2} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add one VIP ticket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove one VIP ticket' }));

    expect(onChange.mock.calls).toEqual([[3], [1]]);
  });

  it('stops at 8, the most the API accepts per tier', () => {
    render(<TicketQuantitySelector tier={vip} quantity={8} onChange={vi.fn()} />);

    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add one VIP ticket' }).disabled).toBe(true);
    expect(screen.getByText('$100.00 each, limit 8 per tier')).toBeTruthy();
  });

  it('stops at what is left when fewer than 8 are available', () => {
    render(<TicketQuantitySelector tier={frontRow} quantity={3} onChange={vi.fn()} />);

    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add one Front Row ticket' }).disabled).toBe(true);
    expect(screen.getByText('Only 3 left')).toBeTruthy();
  });

  it('cannot go below 0, and a sold-out tier cannot be added at all', () => {
    render(<TicketQuantitySelector tier={ga} quantity={0} onChange={vi.fn()} />);

    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Remove one GA ticket' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add one GA ticket' }).disabled).toBe(true);
    expect(screen.getByText('Sold out')).toBeTruthy();
  });
});
