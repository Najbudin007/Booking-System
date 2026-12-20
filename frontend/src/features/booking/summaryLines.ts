import type { Booking, Tier } from '../../services/api';

export type SummaryLine = {
  tierId: number;
  tierName: string;
  quantity: number;
  unitPriceCents: number;
};

// The one place a total is worked out, so the booking form, checkout and My tickets can't disagree.
export function totalCents(lines: SummaryLine[]): number {
  return lines.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0);
}

// Uses the price saved with the booking, not today's tier price, so a booking always shows what it cost.
export function bookingLines(booking: Booking, tiers: Tier[]): SummaryLine[] {
  return booking.items.map((item) => ({
    tierId: item.tierId,
    tierName: tiers.find((tier) => tier.id === item.tierId)?.name ?? `Tier ${item.tierId}`,
    quantity: item.quantity,
    unitPriceCents: item.unitPriceCents,
  }));
}
