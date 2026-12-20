import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Toast } from './Toast';

describe('Toast', () => {
  it('closes by itself after 7 seconds', () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(<Toast toast={{ id: 1, tone: 'success', title: 'Payment complete', message: 'Done.' }} onClose={onClose} />);

    expect(screen.getByRole('status').textContent).toContain('Payment complete');
    act(() => vi.advanceTimersByTime(6999));
    expect(onClose).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('runs its action and then closes', () => {
    const onClose = vi.fn();
    const onClick = vi.fn();
    render(
      <Toast
        toast={{ id: 1, tone: 'success', title: 'Paid', message: 'Done.', action: { label: 'View my tickets', onClick } }}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'View my tickets' }));

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('announces errors straight away', () => {
    render(<Toast toast={{ id: 1, tone: 'error', title: 'Could not open checkout', message: 'Try again.' }} onClose={vi.fn()} />);

    expect(screen.getByRole('alert').textContent).toContain('Could not open checkout');
  });
});
