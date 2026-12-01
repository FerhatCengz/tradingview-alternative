/**
 * [MODÜL: HAZIR PINE SCRIPT V5/V6 BIST ŞABLONLARI]
 * Amaç: Kullanıcıların tek tıkla çalıştırıp özelleştirebileceği profesyonel
 * TradingView Pine Script v5 ve v6 indikatör, SMC/Likidite ve strateji şablonlarını sunar.
 */

import { PineTemplateSpec } from '../types/pine';

/** Kalıcı Pine Editör listesinde Gold Mum komut dosyalarını tanımlamak için sabit kimlikler */
export const GOLD_MUM_TEMPLATE_ID = 'gold_mum_yukselen_rvol_2x';
export const GOLD_MUM_PINE_SCRIPT_ID = 'pine_gold_mum_rvol_2x';
export const GOLD_MUM_BEAR_TEMPLATE_ID = 'gold_mum_dusen_rvol_2x';
export const GOLD_MUM_BEAR_PINE_SCRIPT_ID = 'pine_gold_mum_dusen_rvol_2x';

export const PINE_SCRIPT_TEMPLATES: ReadonlyArray<PineTemplateSpec> = [
  {
    id: GOLD_MUM_TEMPLATE_ID,
    name: 'Gold Mum - Yükselen (RVOL ≥ 2x)',
    category: 'Hacim',
    overlay: true,
    description:
      'Göreceli hacmi (RVOL) 2.0x ve üzeri olan yeşil yükseliş mumlarını parlak altın sarısı (#f5b800) renkte boyar.',
    code: `//@version=6
// ════════════════════════════════════════════════════════════════════════════
//  GOLD MUM - YÜKSELEN — Yeşil Mum + Göreceli Hacim (RVOL) >= 2.0x
//  Mimar Notu: Mevcut mum hariç önceki N barın hacim ortalaması alınarak
//  lookahead sapması olmadan gerçek RVOL hesaplanır.
// ════════════════════════════════════════════════════════════════════════════
indicator("Gold Mum - Yükselen (RVOL ≥ 2x)", shorttitle = "Gold Mum ▲", overlay = true)

// ── Girdiler ────────────────────────────────────────────────────────────────
rvolLen    = input.int(20, "Hacim Ort. Periyodu", minval = 2, maxval = 200)
goldThresh = input.float(2.0, "Gold Mum RVOL Eşiği (x)", minval = 1.0, step = 0.25)
goldColor  = input.color(#f5b800, "Yükselen Gold Rengi")
showMark   = input.bool(true, "Mum Altı Gold İşareti")

// ── Göreceli Hacim & Yükselen Mum Koşulu ────────────────────────────────────
avgPrevVol  = ta.sma(volume[1], rvolLen)
rvol        = avgPrevVol > 0 ? volume / avgPrevVol : na
isBullGold  = close > open and not na(rvol) and rvol >= goldThresh

// ── Mum Boyama & Sinyal ─────────────────────────────────────────────────────
barcolor(isBullGold ? goldColor : na, title = "Gold Mum - Yükselen")
plotshape(showMark and isBullGold, title = "Gold Yükselen (≥ 2x)", style = shape.diamond, location = location.belowbar, color = goldColor, text = "G▲", textcolor = #ffe57f)
plot(rvol, title = "Göreceli Hacim (RVOL)", color = goldColor, display = display.data_window)`,
  },
  {
    id: GOLD_MUM_BEAR_TEMPLATE_ID,
    name: 'Gold Mum - Düşen (RVOL ≥ 2x)',
    category: 'Hacim',
    overlay: true,
    description:
      'Göreceli hacmi (RVOL) 2.0x ve üzeri olan kırmızı düşüş mumlarını parlak eflatun (#e040fb) renkte boyar.',
    code: `//@version=6
// ════════════════════════════════════════════════════════════════════════════
//  GOLD MUM - DÜŞEN — Kırmızı Mum + Göreceli Hacim (RVOL) >= 2.0x
//  Mimar Notu: Yükselen Gold Mum'dan (altın sarısı) net ayrışması için
//  yüksek kontrastlı eflatun (#e040fb) renk kullanılır.
// ════════════════════════════════════════════════════════════════════════════
indicator("Gold Mum - Düşen (RVOL ≥ 2x)", shorttitle = "Gold Mum ▼", overlay = true)

// ── Girdiler ────────────────────────────────────────────────────────────────
rvolLen    = input.int(20, "Hacim Ort. Periyodu", minval = 2, maxval = 200)
goldThresh = input.float(2.0, "Gold Mum RVOL Eşiği (x)", minval = 1.0, step = 0.25)
bearColor  = input.color(#e040fb, "Düşen Gold Rengi")
showMark   = input.bool(true, "Mum Üstü Gold İşareti")

// ── Göreceli Hacim & Düşen Mum Koşulu ───────────────────────────────────────
avgPrevVol  = ta.sma(volume[1], rvolLen)
rvol        = avgPrevVol > 0 ? volume / avgPrevVol : na
isBearGold  = close < open and not na(rvol) and rvol >= goldThresh

// ── Mum Boyama & Sinyal ─────────────────────────────────────────────────────
barcolor(isBearGold ? bearColor : na, title = "Gold Mum - Düşen")
plotshape(showMark and isBearGold, title = "Gold Düşen (≥ 2x)", style = shape.diamond, location = location.abovebar, color = bearColor, text = "G▼", textcolor = #f5b3ff)
plot(rvol, title = "Göreceli Hacim (RVOL)", color = bearColor, display = display.data_window)`,
  },
  {
    id: 'likidite_pro_v6',
    name: 'Likidite PRO (Pine v6 · SMC)',
    category: 'SMC',
    overlay: true,
    description:
      'Swing tepe/dip likiditeleri, EQ Highs/Lows birleştirme, itme gücü etiketleri ve canlı özet tablosu (v6).',
    code: `//@version=6
indicator("Likidite PRO", shorttitle = "Likidite PRO", overlay = true,
     max_lines_count = 200, max_labels_count = 200)

G1 = "Likidite"
pvLen    = input.int(5, "Swing uzunluğu (mum)", minval = 2, maxval = 30, group = G1)
minPush  = input.float(1.0, "Gösterilecek min. itme (ATR x)", minval = 0.0, step = 0.25, group = G1)
strPush  = input.float(3.0, "Güçlü likidite: itme >= ATR x", minval = 0.5, step = 0.5, group = G1)
eqTol    = input.float(0.25, "EQ Highs / Lows toleransı (ATR x)", minval = 0.0, step = 0.05, group = G1)

G2 = "Görünüm"
nSide    = input.int(3, "Her yönde en fazla likidite", minval = 1, maxval = 10, group = G2)
maxDist  = input.float(6.0, "En fazla uzaklık (ATR x)", minval = 1.0, step = 0.5, group = G2)
extBars  = input.int(10, "Çizgiyi fiyatın sağına uzat (mum)", minval = 1, maxval = 50, group = G2)
showPx   = input.bool(true, "Etikette fiyatı yaz", group = G2)
showTkn  = input.bool(false, "Alınan likiditeleri göster (soluk)", group = G2)
nTaken   = input.int(3, "Son kaç alınan likidite", minval = 1, maxval = 30, group = G2)
colUp    = input.color(#f23645, "Tepe likiditesi (üst)", group = G2)
colDn    = input.color(#2962ff, "Dip likiditesi (alt)", group = G2)

G3 = "Tablo"
showTbl  = input.bool(true, "Bilgi tablosu", group = G3)
tblPosIn = input.string("Sağ Üst", "Tablo konumu", options = ["Sağ Üst", "Sağ Alt", "Sol Üst", "Sol Alt"], group = G3)

type Liq
    int   dir
    float lvl
    int   t0
    int   t1 = na
    float ext
    float atr0
    bool  taken = false

var array<Liq>   act   = array.new<Liq>()
var array<Liq>   taken = array.new<Liq>()
var array<line>  dLn   = array.new<line>()
var array<label> dLb   = array.new<label>()

f_clear() =>
    for l in dLn
        l.delete()
    for lb in dLb
        lb.delete()
    dLn.clear()
    dLb.clear()

f_tfName(int sec) =>
    sec < 60 ? str.tostring(sec) + "sn" :
     sec < 3600 ? str.tostring(sec / 60) + "dk" :
     sec < 86400 ? str.tostring(sec / 3600) + "sa" :
     sec < 604800 ? str.tostring(sec / 86400) + "G" : "1H"

atrS = ta.atr(14)
ph   = ta.pivothigh(high, pvLen, pvLen)
pl   = ta.pivotlow(low, pvLen, pvLen)

if barstate.isconfirmed
    if not na(ph)
        act.push(Liq.new(1, ph, time[pvLen], na, low, nz(atrS[pvLen], atrS), false))
    if not na(pl)
        act.push(Liq.new(-1, pl, time[pvLen], na, high, nz(atrS[pvLen], atrS), false))
    if act.size() > 0
        for k = act.size() - 1 to 0
            q = act.get(k)
            if q.dir == 1
                q.ext := math.min(q.ext, low)
                if high >= q.lvl
                    q.taken := true
                    q.t1 := time
                    taken.push(q)
                    act.remove(k)
            else
                q.ext := math.max(q.ext, high)
                if low <= q.lvl
                    q.taken := true
                    q.t1 := time
                    taken.push(q)
                    act.remove(k)
    while taken.size() > nTaken
        taken.shift()

float nearUp = na
float nearDn = na

if barstate.islast
    f_clear()
    tfMs = timeframe.in_seconds() * 1000
    xR   = time + extBars * tfMs
    curAtr = nz(atrS, high - low)

    if showTkn and taken.size() > 0
        for q in taken
            if not na(q.t1)
                cT = q.dir == 1 ? colUp : colDn
                dLn.push(line.new(q.t0, q.lvl, q.t1, q.lvl, xloc = xloc.bar_time, color = color.new(cT, 72), width = 1, style = line.style_dotted))

    for d in array.from(1, -1)
        chosen = array.new<Liq>()
        for q in act
            if q.dir == d
                push = q.atr0 > 0 ? math.abs(q.lvl - q.ext) / q.atr0 : 0.0
                dist = curAtr > 0 ? math.abs(q.lvl - close) / curAtr : 0.0
                if push >= minPush and (dist <= maxDist or chosen.size() == 0)
                    chosen.push(q)
        if chosen.size() > 0
            c = d == 1 ? colUp : colDn
            nDraw = math.min(nSide, chosen.size())
            for i = 0 to nDraw - 1
                f = chosen.get(chosen.size() - 1 - i)
                if d == 1 and (na(nearUp) or f.lvl < nearUp)
                    nearUp := f.lvl
                if d == -1 and (na(nearDn) or f.lvl > nearDn)
                    nearDn := f.lvl
                push = f.atr0 > 0 ? math.abs(f.lvl - f.ext) / f.atr0 : 0.0
                isStr = push >= strPush
                isEq = false
                if eqTol > 0 and curAtr > 0
                    for other in chosen
                        if other.t0 != f.t0 and math.abs(other.lvl - f.lvl) <= eqTol * curAtr
                            isEq := true
                dLn.push(line.new(f.t0, f.lvl, xR, f.lvl, xloc = xloc.bar_time, color = isStr or isEq ? c : color.new(c, 48), width = isEq ? 3 : isStr ? 2 : 1, style = isStr or isEq ? line.style_solid : line.style_dashed))
                tag = isEq ? (d == 1 ? "EQ Highs" : "EQ Lows") : (d == 1 ? "Tepe" : "Dip")
                lblTxt = tag + (showPx ? " " + str.tostring(f.lvl, format.mintick) : "")
                pctDiff = close > 0 ? (f.lvl - close) / close * 100 : 0.0
                tip = (d == 1 ? "Tepe likiditesi " : "Dip likiditesi ") + str.tostring(f.lvl, format.mintick) + " (" + (pctDiff >= 0 ? "+" : "") + str.tostring(pctDiff, "#.00") + "%)\\nİtme gücü: " + str.tostring(push, "#.0") + " ATR · " + (isStr ? "güçlü" : "orta") + "\\nSwing: " + str.format_time(f.t0, "dd.MM HH:mm", syminfo.timezone)
                dLb.push(label.new(xR, f.lvl, lblTxt, xloc = xloc.bar_time, style = d == 1 ? label.style_label_lower_left : label.style_label_upper_left, color = color.new(c, 100), textcolor = c, size = size.small, tooltip = tip))

var table tbl = table.new(
     tblPosIn == "Sağ Üst" ? position.top_right : tblPosIn == "Sağ Alt" ? position.bottom_right : tblPosIn == "Sol Üst" ? position.top_left : position.bottom_left,
     2, 4, bgcolor = color.new(chart.bg_color, 12), frame_color = color.new(chart.fg_color, 78), frame_width = 1, border_width = 1, border_color = color.new(chart.fg_color, 88))

if showTbl and barstate.islast
    table.cell(tbl, 0, 0, "Likidite PRO", text_color = chart.fg_color, text_halign = text.align_left)
    table.cell(tbl, 1, 0, f_tfName(timeframe.in_seconds()), text_color = color.gray, text_halign = text.align_right)
    table.cell(tbl, 0, 1, "Tepe (Üst)", text_color = colUp, text_halign = text.align_left)
    table.cell(tbl, 1, 1, na(nearUp) ? "—" : str.tostring(nearUp, format.mintick), text_color = chart.fg_color, text_halign = text.align_right)
    table.cell(tbl, 0, 2, "Dip (Alt)", text_color = colDn, text_halign = text.align_left)
    table.cell(tbl, 1, 2, na(nearDn) ? "—" : str.tostring(nearDn, format.mintick), text_color = chart.fg_color, text_halign = text.align_right)
    table.cell(tbl, 0, 3, "Aktif / Alınan", text_color = color.gray, text_halign = text.align_left)
    table.cell(tbl, 1, 3, str.tostring(act.size()) + " / " + str.tostring(taken.size()), text_color = chart.fg_color, text_halign = text.align_right)

plot(nearUp, "En yakın tepe likiditesi (üst)", display = display.data_window)
plot(nearDn, "En yakın dip likiditesi (alt)", display = display.data_window)`,
  },
  {
    id: 'ema_cross_signal',
    name: 'EMA 9/21 Kesişim + AL/SAT',
    category: 'Trend',
    overlay: true,
    description: 'Hızlı/Yavaş EMA bulutu, dinamik trend dolgusu ve otomatik AL/SAT sinyalleri.',
    code: `//@version=5
indicator("EMA 9/21 Kesişim + AL/SAT", overlay=true)

fastLen = input.int(9, "Hızlı EMA")
slowLen = input.int(21, "Yavaş EMA")

fastEma = ta.ema(close, fastLen)
slowEma = ta.ema(close, slowLen)

bullTrend = fastEma >= slowEma
pFast = plot(fastEma, title="EMA 9", color=#26a69a, linewidth=2)
pSlow = plot(slowEma, title="EMA 21", color=#ef5350, linewidth=2)

fillColor = bullTrend ? color.new(color.teal, 84) : color.new(color.red, 84)
fill(pFast, pSlow, color=fillColor)

buySignal = ta.crossover(fastEma, slowEma)
sellSignal = ta.crossunder(fastEma, slowEma)

plotshape(buySignal, title="AL Sinyali", style=shape.labelup, location=location.belowbar, color=#26a69a, text="AL", textcolor=#ffffff)
plotshape(sellSignal, title="SAT Sinyali", style=shape.labeldown, location=location.abovebar, color=#ef5350, text="SAT", textcolor=#ffffff)
bgcolor(buySignal ? color.new(color.green, 88) : sellSignal ? color.new(color.red, 88) : na)`,
  },
  {
    id: 'supertrend_pro',
    name: 'Supertrend Pro (ATR)',
    category: 'Trend',
    overlay: true,
    description: 'ATR tabanlı Supertrend çizgisi ve yön değişimlerinde anlık trend dönüş işaretleri.',
    code: `//@version=5
indicator("Supertrend Pro", overlay=true)

atrPeriod = input.int(10, "ATR Periyodu")
factor = input.float(3.0, "Çarpan")

[supertrend, direction] = ta.supertrend(factor, atrPeriod)

upTrend = direction < 0
lineColor = upTrend ? #26a69a : #ef5350

plot(supertrend, title="Supertrend", color=lineColor, linewidth=2)

trendUp = direction < 0 and direction[1] > 0
trendDown = direction > 0 and direction[1] < 0

plotshape(trendUp, title="Yükseliş Başladı", style=shape.triangleup, location=location.belowbar, color=#26a69a, text="AL", textcolor=#26a69a)
plotshape(trendDown, title="Düşüş Başladı", style=shape.triangledown, location=location.abovebar, color=#ef5350, text="SAT", textcolor=#ef5350)`,
  },
  {
    id: 'rsi_ma_oscillator',
    name: 'RSI (14) + Hareketli Ortalama',
    category: 'Osilatör',
    overlay: false,
    description: 'Alt panelde RSI 14, 9 periyot sinyal ortalaması ve 70/50/30 aşırı alım-satım bantları.',
    code: `//@version=5
indicator("RSI (14) + Sinyal", overlay=false)

rsiLen = input.int(14, "RSI Periyodu")
maLen = input.int(9, "Sinyal Ortalaması")

rsiVal = ta.rsi(close, rsiLen)
rsiMa = ta.sma(rsiVal, maLen)

plot(rsiVal, title="RSI", color=#ab47bc, linewidth=2)
plot(rsiMa, title="RSI MA", color=#f59e0b, linewidth=1)

hline(70, title="Aşırı Alım", color=#ef5350, linestyle=hline.style_dashed)
hline(50, title="Orta Eksen", color=#787b86, linestyle=hline.style_dotted)
hline(30, title="Aşırı Satım", color=#26a69a, linestyle=hline.style_dashed)

bgcolor(rsiVal > 70 ? color.new(color.red, 88) : rsiVal < 30 ? color.new(color.green, 88) : na)`,
  },
  {
    id: 'macd_4color',
    name: 'MACD 4 Renkli Histogram',
    category: 'Osilatör',
    overlay: false,
    description: 'Momentum güçlenme/zayıflama renkli MACD histogramı, MACD ve Sinyal çizgileri.',
    code: `//@version=5
indicator("MACD 4 Renkli", overlay=false)

fastLen = input.int(12, "Hızlı")
slowLen = input.int(26, "Yavaş")
sigLen = input.int(9, "Sinyal")

[macdLine, signalLine, histLine] = ta.macd(close, fastLen, slowLen, sigLen)

histColor = histLine >= 0 ? (histLine > histLine[1] ? #26a69a : #b2dfdb) : (histLine < histLine[1] ? #ef5350 : #ffcdd2)

plot(histLine, title="Histogram", color=histColor, style=plot.style_histogram, linewidth=2)
plot(macdLine, title="MACD", color=#2962ff, linewidth=2)
plot(signalLine, title="Sinyal", color=#ff6d00, linewidth=1)
hline(0, title="Sıfır Çizgisi", color=#787b86, linestyle=hline.style_dotted)`,
  },
  {
    id: 'bollinger_breakout',
    name: 'Bollinger Bantları + Kırılım',
    category: 'Volatilite',
    overlay: true,
    description: '20 periyot 2 standart sapmalı Bollinger kanalı, dolgu alanı ve bant kırılım sinyalleri.',
    code: `//@version=5
indicator("Bollinger Kırılım", overlay=true)

length = input.int(20, "Periyot")
mult = input.float(2.0, "Çarpan")

[basis, upper, lower] = ta.bb(close, length, mult)

pUpper = plot(upper, title="Üst Bant", color=#2962ff, linewidth=1)
plot(basis, title="Orta (SMA)", color=#f59e0b, linewidth=1)
pLower = plot(lower, title="Alt Bant", color=#2962ff, linewidth=1)

fill(pUpper, pLower, color=color.new(color.blue, 90))

breakUp = ta.crossover(close, upper)
breakDown = ta.crossunder(close, lower)

plotshape(breakUp, title="Üst Kırılım", style=shape.triangleup, location=location.belowbar, color=#26a69a, text="KIR", textcolor=#26a69a)
plotshape(breakDown, title="Alt Kırılım", style=shape.triangledown, location=location.abovebar, color=#ef5350, text="KIR", textcolor=#ef5350)`,
  },
  {
    id: 'donchian_turtle',
    name: 'Turtle Kanal Stratejisi (20/10)',
    category: 'Strateji',
    overlay: true,
    description: '20 barlık yüksek kırılımla giriş, 10 barlık düşük kırılımla çıkış sinyali üreten klasik strateji.',
    code: `//@version=5
strategy("Turtle Kanal 20/10", overlay=true)

entryLen = input.int(20, "Giriş Kanalı")
exitLen = input.int(10, "Çıkış Kanalı")

upperCh = ta.highest(high[1], entryLen)
lowerCh = ta.lowest(low[1], exitLen)
midCh = (upperCh + lowerCh) / 2

pUp = plot(upperCh, title="20 Bar Yüksek", color=#26a69a, linewidth=1)
plot(midCh, title="Orta Kanal", color=#787b86, linewidth=1)
pLow = plot(lowerCh, title="10 Bar Düşük", color=#ef5350, linewidth=1)
fill(pUp, pLow, color=color.new(color.blue, 92))

longCond = ta.crossover(close, upperCh)
exitCond = ta.crossunder(close, lowerCh)

strategy.entry("Uzun", strategy.long, when=longCond)
strategy.close("Uzun", when=exitCond)`,
  },
  {
    id: 'blank_script',
    name: 'Boş Komut Dosyası (v6)',
    category: 'Boş',
    overlay: true,
    description: 'Sıfırdan kendi Pine Script v5/v6 göstergenizi yazmak için temiz başlangıç şablonu.',
    code: `//@version=6
indicator("Özel Göstergem", overlay=true)

len = input.int(20, "Periyot")
ma = ta.ema(close, len)

plot(ma, title="EMA", color=#2962ff, linewidth=2)`,
  },
];

export const PINE_SYNTAX_REFERENCE: ReadonlyArray<{
  readonly group: string;
  readonly items: ReadonlyArray<{ readonly signature: string; readonly desc: string }>;
}> = [
  {
    group: 'Yerleşik Seriler & Durum',
    items: [
      { signature: 'open, high, low, close, volume', desc: 'OHLCV mum serileri' },
      { signature: 'hl2, hlc3, ohlc4, bar_index, time', desc: 'Fiyat, mum indeksi ve zaman damgası (ms)' },
      { signature: 'barstate.isconfirmed / barstate.islast', desc: 'Mum kapanış ve son mum kontrolleri' },
      { signature: 'timeframe.in_seconds() / input.timeframe("")', desc: 'Zaman dilimi saniyesi ve seçicisi' },
    ],
  },
  {
    group: 'Teknik Analiz (ta.*)',
    items: [
      { signature: 'ta.sma(src, len) / ta.ema(src, len)', desc: 'Basit ve Üssel Hareketli Ortalama' },
      { signature: 'ta.pivothigh(high, 5, 5) / ta.pivotlow(low, 5, 5)', desc: 'Swing tepe ve dip noktası tespiti' },
      { signature: 'ta.rsi(src, len) / ta.atr(14)', desc: 'RSI ve ATR volatilite ölçümü' },
      { signature: '[m, s, h] = ta.macd(src, 12, 26, 9)', desc: 'MACD, Sinyal ve Histogram üçlüsü' },
      { signature: '[b, u, l] = ta.bb(src, 20, 2.0)', desc: 'Bollinger Orta, Üst ve Alt bant' },
      { signature: '[st, dir] = ta.supertrend(3.0, 10)', desc: 'Supertrend değeri ve yön (-1/+1)' },
      { signature: 'ta.crossover(a, b) / ta.crossunder(a, b)', desc: 'Yukarı / Aşağı kesişim tespiti' },
      { signature: 'ta.highest(src, len) / ta.lowest(src, len)', desc: 'Son N barın en yükseği / düşüğü' },
    ],
  },
  {
    group: 'Pine v6 Çizim Nesneleri & Tablo',
    items: [
      { signature: 'line.new(x1, y1, x2, y2, xloc, color, width, style)', desc: 'Dinamik çizgi nesnesi (bar_index / bar_time)' },
      { signature: 'label.new(x, y, text, style, color, textcolor, tooltip)', desc: 'Üzerine gelince açıklamalı etiket nesnesi' },
      { signature: 'box.new(left, top, right, bottom, bgcolor, border_color)', desc: 'FVG / Order Block bölge kutusu' },
      { signature: 'table.new(position.top_right, 2, 4, bgcolor)', desc: 'Grafik köşesinde bilgi HUD tablosu' },
      { signature: 'table.cell(tbl, col, row, text) / table.merge_cells', desc: 'Tablo hücresi doldurma ve birleştirme' },
      { signature: 'type Liq / array.new<Liq>()', desc: 'Özel veri tipi (UDT) ve tip güvenli diziler' },
    ],
  },
  {
    group: 'Klasik Plot & Sinyal Fonksiyonları',
    items: [
      { signature: 'plot(src, title, color, linewidth, style)', desc: 'Çizgi, histogram, daire, alan çiz' },
      { signature: 'hline(price, title, color, linestyle)', desc: 'Sabit yatay referans çizgisi' },
      { signature: 'fill(p1, p2, color)', desc: 'İki plot arası renkli dolgu' },
      { signature: 'plotshape(cond, style, location, color, text)', desc: 'Mum üstü/altı AL-SAT ve işaretler' },
      { signature: 'barcolor(cond ? #f5b800 : na)', desc: 'Koşula göre mum gövde ve fitil rengini boya' },
      { signature: 'bgcolor(color) / color.new(color.teal, 80)', desc: 'Arka plan vurgusu ve şeffaflık' },
    ],
  },
];
