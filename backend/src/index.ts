import { app } from './app.js';
import { releaseExpiredHolds } from './bookings/expiry.js';

const port = Number(process.env.PORT ?? 3000);

// A hold can outlive its 5 minutes by at most this long before its tickets are back on
// sale. Payment doesn't depend on the timer: claimForPayment refuses an expired hold itself.
const expiryCheckIntervalMs = 10_000;

app.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`);
});

setInterval(() => {
  // Handled here because a rejected promise from a timer has no Express error handler to
  // reach, and an unhandled rejection would stop the whole server. The next tick retries.
  releaseExpiredHolds()
    .then((released) => {
      if (released > 0) {
        console.log(`Released ${released} expired hold(s)`);
      }
    })
    .catch((error: unknown) => {
      console.error('Releasing expired holds failed', error);
    });
}, expiryCheckIntervalMs);
