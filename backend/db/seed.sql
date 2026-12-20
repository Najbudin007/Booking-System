INSERT INTO tiers (name, price_cents) VALUES
  ('VIP', 10000),
  ('Front Row', 5000),
  ('GA', 1000);

-- Labels are zero-padded so they sort correctly as text: VIP-01..VIP-10, FR-01..FR-20, GA-001..GA-100.
INSERT INTO tickets (tier_id, label)
SELECT id, 'VIP-' || lpad(n::text, 2, '0')
FROM tiers, generate_series(1, 10) AS n
WHERE name = 'VIP';

INSERT INTO tickets (tier_id, label)
SELECT id, 'FR-' || lpad(n::text, 2, '0')
FROM tiers, generate_series(1, 20) AS n
WHERE name = 'Front Row';

INSERT INTO tickets (tier_id, label)
SELECT id, 'GA-' || lpad(n::text, 3, '0')
FROM tiers, generate_series(1, 100) AS n
WHERE name = 'GA';
