import { useEffect, useState } from 'react';

// Counts down from the server's secondsLeft using performance.now(), which measures time since
// the page loaded and ignores the device's wall clock. A device set to the wrong time, date or
// time zone still shows the right time left.
export function useSecondsLeft(secondsLeftAtReceipt: number): number {
  const [receivedAt] = useState(() => performance.now());
  const [now, setNow] = useState(receivedAt);

  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(timer);
  }, []);

  return Math.max(0, Math.ceil(secondsLeftAtReceipt - (now - receivedAt) / 1000));
}
