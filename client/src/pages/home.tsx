import { useState } from "react";

const PINE_SCRIPT = `//@version=6
indicator("P0 Detection", overlay=true, max_lines_count=500, max_labels_count=500, max_boxes_count=500)

hollowW = input.int(3, "Hollow Width", minval=1, maxval=5)
trendLen = input.int(10, "P0 Trendline Length (bars)", minval=3, maxval=50)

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

var bool   p0Done   = false
var int    dir      = 0
var float  rangeH   = na
var float  rangeL   = na

grayCol = color.gray

isNewWeek = false
if not na(time[1])
    prevDow = dayofweek(time[1])
    currDow = dayofweek(time)
    timeDiff = (time - time[1]) / 60000
    if currDow < prevDow or timeDiff > 1440
        isNewWeek := true

if isNewWeek
    p0Done := false
    dir    := 0
    rangeH := na
    rangeL := na

if is5 and barstate.isconfirmed

    if not p0Done
        if isBull or isBear

            if hasGap
                p0Done := true

                if open > close[1]
                    dir := 1
                else
                    dir := -1

                float topWick = math.max(high[1], high)
                float botWick = math.min(low[1], low)
                rangeH := topWick
                rangeL := botWick

                drawHollow(bar_index - 1, open[1], high[1], low[1], close[1], grayCol)

                float gBot = math.min(close[1], open)
                float gTop = math.max(close[1], open)
                drawGapBox(bar_index - 1, bar_index + 1, gTop, gBot, grayCol)

                drawHollow(bar_index, open, high, low, close, grayCol)

                // Trendlines from top and bottom wicks of the FVG structure
                line.new(bar_index - 1, topWick, bar_index + trendLen, topWick, xloc.bar_index, extend.none, grayCol, line.style_solid, 1)
                line.new(bar_index - 1, botWick, bar_index + trendLen, botWick, xloc.bar_index, extend.none, grayCol, line.style_solid, 1)

                string gapDir = dir == 1 ? "BULL" : "BEAR"
                if dir == 1
                    label.new(bar_index, rangeH, "P0 GAP " + gapDir + "\\nH:" + str.tostring(rangeH, "#.#####") + "\\nL:" + str.tostring(rangeL, "#.#####"), xloc.bar_index, yloc.price, color.new(grayCol, 10), label.style_label_down, color.white, size.small)
                else
                    label.new(bar_index, rangeL, "P0 GAP " + gapDir + "\\nH:" + str.tostring(rangeH, "#.#####") + "\\nL:" + str.tostring(rangeL, "#.#####"), xloc.bar_index, yloc.price, color.new(grayCol, 10), label.style_label_up, color.white, size.small)

            else
                p0Done := true
                dir := isBull ? 1 : -1
                rangeH := high
                rangeL := low

                drawHollow(bar_index, open, high, low, close, grayCol)

                // Trendlines from top and bottom wicks of the P0 candle
                line.new(bar_index, high, bar_index + trendLen, high, xloc.bar_index, extend.none, grayCol, line.style_solid, 1)
                line.new(bar_index, low, bar_index + trendLen, low, xloc.bar_index, extend.none, grayCol, line.style_solid, 1)

                string normDir = dir == 1 ? "BULL" : "BEAR"
                if dir == 1
                    label.new(bar_index, high, "P0 " + normDir + "\\nH:" + str.tostring(high, "#.#####") + "\\nL:" + str.tostring(low, "#.#####"), xloc.bar_index, yloc.price, color.new(grayCol, 10), label.style_label_down, color.white, size.small)
                else
                    label.new(bar_index, low, "P0 " + normDir + "\\nH:" + str.tostring(high, "#.#####") + "\\nL:" + str.tostring(low, "#.#####"), xloc.bar_index, yloc.price, color.new(grayCol, 10), label.style_label_up, color.white, size.small)`;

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
        P0 Detection - Hollow gray candles with trendlines from wicks.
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
