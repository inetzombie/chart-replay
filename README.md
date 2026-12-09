# chart-replay

Static, no-server viewer for **real 1-second crypto price replays** (BTC, SOL, HYPE, ETH), styled like a 1000x PnL share clip.
**Historical replay, not a signal.** Not affiliated with Jupiter or any exchange.

Live: https://inetzombie.github.io/chart-replay/

## Features
- Lookback 5 / 15 / 30 / 60 minutes or a custom start time and length (up to 180 min).
- Play, pause, scrub; speeds 1x, 10x, 30x, 60x, 120x, 300x (space / arrow keys on desktop).
- Dashed +/- liquidation bands for a chosen leverage (liq distance = liq fraction / leverage; default 0.94 / 1000 = 0.094%, calibrated from a Jupiter 1000x clip).
- Pick Long or Short and tap/click the chart to drop a hypothetical entry: shows whether and when it would have been liquidated and its peak PnL.
- Stats panel: range, realized vol, largest 1s / 10s / 60s move vs the liq distance, hypothetical entries liquidated within 60s, net drift, trend-vs-chop efficiency.
- Phone-friendly portrait layout.

## Data
Fetched directly by the browser from public exchange APIs (no keys, no analytics):
1. Binance public 1s klines via `data-api.binance.vision` (sends `Access-Control-Allow-Origin: *`).
2. Fallback: Coinbase Exchange public trades aggregated to 1s (recent windows only, sparse).

Prices are exchange data and can differ from Jupiter's oracle by a few dollars. Seconds with no trades are forward-filled (flat).

## Files
`index.html` (UI), `data.js` (data fetch + stats), `sim.js` (entry / liquidation simulation), `.nojekyll`.
