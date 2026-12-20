// Fixed to en-US and USD on purpose: every user sees the same currency and format,
// whatever their browser's locale. Prices travel as integer cents.
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function formatUsd(cents: number): string {
  return usd.format(cents / 100);
}
