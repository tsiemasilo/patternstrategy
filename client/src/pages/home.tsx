import { useState } from "react";

const PINE_SCRIPT = `//@version=6
indicator("P0 Detection", overlay=true, max_lines_count=500, max_labels_count=500, max_boxes_count=500)

// ══════════════════════════════════════════════════════════════
// INPUTS
// ══════════════════════════════════════════════════════════════
showDebug = input.bool(true, "Debug Table")
hollowW   = input.int(3, "Hollow Width", minval=1, maxval=5)

// ══════════════════════════════════════════════════════════════
// TIMEZONE & SESSION HELPERS
// ══════════════════════════════════════════════════════════════
tz = "Africa/Johannesburg"

saH()   => hour(time, tz)
saM()   => minute(time, tz)
saD()   => dayofmonth(time, tz)
saMo()  => month(time, tz)
saY()   => year(time, tz)
saDOW() => dayofweek(time, tz)

isDST() =>
    m = saMo()
    d = saD()
    y = saY()
    mar1 = timestamp(tz, y, 3, 1, 0, 0)
    nov1 = timestamp(tz, y, 11, 1, 0, 0)
    dMar1 = dayofweek(mar1, tz)
    dNov1 = dayofweek(nov1, tz)
    sun2Mar = (dMar1 == 1 ? 1 : 1 + (8 - dMar1)) + 7
    sun1Nov = dNov1 == 1 ? 1 : 1 + (8 - dNov1)
    result = m > 3 and m < 11 ? true : m == 3 ? d >= sun2Mar : m == 11 ? d <= sun1Nov : false
    result

dst      = isDST()
ldnStart = dst ? 9 : 10
ldnEnd   = dst ? 13 : 14
nyStart  = dst ? 15 : 16
nyEnd    = dst ? 19 : 20
curH     = saH()
curM     = saM()
inLDN    = curH >= ldnStart and curH < ldnEnd
inNY     = curH >= nyStart and curH < nyEnd
inSession = inLDN or inNY
is5      = timeframe.period == "5"

dow = saDOW()
cD  = saD()
cM  = saMo()
cY  = saY()

// ══════════════════════════════════════════════════════════════
// WEEK TRACKING
// ══════════════════════════════════════════════════════════════
getMondayInfo() =>
    currentDow = saDOW()
    daysBack = currentDow == 1 ? 6 : currentDow - 2
    todayTs = timestamp(tz, saY(), saMo(), saD(), 0, 0)
    mondayTs = todayTs - (daysBack * 86400000)
    [dayofmonth(mondayTs, tz), month(mondayTs, tz), year(mondayTs, tz)]

[monD, monM, monY] = getMondayInfo()

var int lastMonD = 0
var int lastMonM = 0
var int lastMonY = 0

isNewWeek = (monD != lastMonD or monM != lastMonM or monY != lastMonY)

thisMondayTs    = timestamp(tz, monY, monM, monD, 0, 0)
barDateTs       = timestamp(tz, cY, cM, cD, 0, 0)
daysSinceMonday = (barDateTs - thisMondayTs) / 86400000
isFridayDone    = (dow == 6 and curH >= nyEnd) or dow == 7 or dow == 1

var int latestMonD = 0
var int latestMonM = 0
var int latestMonY = 0
if isNewWeek
    latestMonD := monD
    latestMonM := monM
    latestMonY := monY
isLatestWeek = (monD == latestMonD and monM == latestMonM and monY == latestMonY)

getDowName(int d) =>
    d == 1 ? "SUN" : d == 2 ? "MON" : d == 3 ? "TUE" : d == 4 ? "WED" : d == 5 ? "THU" : d == 6 ? "FRI" : d == 7 ? "SAT" : "?"

dowName = getDowName(dow)

// ══════════════════════════════════════════════════════════════
// CANDLE & GAP HELPERS
// ══════════════════════════════════════════════════════════════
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

// ══════════════════════════════════════════════════════════════
// STATE VARIABLES
// ══════════════════════════════════════════════════════════════
var int    dir       = 0
var float  rangeH    = na
var float  rangeL    = na
var float  anchor    = na
var int    startBar  = na
var bool   active    = false
var string phase     = "WAIT"
var string info      = ""
var int    patID     = 0

var int    p11Cnt    = 0
var float  p11Level  = na
var int    p11Bar    = na

var bool   gapFound  = false
var string p0Type    = "-"
var string p0Info    = "None"

var line   lineH     = na
var line   lineL     = na
var label  labelH    = na
var label  labelL    = na

// ══════════════════════════════════════════════════════════════
// DEBUG TABLE
// ══════════════════════════════════════════════════════════════
var table dt = table.new(position.top_right, 2, 20, bgcolor=color.new(color.black, 70), border_width=1)

f_row(int row, string k, string v, color vc) =>
    table.cell(dt, 0, row, k, text_color=color.white, text_size=size.small)
    table.cell(dt, 1, row, v, text_color=vc, text_size=size.small)

// ══════════════════════════════════════════════════════════════
// MAIN LOGIC
// ══════════════════════════════════════════════════════════════
grayCol = color.gray

if is5 and barstate.isconfirmed and isLatestWeek

    info := ""

    // ────────────────────────────────────────────────────────
    // WEEKLY RESET
    // ────────────────────────────────────────────────────────
    if isNewWeek
        lastMonD    := monD
        lastMonM    := monM
        lastMonY    := monY
        dir         := 0
        rangeH      := na
        rangeL      := na
        anchor      := na
        startBar    := na
        active      := false
        phase       := "WAIT"
        p11Cnt      := 0
        p11Level    := na
        p11Bar      := na
        gapFound    := false
        p0Type      := "-"
        p0Info      := "None"
        patID       := 0
        info        := "RESET"
        label.new(bar_index, high * 1.001, "RESET\\n" + dowName + " " + str.tostring(cD) + "/" + str.tostring(cM), xloc.bar_index, yloc.price, color.new(color.yellow, 10), label.style_label_down, color.black, size.small)

    // ────────────────────────────────────────────────────────
    // P0: FIRST CANDLE(S) OF THE WEEK
    // ────────────────────────────────────────────────────────
    if phase == "WAIT" and not active and not isFridayDone
        if isBull or isBear

            if hasGap
                // GAP P0: Use 3 candles (prev close candle + gap + current candle)
                gapFound := true
                p0Type   := "GAP"
                patID    += 1
                active   := true
                phase    := "P0"
                startBar := bar_index - 1

                // Determine direction from the gap
                // Gap up = bull, gap down = bear
                if open > close[1]
                    dir := 1
                else
                    dir := -1

                // Range covers all 3 elements
                float prevH = high[1]
                float prevL = low[1]
                float curHi = high
                float curLo = low
                rangeH := math.max(prevH, curHi)
                rangeL := math.min(prevL, curLo)

                // Anchor is the opposite extreme
                if dir == 1
                    anchor := rangeL
                else
                    anchor := rangeH

                // Draw candle 1 (last candle before gap) in hollow gray
                drawHollow(bar_index - 1, open[1], high[1], low[1], close[1], grayCol)

                // Draw the gap box between candle 1 close and candle 3 open
                float gBot = math.min(close[1], open)
                float gTop = math.max(close[1], open)
                drawGapBox(bar_index - 1, bar_index + 1, gTop, gBot, grayCol)

                // Draw candle 3 (current candle) in hollow gray
                drawHollow(bar_index, open, high, low, close, grayCol)

                // Label
                string gapDir = dir == 1 ? "BULL" : "BEAR"
                if dir == 1
                    label.new(bar_index, rangeH, "P0 GAP " + gapDir + "\\nH:" + str.tostring(rangeH, "#.#####") + "\\nL:" + str.tostring(rangeL, "#.#####"), xloc.bar_index, yloc.price, color.new(grayCol, 10), label.style_label_down, color.white, size.small)
                else
                    label.new(bar_index, rangeL, "P0 GAP " + gapDir + "\\nH:" + str.tostring(rangeH, "#.#####") + "\\nL:" + str.tostring(rangeL, "#.#####"), xloc.bar_index, yloc.price, color.new(grayCol, 10), label.style_label_up, color.white, size.small)

                p0Info := "GAP " + gapDir + " | H:" + str.tostring(rangeH, "#.#####") + " L:" + str.tostring(rangeL, "#.#####")
                info := "P0 GAP " + gapDir

            else
                // NORMAL P0: Single first candle of the week
                gapFound := false
                p0Type   := "NORMAL"
                patID    += 1
                active   := true
                phase    := "P0"
                startBar := bar_index

                dir := isBull ? 1 : -1
                rangeH := high
                rangeL := low

                if dir == 1
                    anchor := low
                else
                    anchor := high

                // Draw the single candle in hollow gray
                drawHollow(bar_index, open, high, low, close, grayCol)

                // Label
                string normDir = dir == 1 ? "BULL" : "BEAR"
                if dir == 1
                    label.new(bar_index, high, "P0 " + normDir + "\\nH:" + str.tostring(high, "#.#####") + "\\nL:" + str.tostring(low, "#.#####"), xloc.bar_index, yloc.price, color.new(grayCol, 10), label.style_label_down, color.white, size.small)
                else
                    label.new(bar_index, low, "P0 " + normDir + "\\nH:" + str.tostring(high, "#.#####") + "\\nL:" + str.tostring(low, "#.#####"), xloc.bar_index, yloc.price, color.new(grayCol, 10), label.style_label_up, color.white, size.small)

                p0Info := normDir + " | H:" + str.tostring(high, "#.#####") + " L:" + str.tostring(low, "#.#####")
                info := "P0 " + normDir

    // ────────────────────────────────────────────────────────
    // (FUTURE PHASES GO HERE)
    // ────────────────────────────────────────────────────────

    else if isFridayDone
        if info == ""
            info := "Week Done"

    // ────────────────────────────────────────────────────────
    // DRAW RANGE LINES
    // ────────────────────────────────────────────────────────
    if not na(lineH)
        line.delete(lineH)
    if not na(lineL)
        line.delete(lineL)
    if not na(labelH)
        label.delete(labelH)
    if not na(labelL)
        label.delete(labelL)

    if active and not na(rangeH) and not na(rangeL) and not na(startBar)
        lineH  := line.new(startBar, rangeH, bar_index + 20, rangeH, xloc.bar_index, extend.none, color.green, line.style_solid, 2)
        lineL  := line.new(startBar, rangeL, bar_index + 20, rangeL, xloc.bar_index, extend.none, color.red, line.style_solid, 2)
        labelH := label.new(bar_index + 21, rangeH, "HIGH " + str.tostring(rangeH, "#.#####") + " | " + phase, xloc.bar_index, yloc.price, color.new(color.green, 40), label.style_label_left, color.white, size.tiny)
        labelL := label.new(bar_index + 21, rangeL, "LOW " + str.tostring(rangeL, "#.#####") + " | " + phase, xloc.bar_index, yloc.price, color.new(color.red, 40), label.style_label_left, color.white, size.tiny)

// ══════════════════════════════════════════════════════════════
// DEBUG TABLE
// ══════════════════════════════════════════════════════════════
if showDebug
    table.cell(dt, 0, 0, "P0 Detection", text_color=color.yellow, text_size=size.normal)
    table.cell(dt, 1, 0, "Layer 1", text_color=color.yellow, text_size=size.normal)
    f_row(1,  "Time",       str.tostring(curH) + ":" + (curM < 10 ? "0" : "") + str.tostring(curM), color.white)
    f_row(2,  "Date",       dowName + " " + str.tostring(cD) + "/" + str.tostring(cM), color.white)
    f_row(3,  "Session",    inLDN ? "LDN" : inNY ? "NY" : "OFF", inSession ? color.green : color.gray)
    f_row(4,  "--------",   "--------", color.gray)
    f_row(5,  "Phase",      phase, phase == "P0" ? color.gray : color.white)
    f_row(6,  "Direction",  dir == 1 ? "BULL" : dir == -1 ? "BEAR" : "NONE", dir == 1 ? color.green : dir == -1 ? color.red : color.gray)
    f_row(7,  "P0 Type",    p0Type, gapFound ? color.yellow : color.white)
    f_row(8,  "--------",   "--------", color.gray)
    f_row(9,  "HIGH",       not na(rangeH) ? str.tostring(rangeH, "#.#####") : "-", color.green)
    f_row(10, "LOW",        not na(rangeL) ? str.tostring(rangeL, "#.#####") : "-", color.red)
    f_row(11, "Anchor",     not na(anchor) ? str.tostring(anchor, "#.#####") : "-", color.orange)
    f_row(12, "--------",   "--------", color.gray)
    f_row(13, "Gap?",       gapFound ? "YES" : "NO", gapFound ? color.yellow : color.gray)
    f_row(14, "P0 Info",    p0Info, color.aqua)
    f_row(15, "--------",   "--------", color.gray)
    f_row(16, "Candle",     isBull ? "BULL" : isBear ? "BEAR" : "DOJI", isBull ? color.green : isBear ? color.red : color.gray)
    f_row(17, "Debug",      info, color.aqua)`;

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
        P0 Detection - First candle(s) of the week with gap/FVG support.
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
