import { describe, expect, it } from 'vitest';
import { formatUsd } from './currency';

describe('formatUsd', () => {
  it('turns integer cents into en-US dollars', () => {
    expect(formatUsd(10000)).toBe('$100.00');
    expect(formatUsd(123456)).toBe('$1,234.56');
    expect(formatUsd(0)).toBe('$0.00');
  });
});
