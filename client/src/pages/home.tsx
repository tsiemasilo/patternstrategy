import { useState } from "react";

const PINE_SCRIPT = `//@version=6
indicator("P0 + Trend Tracking", overlay=true, max_lines_count=500, max_labels_count=500, max_boxes_count=500)

hollowW = input.int(3, "Hollow Width", minval=1, maxval=5)
trendLen = input.int(10, "Trendline Length (bars)", minval=3, maxval=50)

is5 = timeframe.period == "5"

isBull = close > open
isBear = close < open
hasGap = not na(close[1]) and math.abs(open - close[1]) > syminfo.mintick * 10

drawHollow(int i, float o, float hi, float lo, float c, color col) =>
    t = math.max(o, c)
    b = math.min(o, c)
    box.new(i, t, i + 1, b, col, hollowW, bgcolor=color.new(color.white, 100))
    if hi > t
        line.new(i, t, i, hi, xloc.bar_index, extend.none, col, line.style_solid, hollowW)
    if lo < b
        line.new(i, b, i, lo, xloc.bar_index, extend.none, col, line.style_solid, hollowW)

drawGapBox(int s, int e, float top, float bot, color col) =>
    box.new(s, top, e, bot, border_color=col, border_width=1, bgcolor=color.new(col, 85))

// --- State variables ---
var int    phase     = 0
var int    trend     = 0
var float  p0H       = na
var float  p0L       = na
var float  activeH   = na
var float  activeL   = na
var bool   momentum  = false
var line   lineH     = na
var line   lineL     = na
var int    brkCount  = 0

grayCol  = color.gray
blackCol = color.black
greenCol = color.green
redCol   = color.red

updateTrendlines(int fromBar, float h, float l) =>
    line.new(fromBar, h, fromBar + trendLen, h, xloc.bar_index, extend.none, blackCol, line.style_solid, 1)
    line.new(fromBar, l, fromBar + trendLen, l, xloc.bar_index, extend.none, blackCol, line.style_solid, 1)

// --- New week reset ---
isNewWeek = false
if not na(time[1])
    prevDow = dayofweek(time[1])
    currDow = dayofweek(time)
    timeDiff = (time - time[1]) / 60000
    if currDow < prevDow or timeDiff > 1440
        isNewWeek := true

if isNewWeek
    phase    := 0
    trend    := 0
    p0H      := na
    p0L      := na
    activeH  := na
    activeL  := na
    momentum := false
    lineH    := na
    lineL    := na
    brkCount := 0

if is5 and barstate.isconfirmed

    // ==================== PHASE 0 ====================
    if phase == 0
        if isBull or isBear

            if hasGap
                phase := 1

                p0H := math.max(high[1], high)
                p0L := math.min(low[1], low)
                activeH := p0H
                activeL := p0L

                drawHollow(bar_index - 1, open[1], high[1], low[1], close[1], grayCol)

                float gBot = math.min(close[1], open)
                float gTop = math.max(close[1], open)
                drawGapBox(bar_index - 1, bar_index + 1, gTop, gBot, grayCol)

                drawHollow(bar_index, open, high, low, close, grayCol)

                lineH := line.new(bar_index, p0H, bar_index + trendLen, p0H, xloc.bar_index, extend.none, grayCol, line.style_solid, 1)
                lineL := line.new(bar_index, p0L, bar_index + trendLen, p0L, xloc.bar_index, extend.none, grayCol, line.style_solid, 1)

                label.new(bar_index, p0H, "P0 GAP\\nH:" + str.tostring(p0H, "#.#####") + "\\nL:" + str.tostring(p0L, "#.#####"), xloc.bar_index, yloc.price, color.new(grayCol, 10), label.style_label_down, color.white, size.small)

            else
                phase := 1
                p0H := high
                p0L := low
                activeH := p0H
                activeL := p0L

                drawHollow(bar_index, open, high, low, close, grayCol)

                lineH := line.new(bar_index, p0H, bar_index + trendLen, p0H, xloc.bar_index, extend.none, grayCol, line.style_solid, 1)
                lineL := line.new(bar_index, p0L, bar_index + trendLen, p0L, xloc.bar_index, extend.none, grayCol, line.style_solid, 1)

                label.new(bar_index, p0H, "P0\\nH:" + str.tostring(p0H, "#.#####") + "\\nL:" + str.tostring(p0L, "#.#####"), xloc.bar_index, yloc.price, color.new(grayCol, 10), label.style_label_down, color.white, size.small)

    // ==================== PHASE 1+ (TREND TRACKING) ====================
    else if phase >= 1

        // --- MOMENTUM CONTINUATION (check first) ---
        if momentum

            // Bullish momentum: consecutive bull candles making new highs
            if trend == 1
                if isBull and high > activeH
                    activeH := high
                    drawHollow(bar_index, open, high, low, close, greenCol)

                    if not na(lineH)
                        line.delete(lineH)
                    if not na(lineL)
                        line.delete(lineL)

                    lineH := line.new(bar_index, activeH, bar_index + trendLen, activeH, xloc.bar_index, extend.none, blackCol, line.style_solid, 1)
                    lineL := line.new(bar_index, activeL, bar_index + trendLen, activeL, xloc.bar_index, extend.none, blackCol, line.style_solid, 1)

                else
                    momentum := false

            // Bearish momentum: consecutive bear candles making new lows
            else if trend == -1
                if isBear and low < activeL
                    activeL := low
                    drawHollow(bar_index, open, high, low, close, redCol)

                    if not na(lineH)
                        line.delete(lineH)
                    if not na(lineL)
                        line.delete(lineL)

                    lineH := line.new(bar_index, activeH, bar_index + trendLen, activeH, xloc.bar_index, extend.none, blackCol, line.style_solid, 1)
                    lineL := line.new(bar_index, activeL, bar_index + trendLen, activeL, xloc.bar_index, extend.none, blackCol, line.style_solid, 1)

                else
                    momentum := false

        // --- BREAK DETECTION (only when not in active momentum) ---
        if not momentum

            // ===== BULLISH TREND DETECTION / CONTINUATION =====
            if high > activeH and (trend == 0 or trend == 1)

                brkCount += 1
                string lbl = brkCount == 1 ? "P1" : "P" + str.tostring(brkCount)

                if isBear
                    // Pullback break: bear candle breaks above active high
                    trend    := 1
                    activeH  := high
                    activeL  := p0L
                    momentum := false

                    drawHollow(bar_index, open, high, low, close, redCol)

                    if not na(lineH)
                        line.delete(lineH)
                    if not na(lineL)
                        line.delete(lineL)

                    lineH := line.new(bar_index, activeH, bar_index + trendLen, activeH, xloc.bar_index, extend.none, blackCol, line.style_solid, 1)
                    lineL := line.new(bar_index, activeL, bar_index + trendLen, activeL, xloc.bar_index, extend.none, blackCol, line.style_solid, 1)

                    label.new(bar_index, activeH, lbl + " PULL\\nH:" + str.tostring(activeH, "#.#####") + "\\nL:" + str.tostring(activeL, "#.#####"), xloc.bar_index, yloc.price, color.new(redCol, 10), label.style_label_down, color.white, size.small)

                else if isBull
                    // Breakout: bull candle breaks above active high
                    trend    := 1
                    activeH  := high
                    activeL  := p0L
                    momentum := true

                    drawHollow(bar_index, open, high, low, close, greenCol)

                    if not na(lineH)
                        line.delete(lineH)
                    if not na(lineL)
                        line.delete(lineL)

                    lineH := line.new(bar_index, activeH, bar_index + trendLen, activeH, xloc.bar_index, extend.none, blackCol, line.style_solid, 1)
                    lineL := line.new(bar_index, activeL, bar_index + trendLen, activeL, xloc.bar_index, extend.none, blackCol, line.style_solid, 1)

                    label.new(bar_index, activeH, lbl + " BRK\\nH:" + str.tostring(activeH, "#.#####") + "\\nL:" + str.tostring(activeL, "#.#####"), xloc.bar_index, yloc.price, color.new(greenCol, 10), label.style_label_down, color.white, size.small)

            // ===== BEARISH TREND DETECTION / CONTINUATION =====
            else if low < activeL and (trend == 0 or trend == -1)

                brkCount += 1
                string lbl = brkCount == 1 ? "P1" : "P" + str.tostring(brkCount)

                if isBull
                    // Pullback break: bull candle breaks below active low
                    trend    := -1
                    activeL  := low
                    activeH  := p0H
                    momentum := false

                    drawHollow(bar_index, open, high, low, close, greenCol)

                    if not na(lineH)
                        line.delete(lineH)
                    if not na(lineL)
                        line.delete(lineL)

                    lineH := line.new(bar_index, activeH, bar_index + trendLen, activeH, xloc.bar_index, extend.none, blackCol, line.style_solid, 1)
                    lineL := line.new(bar_index, activeL, bar_index + trendLen, activeL, xloc.bar_index, extend.none, blackCol, line.style_solid, 1)

                    label.new(bar_index, activeL, lbl + " PULL\\nH:" + str.tostring(activeH, "#.#####") + "\\nL:" + str.tostring(activeL, "#.#####"), xloc.bar_index, yloc.price, color.new(greenCol, 10), label.style_label_up, color.white, size.small)

                else if isBear
                    // Breakout: bear candle breaks below active low
                    trend    := -1
                    activeL  := low
                    activeH  := p0H
                    momentum := true

                    drawHollow(bar_index, open, high, low, close, redCol)

                    if not na(lineH)
                        line.delete(lineH)
                    if not na(lineL)
                        line.delete(lineL)

                    lineH := line.new(bar_index, activeH, bar_index + trendLen, activeH, xloc.bar_index, extend.none, blackCol, line.style_solid, 1)
                    lineL := line.new(bar_index, activeL, bar_index + trendLen, activeL, xloc.bar_index, extend.none, blackCol, line.style_solid, 1)

                    label.new(bar_index, activeL, lbl + " BRK\\nH:" + str.tostring(activeH, "#.#####") + "\\nL:" + str.tostring(activeL, "#.#####"), xloc.bar_index, yloc.price, color.new(redCol, 10), label.style_label_up, color.white, size.small)

            // ===== PULLBACK WITHIN TREND (price moves against trend but stays within range) =====
            else if trend == 1 and isBear and low < activeH
                // Bear candle pulling back in bullish trend
                drawHollow(bar_index, open, high, low, close, redCol)

            else if trend == -1 and isBull and high > activeL
                // Bull candle pulling back in bearish trend
                drawHollow(bar_index, open, high, low, close, greenCol)`;

const SCRIPT_READY = true;

export default function Home() {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!SCRIPT_READY) return;
    navigator.clipboard.writeText(PINE_SCRIPT).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div style={{ padding: "20px", fontFamily: "monospace", maxWidth: "900px", margin: "0 auto" }}>
      <h1 style={{ marginBottom: "10px" }} data-testid="text-title">Pine Script Generator</h1>
      <p style={{ marginBottom: "20px", color: "#666" }} data-testid="text-subtitle">
        P0 + Trend Tracking - Breakouts, pullbacks, and momentum continuation.
      </p>
      <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "20px" }}>
        <button
          data-testid="button-copy"
          onClick={handleCopy}
          disabled={!SCRIPT_READY}
          style={{
            padding: "10px 24px",
            fontSize: "16px",
            cursor: SCRIPT_READY ? "pointer" : "not-allowed",
            backgroundColor: copied ? "#22c55e" : SCRIPT_READY ? "#2563eb" : "#6b7280",
            color: "white",
            border: "none",
            borderRadius: "4px",
            opacity: SCRIPT_READY ? 1 : 0.6,
          }}
        >
          {copied ? "Copied!" : "Copy Pine Script"}
        </button>
        <span
          data-testid="badge-status"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "4px 12px",
            fontSize: "13px",
            fontWeight: 600,
            borderRadius: "9999px",
            backgroundColor: SCRIPT_READY ? "#dcfce7" : "#fef3c7",
            color: SCRIPT_READY ? "#166534" : "#92400e",
            border: SCRIPT_READY ? "1px solid #bbf7d0" : "1px solid #fde68a",
          }}
        >
          {SCRIPT_READY ? (
            <>
              <span style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#22c55e" }} />
              Ready
            </>
          ) : (
            <>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  backgroundColor: "#f59e0b",
                  animation: "pulse 1.5s ease-in-out infinite",
                }}
              />
              Generating...
            </>
          )}
        </span>
      </div>
      <pre
        data-testid="text-script"
        style={{
          backgroundColor: "#1e1e1e",
          color: "#d4d4d4",
          padding: "16px",
          borderRadius: "4px",
          overflow: "auto",
          maxHeight: "600px",
          fontSize: "12px",
          lineHeight: "1.5",
          whiteSpace: "pre",
        }}
      >
        {PINE_SCRIPT}
      </pre>
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.3; }
        }
      `}</style>
    </div>
  );
}
