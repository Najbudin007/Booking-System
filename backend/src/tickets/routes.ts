import { Router } from 'express';
import { getAvailableTickets } from './availability.js';

export const ticketsRouter = Router();

ticketsRouter.get('/api/tickets', async (_req, res) => {
  res.json(await getAvailableTickets());
});
