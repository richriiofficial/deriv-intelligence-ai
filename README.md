# Deriv Intelligence AI

Demo-only market research workspace. Milestone 1: foundation.

## Run locally

```sh
npm ci
npm run dev
npm run build
```

## Recovery provenance

This repository restores the working initial Vite dashboard from the 2026-12-27
Vercel production deployment. The package definition and main JavaScript were
recovered from the deployment source; the complete HTML and stylesheet were
recovered from the published build. Asset references were converted back into
Vite source entry points. The stylesheet is the compiled, minified equivalent,
not a byte-for-byte copy of the earlier authoring file.

This is a static foundation. No verified market feed, authorization, strategy
execution, journal persistence, or real-money orders are implemented. Do not
treat UI labels as verified connectivity. No credentials belong in the repo.

## Milestone 2: public digit research
Connect manually to Deriv's documented unauthenticated Options WebSocket
(https://developers.deriv.com/docs/options/ws-public/). Only a public
`ticks_history` subscription for the selected supported index is sent.
The browser requests up to 1,000 history ticks and subscribes to subsequent
quotes. Actual counts, UTC timestamps, fixed-precision digits, rejected
updates, and rolling descriptive frequencies are displayed. This is not an
MT5/account connection, prediction, signal, order, payout model, or guarantee.
No keys, trading endpoints, persistence, background worker, or paid services.
Reconnect starts a new observed sample; stale/disconnected samples are labelled
not live. The provider may supply fewer history ticks than requested. Observed
tick gaps are disclosed; a live gap over ten seconds restarts the sample.

Run `npm test` for data-quality tests.

## Video-inspired evidence scanner (0.3.0)
Twelve markets were confirmed in Deriv's public active_symbols response on
2026-12-27. A market switch disconnects and discards the prior sample before
connecting to the next market. Recent digits are newest first. The Generate
analysis button freezes a full fresh rolling sample and shows observed counts
for the selected contract family: even/odd, over/under/equal, match/differ,
or rise/fall/unchanged. For known 1s/2s Volatility markets, Rise/Fall
counts only exact-cadence pairs and discloses skipped pairs. For unknown
cadence markets, it compares adjacent observed quotes, not verified consecutive
broker ticks. Digit counts retain all valid observed quotes. No artificial confidence scores, bets, stake sizing, order
execution, or proprietary implementation are included.

## Video-inspired paper Match simulator (0.4.0)
A manual paper trial locks the chosen digit and last observed timestamp before
the expected next 1s/2s Volatility tick. Matches research must have a fresh,
full sample. No stake, payout, order messages, automatic real trades, broker
login or Martingale. A missed, late, wrong-market or interrupted tick voids
rather than inventing an outcome. The session-only journal keeps the last 200
trials (shows 20) and separates settled wins/losses from voids. A single paper
win is not evidence of predictive edge, and results do not represent broker
contract execution or actual P&L. Boom/Crash paper trials are disabled until
their cadence is modelled.

## Light dashboard (0.5.0)
Original Deriv Intelligence AI identity, light surfaces, blue interactive
controls, mobile-first compact market and contract-family chips. The
selected chip updates the same guarded logic as the prior select controls;
the scanner appears before the detailed digit grid. No data or order
permissions changed. System fonts avoid external font requests.

## Data and mobile lifecycle QA (0.5.1)
Backgrounding the page pauses the stream, invalidates the analysis snapshot,
and voids any unsettled paper trial. Returning requires a manual reconnect
and fresh research sample. Delayed callbacks from the closed connection are
ignored. A gap reset also invalidates the prior analysis snapshot.

## Demo account viewer (0.6.0; disabled unless configured)

This separate account panel uses Deriv's OAuth Authorization Code + PKCE
flow only for a single GET of the Options account list. Deriv currently
requires the broad `trade` scope for that GET; this is not a provider-
restricted read-only token. The app does not request account-management
or payment scopes, does not create an authenticated trading WebSocket,
and contains no order routing, account-changing API, or live execution.
It filters strictly to active **demo** accounts on the server, masks
identifiers, discards the provider access token after the one read, and
shows a private ten-minute balance snapshot (not a streaming balance).

Files in `api/deriv-account/` are Vercel server functions. Local Vite
alone does not serve these API routes. The panel fails closed until the
following SERVER-ONLY environment variables are configured on a reviewed,
protected preview. Never put these in Vite variables, source, or chat:

- `DERIV_DEMO_ACCOUNT_ENABLED=1` (otherwise disabled)
- `DERIV_DEMO_ORIGIN=https://<exact protected preview host>` (no trailing slash)
- `DERIV_OAUTH_CLIENT_ID` (registered OAuth app ID; no user credentials)
- `DERIV_DEMO_COOKIE_KEY` (unique 32 random bytes, base64url encoded;
  generate privately with `openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\\n'`)

Register the exact callback URL
`https://<exact protected preview host>/api/deriv-account/callback`
in the Deriv developer portal. Register only the required trade scope.
The specific documented PKCE exchange uses the client ID and verifier. If
the registered application requires a client secret, stop and verify that
configuration privately before enabling it. Never
grant payment or account management permissions. Do not initialize
credentials or enable a production account panel until protected preview
review and explicit approval. Browser session cookies are encrypted,
host-only, HttpOnly, Secure and SameSite=Lax; start/logout POSTs require
the exact configured origin. Clear account view deletes the transient
snapshot, but does not revoke authorization at Deriv; users can revoke
app authorization through Deriv. No provider tokens or raw account
responses are logged or stored. Session cookies carry no access token.
Sign-in is unverified against a real registered OAuth client until
the user completes the private Deriv consent flow.

Official docs:
- https://developers.deriv.com/docs/intro/oauth/
- https://developers.deriv.com/docs/options/get-accounts/
- https://developers.deriv.com/docs/options/ws-public/

The account-list reader is checked against the supplied Get Accounts response
schema: data array, explicit demo/active status, numeric balance, currency,
group and account identifier. Real/inactive records are discarded, not stored.
Deriv lists both account types upstream; filtering is enforced by our server,
not by a provider-level demo-only OAuth permission.

### Automatic paper runner (0.7.0)

The **Auto paper** navigation links to the foreground-only automatic paper runner.
Connect public data, select a supported Volatility market, Matches, a fixed
reference digit and rolling window. A fresh full sample with no cadence gaps
enables Start. The runner locks one simulated next-observation Match trial at
a time, refreshes the descriptive analysis and stops after 30 attempts (voids
included). No automatic digit selection, account funds, stake, payout, or
broker execution is involved. Pause and Stop void any pending attempt; resume
requires a new anchor tick. A gap, stale/disconnected feed, hidden page or
changed selection requires an explicit new start. The session journal labels
automatic trials. This is not a 24/7 worker or evidence of profitable prediction.

If first sign-in fails, the private account panel displays an allowlisted
diagnosis (session, state, code, token exchange, or account read). It never
displays or logs raw provider error descriptions, tokens, codes, or account
payloads. Keep the same protected browser tab during the five-minute OAuth
flow. A failed check does not enable broker execution or alter public paper mode.

The automatic runner reports the latest run's own settled, win, loss, void,
and hit-rate totals, independently of the retained (up to 200) session
journal, which combines manual trials and all automatic runs. Each automatic
run has a session-local sequence ID preserved across pause/resume. Clearing
the retained journal leaves the latest run summary until a new run starts.

### Reproducible historical research (27 December 2026)

See [paper-only strategy research](research/option-digit/REPORT.md), the frozen
protocol, offline replay, public-data fetcher and exact JSON results. Three
disjoint R_100 blocks of 10,000 scored observations per rule. Fixed Match 5,
trailing most-frequent and least-frequent digits all lost at the modeled
payout. None qualifies for autonomous financial execution. No authenticated
account connection or real/demo order was used in this research.
