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

Open `dist/index.html` in a browser. It is a single self-contained page: no server, keys or database.

| Command | What it does |
|---|---|
| `python tools/bundle.py` | Rebuilds `dist/index.html` from the shell, styles and scripts, reusing the dataset in `classic/index.html` |
| `node test-live.cjs` | Checks quote validation, stale-event rejection, replay isolation, candle finality, swing causality and the bundle |
| `python refresh_macro.py` then `python build.py /path/to/rfsd` | Regenerates the dataset. Needs the RFSD V2 research package, which is not in this repo |

## Layout

| Path | Contents |
|---|---|
| `shell.html`, `bridge.css`, `bridge.js` | The bridge: page shell, neon skin, side consoles and wires |
| `app.js`, `live.js`, `live-structure.js`, `market-ui.js`, `style.css` | The terminal's twelve workspaces and live feeds, unchanged |
| `classic/index.html`, `shell.classic.html` | The original page as recovered, kept for reference and as the dataset source |
| `data/` | FRED, Cboe and research snapshots used to build the dataset |
| `dist/` | The deployable page |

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
