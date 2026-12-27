# Deriv Intelligence AI — autonomous paper research
**Date:** 27 December 2026 · **Market:** Volatility 100 Index (R_100), Options public tick feed

## Finding
Deriv documents supported automation through its provider-owned [DBot platform](https://deriv.com/trading-platforms/deriv-bot) and [Automation API](https://developers.deriv.com/docs/trading/auto-start/). The authenticated interface requires legitimate account authorization; it is not a bypass. The public [WebSocket](https://developers.deriv.com/docs/options/ws-public/) works without sign-in and is sufficient for the historical analysis below. The Options account snapshot is a separate feature and has not passed real consent/readback; MT5 CFDs are separate. We placed **zero orders** and did not access or arm a broker account.

## Frozen test design
Three disjoint periods, December 24, 25 and 26, each from 05:53:22–12:00:00 UTC, with initial 1,000 ticks for warm-up and 10,000 evaluated next observations (06:26:42–12:00:00 UTC). 33,000 validated public ticks total; 30,000 per rule evaluated on the identical targets. Exactly 2-second intervals, two decimal quote precision, no gaps or duplicated timestamps. Explicit start/end boundaries were required; requests that returned the wrong historical window were rejected. No threshold fitting, parameter selection, or test-data-based adjustments. Fixed digit 5, most frequent last 1,000 digits (ties choose lowest), and least frequent last 1,000 digits (ties choose lowest). Selection uses only earlier observations. The rules were locked before outcome calculation; this is historical not prospective evidence.

### Pooled results (30,000 modeled attempts per rule)
| Rule | Hits / attempts | Hit rate | Net units | Expectancy per attempt | Profit factor | Max drawdown (units) |
|---|---:|---:|---:|---:|---:|---:|
| Fixed digit 5 | 2,956 / 30,000 | 9.8533% | −5,376.52 | −0.179217 | 0.801194 | 5,405.83 |
| Most frequent trailing 1,000 | 3,025 / 30,000 | 10.0833% | −4,801.75 | −0.160058 | 0.821993 | 4,862.35 |
| Least frequent trailing 1,000 | 3,048 / 30,000 | 10.1600% | −4,610.16 | −0.153672 | 0.828949 | 4,649.80 |

### Individual periods — hit rate and modeled net units
| Rule | Dec 24 | Dec 25 | Dec 26 |
|---|---:|---:|---:|
| Fixed 5 | 9.56%, −2,036.52 | 10.11%, −1,578.37 | 9.89%, −1,761.63 |
| Most frequent | 10.24%, −1,470.08 | 9.87%, −1,778.29 | 10.14%, −1,553.38 |
| Least frequent | 10.21%, −1,495.07 | 10.01%, −1,661.67 | 10.26%, −1,453.42 |

### Payout sensitivity and risk
The hypothetical stake is one unit and gross payout (including the stake) 8.33 units per hit, motivated by an earlier public quote; break-even hit rate = 1 / 8.33 = 12.0048%. A miss loses one unit and a hit gains 7.33 units. Stress gross payouts of 8.00 and 7.50 require 12.5% and 13.3333% hit rates. All three rules lose at every modeled payout. At 7.50 net losses were 7,830.00, 7,312.50, and 7,140.00 units respectively. Longest loss streaks in the concatenated modeled observations were 88, 69 and 66. These are actual observed digits but **not** historical contract quotes, broker entries, settlements, or live profits/losses. The idealized prediction uses the next observed tick; latency and quotes could differ. No stake progression, fees or slippage are inferred; lower hypothetical payouts test price sensitivity. Pooled drawdowns concatenate the three test periods, not continuous real portfolio history. No independence assumption supports these hit rates as forecast probabilities.

**Decision:** reject all three strategies for automated financial execution. The least-frequent rule has the highest hit rate but loses in all blocks; higher win rate is not profitability. Keep the public automatic runner as a research simulator only. The original strategy and this replay are distinct from Deriv MT5 SMC research. Deriv itself describes synthetic index historical patterns as potentially coincidental: [synthetic indices](https://deriv.com/markets/derived-indices/synthetic-indices).

## Reproduce
The package has the predeclared protocol, read-only Python public-data fetcher, offline replay, tests and full results including fixed block timestamps, source SHA-256 hashes and metrics for each payout. The raw public ticks are not included; the fetcher requests the exact blocks and rejects missing or irregular data. Requires Python 3.12+ and the websockets package for the fetch step; the replay uses the standard library. Run:
1. `python -m unittest -v`
2. `python fetch_public.py`
3. `python replay.py`
No login, app tokens, stake, proposal purchase, real/demo order, or account access.
