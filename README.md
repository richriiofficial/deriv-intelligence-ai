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
