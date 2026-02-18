import { useState } from "react";

const PINE_SCRIPT = `//@version=6
indicator("P0 + P1 + P2 Detection", overlay=true, max_lines_count=500, max_labels_count=500, max_boxes_count=500)

hollowW = input.int(3, "Hollow Width", minval=1, maxval=5)
trendLen = input.int(10, "Trendline Length (bars)", minval=3, maxval=50)
showPrevDayHL = input.bool(true, "Show Previous Day High/Low")
showPhaseLabels = input.bool(true, "Show Phase Labels (P0/P1/P2/P3)")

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
var line   p0LineH   = na
var line   p0LineL   = na
var bool   p0Active  = true
var float  p1H       = na
var float  p1L       = na
var bool   p1Mom     = false
var line   p1LineH   = na
var line   p1LineL   = na
var int    p1MomBar  = na
var float  p2H       = na
var float  p2L       = na
var bool   p2Mom     = false
var line   p2LineH   = na
var line   p2LineL   = na
var int    p2MomBar  = na
var int    p2EndBar  = na
var float  p3H       = na
var float  p3L       = na
var bool   p3Mom     = false
var int    p3MomBar  = na
var int    p3EndBar  = na
var int    curHBar   = na
var int    curLBar   = na

var float  curDayH    = na
var float  curDayL    = na
var int    curDayStartBar = na
var dailyHighs = array.new_float(0)
var dailyLows  = array.new_float(0)
var int    pdHighIdx   = -1
var int    pdLowIdx    = -1
var line   pdHighLine  = na
var line   pdLowLine   = na
var label  pdHighLabel = na
var label  pdLowLabel  = na
var line   bosHighLine = na
var line   bosLowLine  = na
var label  bosHighLabel = na
var label  bosLowLabel  = na
var bool   pdHighBroken = false
var bool   pdLowBroken  = false

grayCol  = color.gray
blackCol = color.black
greenCol = color.green
redCol   = color.red

// --- DST detection (US DST: 2nd Sunday March to 1st Sunday November) ---
saH  = hour(time, "Africa/Johannesburg")
saM  = minute(time, "Africa/Johannesburg")
prevSaH = hour(time[1], "Africa/Johannesburg")

mSA    = month(time, "Africa/Johannesburg")
dSA    = dayofmonth(time, "Africa/Johannesburg")
dowSA  = dayofweek(time, "Africa/Johannesburg")

// dayofweek: 1=Sunday. Find date of most recent Sunday
daysSinceSun = dowSA == 1 ? 0 : dowSA - 1
prevSunDay   = dSA - daysSinceSun

// US DST ON: 2nd Sunday March (prevSunDay >= 8) to 1st Sunday November (prevSunDay < 1)
isDstOn = (mSA > 3 and mSA < 11) or (mSA == 3 and prevSunDay >= 8) or (mSA == 11 and prevSunDay < 1)

// London session: 09:00-13:00 SAST (DST ON), 10:00-14:00 SAST (DST OFF)
lonStart = isDstOn ? 9  : 10
lonEnd   = isDstOn ? 13 : 14
inLondon = saH >= lonStart and saH < lonEnd

// NY session: 15:00-19:00 SAST (DST ON), 16:00-20:00 SAST (DST OFF)
nyStart = isDstOn ? 15 : 16
nyEnd   = isDstOn ? 19 : 20
inNY    = saH >= nyStart and saH < nyEnd

// Signal windows: signals only fire during these times
// DST ON:  London 10:00-13:00, NY 16:00-19:00
// DST OFF: London 11:00-14:00, NY 17:00-20:00
lonSigStart = isDstOn ? 10 : 11
lonSigEnd   = isDstOn ? 13 : 14
nySigStart  = isDstOn ? 16 : 17
nySigEnd    = isDstOn ? 19 : 20
inSignalWindow = (saH >= lonSigStart and saH < lonSigEnd) or (saH >= nySigStart and saH < nySigEnd)

// --- Daily forex open line (vertical) ---
// DST ON: 23:00 SAST (previous day), DST OFF: 00:00 SAST
dailyOpenH = isDstOn ? 23 : 0
dailyOpenM = 0
isDailyOpen = is5 and saH == dailyOpenH and saM == dailyOpenM and (na(time[1]) or hour(time[1], "Africa/Johannesburg") != dailyOpenH or minute(time[1], "Africa/Johannesburg") != dailyOpenM)
if isDailyOpen
    line.new(bar_index, low - syminfo.mintick * 500, bar_index, high + syminfo.mintick * 500, xloc.bar_index, extend.both, color.new(color.white, 30), line.style_dotted, 1)

// --- Previous day high/low trendlines with BOS ---
curDay = dayofweek(time, "Africa/Johannesburg")
prevBarDay = dayofweek(time[1], "Africa/Johannesburg")
isNewDay = not na(time[1]) and curDay != prevBarDay

if isNewDay
    if not na(curDayH) and not na(curDayL)
        array.unshift(dailyHighs, curDayH)
        array.unshift(dailyLows, curDayL)
        if array.size(dailyHighs) > 20
            array.pop(dailyHighs)
            array.pop(dailyLows)
    curDayH := high
    curDayL := low
    curDayStartBar := bar_index
    pdHighIdx := 0
    pdLowIdx  := 0
    pdHighBroken := false
    pdLowBroken  := false
    if not na(bosHighLine)
        line.delete(bosHighLine)
    if not na(bosHighLabel)
        label.delete(bosHighLabel)
    if not na(bosLowLine)
        line.delete(bosLowLine)
    if not na(bosLowLabel)
        label.delete(bosLowLabel)
    bosHighLine  := na
    bosHighLabel := na
    bosLowLine   := na
    bosLowLabel  := na
else
    if na(curDayH)
        curDayH := high
        curDayL := low
        curDayStartBar := bar_index
    else
        if high > curDayH
            curDayH := high
        if low < curDayL
            curDayL := low

if showPrevDayHL and array.size(dailyHighs) > 0 and not na(curDayStartBar)
    activeHighIdx = math.min(pdHighIdx, array.size(dailyHighs) - 1)
    activeLowIdx  = math.min(pdLowIdx, array.size(dailyLows) - 1)

    if activeHighIdx >= 0
        activeH = array.get(dailyHighs, activeHighIdx)
        if high > activeH and not pdHighBroken
            pdHighBroken := true
            bosMidH = math.round(math.avg(curDayStartBar, bar_index))
            if not na(bosHighLine)
                line.delete(bosHighLine)
            if not na(bosHighLabel)
                label.delete(bosHighLabel)
            bosHighLine  := line.new(curDayStartBar, activeH, bar_index, activeH, xloc.bar_index, extend.none, color.gray, line.style_dashed, 3)
            bosHighLabel := label.new(bosMidH, activeH, "BOS", xloc.bar_index, yloc.price, color.new(color.gray, 100), label.style_label_center, color.gray, size.small)
            pdHighIdx := activeHighIdx + 1
            pdHighBroken := false

    if activeLowIdx >= 0
        activeL = array.get(dailyLows, activeLowIdx)
        if low < activeL and not pdLowBroken
            pdLowBroken := true
            bosMidL = math.round(math.avg(curDayStartBar, bar_index))
            if not na(bosLowLine)
                line.delete(bosLowLine)
            if not na(bosLowLabel)
                label.delete(bosLowLabel)
            bosLowLine  := line.new(curDayStartBar, activeL, bar_index, activeL, xloc.bar_index, extend.none, color.gray, line.style_dashed, 3)
            bosLowLabel := label.new(bosMidL, activeL, "BOS", xloc.bar_index, yloc.price, color.new(color.gray, 100), label.style_label_center, color.gray, size.small)
            pdLowIdx := activeLowIdx + 1
            pdLowBroken := false

    curHighIdx = math.min(pdHighIdx, array.size(dailyHighs) - 1)
    curLowIdx  = math.min(pdLowIdx, array.size(dailyLows) - 1)
    pdMid = math.round(math.avg(curDayStartBar, bar_index + 50))

    if curHighIdx >= 0
        curPdH = array.get(dailyHighs, curHighIdx)
        if not na(pdHighLine)
            line.delete(pdHighLine)
        if not na(pdHighLabel)
            label.delete(pdHighLabel)
        pdHighLine  := line.new(curDayStartBar, curPdH, bar_index + 50, curPdH, xloc.bar_index, extend.none, color.yellow, line.style_dashed, 3)
        pdHighLabel := label.new(pdMid, curPdH, "Previous Day High", xloc.bar_index, yloc.price, color.new(color.yellow, 100), label.style_label_center, color.yellow, size.small)
    else
        if not na(pdHighLine)
            line.delete(pdHighLine)
        if not na(pdHighLabel)
            label.delete(pdHighLabel)

    if curLowIdx >= 0
        curPdL = array.get(dailyLows, curLowIdx)
        if not na(pdLowLine)
            line.delete(pdLowLine)
        if not na(pdLowLabel)
            label.delete(pdLowLabel)
        pdLowLine  := line.new(curDayStartBar, curPdL, bar_index + 50, curPdL, xloc.bar_index, extend.none, color.yellow, line.style_dashed, 3)
        pdLowLabel := label.new(pdMid, curPdL, "Previous Day Low", xloc.bar_index, yloc.price, color.new(color.yellow, 100), label.style_label_center, color.yellow, size.small)
    else
        if not na(pdLowLine)
            line.delete(pdLowLine)
        if not na(pdLowLabel)
            label.delete(pdLowLabel)

if not showPrevDayHL
    if not na(pdHighLine)
        line.delete(pdHighLine)
    if not na(pdHighLabel)
        label.delete(pdHighLabel)
    if not na(pdLowLine)
        line.delete(pdLowLine)
    if not na(pdLowLabel)
        label.delete(pdLowLabel)
    if not na(bosHighLine)
        line.delete(bosHighLine)
    if not na(bosHighLabel)
        label.delete(bosHighLabel)
    if not na(bosLowLine)
        line.delete(bosLowLine)
    if not na(bosLowLabel)
        label.delete(bosLowLabel)

// --- Session marker vertical lines (1 hour into each session) ---
lonMarkerH = isDstOn ? 10 : 11
nyMarkerH  = isDstOn ? 16 : 17
isLonMarker = is5 and saH == lonMarkerH and saM == 0 and (na(time[1]) or hour(time[1], "Africa/Johannesburg") != lonMarkerH or minute(time[1], "Africa/Johannesburg") != 0)
isNyMarker  = is5 and saH == nyMarkerH and saM == 0 and (na(time[1]) or hour(time[1], "Africa/Johannesburg") != nyMarkerH or minute(time[1], "Africa/Johannesburg") != 0)
if isLonMarker
    line.new(bar_index, low - syminfo.mintick * 500, bar_index, high + syminfo.mintick * 500, xloc.bar_index, extend.both, color.new(color.maroon, 30), line.style_dashed, 2)
if isNyMarker
    line.new(bar_index, low - syminfo.mintick * 500, bar_index, high + syminfo.mintick * 500, xloc.bar_index, extend.both, color.new(#B8860B, 30), line.style_dashed, 2)

// --- Session background markers ---
lonCol = inLondon and is5 ? color.new(color.red, 92)    : na
nyCol  = inNY and is5     ? color.new(color.yellow, 92) : na
bgcolor(lonCol, title="London Session")
bgcolor(nyCol, title="NY Session")

// --- New week reset ---
isNewWeek = false
if not na(time[1])
    prevDow = dayofweek(time[1])
    currDow = dayofweek(time)
    timeDiff = (time - time[1]) / 60000
    if currDow < prevDow or timeDiff > 1440
        isNewWeek := true

if isNewWeek
    for lbl in label.all
        label.delete(lbl)
    for ln in line.all
        line.delete(ln)
    for bx in box.all
        box.delete(bx)
    phase    := 0
    trend    := 0
    p0H      := na
    p0L      := na
    p0LineH  := na
    p0LineL  := na
    p0Active := true
    p1H      := na
    p1L      := na
    p1Mom    := false
    p1LineH  := na
    p1LineL  := na
    p1MomBar := na
    p2H      := na
    p2L      := na
    p2Mom    := false
    p2LineH  := na
    p2LineL  := na
    p2MomBar := na
    p2EndBar := na
    p3H      := na
    p3L      := na
    p3Mom    := false
    p3MomBar := na
    p3EndBar := na
    curHBar  := na
    curLBar  := na

if is5 and barstate.isconfirmed

    // ===== P0 BREAK CHECK: trend reversal during P1/P2 =====
    bool p0Broke = false
    if p0Active and (phase == 1 or phase == 2 or phase == 3) and trend != 0

        float activeH = phase == 3 and not na(p3H) ? p3H : phase >= 2 ? p2H : p1H
        float activeL = phase == 3 and not na(p3L) ? p3L : phase >= 2 ? p2L : p1L

        // Bullish trend, price breaks P0 low -> switch to bearish
        if trend == 1 and low < p0L
            p0Broke := true

            if inSignalWindow
                label.new(bar_index, high, "SELL", xloc.bar_index, yloc.price, color.new(redCol, 0), label.style_label_down, color.white, size.normal)

            trend := -1
            p1H   := activeH
            p1L   := low
            curLBar := bar_index
            p1MomBar := na
            p2H   := na
            p2L   := na
            p2Mom := false
            p2MomBar := na
            p3H   := na
            p3L   := na
            p3Mom := false
            p3MomBar := na

            if not na(p1LineH)
                line.delete(p1LineH)
            if not na(p1LineL)
                line.delete(p1LineL)

            if isBull
                p1Mom := false
                drawHollow(bar_index, open, high, low, close, greenCol)

                p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                if showPhaseLabels
                    label.new(bar_index, p1L, "P1 PULL\\nH:" + str.tostring(p1H, "#.#####") + "\\nL:" + str.tostring(p1L, "#.#####"), xloc.bar_index, yloc.price, color.new(redCol, 10), label.style_label_up, color.white, size.small)

                label.new(curHBar, p1H, "", xloc.bar_index, yloc.price, redCol, label.style_triangledown, redCol, size.tiny)

                p2H   := p1H
                p2L   := p1L
                phase := 2

            else if isBear
                p1Mom := true
                drawHollow(bar_index, open, high, low, close, redCol)

                p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                label.new(curHBar, p1H, "", xloc.bar_index, yloc.price, redCol, label.style_triangledown, redCol, size.tiny)

                phase := 1

        // Bearish trend, price breaks P0 high -> switch to bullish
        else if trend == -1 and high > p0H
            p0Broke := true

            if inSignalWindow
                label.new(bar_index, low, "BUY", xloc.bar_index, yloc.price, color.new(greenCol, 0), label.style_label_up, color.white, size.normal)

            trend := 1
            p1L   := activeL
            p1H   := high
            curHBar := bar_index
            p1MomBar := na
            p2H   := na
            p2L   := na
            p2Mom := false
            p2MomBar := na
            p3H   := na
            p3L   := na
            p3Mom := false
            p3MomBar := na

            if not na(p1LineH)
                line.delete(p1LineH)
            if not na(p1LineL)
                line.delete(p1LineL)

            if isBear
                p1Mom := false
                drawHollow(bar_index, open, high, low, close, redCol)

                p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                if showPhaseLabels
                    label.new(bar_index, p1H, "P1 PULL\\nH:" + str.tostring(p1H, "#.#####") + "\\nL:" + str.tostring(p1L, "#.#####"), xloc.bar_index, yloc.price, color.new(greenCol, 10), label.style_label_down, color.white, size.small)

                label.new(curLBar, p1L, "", xloc.bar_index, yloc.price, greenCol, label.style_triangleup, greenCol, size.tiny)

                p2H   := p1H
                p2L   := p1L
                phase := 2

            else if isBull
                p1Mom := true
                drawHollow(bar_index, open, high, low, close, greenCol)

                p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                label.new(curLBar, p1L, "", xloc.bar_index, yloc.price, greenCol, label.style_triangleup, greenCol, size.tiny)

                phase := 1

    // ===== ACTIVE LEVEL BREAK CHECK: reversal when active H/L broken (P0 deactivated) =====
    bool p3Broke = false
    if not p0Active and not p0Broke and trend != 0

        float actH = (phase == 3 or phase == 4) and not na(p3H) ? p3H : phase >= 2 ? p2H : p1H
        float actL = (phase == 3 or phase == 4) and not na(p3L) ? p3L : phase >= 2 ? p2L : p1L

        if trend == 1 and low < actL
            p3Broke := true

            if inSignalWindow
                label.new(bar_index, high, "SELL", xloc.bar_index, yloc.price, color.new(redCol, 0), label.style_label_down, color.white, size.normal)

            trend := -1
            p1H   := actH
            p1L   := low
            curLBar := bar_index
            p1MomBar := na
            p2H   := na
            p2L   := na
            p2Mom := false
            p2MomBar := na
            p2EndBar := na
            p3H   := na
            p3L   := na
            p3Mom := false
            p3MomBar := na

            if not na(p1LineH)
                line.delete(p1LineH)
            if not na(p1LineL)
                line.delete(p1LineL)

            if isBull
                p1Mom := false
                drawHollow(bar_index, open, high, low, close, greenCol)

                p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                if showPhaseLabels
                    label.new(bar_index, p1L, "P1 PULL\\nH:" + str.tostring(p1H, "#.#####") + "\\nL:" + str.tostring(p1L, "#.#####"), xloc.bar_index, yloc.price, color.new(redCol, 10), label.style_label_up, color.white, size.small)

                label.new(curHBar, p1H, "", xloc.bar_index, yloc.price, redCol, label.style_triangledown, redCol, size.tiny)

                p2H   := p1H
                p2L   := p1L
                phase := 2

            else if isBear
                p1Mom := true
                drawHollow(bar_index, open, high, low, close, redCol)

                p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                label.new(curHBar, p1H, "", xloc.bar_index, yloc.price, redCol, label.style_triangledown, redCol, size.tiny)

                phase := 1

        else if trend == -1 and high > actH
            p3Broke := true

            if inSignalWindow
                label.new(bar_index, low, "BUY", xloc.bar_index, yloc.price, color.new(greenCol, 0), label.style_label_up, color.white, size.normal)

            trend := 1
            p1L   := actL
            p1H   := high
            curHBar := bar_index
            p1MomBar := na
            p2H   := na
            p2L   := na
            p2Mom := false
            p2MomBar := na
            p2EndBar := na
            p3H   := na
            p3L   := na
            p3Mom := false
            p3MomBar := na

            if not na(p1LineH)
                line.delete(p1LineH)
            if not na(p1LineL)
                line.delete(p1LineL)

            if isBear
                p1Mom := false
                drawHollow(bar_index, open, high, low, close, redCol)

                p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                if showPhaseLabels
                    label.new(bar_index, p1H, "P1 PULL\\nH:" + str.tostring(p1H, "#.#####") + "\\nL:" + str.tostring(p1L, "#.#####"), xloc.bar_index, yloc.price, color.new(greenCol, 10), label.style_label_down, color.white, size.small)

                label.new(curLBar, p1L, "", xloc.bar_index, yloc.price, greenCol, label.style_triangleup, greenCol, size.tiny)

                p2H   := p1H
                p2L   := p1L
                phase := 2

            else if isBull
                p1Mom := true
                drawHollow(bar_index, open, high, low, close, greenCol)

                p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                label.new(curLBar, p1L, "", xloc.bar_index, yloc.price, greenCol, label.style_triangleup, greenCol, size.tiny)

                phase := 1

    // ==================== PHASE 0 ====================
    if not p0Broke and not p3Broke and phase == 0
        if isBull or isBear

            if hasGap
                phase := 1

                p0H := math.max(high[1], high)
                curHBar := high >= high[1] ? bar_index : bar_index - 1
                p0L := math.min(low[1], low)
                curLBar := low <= low[1] ? bar_index : bar_index - 1

                drawHollow(bar_index - 1, open[1], high[1], low[1], close[1], grayCol)

                float gBot = math.min(close[1], open)
                float gTop = math.max(close[1], open)
                drawGapBox(bar_index - 1, bar_index + 1, gTop, gBot, grayCol)

                drawHollow(bar_index, open, high, low, close, grayCol)

                p0LineH := line.new(curHBar, p0H, bar_index + trendLen, p0H, xloc.bar_index, extend.none, redCol, line.style_solid, 1)
                p0LineL := line.new(curLBar, p0L, bar_index + trendLen, p0L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                if showPhaseLabels
                    label.new(bar_index, p0H, "P0 GAP\\nH:" + str.tostring(p0H, "#.#####") + "\\nL:" + str.tostring(p0L, "#.#####"), xloc.bar_index, yloc.price, color.new(grayCol, 10), label.style_label_down, color.white, size.small)

                label.new(curLBar, p0L, "", xloc.bar_index, yloc.price, grayCol, label.style_triangleup, grayCol, size.tiny)
                label.new(curHBar, p0H, "", xloc.bar_index, yloc.price, grayCol, label.style_triangledown, grayCol, size.tiny)

            else
                phase := 1
                p0H := high
                curHBar := bar_index
                p0L := low
                curLBar := bar_index

                drawHollow(bar_index, open, high, low, close, grayCol)

                p0LineH := line.new(curHBar, p0H, bar_index + trendLen, p0H, xloc.bar_index, extend.none, redCol, line.style_solid, 1)
                p0LineL := line.new(curLBar, p0L, bar_index + trendLen, p0L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                if showPhaseLabels
                    label.new(bar_index, p0H, "P0\\nH:" + str.tostring(p0H, "#.#####") + "\\nL:" + str.tostring(p0L, "#.#####"), xloc.bar_index, yloc.price, color.new(grayCol, 10), label.style_label_down, color.white, size.small)

                label.new(curLBar, p0L, "", xloc.bar_index, yloc.price, grayCol, label.style_triangleup, grayCol, size.tiny)
                label.new(curHBar, p0H, "", xloc.bar_index, yloc.price, grayCol, label.style_triangledown, grayCol, size.tiny)

    // ==================== PHASE 1 ====================
    else if not p0Broke and not p3Broke and phase == 1

        bool handled = false

        // --- Momentum continuation (check first) ---
        if trend == 1 and p1Mom
            if isBull
                if high > p1H
                    p1H := high
                    curHBar := bar_index
                p1MomBar := bar_index
                drawHollow(bar_index, open, high, low, close, greenCol)

                if not na(p1LineH)
                    line.delete(p1LineH)
                if not na(p1LineL)
                    line.delete(p1LineL)

                p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                handled := true
            else
                p1Mom := false
                bool p1Exceeded = high > p1H
                if p1Exceeded
                    p1H := high
                    curHBar := bar_index
                if p1Exceeded
                    if showPhaseLabels
                        label.new(bar_index, p1H, "P1 PULL\\nH:" + str.tostring(p1H, "#.#####") + "\\nL:" + str.tostring(p1L, "#.#####"), xloc.bar_index, yloc.price, color.new(greenCol, 10), label.style_label_down, color.white, size.small)
                    label.new(curLBar, p1L, "", xloc.bar_index, yloc.price, greenCol, label.style_triangleup, greenCol, size.tiny)
                else
                    if showPhaseLabels
                        label.new(not na(p1MomBar) ? p1MomBar : bar_index - 1, p1H, "P1 HIGH\\nH:" + str.tostring(p1H, "#.#####") + "\\nL:" + str.tostring(p1L, "#.#####"), xloc.bar_index, yloc.price, color.new(greenCol, 10), label.style_label_down, color.white, size.small)
                p2H   := p1H
                p2L   := p1L
                phase := 2
                handled := true

        if not handled and trend == -1 and p1Mom
            if isBear
                if low < p1L
                    p1L := low
                    curLBar := bar_index
                p1MomBar := bar_index
                drawHollow(bar_index, open, high, low, close, redCol)

                if not na(p1LineH)
                    line.delete(p1LineH)
                if not na(p1LineL)
                    line.delete(p1LineL)

                p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                handled := true
            else
                p1Mom := false
                bool p1Exceeded = low < p1L
                if p1Exceeded
                    p1L := low
                    curLBar := bar_index
                if p1Exceeded
                    if showPhaseLabels
                        label.new(bar_index, p1L, "P1 PULL\\nH:" + str.tostring(p1H, "#.#####") + "\\nL:" + str.tostring(p1L, "#.#####"), xloc.bar_index, yloc.price, color.new(redCol, 10), label.style_label_up, color.white, size.small)
                    label.new(curHBar, p1H, "", xloc.bar_index, yloc.price, redCol, label.style_triangledown, redCol, size.tiny)
                else
                    if showPhaseLabels
                        label.new(not na(p1MomBar) ? p1MomBar : bar_index - 1, p1L, "P1 LOW\\nH:" + str.tostring(p1H, "#.#####") + "\\nL:" + str.tostring(p1L, "#.#####"), xloc.bar_index, yloc.price, color.new(redCol, 10), label.style_label_up, color.white, size.small)
                p2H   := p1H
                p2L   := p1L
                phase := 2
                handled := true

        // --- Initial break detection (only if no trend set yet) ---
        if not handled and trend == 0

            // Bullish break: wick above p0H
            if high > p0H

                if isBear
                    trend  := 1
                    p1H    := high
                    curHBar := bar_index
                    p1L    := p0L
                    p1Mom  := false

                    drawHollow(bar_index, open, high, low, close, redCol)

                    p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                    p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                    if showPhaseLabels
                        label.new(bar_index, p1H, "P1 PULL\\nH:" + str.tostring(p1H, "#.#####") + "\\nL:" + str.tostring(p1L, "#.#####"), xloc.bar_index, yloc.price, color.new(greenCol, 10), label.style_label_down, color.white, size.small)

                    label.new(curLBar, p1L, "", xloc.bar_index, yloc.price, greenCol, label.style_triangleup, greenCol, size.tiny)

                    p2H   := p1H
                    p2L   := p1L
                    phase := 2

                else if isBull
                    trend  := 1
                    p1H    := high
                    curHBar := bar_index
                    p1L    := p0L
                    p1Mom  := true

                    drawHollow(bar_index, open, high, low, close, greenCol)

                    p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                    p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                    label.new(curLBar, p1L, "", xloc.bar_index, yloc.price, greenCol, label.style_triangleup, greenCol, size.tiny)


            // Bearish break: wick below p0L
            else if low < p0L

                if isBull
                    trend  := -1
                    p1L    := low
                    curLBar := bar_index
                    p1H    := p0H
                    p1Mom  := false

                    drawHollow(bar_index, open, high, low, close, greenCol)

                    p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                    p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                    if showPhaseLabels
                        label.new(bar_index, p1L, "P1 PULL\\nH:" + str.tostring(p1H, "#.#####") + "\\nL:" + str.tostring(p1L, "#.#####"), xloc.bar_index, yloc.price, color.new(redCol, 10), label.style_label_up, color.white, size.small)

                    label.new(curHBar, p1H, "", xloc.bar_index, yloc.price, redCol, label.style_triangledown, redCol, size.tiny)

                    p2H   := p1H
                    p2L   := p1L
                    phase := 2

                else if isBear
                    trend  := -1
                    p1L    := low
                    curLBar := bar_index
                    p1H    := p0H
                    p1Mom  := true

                    drawHollow(bar_index, open, high, low, close, redCol)

                    p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                    p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                    label.new(curHBar, p1H, "", xloc.bar_index, yloc.price, redCol, label.style_triangledown, redCol, size.tiny)


    // ==================== PHASE 2 ====================
    else if not p0Broke and not p3Broke and phase == 2

        bool p2Handled = false

        // --- P2 Momentum continuation (check first) ---
        if trend == 1 and p2Mom
            if isBull
                if high > p2H
                    p2H := high
                    curHBar := bar_index
                p2MomBar := bar_index
                drawHollow(bar_index, open, high, low, close, greenCol)

                if not na(p1LineH)
                    line.delete(p1LineH)
                if not na(p1LineL)
                    line.delete(p1LineL)

                p1LineH := line.new(curHBar, p2H, bar_index + trendLen, p2H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p2L, bar_index + trendLen, p2L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                p2Handled := true
            else
                p2Mom := false
                bool p2Exceeded = high > p2H
                if p2Exceeded
                    p2H := high
                    curHBar := bar_index
                if p2Exceeded
                    if showPhaseLabels
                        label.new(bar_index, p2H, "P2 PULL\\nH:" + str.tostring(p2H, "#.#####") + "\\nL:" + str.tostring(p2L, "#.#####"), xloc.bar_index, yloc.price, color.new(greenCol, 10), label.style_label_down, color.white, size.small)
                else
                    if showPhaseLabels
                        label.new(not na(p2MomBar) ? p2MomBar : bar_index - 1, p2H, "P2 HIGH\\nH:" + str.tostring(p2H, "#.#####") + "\\nL:" + str.tostring(p2L, "#.#####"), xloc.bar_index, yloc.price, color.new(greenCol, 10), label.style_label_down, color.white, size.small)
                label.new(curLBar, p2L, "", xloc.bar_index, yloc.price, greenCol, label.style_triangleup, greenCol, size.tiny)
                p2EndBar := p2Exceeded ? bar_index : (not na(p2MomBar) ? p2MomBar : bar_index - 1)
                phase := 3
                p0Active := false
                if not na(p0LineH)
                    line.set_color(p0LineH, grayCol)
                if not na(p0LineL)
                    line.set_color(p0LineL, grayCol)
                p2Handled := true

        if not p2Handled and trend == -1 and p2Mom
            if isBear
                if low < p2L
                    p2L := low
                    curLBar := bar_index
                p2MomBar := bar_index
                drawHollow(bar_index, open, high, low, close, redCol)

                if not na(p1LineH)
                    line.delete(p1LineH)
                if not na(p1LineL)
                    line.delete(p1LineL)

                p1LineH := line.new(curHBar, p2H, bar_index + trendLen, p2H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p2L, bar_index + trendLen, p2L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                p2Handled := true
            else
                p2Mom := false
                bool p2Exceeded = low < p2L
                if p2Exceeded
                    p2L := low
                    curLBar := bar_index
                if p2Exceeded
                    if showPhaseLabels
                        label.new(bar_index, p2L, "P2 PULL\\nH:" + str.tostring(p2H, "#.#####") + "\\nL:" + str.tostring(p2L, "#.#####"), xloc.bar_index, yloc.price, color.new(redCol, 10), label.style_label_up, color.white, size.small)
                else
                    if showPhaseLabels
                        label.new(not na(p2MomBar) ? p2MomBar : bar_index - 1, p2L, "P2 LOW\\nH:" + str.tostring(p2H, "#.#####") + "\\nL:" + str.tostring(p2L, "#.#####"), xloc.bar_index, yloc.price, color.new(redCol, 10), label.style_label_up, color.white, size.small)
                label.new(curHBar, p2H, "", xloc.bar_index, yloc.price, redCol, label.style_triangledown, redCol, size.tiny)
                p2EndBar := p2Exceeded ? bar_index : (not na(p2MomBar) ? p2MomBar : bar_index - 1)
                phase := 3
                p0Active := false
                if not na(p0LineH)
                    line.set_color(p0LineH, grayCol)
                if not na(p0LineL)
                    line.set_color(p0LineL, grayCol)
                p2Handled := true

        // --- P2 Break detection ---
        if not p2Handled

            // ===== Bullish trend: break above active high =====
            if trend == 1 and high > p2H

                if isBear
                    p2H    := high
                    curHBar := bar_index
                    p2Mom  := false

                    drawHollow(bar_index, open, high, low, close, redCol)

                    if not na(p1LineH)
                        line.delete(p1LineH)
                    if not na(p1LineL)
                        line.delete(p1LineL)

                    p1LineH := line.new(curHBar, p2H, bar_index + trendLen, p2H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                    p1LineL := line.new(curLBar, p2L, bar_index + trendLen, p2L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                    if showPhaseLabels
                        label.new(bar_index, p2H, "P2 PULL\\nH:" + str.tostring(p2H, "#.#####") + "\\nL:" + str.tostring(p2L, "#.#####"), xloc.bar_index, yloc.price, color.new(greenCol, 10), label.style_label_down, color.white, size.small)

                    label.new(curLBar, p2L, "", xloc.bar_index, yloc.price, greenCol, label.style_triangleup, greenCol, size.tiny)

                    p2EndBar := bar_index
                    phase := 3
                    p0Active := false
                    if not na(p0LineH)
                        line.set_color(p0LineH, grayCol)
                    if not na(p0LineL)
                        line.set_color(p0LineL, grayCol)

                else if isBull
                    p2H    := high
                    curHBar := bar_index
                    p2Mom  := true

                    drawHollow(bar_index, open, high, low, close, greenCol)

                    if not na(p1LineH)
                        line.delete(p1LineH)
                    if not na(p1LineL)
                        line.delete(p1LineL)

                    p1LineH := line.new(curHBar, p2H, bar_index + trendLen, p2H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                    p1LineL := line.new(curLBar, p2L, bar_index + trendLen, p2L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

            // ===== Bearish trend: break below active low =====
            else if trend == -1 and low < p2L

                if isBull
                    p2L    := low
                    curLBar := bar_index
                    p2Mom  := false

                    drawHollow(bar_index, open, high, low, close, greenCol)

                    if not na(p1LineH)
                        line.delete(p1LineH)
                    if not na(p1LineL)
                        line.delete(p1LineL)

                    p1LineH := line.new(curHBar, p2H, bar_index + trendLen, p2H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                    p1LineL := line.new(curLBar, p2L, bar_index + trendLen, p2L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                    if showPhaseLabels
                        label.new(bar_index, p2L, "P2 PULL\\nH:" + str.tostring(p2H, "#.#####") + "\\nL:" + str.tostring(p2L, "#.#####"), xloc.bar_index, yloc.price, color.new(redCol, 10), label.style_label_up, color.white, size.small)

                    label.new(curHBar, p2H, "", xloc.bar_index, yloc.price, redCol, label.style_triangledown, redCol, size.tiny)

                    p2EndBar := bar_index
                    phase := 3
                    p0Active := false
                    if not na(p0LineH)
                        line.set_color(p0LineH, grayCol)
                    if not na(p0LineL)
                        line.set_color(p0LineL, grayCol)

                else if isBear
                    p2L    := low
                    curLBar := bar_index
                    p2Mom  := true

                    drawHollow(bar_index, open, high, low, close, redCol)

                    if not na(p1LineH)
                        line.delete(p1LineH)
                    if not na(p1LineL)
                        line.delete(p1LineL)

                    p1LineH := line.new(curHBar, p2H, bar_index + trendLen, p2H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                    p1LineL := line.new(curLBar, p2L, bar_index + trendLen, p2L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

    // ==================== PHASE 3 ====================
    else if not p0Broke and not p3Broke and phase == 3

        bool p3Handled = false

        // --- P3 Momentum continuation (check first) ---
        if trend == 1 and p3Mom
            if isBull
                if high > p3H
                    p3H := high
                    curHBar := bar_index
                p3MomBar := bar_index
                drawHollow(bar_index, open, high, low, close, greenCol)

                if not na(p1LineH)
                    line.delete(p1LineH)
                if not na(p1LineL)
                    line.delete(p1LineL)

                p1LineH := line.new(curHBar, p3H, bar_index + trendLen, p3H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p3L, bar_index + trendLen, p3L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                p3Handled := true
            else
                p3Mom := false
                bool p3Exceeded = high > p3H
                if p3Exceeded
                    p3H := high
                    curHBar := bar_index
                if p3Exceeded
                    if showPhaseLabels
                        label.new(bar_index, p3H, "P3 PULL\\nH:" + str.tostring(p3H, "#.#####") + "\\nL:" + str.tostring(p3L, "#.#####"), xloc.bar_index, yloc.price, color.new(greenCol, 10), label.style_label_down, color.white, size.small)
                else
                    if showPhaseLabels
                        label.new(not na(p3MomBar) ? p3MomBar : bar_index - 1, p3H, "P3 HIGH\\nH:" + str.tostring(p3H, "#.#####") + "\\nL:" + str.tostring(p3L, "#.#####"), xloc.bar_index, yloc.price, color.new(greenCol, 10), label.style_label_down, color.white, size.small)
                p3EndBar := bar_index
                phase := 4
                p3Handled := true

        if not p3Handled and trend == -1 and p3Mom
            if isBear
                if low < p3L
                    p3L := low
                    curLBar := bar_index
                p3MomBar := bar_index
                drawHollow(bar_index, open, high, low, close, redCol)

                if not na(p1LineH)
                    line.delete(p1LineH)
                if not na(p1LineL)
                    line.delete(p1LineL)

                p1LineH := line.new(curHBar, p3H, bar_index + trendLen, p3H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p3L, bar_index + trendLen, p3L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                p3Handled := true
            else
                p3Mom := false
                bool p3Exceeded = low < p3L
                if p3Exceeded
                    p3L := low
                    curLBar := bar_index
                if p3Exceeded
                    if showPhaseLabels
                        label.new(bar_index, p3L, "P3 PULL\\nH:" + str.tostring(p3H, "#.#####") + "\\nL:" + str.tostring(p3L, "#.#####"), xloc.bar_index, yloc.price, color.new(redCol, 10), label.style_label_up, color.white, size.small)
                else
                    if showPhaseLabels
                        label.new(not na(p3MomBar) ? p3MomBar : bar_index - 1, p3L, "P3 LOW\\nH:" + str.tostring(p3H, "#.#####") + "\\nL:" + str.tostring(p3L, "#.#####"), xloc.bar_index, yloc.price, color.new(redCol, 10), label.style_label_up, color.white, size.small)
                p3EndBar := bar_index
                phase := 4
                p3Handled := true

        // --- P3 Break detection ---
        if not p3Handled

            // ===== Bullish trend: break above P2 high =====
            if trend == 1 and high > p2H

                if inSignalWindow
                    label.new(bar_index, low, "BUY", xloc.bar_index, yloc.price, color.new(greenCol, 0), label.style_label_up, color.white, size.normal)

                float scanLow = low
                int scanLowBar = bar_index
                int lookback = bar_index - p2EndBar
                if lookback > 0
                    for i = 1 to lookback
                        if low[i] < scanLow
                            scanLow := low[i]
                            scanLowBar := bar_index - i

                p3H := high
                p3L := scanLow
                curHBar := bar_index
                curLBar := scanLowBar

                if isBear
                    p3Mom := false

                    drawHollow(bar_index, open, high, low, close, redCol)

                    if not na(p1LineH)
                        line.delete(p1LineH)
                    if not na(p1LineL)
                        line.delete(p1LineL)

                    p1LineH := line.new(curHBar, p3H, bar_index + trendLen, p3H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                    p1LineL := line.new(curLBar, p3L, bar_index + trendLen, p3L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                    if showPhaseLabels
                        label.new(bar_index, p3H, "P3 PULL\\nH:" + str.tostring(p3H, "#.#####") + "\\nL:" + str.tostring(p3L, "#.#####"), xloc.bar_index, yloc.price, color.new(greenCol, 10), label.style_label_down, color.white, size.small)

                    label.new(curLBar, p3L, "", xloc.bar_index, yloc.price, greenCol, label.style_triangleup, greenCol, size.tiny)

                    p3EndBar := bar_index
                    phase := 4

                else if isBull
                    p3Mom := true

                    drawHollow(bar_index, open, high, low, close, greenCol)

                    if not na(p1LineH)
                        line.delete(p1LineH)
                    if not na(p1LineL)
                        line.delete(p1LineL)

                    p1LineH := line.new(curHBar, p3H, bar_index + trendLen, p3H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                    p1LineL := line.new(curLBar, p3L, bar_index + trendLen, p3L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                    label.new(curLBar, p3L, "", xloc.bar_index, yloc.price, greenCol, label.style_triangleup, greenCol, size.tiny)

            // ===== Bearish trend: break below P2 low =====
            else if trend == -1 and low < p2L

                if inSignalWindow
                    label.new(bar_index, high, "SELL", xloc.bar_index, yloc.price, color.new(redCol, 0), label.style_label_down, color.white, size.normal)

                float scanHigh = high
                int scanHighBar = bar_index
                int lookback = bar_index - p2EndBar
                if lookback > 0
                    for i = 1 to lookback
                        if high[i] > scanHigh
                            scanHigh := high[i]
                            scanHighBar := bar_index - i

                p3L := low
                p3H := scanHigh
                curLBar := bar_index
                curHBar := scanHighBar

                if isBull
                    p3Mom := false

                    drawHollow(bar_index, open, high, low, close, greenCol)

                    if not na(p1LineH)
                        line.delete(p1LineH)
                    if not na(p1LineL)
                        line.delete(p1LineL)

                    p1LineH := line.new(curHBar, p3H, bar_index + trendLen, p3H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                    p1LineL := line.new(curLBar, p3L, bar_index + trendLen, p3L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                    if showPhaseLabels
                        label.new(bar_index, p3L, "P3 PULL\\nH:" + str.tostring(p3H, "#.#####") + "\\nL:" + str.tostring(p3L, "#.#####"), xloc.bar_index, yloc.price, color.new(redCol, 10), label.style_label_up, color.white, size.small)

                    label.new(curHBar, p3H, "", xloc.bar_index, yloc.price, redCol, label.style_triangledown, redCol, size.tiny)

                    p3EndBar := bar_index
                    phase := 4

                else if isBear
                    p3Mom := true

                    drawHollow(bar_index, open, high, low, close, redCol)

                    if not na(p1LineH)
                        line.delete(p1LineH)
                    if not na(p1LineL)
                        line.delete(p1LineL)

                    p1LineH := line.new(curHBar, p3H, bar_index + trendLen, p3H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                    p1LineL := line.new(curLBar, p3L, bar_index + trendLen, p3L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                    label.new(curHBar, p3H, "", xloc.bar_index, yloc.price, redCol, label.style_triangledown, redCol, size.tiny)

    // ===== PHASE 4 CONTINUATION: P3 level break in same trend direction =====
    bool p4Cont = false
    if not p0Broke and not p3Broke and phase == 4 and trend != 0 and not na(p3EndBar)

        // Bullish trend: break above P3 high -> new P1
        if trend == 1 and high > p3H
            p4Cont := true

            float scanLow = low
            int scanLowBar = bar_index
            int lookback = bar_index - p3EndBar
            if lookback > 0
                for i = 1 to lookback
                    if low[i] < scanLow
                        scanLow := low[i]
                        scanLowBar := bar_index - i

            p1H := high
            p1L := scanLow
            curHBar := bar_index
            curLBar := scanLowBar
            p1MomBar := na
            p2H := na
            p2L := na
            p2Mom := false
            p2MomBar := na
            p2EndBar := na
            p3H := na
            p3L := na
            p3Mom := false
            p3MomBar := na
            p3EndBar := na

            if not na(p1LineH)
                line.delete(p1LineH)
            if not na(p1LineL)
                line.delete(p1LineL)

            if isBear
                p1Mom := false
                drawHollow(bar_index, open, high, low, close, redCol)

                p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                if showPhaseLabels
                    label.new(bar_index, p1H, "P1 PULL\\nH:" + str.tostring(p1H, "#.#####") + "\\nL:" + str.tostring(p1L, "#.#####"), xloc.bar_index, yloc.price, color.new(greenCol, 10), label.style_label_down, color.white, size.small)

                label.new(curLBar, p1L, "", xloc.bar_index, yloc.price, greenCol, label.style_triangleup, greenCol, size.tiny)

                p2H := p1H
                p2L := p1L
                phase := 2

            else if isBull
                p1Mom := true
                drawHollow(bar_index, open, high, low, close, greenCol)

                p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                label.new(curLBar, p1L, "", xloc.bar_index, yloc.price, greenCol, label.style_triangleup, greenCol, size.tiny)

                phase := 1

        // Bearish trend: break below P3 low -> new P1
        else if trend == -1 and low < p3L
            p4Cont := true

            float scanHigh = high
            int scanHighBar = bar_index
            int lookback = bar_index - p3EndBar
            if lookback > 0
                for i = 1 to lookback
                    if high[i] > scanHigh
                        scanHigh := high[i]
                        scanHighBar := bar_index - i

            p1L := low
            p1H := scanHigh
            curLBar := bar_index
            curHBar := scanHighBar
            p1MomBar := na
            p2H := na
            p2L := na
            p2Mom := false
            p2MomBar := na
            p2EndBar := na
            p3H := na
            p3L := na
            p3Mom := false
            p3MomBar := na
            p3EndBar := na

            if not na(p1LineH)
                line.delete(p1LineH)
            if not na(p1LineL)
                line.delete(p1LineL)

            if isBull
                p1Mom := false
                drawHollow(bar_index, open, high, low, close, greenCol)

                p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                if showPhaseLabels
                    label.new(bar_index, p1L, "P1 PULL\\nH:" + str.tostring(p1H, "#.#####") + "\\nL:" + str.tostring(p1L, "#.#####"), xloc.bar_index, yloc.price, color.new(redCol, 10), label.style_label_up, color.white, size.small)

                label.new(curHBar, p1H, "", xloc.bar_index, yloc.price, redCol, label.style_triangledown, redCol, size.tiny)

                p2H := p1H
                p2L := p1L
                phase := 2

            else if isBear
                p1Mom := true
                drawHollow(bar_index, open, high, low, close, redCol)

                p1LineH := line.new(curHBar, p1H, bar_index + trendLen, p1H, xloc.bar_index, extend.none, greenCol, line.style_solid, 1)
                p1LineL := line.new(curLBar, p1L, bar_index + trendLen, p1L, xloc.bar_index, extend.none, redCol, line.style_solid, 1)

                label.new(curHBar, p1H, "", xloc.bar_index, yloc.price, redCol, label.style_triangledown, redCol, size.tiny)

                phase := 1`;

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
        P0 + P1 + P2 Detection - Breakouts, pullbacks, and momentum.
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
