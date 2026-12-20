import type { Booking } from '../services/api';

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

export function booking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: '00d5b52c-1111-4222-8333-444455556666',
    status: 'pending',
    expiresAt: '2026-12-20T12:05:00.000Z',
    secondsLeft: 300,
    items: [
      { tierId: 1, quantity: 2, unitPriceCents: 10000 },
      { tierId: 3, quantity: 1, unitPriceCents: 1000 },
    ],
    tickets: ['GA-001', 'VIP-01', 'VIP-02'],
    ...overrides,
  };
}

export const tiers = [
  { id: 1, name: 'VIP', priceCents: 10000, available: 10, labels: ['VIP-01', 'VIP-02', 'VIP-03'] },
  { id: 2, name: 'Front Row', priceCents: 5000, available: 3, labels: ['FR-01', 'FR-02', 'FR-03'] },
  { id: 3, name: 'GA', priceCents: 1000, available: 0, labels: [] },
];
