CREATE TABLE tiers (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        text    NOT NULL UNIQUE,
  price_cents integer NOT NULL CHECK (price_cents >= 0)
);

-- user_id is plain text because users are mocked: it comes from the X-User-Id header.
CREATE TABLE bookings (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         text        NOT NULL,
  status          text        NOT NULL
                  CHECK (status IN ('pending', 'paying', 'confirmed', 'failed', 'expired')),
  idempotency_key text        NOT NULL,
  expires_at      timestamptz NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  -- A retried request with the same key finds the existing booking instead of creating a second one.
  UNIQUE (user_id, idempotency_key)
);

-- One row per physical ticket, so "the same ticket" is a row that can be locked.
CREATE TABLE tickets (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tier_id    integer NOT NULL REFERENCES tiers (id),
  label      text    NOT NULL UNIQUE,
  status     text    NOT NULL DEFAULT 'available'
             CHECK (status IN ('available', 'held', 'sold')),
  booking_id uuid    REFERENCES bookings (id),
  -- Last line of defence: even buggy application code cannot leave a ticket that is
  -- "available" but still attached to a booking, or held/sold with no booking.
  CHECK ((status = 'available') = (booking_id IS NULL))
);

-- Booking only ever searches available tickets of one tier, and that set shrinks as tickets sell.
CREATE INDEX tickets_available_by_tier ON tickets (tier_id) WHERE status = 'available';

-- Keeps what was asked for and at what price, even after the tickets are released.
CREATE TABLE booking_items (
  booking_id       uuid    NOT NULL REFERENCES bookings (id),
  tier_id          integer NOT NULL REFERENCES tiers (id),
  quantity         integer NOT NULL CHECK (quantity > 0),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0),
  PRIMARY KEY (booking_id, tier_id)
);
