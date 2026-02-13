import { useState } from "react";

const PINE_SCRIPT = `//@version=6
indicator("Layer 4: P3 Signal", overlay=true, max_lines_count=500, max_labels_count=500, max_boxes_count=500)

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
// CANDLE HELPERS
// ══════════════════════════════════════════════════════════════
isBull = close > open
isBear = close < open
hasGap = not na(close[1]) and math.abs(open - close[1]) > syminfo.mintick * 10

// ══════════════════════════════════════════════════════════════
// DRAWING FUNCTIONS
// ══════════════════════════════════════════════════════════════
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
var int    startBar  = na
var bool   active    = false
var string phase     = "WAIT"
var string info      = ""
var int    patID     = 0

var int    p11Cnt    = 0
var float  p11Level  = na
var int    p11Bar    = na
var bool   p12Active = false
var float  p12Level  = na
var int    p12Bar    = na
var int    pbCnt     = 0

var float  gateLevel = na
var int    gateBar   = na

var string p2Type    = "NONE"
var int    p2Cnt     = 0

var float  p3Gate    = na
var int    p3GateBar = na
var float  p3Track   = na
var string p3Type    = "NONE"

var int    flipCnt   = 0
var bool   sigBuy    = false
var bool   sigSell   = false
var int    totalMarked = 0

var line   lineH      = na
var line   lineL      = na
var label  labelH     = na
var label  labelL     = na
var line   lineGate   = na
var label  labelGate  = na
var line   lineP3Gate = na
var label  labelP3Gate = na

// ══════════════════════════════════════════════════════════════
// DEBUG TABLE
// ══════════════════════════════════════════════════════════════
var table dt = table.new(position.top_right, 2, 32, bgcolor=color.new(color.black, 70), border_width=1)

f_row(int row, string k, string v, color vc) =>
    table.cell(dt, 0, row, k, text_color=color.white, text_size=size.small)
    table.cell(dt, 1, row, v, text_color=vc, text_size=size.small)

// ══════════════════════════════════════════════════════════════
// MAIN LOGIC
// ══════════════════════════════════════════════════════════════
if is5 and barstate.isconfirmed and isLatestWeek

    info    := ""
    sigBuy  := false
    sigSell := false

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
        startBar    := na
        active      := false
        phase       := "WAIT"
        p11Cnt      := 0
        p11Level    := na
        p11Bar      := na
        p12Active   := false
        p12Level    := na
        p12Bar      := na
        pbCnt       := 0
        gateLevel   := na
        gateBar     := na
        p2Type      := "NONE"
        p2Cnt       := 0
        p3Gate      := na
        p3GateBar   := na
        p3Track     := na
        p3Type      := "NONE"
        patID       := 0
        flipCnt     := 0
        totalMarked := 0
        info        := "RESET"
        label.new(bar_index, high * 1.001, "RESET\\n" + dowName + " " + str.tostring(cD) + "/" + str.tostring(cM), xloc.bar_index, yloc.price, color.new(color.yellow, 10), label.style_label_down, color.black, size.small)

    // ────────────────────────────────────────────────────────
    // P0: PATTERN START
    // ────────────────────────────────────────────────────────
    if not active and not isFridayDone
        if isBull or isBear
            if hasGap
                bool prevBull = not na(close[1]) and close[1] > open[1]
                bool prevBear = not na(close[1]) and close[1] < open[1]
                if prevBull
                    dir := 1
                else if prevBear
                    dir := -1
                else
                    dir := isBull ? 1 : -1

                patID    += 1
                active   := true
                phase    := "P1"
                startBar := bar_index - 1
                p11Cnt   := 1
                p11Bar   := bar_index - 1
                totalMarked := 1

                if dir == 1
                    rangeH    := high[1]
                    rangeL    := low[1]
                    p11Level  := high[1]
                    gateLevel := high[1]
                    gateBar   := bar_index - 1
                    drawHollow(bar_index - 1, open[1], high[1], low[1], close[1], color.blue)
                    label.new(bar_index - 1, high[1], "P0+P1.1#1 BULL\\nH:" + str.tostring(high[1], "#.#####") + "\\nL:" + str.tostring(low[1], "#.#####"), xloc.bar_index, yloc.price, color.new(color.blue, 10), label.style_label_down, color.white, size.small)
                    float gBot = math.min(close[1], open)
                    float gTop = math.max(close[1], open)
                    drawGapBox(bar_index - 1, bar_index + 1, gTop, gBot, color.yellow)
                    if open > close[1] and open > rangeH
                        rangeH    := open
                        p11Cnt    := 2
                        p11Level  := open
                        gateLevel := open
                        label.new(bar_index, (gTop + gBot) / 2, "GAP=P1.1#2", xloc.bar_index, yloc.price, color.new(color.yellow, 10), label.style_label_left, color.white, size.tiny)
                        totalMarked += 1
                    if high > rangeH
                        rangeH    := high
                        p11Cnt    += 1
                        p11Level  := high
                        p11Bar    := bar_index
                        gateLevel := high
                        gateBar   := bar_index
                        drawHollow(bar_index, open, high, low, close, color.lime)
                        label.new(bar_index, high, "P1.1#" + str.tostring(p11Cnt) + " BULL", xloc.bar_index, yloc.price, color.new(color.lime, 10), label.style_label_down, color.white, size.tiny)
                        totalMarked += 1
                    if low < rangeL
                        rangeL := low
                    info := "P0 GAP BULL"
                else
                    rangeH    := high[1]
                    rangeL    := low[1]
                    p11Level  := low[1]
                    gateLevel := low[1]
                    gateBar   := bar_index - 1
                    drawHollow(bar_index - 1, open[1], high[1], low[1], close[1], color.blue)
                    label.new(bar_index - 1, low[1], "P0+P1.1#1 BEAR\\nH:" + str.tostring(high[1], "#.#####") + "\\nL:" + str.tostring(low[1], "#.#####"), xloc.bar_index, yloc.price, color.new(color.blue, 10), label.style_label_up, color.white, size.small)
                    float gBot2 = math.min(close[1], open)
                    float gTop2 = math.max(close[1], open)
                    drawGapBox(bar_index - 1, bar_index + 1, gTop2, gBot2, color.yellow)
                    if open < close[1] and open < rangeL
                        rangeL    := open
                        p11Cnt    := 2
                        p11Level  := open
                        gateLevel := open
                        label.new(bar_index, (gTop2 + gBot2) / 2, "GAP=P1.1#2", xloc.bar_index, yloc.price, color.new(color.yellow, 10), label.style_label_left, color.white, size.tiny)
                        totalMarked += 1
                    if low < rangeL
                        rangeL    := low
                        p11Cnt    += 1
                        p11Level  := low
                        p11Bar    := bar_index
                        gateLevel := low
                        gateBar   := bar_index
                        drawHollow(bar_index, open, high, low, close, color.lime)
                        label.new(bar_index, low, "P1.1#" + str.tostring(p11Cnt) + " BEAR", xloc.bar_index, yloc.price, color.new(color.lime, 10), label.style_label_up, color.white, size.tiny)
                        totalMarked += 1
                    if high > rangeH
                        rangeH := high
                    info := "P0 GAP BEAR"

            else
                patID    += 1
                dir      := isBull ? 1 : -1
                active   := true
                phase    := "P1"
                startBar := bar_index
                p11Cnt   := 1
                p11Bar   := bar_index
                totalMarked := 1
                if dir == 1
                    rangeH    := high
                    rangeL    := low
                    p11Level  := high
                    gateLevel := high
                    gateBar   := bar_index
                    drawHollow(bar_index, open, high, low, close, color.blue)
                    label.new(bar_index, high, "P0+P1.1#1 BULL\\nH:" + str.tostring(high, "#.#####") + " L:" + str.tostring(low, "#.#####"), xloc.bar_index, yloc.price, color.new(color.blue, 10), label.style_label_down, color.white, size.small)
                else
                    rangeH    := high
                    rangeL    := low
                    p11Level  := low
                    gateLevel := low
                    gateBar   := bar_index
                    drawHollow(bar_index, open, high, low, close, color.blue)
                    label.new(bar_index, low, "P0+P1.1#1 BEAR\\nH:" + str.tostring(high, "#.#####") + " L:" + str.tostring(low, "#.#####"), xloc.bar_index, yloc.price, color.new(color.blue, 10), label.style_label_up, color.white, size.small)
                info := "P0 " + (dir == 1 ? "BULL" : "BEAR")

    // ────────────────────────────────────────────────────────
    // ACTIVE PATTERN PROCESSING
    // ────────────────────────────────────────────────────────
    else if active and not isFridayDone

        bool handled = false

        // ═══ FLIP CHECK (Always First) ═══
        if dir == 1 and low < rangeL
            handled  := true
            sigSell  := true
            flipCnt  += 1
            patID    += 1
            float oldH = rangeH
            dir      := -1
            rangeH   := oldH
            rangeL   := low
            startBar := bar_index
            phase    := "P1"
            p11Cnt   := 1
            p11Level := low
            p11Bar   := bar_index
            p12Active := false
            p12Level := na
            p12Bar   := na
            pbCnt    := 0
            gateLevel := low
            gateBar  := bar_index
            p2Type   := "NONE"
            p2Cnt    := 0
            p3Gate   := na
            p3GateBar := na
            p3Track  := na
            p3Type   := "NONE"
            totalMarked += 1
            drawHollow(bar_index, open, high, low, close, color.fuchsia)
            label.new(bar_index, high + syminfo.mintick * 50, "FLIP->BEAR SELL\\nH:" + str.tostring(oldH, "#.#####") + "\\nL:" + str.tostring(low, "#.#####"), xloc.bar_index, yloc.price, color.new(color.red, 5), label.style_label_down, color.white, size.small)
            info := "FLIP->BEAR"

        else if dir == -1 and high > rangeH
            handled  := true
            sigBuy   := true
            flipCnt  += 1
            patID    += 1
            float oldL = rangeL
            dir      := 1
            rangeH   := high
            rangeL   := oldL
            startBar := bar_index
            phase    := "P1"
            p11Cnt   := 1
            p11Level := high
            p11Bar   := bar_index
            p12Active := false
            p12Level := na
            p12Bar   := na
            pbCnt    := 0
            gateLevel := high
            gateBar  := bar_index
            p2Type   := "NONE"
            p2Cnt    := 0
            p3Gate   := na
            p3GateBar := na
            p3Track  := na
            p3Type   := "NONE"
            totalMarked += 1
            drawHollow(bar_index, open, high, low, close, color.fuchsia)
            label.new(bar_index, low - syminfo.mintick * 50, "FLIP->BULL BUY\\nH:" + str.tostring(high, "#.#####") + "\\nL:" + str.tostring(oldL, "#.#####"), xloc.bar_index, yloc.price, color.new(color.green, 5), label.style_label_up, color.white, size.small)
            info := "FLIP->BULL"

        // ═══ P3WAIT: Waiting for P3.2 Gate Break ═══
        if not handled and phase == "P3WAIT"
            if dir == 1
                if na(p3Track) or low < p3Track
                    p3Track := low
                if isBull and high > p3Gate
                    handled  := true
                    sigBuy   := true
                    totalMarked += 1
                    float newLow = p3Track
                    p3Type   := "P3.1"
                    rangeH   := high
                    rangeL   := newLow
                    startBar := bar_index
                    phase    := "POST"
                    p11Cnt   := 1
                    p11Level := high
                    p11Bar   := bar_index
                    p12Active := false
                    p12Level := na
                    p12Bar   := na
                    pbCnt    := 0
                    gateLevel := high
                    gateBar  := bar_index
                    p2Type   := "NONE"
                    p2Cnt    := 0
                    drawHollow(bar_index, open, high, low, close, color.aqua)
                    label.new(bar_index, low - syminfo.mintick * 50, "P3.1 BUY\\nNEW H:" + str.tostring(high, "#.#####") + "\\nNEW L:" + str.tostring(newLow, "#.#####"), xloc.bar_index, yloc.price, color.new(color.green, 5), label.style_label_up, color.white, size.small)
                    info := "P3.1 BUY"
                else if isBear and high > p3Gate
                    handled  := true
                    sigBuy   := true
                    totalMarked += 1
                    float newLow2 = p3Track
                    p3Type   := "P3.1.1"
                    rangeH   := high
                    rangeL   := newLow2
                    startBar := bar_index
                    phase    := "POST"
                    p11Cnt   := 1
                    p11Level := high
                    p11Bar   := bar_index
                    p12Active := false
                    p12Level := na
                    p12Bar   := na
                    pbCnt    := 0
                    gateLevel := high
                    gateBar  := bar_index
                    p2Type   := "NONE"
                    p2Cnt    := 0
                    drawHollow(bar_index, open, high, low, close, color.aqua)
                    label.new(bar_index, low - syminfo.mintick * 50, "P3.1.1 BUY\\nBear break\\nNEW H:" + str.tostring(high, "#.#####") + "\\nNEW L:" + str.tostring(newLow2, "#.#####"), xloc.bar_index, yloc.price, color.new(color.green, 5), label.style_label_up, color.white, size.small)
                    info := "P3.1.1 BUY"
                if not handled
                    info := "P3WAIT BULL | Gate:" + str.tostring(p3Gate, "#.#####") + " Track:" + str.tostring(p3Track, "#.#####")
            else
                if na(p3Track) or high > p3Track
                    p3Track := high
                if isBear and low < p3Gate
                    handled  := true
                    sigSell  := true
                    totalMarked += 1
                    float newHigh = p3Track
                    p3Type   := "P3.1"
                    rangeH   := newHigh
                    rangeL   := low
                    startBar := bar_index
                    phase    := "POST"
                    p11Cnt   := 1
                    p11Level := low
                    p11Bar   := bar_index
                    p12Active := false
                    p12Level := na
                    p12Bar   := na
                    pbCnt    := 0
                    gateLevel := low
                    gateBar  := bar_index
                    p2Type   := "NONE"
                    p2Cnt    := 0
                    drawHollow(bar_index, open, high, low, close, color.aqua)
                    label.new(bar_index, high + syminfo.mintick * 50, "P3.1 SELL\\nNEW H:" + str.tostring(newHigh, "#.#####") + "\\nNEW L:" + str.tostring(low, "#.#####"), xloc.bar_index, yloc.price, color.new(color.red, 5), label.style_label_down, color.white, size.small)
                    info := "P3.1 SELL"
                else if isBull and low < p3Gate
                    handled  := true
                    sigSell  := true
                    totalMarked += 1
                    float newHigh2 = p3Track
                    p3Type   := "P3.1.1"
                    rangeH   := newHigh2
                    rangeL   := low
                    startBar := bar_index
                    phase    := "POST"
                    p11Cnt   := 1
                    p11Level := low
                    p11Bar   := bar_index
                    p12Active := false
                    p12Level := na
                    p12Bar   := na
                    pbCnt    := 0
                    gateLevel := low
                    gateBar  := bar_index
                    p2Type   := "NONE"
                    p2Cnt    := 0
                    drawHollow(bar_index, open, high, low, close, color.aqua)
                    label.new(bar_index, high + syminfo.mintick * 50, "P3.1.1 SELL\\nBull break\\nNEW H:" + str.tostring(newHigh2, "#.#####") + "\\nNEW L:" + str.tostring(low, "#.#####"), xloc.bar_index, yloc.price, color.new(color.red, 5), label.style_label_down, color.white, size.small)
                    info := "P3.1.1 SELL"
                if not handled
                    info := "P3WAIT BEAR | Gate:" + str.tostring(p3Gate, "#.#####") + " Track:" + str.tostring(p3Track, "#.#####")

        // ═══ POST P3: After Signal ═══
        if not handled and phase == "POST"
            if dir == 1
                if isBull and high > rangeH
                    rangeH := high
                    totalMarked += 1
                    handled := true
                    drawHollow(bar_index, open, high, low, close, color.teal)
                    label.new(bar_index, high, "POST BULL\\n" + str.tostring(high, "#.#####"), xloc.bar_index, yloc.price, color.new(color.teal, 10), label.style_label_down, color.white, size.tiny)
                    info := "POST cont BULL HH " + str.tostring(high, "#.#####")
                else if isBear and high > rangeH
                    rangeH := high
                    totalMarked += 1
                    handled := true
                    drawHollow(bar_index, open, high, low, close, color.orange)
                    label.new(bar_index, high, "POST GATE BEAR\\n" + str.tostring(high, "#.#####") + "\\n(next layer)", xloc.bar_index, yloc.price, color.new(color.orange, 10), label.style_label_down, color.white, size.small)
                    info := "POST GATE BEAR " + str.tostring(high, "#.#####")
                if not handled
                    info := "POST BULL | H:" + str.tostring(rangeH, "#.#####") + " L:" + str.tostring(rangeL, "#.#####")
            else
                if isBear and low < rangeL
                    rangeL := low
                    totalMarked += 1
                    handled := true
                    drawHollow(bar_index, open, high, low, close, color.teal)
                    label.new(bar_index, low, "POST BEAR\\n" + str.tostring(low, "#.#####"), xloc.bar_index, yloc.price, color.new(color.teal, 10), label.style_label_up, color.white, size.tiny)
                    info := "POST cont BEAR LL " + str.tostring(low, "#.#####")
                else if isBull and low < rangeL
                    rangeL := low
                    totalMarked += 1
                    handled := true
                    drawHollow(bar_index, open, high, low, close, color.orange)
                    label.new(bar_index, low, "POST GATE BULL\\n" + str.tostring(low, "#.#####") + "\\n(next layer)", xloc.bar_index, yloc.price, color.new(color.orange, 10), label.style_label_up, color.white, size.small)
                    info := "POST GATE BULL " + str.tostring(low, "#.#####")
                if not handled
                    info := "POST BEAR | H:" + str.tostring(rangeH, "#.#####") + " L:" + str.tostring(rangeL, "#.#####")

        // ═══ P2 PHASE: Breakout Continuation ═══
        if not handled and phase == "P2"
            if dir == 1
                if isBull and high > rangeH
                    rangeH := high
                    p2Cnt += 1
                    totalMarked += 1
                    handled := true
                    drawHollow(bar_index, open, high, low, close, color.yellow)
                    label.new(bar_index, high, p2Type + "#" + str.tostring(p2Cnt) + " BULL\\n" + str.tostring(high, "#.#####"), xloc.bar_index, yloc.price, color.new(color.yellow, 10), label.style_label_down, color.white, size.tiny)
                    info := p2Type + "#" + str.tostring(p2Cnt) + " BULL HH"
                else if isBear and high > rangeH
                    rangeH := high
                    p2Cnt += 1
                    totalMarked += 1
                    handled := true
                    phase := "P3WAIT"
                    p3Gate := high
                    p3GateBar := bar_index
                    p3Track := low
                    drawHollow(bar_index, open, high, low, close, color.orange)
                    label.new(bar_index, high, "P3.2 GATE BEAR\\n" + str.tostring(high, "#.#####") + "\\nBreak = BUY", xloc.bar_index, yloc.price, color.new(color.orange, 5), label.style_label_down, color.white, size.small)
                    info := "P3.2 GATE BEAR | Break > " + str.tostring(high, "#.#####") + " = BUY"
                if not handled
                    info := "P2 BULL | " + p2Type + "#" + str.tostring(p2Cnt)
            else
                if isBear and low < rangeL
                    rangeL := low
                    p2Cnt += 1
                    totalMarked += 1
                    handled := true
                    drawHollow(bar_index, open, high, low, close, color.yellow)
                    label.new(bar_index, low, p2Type + "#" + str.tostring(p2Cnt) + " BEAR\\n" + str.tostring(low, "#.#####"), xloc.bar_index, yloc.price, color.new(color.yellow, 10), label.style_label_up, color.white, size.tiny)
                    info := p2Type + "#" + str.tostring(p2Cnt) + " BEAR LL"
                else if isBull and low < rangeL
                    rangeL := low
                    p2Cnt += 1
                    totalMarked += 1
                    handled := true
                    phase := "P3WAIT"
                    p3Gate := low
                    p3GateBar := bar_index
                    p3Track := high
                    drawHollow(bar_index, open, high, low, close, color.orange)
                    label.new(bar_index, low, "P3.2 GATE BULL\\n" + str.tostring(low, "#.#####") + "\\nBreak = SELL", xloc.bar_index, yloc.price, color.new(color.orange, 5), label.style_label_up, color.white, size.small)
                    info := "P3.2 GATE BULL | Break < " + str.tostring(low, "#.#####") + " = SELL"
                if not handled
                    info := "P2 BEAR | " + p2Type + "#" + str.tostring(p2Cnt)

        // ═══ P1 PHASE: Range Building ═══
        if not handled and phase == "P1"
            if dir == 1
                if pbCnt >= 1 and high > gateLevel
                    if isBull
                        p2Type := "P2.1"
                    else
                        p2Type := "P2.1.1"
                    if high > rangeH
                        rangeH := high
                    phase := "P2"
                    p2Cnt := 1
                    totalMarked += 1
                    handled := true
                    pbCnt := 0
                    drawHollow(bar_index, open, high, low, close, color.yellow)
                    label.new(bar_index, high, p2Type + "#1\\n" + (isBull ? "BULL" : "BEAR") + " > " + str.tostring(gateLevel, "#.#####"), xloc.bar_index, yloc.price, color.new(color.yellow, 10), label.style_label_down, color.white, size.small)
                    info := p2Type + "#1 | Broke gate"
                if not handled and isBull and high > rangeH
                    rangeH    := high
                    p11Cnt    += 1
                    p11Level  := high
                    p11Bar    := bar_index
                    p12Active := false
                    p12Level  := na
                    p12Bar    := na
                    gateLevel := high
                    gateBar   := bar_index
                    pbCnt     := 0
                    totalMarked += 1
                    handled   := true
                    drawHollow(bar_index, open, high, low, close, color.lime)
                    label.new(bar_index, high, "P1.1#" + str.tostring(p11Cnt) + " BULL\\n" + str.tostring(high, "#.#####"), xloc.bar_index, yloc.price, color.new(color.lime, 10), label.style_label_down, color.white, size.tiny)
                    info := "P1.1#" + str.tostring(p11Cnt) + " BULL"
                if not handled and isBear and high > rangeH
                    rangeH    := high
                    p12Active := true
                    p12Level  := high
                    p12Bar    := bar_index
                    gateLevel := high
                    gateBar   := bar_index
                    pbCnt     := 0
                    totalMarked += 1
                    handled   := true
                    drawHollow(bar_index, open, high, low, close, color.orange)
                    label.new(bar_index, high, "P1.2 BEAR GATE\\n" + str.tostring(high, "#.#####"), xloc.bar_index, yloc.price, color.new(color.orange, 10), label.style_label_down, color.white, size.small)
                    info := "P1.2 GATE BEAR"
                if not handled and p11Cnt >= 1
                    bool isPB = false
                    if isBear and high <= gateLevel and low >= rangeL
                        isPB := true
                    if isBull and high <= gateLevel and high < rangeH and pbCnt > 0
                        isPB := true
                    if isPB
                        pbCnt += 1
                        totalMarked += 1
                        handled := true
                        drawHollow(bar_index, open, high, low, close, color.red)
                        if pbCnt == 1
                            label.new(bar_index, low, "P1.3 #1 PB\\nGate:" + str.tostring(gateLevel, "#.#####"), xloc.bar_index, yloc.price, color.new(color.red, 10), label.style_label_up, color.white, size.tiny)
                        else
                            label.new(bar_index, low, "P1.3 #" + str.tostring(pbCnt) + " PB", xloc.bar_index, yloc.price, color.new(color.red, 20), label.style_label_up, color.white, size.tiny)
                        info := "P1.3 #" + str.tostring(pbCnt)
                if not handled
                    info := "P1 BULL | Gate:" + str.tostring(gateLevel, "#.#####")
            else
                if pbCnt >= 1 and low < gateLevel
                    if isBear
                        p2Type := "P2.1"
                    else
                        p2Type := "P2.1.1"
                    if low < rangeL
                        rangeL := low
                    phase := "P2"
                    p2Cnt := 1
                    totalMarked += 1
                    handled := true
                    pbCnt := 0
                    drawHollow(bar_index, open, high, low, close, color.yellow)
                    label.new(bar_index, low, p2Type + "#1\\n" + (isBear ? "BEAR" : "BULL") + " < " + str.tostring(gateLevel, "#.#####"), xloc.bar_index, yloc.price, color.new(color.yellow, 10), label.style_label_up, color.white, size.small)
                    info := p2Type + "#1 | Broke gate"
                if not handled and isBear and low < rangeL
                    rangeL    := low
                    p11Cnt    += 1
                    p11Level  := low
                    p11Bar    := bar_index
                    p12Active := false
                    p12Level  := na
                    p12Bar    := na
                    gateLevel := low
                    gateBar   := bar_index
                    pbCnt     := 0
                    totalMarked += 1
                    handled   := true
                    drawHollow(bar_index, open, high, low, close, color.lime)
                    label.new(bar_index, low, "P1.1#" + str.tostring(p11Cnt) + " BEAR\\n" + str.tostring(low, "#.#####"), xloc.bar_index, yloc.price, color.new(color.lime, 10), label.style_label_up, color.white, size.tiny)
                    info := "P1.1#" + str.tostring(p11Cnt) + " BEAR"
                if not handled and isBull and low < rangeL
                    rangeL    := low
                    p12Active := true
                    p12Level  := low
                    p12Bar    := bar_index
                    gateLevel := low
                    gateBar   := bar_index
                    pbCnt     := 0
                    totalMarked += 1
                    handled   := true
                    drawHollow(bar_index, open, high, low, close, color.orange)
                    label.new(bar_index, low, "P1.2 BULL GATE\\n" + str.tostring(low, "#.#####"), xloc.bar_index, yloc.price, color.new(color.orange, 10), label.style_label_up, color.white, size.small)
                    info := "P1.2 GATE BULL"
                if not handled and p11Cnt >= 1
                    bool isPB2 = false
                    if isBull and low >= gateLevel and high <= rangeH
                        isPB2 := true
                    if isBear and low >= gateLevel and low > rangeL and pbCnt > 0
                        isPB2 := true
                    if isPB2
                        pbCnt += 1
                        totalMarked += 1
                        handled := true
                        drawHollow(bar_index, open, high, low, close, color.red)
                        if pbCnt == 1
                            label.new(bar_index, high, "P1.3 #1 PB\\nGate:" + str.tostring(gateLevel, "#.#####"), xloc.bar_index, yloc.price, color.new(color.red, 10), label.style_label_down, color.white, size.tiny)
                        else
                            label.new(bar_index, high, "P1.3 #" + str.tostring(pbCnt) + " PB", xloc.bar_index, yloc.price, color.new(color.red, 20), label.style_label_down, color.white, size.tiny)
                        info := "P1.3 #" + str.tostring(pbCnt)
                if not handled
                    info := "P1 BEAR | Gate:" + str.tostring(gateLevel, "#.#####")

    else if isFridayDone
        if info == ""
            info := "Done"

    // ────────────────────────────────────────────────────────
    // SESSION SIGNALS
    // ────────────────────────────────────────────────────────
    if sigBuy and inSession
        label.new(bar_index, low - syminfo.mintick * 120, "BUY SIGNAL\\n" + str.tostring(close, "#.#####") + "\\n" + (inLDN ? "LDN" : "NY"), xloc.bar_index, yloc.price, color.new(color.green, 0), label.style_label_up, color.white, size.normal)
    if sigSell and inSession
        label.new(bar_index, high + syminfo.mintick * 120, "SELL SIGNAL\\n" + str.tostring(close, "#.#####") + "\\n" + (inLDN ? "LDN" : "NY"), xloc.bar_index, yloc.price, color.new(color.red, 0), label.style_label_down, color.white, size.normal)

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
    if not na(lineGate)
        line.delete(lineGate)
    if not na(labelGate)
        label.delete(labelGate)
    if not na(lineP3Gate)
        line.delete(lineP3Gate)
    if not na(labelP3Gate)
        label.delete(labelP3Gate)

    if active and not na(rangeH) and not na(rangeL) and not na(startBar)
        lineH  := line.new(startBar, rangeH, bar_index + 20, rangeH, xloc.bar_index, extend.none, color.green, line.style_solid, 2)
        lineL  := line.new(startBar, rangeL, bar_index + 20, rangeL, xloc.bar_index, extend.none, color.red, line.style_solid, 2)
        labelH := label.new(bar_index + 21, rangeH, "HIGH " + str.tostring(rangeH, "#.#####") + " | " + phase, xloc.bar_index, yloc.price, color.new(color.green, 40), label.style_label_left, color.white, size.tiny)
        labelL := label.new(bar_index + 21, rangeL, "LOW " + str.tostring(rangeL, "#.#####") + " | " + phase, xloc.bar_index, yloc.price, color.new(color.red, 40), label.style_label_left, color.white, size.tiny)

        if phase == "P1" and (pbCnt > 0 or p12Active) and not na(gateLevel) and not na(gateBar)
            string gTxt = p12Active ? "P1.2 GATE" : "P1.1 GATE"
            gTxt += "\\n" + str.tostring(gateLevel, "#.#####") + "\\nBreak = P2"
            lineGate := line.new(gateBar, gateLevel, bar_index + 15, gateLevel, xloc.bar_index, extend.none, color.orange, line.style_dotted, 2)
            labelGate := label.new(bar_index + 16, gateLevel, gTxt, xloc.bar_index, yloc.price, color.new(color.orange, 30), label.style_label_left, color.white, size.tiny)

        if phase == "P3WAIT" and not na(p3Gate) and not na(p3GateBar)
            lineP3Gate := line.new(p3GateBar, p3Gate, bar_index + 15, p3Gate, xloc.bar_index, extend.none, color.aqua, line.style_dashed, 3)
            labelP3Gate := label.new(bar_index + 16, p3Gate, "P3.2 GATE\\n" + str.tostring(p3Gate, "#.#####") + "\\nBreak = SIGNAL", xloc.bar_index, yloc.price, color.new(color.aqua, 20), label.style_label_left, color.white, size.tiny)

// ══════════════════════════════════════════════════════════════
// DEBUG TABLE
// ══════════════════════════════════════════════════════════════
if showDebug
    table.cell(dt, 0, 0, "Layer 4", text_color=color.yellow, text_size=size.normal)
    table.cell(dt, 1, 0, "P3 Signal", text_color=color.yellow, text_size=size.normal)
    f_row(1,  "Time",       str.tostring(curH) + ":" + (curM < 10 ? "0" : "") + str.tostring(curM), color.white)
    f_row(2,  "Date",       dowName + " " + str.tostring(cD) + "/" + str.tostring(cM), color.white)
    f_row(3,  "Session",    inLDN ? "LDN" : inNY ? "NY" : "OFF", inSession ? color.green : color.gray)
    f_row(4,  "Direction",  dir == 1 ? "BULL" : dir == -1 ? "BEAR" : "NONE", dir == 1 ? color.green : dir == -1 ? color.red : color.gray)
    f_row(5,  "Phase",      phase, phase == "POST" ? color.teal : phase == "P3WAIT" ? color.aqua : phase == "P2" ? color.yellow : phase == "P1" ? color.lime : color.gray)
    f_row(6,  "--------",   "--------", color.gray)
    f_row(7,  "HIGH",       not na(rangeH) ? str.tostring(rangeH, "#.#####") : "-", color.green)
    f_row(8,  "LOW",        not na(rangeL) ? str.tostring(rangeL, "#.#####") : "-", color.red)
    f_row(9,  "--------",   "--------", color.gray)
    f_row(10, "P1.1#",      str.tostring(p11Cnt), color.lime)
    f_row(11, "P1.2 Gate",  p12Active ? "YES" : "NO", p12Active ? color.orange : color.gray)
    f_row(12, "P1.3 PB#",   str.tostring(pbCnt), pbCnt > 0 ? color.red : color.gray)
    f_row(13, "Gate",       not na(gateLevel) ? str.tostring(gateLevel, "#.#####") : "-", color.orange)
    f_row(14, "--------",   "--------", color.gray)
    f_row(15, "P2 Type",    p2Type, p2Type != "NONE" ? color.yellow : color.gray)
    f_row(16, "P2 #",       str.tostring(p2Cnt), p2Cnt > 0 ? color.yellow : color.gray)
    f_row(17, "--------",   "--------", color.gray)
    f_row(18, "P3.2 Gate",  not na(p3Gate) ? str.tostring(p3Gate, "#.#####") : "-", color.aqua)
    f_row(19, "P3 Track",   not na(p3Track) ? str.tostring(p3Track, "#.#####") : "-", color.aqua)
    f_row(20, "P3 Type",    p3Type, p3Type != "NONE" ? color.aqua : color.gray)
    f_row(21, "--------",   "--------", color.gray)
    f_row(22, "Flips",      str.tostring(flipCnt), flipCnt > 0 ? color.fuchsia : color.gray)
    f_row(23, "Pattern#",   str.tostring(patID), color.yellow)
    f_row(24, "Marked",     str.tostring(totalMarked), color.white)
    f_row(25, "--------",   "--------", color.gray)
    f_row(26, "Candle",     isBull ? "BULL" : isBear ? "BEAR" : "DOJI", isBull ? color.green : isBear ? color.red : color.gray)
    f_row(27, "Debug",      info, color.aqua)

alertcondition(sigBuy and inSession, "Buy", "BUY {{ticker}}")
alertcondition(sigSell and inSession, "Sell", "SELL {{ticker}}")`;

export default function Home() {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(PINE_SCRIPT).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div style={{ padding: "20px", fontFamily: "monospace", maxWidth: "900px", margin: "0 auto" }}>
      <h1 style={{ marginBottom: "10px" }} data-testid="text-title">Layer 4: P3 Signal - Pine Script</h1>
      <p style={{ marginBottom: "20px", color: "#666" }} data-testid="text-subtitle">Click the button below to copy the full script to your clipboard, then paste into TradingView.</p>
      <button
        data-testid="button-copy"
        onClick={handleCopy}
        style={{
          padding: "10px 24px",
          fontSize: "16px",
          cursor: "pointer",
          backgroundColor: copied ? "#22c55e" : "#2563eb",
          color: "white",
          border: "none",
          borderRadius: "4px",
          marginBottom: "20px",
        }}
      >
        {copied ? "Copied!" : "Copy Pine Script"}
      </button>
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
    </div>
  );
}
