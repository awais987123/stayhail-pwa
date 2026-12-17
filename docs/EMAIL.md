# Email (sign-in codes)

StayHail sends three emails, all plain text with no tracking:
- sign-in code;
- email verification;
- password reset.

They go through any standard SMTP server using Nodemailer (`backend/src/mail.ts`). No email SDK or paid
API is involved. A free SMTP plan such as Brevo's is enough at launch: check Brevo's current daily limit
against your expected sign-ins.

## Production settings (`deploy/.env` on the server only, never in git)

```
MAIL_FROM="StayHail <no-reply@your-domain>"   # an address on a domain verified with the provider
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_SECURE=false            # 587 uses STARTTLS; set true only for port 465
SMTP_USER=<Brevo SMTP login>
SMTP_PASS=<Brevo SMTP key>   # an SMTP key, not your Brevo account password
SMTP_REQUIRE_TLS=true        # refuse to send unless the connection is encrypted
SMTP_TIMEOUT_SECONDS=15      # give up on an unresponsive server
```

`deploy/.env` is git-ignored (`deploy/.gitignore`). Keep a copy in your password manager.

## What the API enforces

| Situation | Behaviour (tested 15 Dec against the production build) |
|---|---|
| `MAIL_TRANSPORT` not `smtp`, no `SMTP_HOST`, `SMTP_USER` without `SMTP_PASS`, or `MAIL_FROM` on `localhost` / `example.com` | the API **refuses to start** and says which setting is wrong |
| Mail server down or unreachable at startup | the API starts (so the rest of the app works) and logs `SMTP connection check failed`. Check the logs after every deploy |
| Mail server does not offer TLS while `SMTP_REQUIRE_TLS=true` | nothing is sent; the user gets **503** `email_unavailable` ("try again in a few minutes"); the reason is logged on the server only |
| Mail server accepts but never answers | the request fails after `SMTP_TIMEOUT_SECONDS` (measured 5.1 s with 5 s) with the same 503. Before this change, Nodemailer's defaults applied: 30 s for the greeting, 2 min to connect |
| Too many code requests | 5 per minute per IP on `/auth/otp` (429), plus limits on wrong codes and resend cooldown (covered by the test suites) |

SMTP errors and credentials are never included in API responses.

## Brevo setup (free)

1. Create a Brevo account.
2. **Senders, domains & dedicated IPs → Domains:** add your domain and create the DNS records Brevo shows
   (DKIM and the Brevo code; update SPF to include Brevo). Add a DMARC record (`_dmarc`, e.g.
   `v=DMARC1; p=none; rua=mailto:you@your-domain`) so mailbox providers trust the mail.
3. **SMTP & API → SMTP:** copy the login and generate an SMTP key.
4. Put the values in `deploy/.env` (above), then `docker compose up -d api`.
5. `docker compose logs api | grep -i smtp`: there should be **no** "SMTP connection check failed".
6. Sign in to the app with a real mailbox you own. Check that:
   - the code arrives within a minute;
   - the sender is `MAIL_FROM`;
   - it is not in spam. If it is, check the DNS records in Brevo's domain page.

Outbound port 587 is normally open on Contabo. If the check fails with a timeout, test from the server:
`nc -vz smtp-relay.brevo.com 587`.

## Not tested

Real delivery to a real mailbox: no provider credentials exist on this development PC. Do step 6 on
staging before inviting users.
