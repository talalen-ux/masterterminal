# Master Terminal · Fractal Bridge

A read-only, cross-asset research terminal presented as a command bridge: a central view screen with
twelve research workspaces, side consoles, and status wires. It continues the Global Fractal
Intelligence Terminal (original README: `docs/ORIGINAL_README.md`).

**Status: research only. No trading strategy is approved and order routing is disabled.**
Every forecasting model tested so far was rejected, and the terminal says so wherever those outputs appear.

## What this is, and is not

This is a clean-room reconstruction built from public observations of how a market-intelligence
terminal can be organized. It does not contain, copy or recover any third party's proprietary
algorithms, branding or interface. Features inspired by public descriptions are independently
designed and independently named, and none of them carries a verified win rate.

## Run it

Open `dist/index.html` in a browser. It is a single self-contained page with no keys or database. The Holder Supply age data needs the deployed site, because it is fetched by a server function.

| Command | What it does |
|---|---|
| `python tools/bundle.py` | Rebuilds `dist/index.html` from the shell, styles and scripts, reusing the dataset in `classic/index.html` |
| `node test-matrix.cjs` | Checks the Sector Matrix maths: symbol grouping, Hyperliquid payload parsing, closed-bar aggregation, momentum states, causality, engine labels and pairs |
| `node test-holder.cjs` | Checks Holder Supply: CSV parsing, replay cut-off, age bands, exchange series and the narrative read |
| `node test-live.cjs` | Checks quote validation, stale-event rejection, replay isolation, candle finality, swing causality and the bundle |
| `python refresh_macro.py` then `python build.py /path/to/rfsd` | Regenerates the dataset. Needs the RFSD V2 research package, which is not in this repo |

## Layout

| Path | Contents |
|---|---|
| `shell.html`, `bridge.css`, `bridge.js` | The bridge: page shell, neon skin, side consoles and wires |
| `matrix-core.js`, `matrix.js` | Sector Matrix maths and workspace |
| `holder-core.js`, `holder.js`, `api/onchain.js` | Holder Supply maths, workspace and data function |
| `app.js`, `live.js`, `live-structure.js`, `market-ui.js`, `style.css` | The terminal's original twelve workspaces and live feeds (app.js gained a small hook for extra workspaces) |
| `classic/index.html`, `shell.classic.html` | The original page as recovered, kept for reference and as the dataset source |
| `data/` | FRED, Cboe and research snapshots used to build the dataset |
| `dist/` | The deployable page |

## Sector Matrix

A live-only workspace covering the markets listed on Hyperliquid: every listed stock, index, commodity
and FX perpetual above $100k daily volume, plus the 30 most-traded crypto perpetuals. Data comes from
Hyperliquid's public `info` API in the browser, with no key. Requests are spaced to stay inside its rate limit,
so a full load takes a few minutes, and candles are cached for 30 minutes per tab.

| Part | What it shows |
|---|---|
| Rungs | 1H, 2H, 3H, 4H, 6H, 12H, 1D, 2D, 3D. Hyperliquid serves 1h and 1d candles; the rest are aggregated from closed bars |
| State | The last three closed bars' move in units of that rung's volatility: SURGING, BUILDING, QUIET, FADING, BREAKING, with an arrow for the change |
| Engine labels | TREND, BREAKOUT (55-bar closing extreme) and REVERSAL (extreme state with RSI below 30 or above 70) |
| Pair screen | Ratio z-score and return correlation for pairs inside each group |

Definitions are in `matrix-core.js`. They are this project's own screening labels with no measured edge on
these markets. The symbol-to-group map is hand-written and will need new listings added.

## Holder Supply

On-chain supply for BTC and ETH from free sources, replay-aware.

| Data | Source | Coverage |
|---|---|---|
| Exchange-held supply, exchange deposits and withdrawals, MVRV, price | Coin Metrics community CSV, loaded in the browser | BTC, ETH |
| Supply unmoved 1/2/3/5/10+ years (age bands), old coins spent, long/short-term holder supply, largest-address shares, SOPR | `api/onchain.js` server function → CoreCharts; BGeometrics as fallback for long/short-term supply | BTC only |

`/api/onchain?probe=1` reports each upstream's status. The "who appears to be moving coins" read is inferred from
these series and labeled as such. Not available free: named entities, small-holder balance bands, and any age data for ETH.

## Bridge consoles

| Console | Source |
|---|---|
| Relative value | Lowest and highest 252-observation ratio percentiles from the pairs universe. A low percentile is not a claim of cheapness |
| Swing structure | Position inside the last confirmed swing range, and its age, for BTC, ETH and LTC |
| Risk gauge | The DEFCON score: VIX percentile, 20-observation S&P 500 return, 20-observation change in the US 10-year yield |
| Truth ledger | Latest archived RFSD forecasts with outcomes, hidden until knowable at the replay date |
| Feeds | Health of each public feed in live mode. Blocked feeds show as unavailable; nothing is substituted |

## Data notes

Crypto prices stream from public exchange feeds in the browser. Equity, rates, commodity, FX and VIX
series are dated observations and are never labeled live. FRED and Cboe publish these series under
their own terms: review redistribution permissions before sharing this repository or site more widely.

## Deploy

Static hosting from `dist/` (see `vercel.json`, which also sets no-index headers). Keep the
deployment behind Vercel Deployment Protection.
