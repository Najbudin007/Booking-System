import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useSecondsLeft } from './useSecondsLeft';

describe('useSecondsLeft', () => {
  it("counts down from the server's number and ignores the device clock", () => {
    vi.useFakeTimers();
    let monotonicMs = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => monotonicMs);
    const { result } = renderHook(() => useSecondsLeft(300));
    expect(result.current).toBe(300);

    // The wall clock jumps three hours ahead, but no real time passes: nothing changes.
    vi.setSystemTime(Date.now() + 3 * 60 * 60 * 1000);
    act(() => vi.advanceTimersByTime(250));
    expect(result.current).toBe(300);

    monotonicMs += 5000;
    act(() => vi.advanceTimersByTime(250));
    expect(result.current).toBe(295);

    monotonicMs += 10 * 60 * 1000;
    act(() => vi.advanceTimersByTime(250));
    expect(result.current).toBe(0);
  });
});
