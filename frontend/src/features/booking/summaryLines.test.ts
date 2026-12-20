import { describe, expect, it } from 'vitest';
import { booking, tiers } from '../../test/responses';
import { bookingLines, totalCents } from './summaryLines';

describe('summaryLines', () => {
  it('adds up quantity times unit price for every line', () => {
    expect(
      totalCents([
        { tierId: 1, tierName: 'VIP', quantity: 3, unitPriceCents: 10000 },
        { tierId: 3, tierName: 'GA', quantity: 2, unitPriceCents: 1000 },
      ]),
    ).toBe(32000);
    expect(totalCents([])).toBe(0);
  });

  it("uses the price saved with the booking, not the tier's price today", () => {
    const repriced = tiers.map((tier) => ({ ...tier, priceCents: 1 }));

    const lines = bookingLines(booking(), repriced);

    expect(lines).toEqual([
      { tierId: 1, tierName: 'VIP', quantity: 2, unitPriceCents: 10000 },
      { tierId: 3, tierName: 'GA', quantity: 1, unitPriceCents: 1000 },
    ]);
    expect(totalCents(lines)).toBe(21000);
  });

  it('still names a tier the ticket list does not know yet', () => {
    expect(bookingLines(booking({ items: [{ tierId: 9, quantity: 1, unitPriceCents: 500 }] }), [])[0].tierName).toBe(
      'Tier 9',
    );
  });
});
