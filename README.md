# TradingView Pine Script - Phase-Based Pattern Detection

A TradingView Pine Script indicator that implements incremental phase-based pattern detection (P0, P1, P2, P3) with hollow candle visualization and dynamic trendlines.

## Features

- **Phase-based detection**: P0 (initial candle), P1 (breakout), P2 (continuation), P3 (final phase)
- **Hollow candle rendering**: Custom hollow candles colored by scenario (green for bullish, red for bearish, gray for P0)
- **Dynamic trendlines**: Green trendlines for highs, red trendlines for lows, stretching from the wick where the level was established
- **P0 break reversal**: When price breaks the opposite P0 level during active phases, the trend switches direction and restarts from P1
- **Pull and momentum labels**: Pull labels for opposite-direction breaks, momentum labels for same-direction continuation
- **Weekly reset**: Only one complete P0-P1-P2-P3 cycle per week
- **Gap detection**: Identifies and marks price gaps at P0
- **5-minute timeframe**: Designed for 5-minute chart analysis

## Files

- `indicator.pine` - The standalone Pine Script indicator (copy this into TradingView)
- `client/src/pages/home.tsx` - Web app that displays the script with a copy button

## Usage

### TradingView
1. Open TradingView and go to Pine Script Editor
2. Copy the contents of `indicator.pine` (or use the web app's copy button)
3. Paste into the Pine Script Editor
4. Click "Add to Chart"
5. Set your chart to a 5-minute timeframe

### Web App
The included web app provides a simple interface to view and copy the Pine Script:

```bash
npm install
npm run dev
```

## Phase Logic

| Phase | Description |
|-------|-------------|
| P0 | First candle of the week (or gap candle). Sets initial high/low range |
| P1 | Breakout above P0 high (bullish) or below P0 low (bearish). Tracks momentum |
| P2 | Continuation break in the trend direction. Tracks momentum |
| P3 | Breaks P2 high/low, scans range for extreme wick. Strategy stops after P3 completes |

## Indicator Settings

| Setting | Default | Description |
|---------|---------|-------------|
| Hollow Width | 3 | Line width for hollow candle rendering |
| Trendline Length | 10 bars | How far trendlines extend forward |

## License

MIT
