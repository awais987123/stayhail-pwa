# In-app notifications

StayHail's notifications run entirely on our own stack: PostgreSQL, the Fastify API and the apps.
There is no push provider, no paid API and no external service, so there is no per-message cost.

## How it works

```
business action (API route or SQL function: offer, counter, accept, confirm, pay, cancel …)
  └─ DB trigger writes a row in public.notifications                 (migrations 0015, 0017, 0018)
       ├─ one row per recipient and event (unique dedupe_key): retries never duplicate
       └─ pg_notify('stayhail_live', …), delivered only if the transaction commits
            └─ API: one LISTEN connection per process (src/live.ts)
                 └─ GET /v1/notifications/stream  (Server-Sent Events, per signed-in user)
                      └─ app: badge + list update, the booking/offer/request screen reloads,
                         an on-screen banner appears (mobile/src/features/LiveNotifications.tsx)
```

- **Source of truth:** the `public.notifications` table. The live stream only says "something new".
  A client that was offline, or whose stream dropped, reloads from the table when it reconnects
  (the stream's first event, `ready`, carries the unread count).
- **Fallback:** while the stream is down, the apps poll every 30 s (bookings, offers and requests
  every 20 s). While it is up, polling drops to a 2-minute safety net.
- **Reconnects:** after 1, 2, 5, 10, 20, then every 30 s. Reconnection is immediate when the device
  comes back online (web) or the app returns to the foreground (iOS/Android).
- **Several devices:** every open device of the user gets each event. Reading on one device updates
  the badge on the others.
- **App closed:** nothing is delivered. Notifications wait in the database and show (badge and list)
  the next time the app opens. This is **not** background push: a closed app is not woken.
  Background push would need Apple/Google push services (APNs/FCM, free to use) and a native build.

## Events

| Event | Traveller | Host |
|---|---|---|
| Traveller sends a request | – | New traveller request |
| Host sends an offer | New offer for your stay | – |
| Host counters / traveller counters | The host sent a new price | The traveller suggested a price |
| Host declines the traveller's price / withdraws the offer | The host declined your price / withdrew an offer | – |
| Traveller declines an offer / books another stay | – | The traveller declined your offer / booked another stay |
| Traveller accepts | – | Your offer was accepted |
| Host confirms | The host confirmed. Time to pay | – |
| Traveller reports payment | Payment reported | Payment reported |
| StayHail confirms payment | Your booking is confirmed | Payment confirmed (with payout) |
| Cancellation (traveller, host or StayHail) | the other party is told who cancelled | same |
| Payment rejected / refunded | trigger in place; **no backend action creates these states yet** | – |

Notifications contain ids, the booking code, place title, dates, guests and amounts. They never
contain phone numbers, emails, the address, payment references, messages or cancellation reasons.

## Security

- The stream requires a valid access token in the `Authorization` header (never in the URL) and
  closes when that token expires; the app reconnects with a fresh one.
- Each stream receives only its own user's events. `user_id` and `dedupe_key` are never sent.
- Signed-in users can only read their own rows and can only change `read_at`.
- At most `LIVE_MAX_STREAMS_PER_USER` streams per account (default 10); a new one closes the oldest.

## Operations

| Setting | Default | Meaning |
|---|---|---|
| `LIVE_MAX_STREAMS_PER_USER` | 10 | Open streams per account |
| `LIVE_HEARTBEAT_SECONDS` | 25 | Keep-alive comment, so proxies and mobile networks keep the stream open |
| `SHUTDOWN_GRACE_SECONDS` | 8 | On deploy/restart, running requests get this long before connections close |

- **Caddy** passes `text/event-stream` through without buffering; no extra configuration is needed.
- **Connections:** one extra PostgreSQL connection per API process (the listener, named
  `stayhail-live-<pid>` in `pg_stat_activity`). Each open app holds one HTTP connection.
- **Restarts:** streams end with a `bye` event and the apps reconnect within about 2 s. If the
  listener's database connection drops, it reconnects and tells every open stream to reload.
