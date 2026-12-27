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
`ticks_history` subscription for Volatility 100 Index (R_100) is sent.
The browser requests up to 1,000 history ticks and subscribes to subsequent
quotes. Actual counts, UTC timestamps, fixed-precision digits, rejected
updates, and rolling descriptive frequencies are displayed. This is not an
MT5/account connection, prediction, signal, order, payout model, or guarantee.
No keys, trading endpoints, persistence, background worker, or paid services.
Reconnect starts a new observed sample; stale/disconnected samples are labelled
not live. The provider may supply fewer history ticks than requested. Observed
tick gaps are disclosed; a live gap over ten seconds restarts the sample.

Run `npm test` for data-quality tests.
