// The frontend's own copy of the response shapes. Nothing is imported from backend/: the
// two projects only share the JSON that goes over /api.

export type Tier = {
  id: number;
  name: string;
  priceCents: number;
  available: number;
  labels: string[];
};

type BookingStatus = 'pending' | 'paying' | 'confirmed' | 'failed' | 'expired';

export type Booking = {
  id: string;
  status: BookingStatus;
  expiresAt: string;
  secondsLeft: number;
  items: { tierId: number; quantity: number; unitPriceCents: number }[];
  tickets: string[];
};

type BookingItemRequest = { tierId: number; quantity: number };

export type PaymentOutcome = 'success' | 'decline';

// Thrown when the API answered with an error status, carrying the API's own message.
// A network failure throws fetch's TypeError instead, so callers can tell the two apart.
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, init);
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, errorMessage(body, response.status));
  }
  return body as T;
}

function errorMessage(body: unknown, status: number): string {
  if (typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string') {
    return body.error;
  }
  return `The server answered ${status}`;
}

export function fetchTickets(): Promise<Tier[]> {
  return request<Tier[]>('/api/tickets');
}

export function createBooking(
  userId: string,
  idempotencyKey: string,
  items: BookingItemRequest[],
): Promise<Booking> {
  return request<Booking>('/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-User-Id': userId, 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({ items }),
  });
}

export function payForBooking(userId: string, bookingId: string, outcome: PaymentOutcome): Promise<Booking> {
  return request<Booking>(`/api/bookings/${bookingId}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-User-Id': userId },
    body: JSON.stringify({ outcome }),
  });
}

export function fetchBooking(userId: string, bookingId: string): Promise<Booking> {
  return request<Booking>(`/api/bookings/${bookingId}`, { headers: { 'X-User-Id': userId } });
}

// Only the bookings that still matter: paid ones, ones being paid, and holds still running.
export function fetchMyBookings(userId: string): Promise<Booking[]> {
  return request<Booking[]>('/api/bookings', { headers: { 'X-User-Id': userId } });
}
