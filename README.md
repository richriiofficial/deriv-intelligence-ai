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
