# Concert ticket booking

An end-to-end booking app for one concert with three ticket tiers: VIP at $100, Front Row at $50 and General Admission (GA) at $10. Users see the available tickets, hold some for 5 minutes, and pay with a simulated card that either succeeds or is declined. Paid tickets appear under **My tickets**, each with a QR code to download and show at the venue. Two users can never book the same ticket, even when they try at the same moment.

- `backend/`: Node.js, Express 5, TypeScript, PostgreSQL through `pg` with plain SQL, Zod for input validation, Vitest for tests
- `frontend/`: React 19, TypeScript, Vite, plain CSS, `qrcode` for the ticket QR codes, Vitest with Testing Library for tests

The two are separate projects, each with its own `package.json`. They only talk over HTTP through `/api`.

## Contents

1. [Quick start](#1-quick-start)
2. [How it works](#2-how-it-works)
3. [Requirements and where they are met](#3-requirements-and-where-they-are-met)
4. [Setup in detail](#4-setup-in-detail)
5. [Trying it out](#5-trying-it-out)
6. [Running the tests](#6-running-the-tests)
7. [Troubleshooting](#7-troubleshooting)
8. [API](#8-api)
9. [How double-booking is prevented](#9-how-double-booking-is-prevented)
10. [Payments and hold expiry](#10-payments-and-hold-expiry)
11. [Global users](#11-global-users)
12. [Design for availability, scale and performance](#12-design-for-availability-scale-and-performance)
13. [Main decisions and trade-offs](#13-main-decisions-and-trade-offs)
14. [Known limits](#14-known-limits)
15. [Project layout](#15-project-layout)

## 1. Quick start

You need **Docker** (with Docker Compose v2) and **Node.js 22.12 or newer**. Ports 5433, 3000 and 5173 must be free. Every command below starts from the repository root, the folder that holds this README.

The app has three parts, and each runs on its own:

| Part | Runs in | Port | Started with |
|---|---|---|---|
| Database (Postgres 17) | Docker, in the background | 5433 | `docker compose up -d` |
| API (backend) | terminal 1 | 3000 | `npm start` in `backend/` |
| UI (frontend) | terminal 2 | 5173 | `npm run dev` in `frontend/` |

### First time, after cloning

```
git clone <repository-url> ticket-booking
cd ticket-booking
```

**1. Start the database.** This creates the tables and the 130 tickets on its first start:
```
docker compose up -d
```

**2. Terminal 1: install, build and start the API.**
```
cd backend
npm ci
npm run build
npm start
```
Wait for `Server listening on http://localhost:3000`.

**3. Terminal 2: install and start the UI.**
```
cd frontend
npm ci
npm run dev
```
Then open **http://localhost:5173**.

`npm ci` installs exactly the versions in `package-lock.json`. It's only needed the first time, and again when a `package.json` changes.

### Every time after that

```
# once: start the database, if it isn't running (check with: docker compose ps)
docker compose up -d

# terminal 1
cd backend
npm start

# terminal 2
cd frontend
npm run dev
```

The data lives in a Docker volume, so stopping and starting Postgres, the API or the UI never deletes bookings. Only `docker compose down -v` does.

### After changing or pulling backend code

The API runs the compiled files in `backend/dist/`, and Node only reads them when it starts. So after any change in `backend/src/`, stop the API (Ctrl+C in terminal 1) and run:
```
cd backend
npm run build
npm start
```
A server that wasn't restarted keeps the old code. A typical sign is a new endpoint answering 404.

The UI doesn't need this. `npm run dev` reloads the page by itself when a file in `frontend/src/` changes.

### Stopping everything

- The API and the UI: press **Ctrl+C** in their terminals.
- The database: `docker compose down`. The data is kept for next time.

If you don't know which terminal a server is running in, find it by its port and stop it by its process id (PID):
```
lsof -i :3000 -i :5173 -sTCP:LISTEN    # the servers on those ports, with their PID
kill <PID>
```

### Running the tests

```
# backend: needs the database running (docker compose up -d)
cd backend
npm test

# frontend: needs nothing else running
cd frontend
npm test
```

## 2. How it works

### The pieces

```
Browser (React)                Express API (Node.js)              PostgreSQL
---------------                ---------------------              ----------
GET  /api/tickets   every 5 s  routes.ts checks the input    -->  tickets: one row per ticket
POST /api/bookings  ---------> with Zod, then one function        bookings, booking_items
POST /api/bookings/:id/pay     runs the SQL in a transaction      (all locks live here)
GET  /api/bookings  (My tickets)
```

- The browser only talks to `/api`. In development, Vite forwards `/api` to the API on port 3000.
- The API servers keep nothing in memory between requests. Every ticket, booking and lock is in Postgres, so the same rules hold with one server or many.
- Users are mocked. The UI sends the chosen name (alice, bob or carol) in an `X-User-Id` header.

### What a booking goes through

```
          Book                 Pay now                 card accepted
 (free) ------> pending ---------------> paying ----------------------> confirmed   tickets sold
                   |                        |
                   |                        +--------------------------> failed      card declined, tickets back on sale
                   |
                   +-----------------------------------------------------> expired     5 minutes passed, tickets back on sale
```

1. **See.** The UI shows every available ticket and the count per tier, and refreshes every 5 seconds.
2. **Hold.** Booking marks specific tickets (for example VIP-03 and VIP-04) as `held` for that user for 5 minutes. Nobody else can take them while they are held.
3. **Pay.** The simulated card either succeeds, and the tickets are sold, or is declined, and they go straight back on sale. Paid tickets show up under My tickets with a QR code each.
4. **Or let it run out.** If the user doesn't pay within 5 minutes, a timer releases the tickets.

### The four ideas that keep it correct

- **Every ticket is its own row,** so "the same ticket" is something the database can lock.
- **Booking locks the rows it takes, inside one transaction.** Two people booking at the same moment get different tickets, or one of them gets a clear "not enough tickets". See [section 9](#9-how-double-booking-is-prevented).
- **Every status change says which status it expects** (`... WHERE status = 'pending'`). If two things try to change the same booking at once, such as a double-click on Pay or a payment racing the expiry timer, exactly one wins. See [section 10](#10-payments-and-hold-expiry).
- **Every booking request carries an idempotency key.** Sending the same request twice, for example after a dropped connection, returns the first booking instead of making a second one.

## 3. Requirements and where they are met

| Requirement from the brief | Where |
|---|---|
| Tiers VIP $100, Front Row $50, GA $10 | `backend/db/seed.sql`: 10 VIP, 20 Front Row and 100 GA tickets, prices in integer cents |
| UI showing all available tickets, plus quantities per tier | `frontend/src/features/tickets/components/` (`TicketList`, `TicketCard`, `TicketAvailability`) lists every available ticket label and the count per tier, refreshed every 5 seconds. Long tiers show the first 12 labels and a "Show N more" button for the rest. API: `GET /api/tickets` |
| UI and API to book 1 or more tickets per tier | `frontend/src/features/booking/components/BookingForm.tsx` (a quantity stepper per tier, total in USD). API: `POST /api/bookings` |
| No double-booking under race conditions | Row locks inside one transaction, see [section 9](#9-how-double-booking-is-prevented). Code comments in `backend/src/bookings/create.ts` and `backend/src/bookings/status.ts`. Proven by parallel tests in `backend/test/concurrency.test.ts` |
| Global users, single currency in USD | Prices always formatted as en-US USD, and the countdown is independent of the user's clock and time zone. See [section 11](#11-global-users) |
| Simulated payment success and failure | `POST /api/bookings/:id/pay` with `{"outcome":"success"}` or `{"outcome":"decline"}`. See [section 10](#10-payments-and-hold-expiry) |
| No auth, mocked users | The user is taken from the `X-User-Id` header. The account menu at the top right of the UI switches between alice, bob and carol |
| 99.99% availability, about 1,000,000 daily users and 50,000 concurrent, booking p95 under 500 ms | Discussed in [section 12](#12-design-for-availability-scale-and-performance). Design only, not implemented |
| Concurrency explained in the README and in code comments | [Section 9](#9-how-double-booking-is-prevented) and [section 10](#10-payments-and-hold-expiry), and the comments in the booking, payment and expiry code |
| Testing | 42 backend tests against a real Postgres database, including parallel race tests, and 25 frontend tests. See [section 6](#6-running-the-tests) |
| Beyond the brief: My tickets | A dashboard of the user's paid tickets, each with a downloadable QR code, plus holds still waiting for payment, which can be resumed. API: `GET /api/bookings`. See [section 5](#5-trying-it-out) |

## 4. Setup in detail

### Prerequisites

| Tool | Version | Check with |
|---|---|---|
| Docker with Compose v2 | any recent | `docker compose version` |
| Node.js | 22.12 or newer | `node -v` |
| npm | comes with Node | `npm -v` |

On Linux, if `docker compose` says "permission denied", run it with `sudo` or add your user to the `docker` group.

### Step 1: start Postgres

```
docker compose up -d
```

This starts Postgres 17 in Docker on **port 5433** (5433 rather than 5432, so it doesn't clash with a locally installed Postgres). On its first start it runs three SQL files from `backend/db/`:
- `schema.sql`: the tables `tiers`, `tickets`, `bookings` and `booking_items`, their constraints and an index
- `seed.sql`: the three tiers and 130 tickets, labelled VIP-01 to VIP-10, FR-01 to FR-20 and GA-001 to GA-100
- `create-test-db.sql`: an empty `tickets_test` database for the automated tests

The data is kept in a Docker volume called `db-data`. The SQL files only run when that volume is empty.

To check that it's up:
```
docker compose ps
```

### Step 2: start the API

```
cd backend
npm ci
npm run build
npm start
```

You should see `Server listening on http://localhost:3000`. The same process also runs the expiry timer, which releases holds older than 5 minutes every 10 seconds.

A quick check from another terminal:
```
curl http://localhost:3000/api/tickets
```

Settings, all optional:

| Variable | Default | Used for |
|---|---|---|
| `PORT` | `3000` | The API port. The frontend's dev proxy expects 3000, so change both if you change it |
| `DATABASE_URL` | `postgres://tickets:tickets@localhost:5433/tickets` | The database the API uses. The tests always use `tickets_test` |

### Step 3: start the UI

```
cd frontend
npm ci
npm run dev
```

Vite prints `Local: http://localhost:5173/`. Open that address.

Vite forwards every `/api` request to `http://localhost:3000` (see `frontend/vite.config.ts`), so the browser only ever talks to one origin and the API needs no CORS setup.

For a production build, run `npm run build` in `frontend/`. It writes static files to `frontend/dist/`. Those files must be served from the same domain as `/api` (or the API given CORS settings), because the dev proxy only exists in development.

### Stopping and resetting

```
docker compose down       # stop Postgres, keep the data
docker compose down -v    # stop Postgres and delete all data; the next "up" starts from the seed again
```

Stop the API and the UI with Ctrl+C in their terminals.

## 5. Trying it out

### In the browser

1. Open http://localhost:5173 in **two windows** (or a normal and a private window). In the second, open the account menu at the top right and choose **Bob**.
2. As **Alice**, press **+** on VIP until it stops at 8 (the per-tier limit). The summary shows $800.00. Click **Book 8 tickets**. Checkout shows the tickets VIP-01 to VIP-08 and a countdown from 5:00.
3. As **Bob**, before his list refreshes, choose 3 VIP and click **Book 3 tickets**. He gets "Booking failed: Not enough VIP tickets". Within 5 seconds his VIP card shows "2 left".
4. As **Alice**, click **Pay now**. A green "Payment complete" screen appears in checkout, and a notification at the top right links to her tickets.
5. Click **View my tickets** (or **My tickets** in the header). Alice sees her totals (8 tickets, $800.00 paid) and one ticket stub per seat, VIP-01 to VIP-08, each with its own QR code and a **Download QR** link that saves a PNG such as `encore-ticket-VIP-01.png`.
6. As **Bob**, book the last 2 VIP and click **Pay with a card that gets declined**. He sees "Payment declined. Your tickets were released.", and both windows show VIP with 2 left again within 5 seconds.
7. To see a hold being resumed, book something, open **My tickets** without paying, and click **Resume checkout** under "Waiting for payment". The checkout comes back with the time that is really left. This also works after reloading the page.
8. To see an expired hold without waiting 5 minutes, book something, then push its deadline into the past:
   ```
   docker compose exec db psql -U tickets -d tickets -c "UPDATE bookings SET expires_at = now() - interval '1 second' WHERE status = 'pending';"
   ```
   Click **Pay now**, and checkout says "Your hold expired". Within 10 seconds the expiry timer puts those tickets back on sale.

On a phone-sized window the booking panel moves below the ticket list, and the ticket stubs stack in one column.

### What the QR code contains

Each ticket's QR code encodes `ENCORE|<booking id>|<ticket label>`, for example `ENCORE|1880eed9-87a9-4161-81a2-c18fbc5d5662|VIP-01`. A scanner at the venue would look the booking up and check that it is `confirmed` and holds that ticket. The booking id is a random UUID, so it can't be guessed, but anyone who sees a screenshot can copy it. Production would sign the code, for example with an HMAC (a keyed hash only the server can produce), and would mark a ticket as used at its first scan.

### With curl

The API is also on port 3000 directly. Tier ids from the seed: 1 is VIP, 2 is Front Row, 3 is GA.

```
# Book 2 VIP and 1 GA as alice
curl -s -X POST http://localhost:3000/api/bookings \
  -H 'Content-Type: application/json' -H 'X-User-Id: alice' -H 'Idempotency-Key: try-1' \
  -d '{"items":[{"tierId":1,"quantity":2},{"tierId":3,"quantity":1}]}'

# Send exactly the same request again: you get the same booking back, not a second one
# (run the command above again)

# Same key, different items: 422
curl -s -X POST http://localhost:3000/api/bookings \
  -H 'Content-Type: application/json' -H 'X-User-Id: alice' -H 'Idempotency-Key: try-1' \
  -d '{"items":[{"tierId":1,"quantity":3}]}'

# Read the booking (use the id from the first response)
curl -s http://localhost:3000/api/bookings/<booking-id> -H 'X-User-Id: alice'

# Pay for it ("success" or "decline")
curl -s -X POST http://localhost:3000/api/bookings/<booking-id>/pay \
  -H 'Content-Type: application/json' -H 'X-User-Id: alice' -d '{"outcome":"success"}'
```

## 6. Running the tests

```
cd backend
npm test
```

The tests run against the real Postgres in Docker, in the separate `tickets_test` database. Before every run they drop and rebuild its tables and seed, so they never depend on earlier runs and never touch the dev data. Test files run one after another, because they share that database. Postgres must be running (`docker compose up -d`).

Expected result:
```
 Test Files  5 passed (5)
      Tests  42 passed (42)
```

| File | What it covers |
|---|---|
| `test/db.test.ts` | The seed counts and prices, and that `withTransaction` rolls back on an error |
| `test/tickets.test.ts` | `GET /api/tickets`: labels and counts, held tickets disappear, sold-out tiers still listed |
| `test/bookings.test.ts` | Holding the right tickets, every 400 case, all-or-nothing when one tier is short, idempotency, reading bookings, 404 for other users, and `GET /api/bookings` listing only paid bookings and live holds |
| `test/concurrency.test.ts` | Requests in parallel: 200 requests for the last 50 tickets, the same key sent 10 times, the same key with different items, mixed tiers running short |
| `test/payments.test.ts` | Success, decline, two parallel payments, 409 and 410 cases, expiry, two timers at once, payment racing expiry |

Type checks for both projects:
```
cd backend && npm run typecheck
cd frontend && npm run typecheck
```

### Frontend tests

```
cd frontend
npm test
```

They render the real components in jsdom (a browser-like document that runs in Node) with Testing Library, and replace `fetch` with a fake, so they need no backend. Expected result:
```
 Test Files  8 passed (8)
      Tests  25 passed (25)
```

| File | What it covers |
|---|---|
| `TicketQuantitySelector.test.tsx` | Plus stops at 8 per tier, or at what is left; minus stops at 0; a sold-out tier can't be added |
| `BookingForm.test.tsx` | The live total; the same idempotency key after a network failure, so a retry can't book twice; a new key once the quantities change |
| `summaryLines.test.ts` | Totals, and that a booking uses the price saved with it, not today's price |
| `Checkout.test.tsx` | Held tickets and countdown; the success screen after paying; 402 shown as declined; 410 shown as expired |
| `useSecondsLeft.test.ts` | The countdown follows real elapsed time and ignores the device clock jumping 3 hours |
| `MyTicketsPage.test.tsx` | The totals; one QR code and one PNG download per paid ticket, with the right contents and file name; Resume checkout; the empty state; Try again after an error |
| `Toast.test.tsx` | Closes itself after 7 seconds; its action runs; errors are announced straight away |
| `currency.test.ts` | Cents shown as en-US dollars |

The QR library is replaced by a fake in these tests, because jsdom has no canvas to draw on. The real QR codes were checked in headless Chrome against the production build. The same run covered prices and totals, the 8-per-tier limit, switching user, booking and paying, a declined card, a sold-out tier, a 409 when another user takes the tickets first, an expired hold, a retry after a network failure, the notifications, My tickets, and resuming a hold.

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| `npm test` fails with `database "tickets_test" does not exist` | The Docker volume was created before `create-test-db.sql` ran. Run `docker compose down -v` and then `docker compose up -d`. This deletes the dev data |
| `connect ECONNREFUSED 127.0.0.1:5433` | Postgres isn't running. Run `docker compose up -d` and check with `docker compose ps` |
| `port is already allocated` from Docker | Something else uses port 5433. Stop it, or change the left-hand port in `docker-compose.yml` and set `DATABASE_URL` to match (the tests expect 5433) |
| `EADDRINUSE` on 3000 or 5173 | Another process uses the port, often an API or UI started earlier in another terminal. Find and stop it as in [stopping everything](#stopping-everything). The UI's proxy expects the API on 3000 |
| npm warns `EBADENGINE`, or Vite or Vitest refuses to start | Node is older than 22.12. Install a newer Node (for example with `nvm install 22`) |
| The UI says "Could not load tickets" | The API isn't running on port 3000. Start it as in step 2 |
| My tickets says "Could not load your bookings" while the ticket list works | The API on port 3000 is an older build without `GET /api/bookings`. Restart it as in [after changing or pulling backend code](#after-changing-or-pulling-backend-code) |
| Every ticket looks sold out after a lot of manual testing | Holds are released 5 minutes after booking. To start clean straight away, run `docker compose down -v` and then `docker compose up -d` |

## 8. API

Users are mocked: the user is whatever the `X-User-Id` header says. Money is always in integer cents (10000 means $100.00). Times are ISO 8601 in UTC.

| Endpoint | Headers | Body | Does |
|---|---|---|---|
| `GET /api/tickets` | none | none | Every tier with its price, the number available and the available labels. Sold-out tiers are included with 0 |
| `POST /api/bookings` | `X-User-Id`, `Idempotency-Key` | `{"items":[{"tierId":1,"quantity":2}]}` | Holds the tickets for 5 minutes and returns the booking (201) |
| `GET /api/bookings` | `X-User-Id` | none | This user's bookings that still matter, newest first: `confirmed`, `paying`, and `pending` holds that haven't run out. Used by My tickets |
| `GET /api/bookings/:id` | `X-User-Id` | none | The booking, if it belongs to this user |
| `POST /api/bookings/:id/pay` | `X-User-Id` | `{"outcome":"success"}` or `{"outcome":"decline"}` | Simulated payment. Returns the confirmed booking (200) |

Rules for a booking request: 1 to 8 tickets per tier, each tier at most once, at least one item. The `Idempotency-Key` is any string up to 100 characters. The frontend sends a UUID.

A booking looks like this:
```json
{
  "id": "5bc7cc0a-cec1-4b69-a6b3-7683abccf84f",
  "status": "pending",
  "expiresAt": "2026-12-20T11:39:31.783Z",
  "secondsLeft": 300,
  "items": [{ "tierId": 1, "quantity": 2, "unitPriceCents": 10000 }],
  "tickets": ["VIP-01", "VIP-02"]
}
```
`status` is one of `pending`, `paying`, `confirmed`, `failed` or `expired`. `tickets` is empty once a booking's tickets are released. `items` always stays, as a record of what was asked for and at what price.

| Status code | When |
|---|---|
| 400 | Bad input: an unknown tier, a tier listed twice, a quantity outside 1 to 8, a missing header, a body that isn't valid JSON, an id that isn't a UUID. The response names the field that failed |
| 402 | Payment declined. The tickets go back on sale |
| 404 | No such booking for this user. Someone else's booking gets the same answer, so ids can't be probed |
| 409 | Not enough tickets, payment already in progress, or the booking already failed |
| 410 | The hold expired |
| 422 | The idempotency key was already used with different items |

Errors always look like `{"error": "Not enough VIP tickets"}`.

Sending the same `Idempotency-Key` with the same items again returns the original booking, with the same status code, and holds nothing extra.

## 9. How double-booking is prevented

### The data model

Every ticket is its own row in `tickets`, so "the same ticket" is a real row that Postgres can lock. A ticket is `available`, `held` or `sold`. A CHECK constraint in `backend/db/schema.sql` makes the database refuse any ticket that is `available` but attached to a booking, or `held` or `sold` without one. So even a bug in the application can't produce that state.

### The booking transaction

A booking is one short transaction at Postgres's default isolation level, READ COMMITTED (`createBooking` and `holdTickets` in `backend/src/bookings/create.ts`):

1. **Read the requested tiers** and their current prices. An unknown tier is a 400.
2. **Insert the booking row** with `ON CONFLICT (user_id, idempotency_key) DO NOTHING`.
   - If no row was inserted, the key was used before. The app returns that existing booking, or a 422 if the items differ.
   - If two requests with the same key arrive together, the unique index makes the second one wait until the first commits or rolls back. So only one booking can ever exist per key.
3. **Pick and lock free tickets**, for each tier:
   ```sql
   SELECT id FROM tickets
   WHERE tier_id = $1 AND status = 'available'
   ORDER BY id
   LIMIT $2
   FOR UPDATE SKIP LOCKED
   ```
   - `FOR UPDATE` locks the selected rows until the transaction ends, so no other booking can take them.
   - `SKIP LOCKED` makes other bookings pass over those locked rows instead of waiting. People booking at the same moment get different tickets in parallel, instead of queueing.
4. **If fewer tickets were found than requested, throw.** The whole transaction rolls back. No ticket stays half-held, even for the other tiers in the same request. The booking row disappears too, so the same idempotency key can be retried. The response is 409.
5. **Mark the tickets held** with:
   ```sql
   UPDATE tickets SET status = 'held', booking_id = $1
   WHERE id = ANY($2) AND status = 'available'
   ```
   and check that the number of changed rows matches. This is a second safety net. If the lock above were ever removed, two transactions could pick the same rows. The second UPDATE would then wait for the first, re-check `status = 'available'` after the first commits, find it false, and change nothing. That becomes a 409 instead of a double-booking.
6. **Save the booking items** with the price at that moment, then commit.

### Example: two users want the last VIP ticket

Alice and Bob both press Book for 1 VIP at the same moment. Only VIP-10 is left.

| Step | Alice's transaction | Bob's transaction |
|---|---|---|
| 1 | `BEGIN`, insert her booking row | `BEGIN`, insert his booking row |
| 2 | `SELECT ... FOR UPDATE SKIP LOCKED` finds VIP-10 and locks it | |
| 3 | | The same `SELECT` reaches VIP-10, sees it is locked, skips it, and finds no other row |
| 4 | `UPDATE` VIP-10 to `held`, save the items | Found 0 of the 1 he asked for, so it throws. `ROLLBACK` removes his booking row. He gets 409 "Not enough VIP tickets" |
| 5 | `COMMIT`. She gets 201 with VIP-10, held for 5 minutes | |

Whichever transaction locks VIP-10 first gets it, and the other finds nothing left to take. Because of `SKIP LOCKED`, Bob gets his answer straight away instead of waiting for Alice's transaction to finish. His rollback leaves nothing behind, so he can try again or pick another tier.

If Alice's transaction failed after step 2 and rolled back, VIP-10 would be free again, but Bob would already have been told "not enough". That is the brief undersell described in [known limits](#14-known-limits). It can never go the other way: two bookings can't both hold VIP-10.

### Why the idempotency key

An idempotency key is a value the client sends so that repeating a request has the same effect as sending it once. Picture Alice pressing Book on a train: the request reaches the server and her tickets are held, but the response is lost when the connection drops. She presses Book again. Without a key, she would now hold two sets of tickets. With it, the server sees the same user and key and returns the booking it already made.

The frontend makes one key (a random UUID) per booking attempt. It keeps that key when a request fails, so a retry is safe, and makes a new one when the user changes the quantities, because that is a different booking.

### Lock order

The booking row is always written or locked before its ticket rows, everywhere in the code. A consistent lock order means two transactions can never end up waiting for each other (a deadlock).

### Why this approach

- **Row locks, not an in-memory lock.** The lock lives in the database, so it works the same with one API server or many.
- **Locks at READ COMMITTED, not SERIALIZABLE.** SERIALIZABLE would also be correct, but it reports conflicts as errors that the app would have to retry. Explicit locks are visible in the SQL and need no retry loop.
- **Availability is never checked in validation.** Zod only checks the request's shape. Whether tickets are free is only true inside the transaction, while the rows are locked. Any earlier check could be out of date a millisecond later.

### Evidence

The tests in `backend/test/concurrency.test.ts` send requests in parallel against the real server and database:
- 200 parallel requests for the last 50 GA tickets: exactly 50 succeed, all with different tickets, and 150 get 409.
- The same idempotency key sent 10 times at once makes exactly one booking.
- The same key with two different item lists at once: one booking, and the other list gets 422.
- 15 parallel requests for 2 VIP and 3 GA each, with only 10 VIP: every surviving booking holds exactly what it asked for, and no failed request leaves GA tickets held.

The whole suite passed 10 runs in a row.

As an experiment, run locally and then reverted, both the lock and the `status = 'available'` condition were removed. All 200 of the 200 requests "succeeded" for 50 tickets, and 158 of those bookings ended up holding no ticket, because later bookings overwrote them. With only the lock removed, the condition still prevented any double-booking, but only 36 of the 50 tickets were sold.

## 10. Payments and hold expiry

Payment is simulated: the request says whether the card succeeds or is declined, and the "provider" call waits 100 ms to behave like a real network call. The code is in `backend/src/payments/pay.ts` and `backend/src/bookings/status.ts`.

### Paying

1. **Claim the booking** with one conditional UPDATE:
   ```sql
   UPDATE bookings SET status = 'paying'
   WHERE id = $1 AND user_id = $2 AND status = 'pending' AND expires_at > now()
   ```
   Of two double-clicks, only one changes the row. Postgres row-locks the booking for the first UPDATE, and the second re-checks and finds `paying`. Only the request that claimed the booking goes on to charge the card, so a card is never charged twice.
2. **If the claim failed**, answer by the booking's current status:
   - `confirmed`: return the booking (200, and nothing is charged)
   - `paying`: 409
   - `failed`: 409
   - `expired`, or still `pending` but past its deadline: 410
3. **Charge the card with no transaction open.** A slow provider never holds database locks or a connection.
4. **Record the result** in a new short transaction:
   - success: the booking becomes `confirmed` and its tickets `sold`
   - decline: the booking becomes `failed` and its tickets go back to `available`, and the response is 402

### Expiry

A timer in `backend/src/index.ts` calls `releaseExpiredHolds` every 10 seconds. It finds `pending` bookings past their `expires_at` and releases each one: the booking becomes `expired` and its tickets go back on sale.

The deadline doesn't depend on the timer. The payment claim checks `expires_at > now()` itself, so an expired hold can never be paid for, even if the timer is late.

### Why payment and expiry can't both win

Every status change is an UPDATE that only moves a booking out of the status it expects (`WHERE status = 'pending'`, `WHERE status = 'paying'`). If a payment and the timer reach the same booking at the same moment, Postgres lets one UPDATE go first. The other re-checks the committed row, sees the status has changed, and changes nothing. The same holds when several servers run the timer at once. The tests force this race 20 times per run and check that there is exactly one winner every time, with the tickets matching the winner.

## 11. Global users

- **One currency.** Prices are stored in integer cents and always shown as USD in the en-US format (`Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })`), whatever the browser's locale. A user in Germany sees `$800.00`, not `800,00 $`.
- **Time zones and wrong clocks.**
  - All times are stored as `timestamptz` and sent as UTC.
  - The hold deadline is calculated on the database's clock (`now() + interval '5 minutes'`), never on a server's or a user's clock.
  - The API also returns `secondsLeft`, worked out on the database clock. The browser counts down from that using `performance.now()`, which ignores the device's date, time and time zone.
  - A user whose computer clock is hours off still sees the correct time left. This was checked in a headless browser with the clock moved 3 hours ahead and the time zone set to UTC+14: the countdown showed 5:00.
- **Same rules everywhere.** The server enforces the deadline, so a user can never pay for a hold that has run out, whatever their device shows.
- How the design would serve users far from the servers is covered in the next section.

## 12. Design for availability, scale and performance

The brief asks for these targets to be discussed, not built. **Nothing in this section is implemented or measured. It describes how the current design would be extended.** The parts of the current design that make this possible are already in place: stateless API servers, all locking and state in Postgres, and short booking transactions with no external calls inside.

### Scale: about 1,000,000 daily users, about 50,000 at the same time

- **Reads are the big number.** 50,000 users refreshing availability every 5 seconds is about 10,000 requests a second. Those should be answered from a CDN or a Redis cache that is 1 to 2 seconds old, so Postgres handles roughly one availability query a second, not 10,000. A slightly old count is safe, because the booking transaction re-checks under a lock. For large venues the response would carry counts only, not every label.
- **Why polling, and not pushing updates.** The UI asks for availability every 5 seconds rather than having the server push every change (with Server-Sent Events or WebSockets). The count on screen is only a hint. The booking transaction is the real check, so a count that is a few seconds old can cause a 409, never a double-booking. Polling keeps the API servers stateless and lets a CDN answer most requests. Express also sends an ETag, so when nothing has changed the server answers 304 Not Modified with no body. Pushing would mean holding 50,000 connections open, telling every server about each change (for example with Postgres `LISTEN/NOTIFY` or Redis pub/sub), and handling reconnects. That cost becomes worth it with a live seat map, where users pick exact seats. A cheap step before that is to pause polling while the browser tab is hidden.
- **Writes are much smaller.** Even if all 50,000 tried to book within one minute, that's about 830 booking transactions a second. Each is a handful of short statements on indexed rows, within what a single well-sized Postgres primary can handle.
- **Stateless API servers.** They keep nothing in memory, so they scale out behind a load balancer. PgBouncer in front of Postgres keeps the number of database connections small as servers are added.
- **Hot on-sales.** For a very popular event, a virtual waiting room would let buyers in at a rate the database handles comfortably, instead of letting everyone race at once.
- **Background work.** At this size, expiry would run as one scheduled job rather than in every API server, with an index on pending bookings by `expires_at`.

### Availability: 99.99%

- 99.99% allows about **52 minutes of downtime a year**.
- **API:** at least two instances in each of several availability zones, behind a load balancer with health checks. Losing a server or a whole zone doesn't stop service.
- **Database:** a Postgres primary with a **synchronous** standby in another zone and automatic failover (for example Patroni, or a managed service such as Amazon RDS Multi-AZ). Synchronous matters: with an asynchronous replica, a failover could lose the last few committed bookings, and those tickets could be sold again.
- **Deploys** roll out a few instances at a time, with database changes made backward compatible first, so a release never needs downtime.
- **Graceful degradation.** If the cache is unavailable, reads fall back to a read replica. If the payment provider is down, holds still work and payments can be retried until the hold expires.

### Performance: booking requests under 500 ms at p95

- **What a booking costs today:** one HTTP round trip from the client and one short transaction of a few indexed statements. There's no payment call and no other external call inside it. So the time is mostly the network distance to the server.
- **Global users:** reads such as availability are cached close to the user (CDN edge locations). Writes for an event go to that event's single home region, so there's one source of truth for its tickets and no cross-region locking. A user far from the home region pays one long-distance round trip, typically 100 to 300 ms, which leaves room under 500 ms.
- **Keeping the database fast:** the partial index on available tickets per tier keeps the ticket lookup small as tickets sell. `SKIP LOCKED` means concurrent bookings don't queue behind each other's locks. PgBouncer avoids connection setup cost on every request.
- **Watching it:** p95 latency per endpoint, lock waits and connection pool usage would be monitored, with alerts before the target is at risk.

## 13. Main decisions and trade-offs

| Decision | Why | Trade-off |
|---|---|---|
| One row per ticket | "The same ticket" becomes something that can be locked and shown (VIP-03) | More rows than a counter per tier. For pure GA a counter would be cheaper |
| `FOR UPDATE SKIP LOCKED` | Parallel bookings take different tickets without queueing | Can briefly undersell when a transaction holding the last tickets rolls back |
| READ COMMITTED with explicit locks | The protection is visible in the SQL, and there are no retry loops | You have to know which rows to lock |
| Idempotency through a unique constraint, in the same transaction | The key and the booking always commit together | The key is unique per user only, which is the intent |
| Conditional UPDATEs for status changes | Payment, expiry and multiple timers race safely with one statement each | Needs every status change to name the status it expects |
| No transaction during the card charge | A slow provider never holds locks | A crash mid-charge leaves a booking in `paying` (see known limits) |
| Zod checks shape only | Availability can only be known inside the transaction | Two layers of checks to understand |
| Code grouped by feature, SQL next to the logic | A lock only means something inside its transaction, so it stays visible there | `bookings/create.ts` does what a service layer would do, without the layer |
| Plain SQL with `pg`, no ORM | Locking clauses are explicit and easy to read | More SQL written by hand |
| Separate frontend and backend projects, no shared types | They depend only on the HTTP contract | The frontend's response types are a hand copy |
| Poll availability every 5 s instead of pushing changes | The count is only a hint, because the booking transaction re-checks under a lock. Polling keeps servers stateless and is easy to cache | Counts can be up to 5 s old, which can give a 409 the user didn't expect. For a live seat map, Server-Sent Events would be better |
| QR code made in the browser from the booking id and ticket label | No secret to manage and no image endpoint; works for downloading straight away | Not signed, so a copied code looks real until it's scanned against the database |
| `listBookings` calls `getBooking` once per booking | One definition of what a booking looks like, shared by both endpoints | Three small queries per booking. Fine for a handful per user; a user with hundreds would need one joined query |
| Vite dev proxy instead of CORS | One origin in the browser, no CORS configuration | Production needs the UI and `/api` under one domain, or CORS |
| Tests against a real Postgres | Row locks and SKIP LOCKED only behave like this in Postgres | Tests need Docker running |

## 14. Known limits

- **Brief undersell.** `SKIP LOCKED` can report "not enough tickets" while another transaction holds the last tickets and then rolls back. It can undersell for a moment, but never oversell. The user retries.
- **Two large requests can both lose.** Two requests racing for the last few tickets can each lock some and both fail. The user retries.
- **A crash during payment leaves a booking in `paying`,** with its tickets held. Production would need a job that asks the payment provider what happened, then confirms or releases, plus idempotency keys on the provider call itself.
- **Expired tickets wait up to 10 seconds** before going back on sale. Paying is refused at the deadline itself, whatever the timer is doing.
- **Mocked users.** The user id is trusted from a header, and one user could hold many tickets by using many keys. Production needs real authentication and a per-user limit.
- **The frontend's types are a hand copy** of the API's JSON, so a renamed field would only show up at runtime. The frontend tests use the same hand-written shapes, so they wouldn't catch that either.
- **The QR codes are not signed,** and nothing marks a ticket as used. See [what the QR code contains](#what-the-qr-code-contains).
- **My tickets loads when it is opened** and doesn't refresh by itself. A payment made in another tab shows up the next time the page is opened.
- **One concert only,** as the brief allows.

## 15. Project layout

```
docker-compose.yml        Postgres 17 on port 5433, runs backend/db/*.sql on first start
backend/
  db/
    schema.sql            tables, constraints, partial index
    seed.sql              tiers and 130 tickets
    create-test-db.sql    creates the empty tickets_test database
  src/
    index.ts              starts the server and the 10-second expiry timer
    app.ts                Express app, routers, error handler
    shared/db.ts          connection pool, withTransaction
    shared/errors.ts      HttpError, an error that carries a status code
    tickets/              GET /api/tickets (getAvailableTickets)
    bookings/
      routes.ts           POST /api/bookings, GET /api/bookings, GET /api/bookings/:id
      schemas.ts          Zod schemas for input
      create.ts           createBooking, holdTickets, getBooking, listBookings
      status.ts           claimForPayment, confirmBooking, releaseBooking
      expiry.ts           releaseExpiredHolds
    payments/
      routes.ts           POST /api/bookings/:id/pay
      schemas.ts          Zod schema for the payment outcome
      pay.ts              payForBooking, chargeCard (simulated)
  test/                   Vitest tests against the tickets_test database
frontend/
  vite.config.ts          dev proxy from /api to http://localhost:3000
  src/
    app/                  main.tsx mounts App; App.tsx holds the user, the page, the booking and the notification
    components/ui/        Button, Card, Badge, Alert, Spinner, Toast (notification)
    components/layout/    Header (Book tickets and My tickets), UserMenu (mocked user switcher), Footer
    features/tickets/     TicketList, TicketCard, TicketAvailability; useTickets polls every 5 seconds
    features/booking/     BookingForm (idempotency key per attempt), TicketQuantitySelector, BookingSummary; summaryLines.ts (totals)
    features/checkout/    Checkout (pay and decline, success screen); useSecondsLeft countdown
    features/my-tickets/  MyTicketsPage, TicketStats, HeldBookingCard, PaidBookingCard, TicketPass; useMyBookings, useTicketQr
    services/api.ts       fetch calls and response types
    utils/                currency.ts (USD formatting), countdown.ts (m:ss)
    test/                 test setup and shared fake responses; each *.test.tsx sits next to the code it tests
    styles/               variables.css (design tokens), globals.css (base rules)
```

Good places to start reading: `backend/src/bookings/create.ts` (booking and the locks), `backend/src/bookings/status.ts` (payment and expiry transitions), and `backend/test/concurrency.test.ts` (the race tests).
# Booking-System
