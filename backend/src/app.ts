import express, { type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import { bookingsRouter } from './bookings/routes.js';
import { paymentsRouter } from './payments/routes.js';
import { HttpError } from './shared/errors.js';
import { ticketsRouter } from './tickets/routes.js';

// Kept apart from index.ts so tests can start the app on a free port of their own, and
// without the expiry timer running behind their backs.
export const app = express();

app.use(express.json());
app.use(ticketsRouter);
app.use(bookingsRouter);
app.use(paymentsRouter);

// Express treats a middleware as an error handler only when it takes four parameters,
// so _req and _next must stay even though they are unused. Express 5 also sends a
// rejected promise from an async route here, so routes need no try/catch.
function handleError(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (error instanceof ZodError) {
    res.status(400).json({
      error: 'Invalid request',
      issues: error.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        message: issue.message,
      })),
    });
    return;
  }
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  // express.json() throws a SyntaxError when the body isn't valid JSON.
  if (error instanceof SyntaxError) {
    res.status(400).json({ error: 'Request body is not valid JSON' });
    return;
  }
  console.error(error);
  // The real error stays in the server log. Its message can contain SQL or internal details.
  res.status(500).json({ error: 'Internal server error' });
}

app.use(handleError);
