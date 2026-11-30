/**
 * [MODÜL: TEKNİK İNDİKATÖR HESAPLAYICI (technicalindicators TABANLI)]
 * Amaç: OHLCV mum serisi üzerinden 21 farklı profesyonel TradingView göstergesini
 * `technicalindicators` kütüphanesi ve saf deterministik algoritmalarla hesaplar.
 * Mimar Notu: `technicalindicators` çıktıları ısıtma (warm-up) periyodu kadar kısa
 * döndüğünden, tüm diziler mum dizisiyle 1:1 indeks eşleşmesi için soldan null ile hizalanır.
 */

import {
  ADX,
  ATR,
  BollingerBands,
  CCI,
  EMA,
  IchimokuCloud,
  MACD,
  MFI,
  OBV,
  PSAR,
  RSI,
  SMA,
  StochasticRSI,
  VWAP,
} from 'technicalindicators';
import { INDICATOR_PERIODS } from '../constants/market';
import {
  AdxPoint,
  BollingerPoint,
  Candle,
  DonchianPoint,
  FvgZone,
  IchimokuPoint,
  IndicatorSeries,
  MacdPoint,
  StochRsiPoint,
  SupertrendPoint,
} from '../types/chart';

function padLeft<T, R>(
  raw: ReadonlyArray<T>,
  targetLength: number,
  mapper: (v: T) => R,
  emptyValue: R
): ReadonlyArray<R> {
  const result: R[] = new Array(targetLength).fill(emptyValue);
  const offset = Math.max(0, targetLength - raw.length);
  for (let i = 0; i < raw.length; i++) {
    const idx = offset + i;
    if (idx < targetLength) {
      result[idx] = mapper(raw[i]);
    }
  }
  return result;
}

function safeCompute<T>(fn: () => ReadonlyArray<T>, fallback: ReadonlyArray<T>): ReadonlyArray<T> {
  try {
    return fn();
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bilinmeyen hesaplama hatası';
    console.warn(`[UYARI] Teknik indikatör hesaplanırken hata yakalandı: ${msg}`);
    return fallback;
  }
}

/**
 * ATR tabanlı Supertrend (10, 3) göstergesini hesaplar.
 * Mimar Notu: Yön değişimi kapanış fiyatının üst/alt bantları kırmasıyla belirlenir;
 * yükseliş trendinde alt bant, düşüş trendinde üst bant takip çizgisi olur.
 */
function calculateSupertrend(
  candles: ReadonlyArray<Candle>,
  atrSeries: ReadonlyArray<number | null>,
  multiplier: number = INDICATOR_PERIODS.SUPERTREND_MULT
): ReadonlyArray<SupertrendPoint> {
  const n = candles.length;
  const result: SupertrendPoint[] = new Array(n).fill({ value: null, direction: null });
  if (n === 0) return result;

  let prevFinalUpper = 0;
  let prevFinalLower = 0;
  let prevDir: 'up' | 'down' = 'up';
  let initialized = false;

  for (let i = 0; i < n; i++) {
    const atr = atrSeries[i];
    if (atr === null || !Number.isFinite(atr)) continue;

    const hl2 = (candles[i].high + candles[i].low) / 2;
    const basicUpper = hl2 + multiplier * atr;
    const basicLower = hl2 - multiplier * atr;

    if (!initialized) {
      prevFinalUpper = basicUpper;
      prevFinalLower = basicLower;
      prevDir = candles[i].close >= hl2 ? 'up' : 'down';
      initialized = true;
      result[i] = {
        value: prevDir === 'up' ? prevFinalLower : prevFinalUpper,
        direction: prevDir,
      };
      continue;
    }

    const prevClose = candles[i - 1].close;
    const finalUpper =
      basicUpper < prevFinalUpper || prevClose > prevFinalUpper ? basicUpper : prevFinalUpper;
    const finalLower =
      basicLower > prevFinalLower || prevClose < prevFinalLower ? basicLower : prevFinalLower;

    let dir: 'up' | 'down' = prevDir;
    if (prevDir === 'up' && candles[i].close < finalLower) {
      dir = 'down';
    } else if (prevDir === 'down' && candles[i].close > finalUpper) {
      dir = 'up';
    }

    prevFinalUpper = finalUpper;
    prevFinalLower = finalLower;
    prevDir = dir;

    result[i] = {
      value: dir === 'up' ? finalLower : finalUpper,
      direction: dir,
    };
  }

  return result;
}

/** Donchian Kanalı (N barlık en yüksek tepe / en düşük dip) */
function calculateDonchian(
  candles: ReadonlyArray<Candle>,
  period: number = INDICATOR_PERIODS.DONCHIAN_PERIOD
): ReadonlyArray<DonchianPoint> {
  const n = candles.length;
  const empty: DonchianPoint = { upper: null, middle: null, lower: null };
  const result: DonchianPoint[] = new Array(n).fill(empty);
  if (n < period) return result;

  for (let i = period - 1; i < n; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      if (candles[j].high > hi) hi = candles[j].high;
      if (candles[j].low < lo) lo = candles[j].low;
    }
    result[i] = { upper: hi, middle: (hi + lo) / 2, lower: lo };
  }

  return result;
}

/**
 * Smart Money Concepts — Fair Value Gap (FVG / Adil Değer Boşluğu) tespiti.
 * Mimar Notu: 3 ardışık mumda (i-2, i-1, i) 1. mumun fitili ile 3. mumun fitili
 * arasında kapanmamış fiyat boşluğu oluştuğunda kurumsal dengesizlik bölgesi olarak işaretlenir
 * ve fiyat o boşluğu doldurana kadar sağa uzatılır.
 */
function calculateFairValueGaps(candles: ReadonlyArray<Candle>): ReadonlyArray<FvgZone> {
  const zones: FvgZone[] = [];
  const n = candles.length;
  if (n < 3) return zones;

  for (let i = 2; i < n; i++) {
    const c1 = candles[i - 2];
    const c3 = candles[i];
    const minGap = c3.close * 0.0025; // Gürültüyü elemek için en az %0.25 boşluk eşiği

    // Yükseliş FVG (Bullish Imbalance): c3.low > c1.high
    if (c3.low - c1.high > minGap) {
      let endIdx = Math.min(n - 1, i + 28);
      for (let k = i + 1; k < n; k++) {
        if (candles[k].low <= c1.high) {
          endIdx = k;
          break;
        }
      }
      zones.push({
        startIndex: i - 1,
        endIndex: endIdx,
        top: c3.low,
        bottom: c1.high,
        direction: 'bullish',
      });
    }

    // Düşüş FVG (Bearish Imbalance): c1.low > c3.high
    if (c1.low - c3.high > minGap) {
      let endIdx = Math.min(n - 1, i + 28);
      for (let k = i + 1; k < n; k++) {
        if (candles[k].high >= c1.low) {
          endIdx = k;
          break;
        }
      }
      zones.push({
        startIndex: i - 1,
        endIndex: endIdx,
        top: c1.low,
        bottom: c3.high,
        direction: 'bearish',
      });
    }
  }

  // En güncel 24 boşluğu döndürerek grafiği temiz tut
  return zones.slice(-24);
}

/**
 * Tüm 21 teknik indikatör serisini `technicalindicators` kütüphanesiyle tek geçişte hesaplar.
 */
export function computeAllIndicators(candles: ReadonlyArray<Candle>): IndicatorSeries {
  const n = candles.length;
  const emptyNums: ReadonlyArray<number | null> = new Array(n).fill(null);
  const emptyBB: ReadonlyArray<BollingerPoint> = new Array(n).fill({
    upper: null,
    middle: null,
    lower: null,
  });
  const emptyIchimoku: ReadonlyArray<IchimokuPoint> = new Array(n).fill({
    conversion: null,
    base: null,
    spanA: null,
    spanB: null,
  });
  const emptyMacd: ReadonlyArray<MacdPoint> = new Array(n).fill({
    macd: null,
    signal: null,
    histogram: null,
  });
  const emptyStoch: ReadonlyArray<StochRsiPoint> = new Array(n).fill({ k: null, d: null });
  const emptyAdx: ReadonlyArray<AdxPoint> = new Array(n).fill({
    adx: null,
    pdi: null,
    mdi: null,
  });

  if (n === 0) {
    return {
      ema9: emptyNums,
      ema20: emptyNums,
      ema50: emptyNums,
      ema100: emptyNums,
      sma200: emptyNums,
      bollinger: emptyBB,
      vwap: emptyNums,
      supertrend: [],
      ichimoku: emptyIchimoku,
      psar: emptyNums,
      donchian: [],
      fvgZones: [],
      volumeMa20: emptyNums,
      rvol20: emptyNums,
      rsi14: emptyNums,
      macd: emptyMacd,
      stochRsi: emptyStoch,
      obv: emptyNums,
      atr14: emptyNums,
      cci20: emptyNums,
      mfi14: emptyNums,
      adx14: emptyAdx,
    };
  }

  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const volumes = candles.map((c) => Math.max(0, c.volume));

  const ema9 = safeCompute(
    () => padLeft(EMA.calculate({ period: INDICATOR_PERIODS.EMA_FAST, values: closes }), n, (v) => v, null),
    emptyNums
  );
  const ema20 = safeCompute(
    () => padLeft(EMA.calculate({ period: INDICATOR_PERIODS.EMA_SHORT, values: closes }), n, (v) => v, null),
    emptyNums
  );
  const ema50 = safeCompute(
    () => padLeft(EMA.calculate({ period: INDICATOR_PERIODS.EMA_MEDIUM, values: closes }), n, (v) => v, null),
    emptyNums
  );
  const ema100 = safeCompute(
    () => padLeft(EMA.calculate({ period: INDICATOR_PERIODS.EMA_TREND, values: closes }), n, (v) => v, null),
    emptyNums
  );
  const sma200 = safeCompute(
    () => padLeft(SMA.calculate({ period: INDICATOR_PERIODS.SMA_LONG, values: closes }), n, (v) => v, null),
    emptyNums
  );

  const bollinger = safeCompute(
    () =>
      padLeft(
        BollingerBands.calculate({
          period: INDICATOR_PERIODS.BB_PERIOD,
          stdDev: INDICATOR_PERIODS.BB_STD_DEV,
          values: closes,
        }),
        n,
        (b) => ({
          upper: Number.isFinite(b.upper) ? b.upper : null,
          middle: Number.isFinite(b.middle) ? b.middle : null,
          lower: Number.isFinite(b.lower) ? b.lower : null,
        }),
        { upper: null, middle: null, lower: null }
      ),
    emptyBB
  );

  const vwap = safeCompute(
    () =>
      padLeft(
        VWAP.calculate({ high: highs, low: lows, close: closes, volume: volumes }),
        n,
        (v) => (Number.isFinite(v) ? v : null),
        null
      ),
    emptyNums
  );

  const atr10 = safeCompute(
    () =>
      padLeft(
        ATR.calculate({
          high: highs,
          low: lows,
          close: closes,
          period: INDICATOR_PERIODS.SUPERTREND_PERIOD,
        }),
        n,
        (v) => (Number.isFinite(v) ? v : null),
        null
      ),
    emptyNums
  );

  const supertrend = calculateSupertrend(candles, atr10, INDICATOR_PERIODS.SUPERTREND_MULT);

  const ichimoku = safeCompute(
    () =>
      padLeft(
        IchimokuCloud.calculate({
          high: highs,
          low: lows,
          conversionPeriod: 9,
          basePeriod: 26,
          spanPeriod: 52,
          displacement: 26,
        }),
        n,
        (pt) => ({
          conversion: Number.isFinite(pt.conversion) ? pt.conversion : null,
          base: Number.isFinite(pt.base) ? pt.base : null,
          spanA: Number.isFinite(pt.spanA) ? pt.spanA : null,
          spanB: Number.isFinite(pt.spanB) ? pt.spanB : null,
        }),
        { conversion: null, base: null, spanA: null, spanB: null }
      ),
    emptyIchimoku
  );

  const psar = safeCompute(
    () =>
      padLeft(
        PSAR.calculate({ high: highs, low: lows, step: 0.02, max: 0.2 }),
        n,
        (v) => (Number.isFinite(v) ? v : null),
        null
      ),
    emptyNums
  );

  const donchian = calculateDonchian(candles, INDICATOR_PERIODS.DONCHIAN_PERIOD);
  const fvgZones = calculateFairValueGaps(candles);

  const volumeMa20 = safeCompute(
    () =>
      padLeft(
        SMA.calculate({ period: INDICATOR_PERIODS.VOLUME_MA_PERIOD, values: volumes }),
        n,
        (v) => (Number.isFinite(v) ? v : null),
        null
      ),
    emptyNums
  );

  // Mimar Notu: Göreceli Hacim (RVOL), mevcut mumun kendi hacmini ortalamaya katmadan
  // önceki 20 mumun hacim ortalamasına bölerek hesaplanır; böylece hacim patlamaları
  // kendilerini seyreltmez ve Çubuk Tekrarı sırasında gelecek verisi sızmaz.
  const rvol20 = safeCompute(() => {
    const period = INDICATOR_PERIODS.RVOL_PERIOD;
    const minWarmup = 5;
    const out: (number | null)[] = new Array(n).fill(null);
    let rollingSum = 0;

    for (let i = 0; i < n; i++) {
      if (i >= minWarmup) {
        const windowCount = Math.min(i, period);
        const avgPrev = rollingSum / windowCount;
        const currVol = volumes[i];
        out[i] =
          avgPrev > 0 && currVol > 0 && Number.isFinite(currVol / avgPrev)
            ? currVol / avgPrev
            : null;
      }

      rollingSum += volumes[i];
      if (i >= period) {
        rollingSum -= volumes[i - period];
      }
    }
    return out;
  }, emptyNums);

  const rsi14 = safeCompute(
    () =>
      padLeft(
        RSI.calculate({ period: INDICATOR_PERIODS.RSI_PERIOD, values: closes }),
        n,
        (v) => (Number.isFinite(v) ? v : null),
        null
      ),
    emptyNums
  );

  const macd = safeCompute(
    () =>
      padLeft(
        MACD.calculate({
          values: closes,
          fastPeriod: INDICATOR_PERIODS.MACD_FAST,
          slowPeriod: INDICATOR_PERIODS.MACD_SLOW,
          signalPeriod: INDICATOR_PERIODS.MACD_SIGNAL,
          SimpleMAOscillator: false,
          SimpleMASignal: false,
        }),
        n,
        (pt) => ({
          macd: pt.MACD !== undefined && Number.isFinite(pt.MACD) ? pt.MACD : null,
          signal: pt.signal !== undefined && Number.isFinite(pt.signal) ? pt.signal : null,
          histogram:
            pt.histogram !== undefined && Number.isFinite(pt.histogram) ? pt.histogram : null,
        }),
        { macd: null, signal: null, histogram: null }
      ),
    emptyMacd
  );

  const stochRsi = safeCompute(
    () =>
      padLeft(
        StochasticRSI.calculate({
          values: closes,
          rsiPeriod: 14,
          stochasticPeriod: 14,
          kPeriod: 3,
          dPeriod: 3,
        }),
        n,
        (pt) => ({
          k: Number.isFinite(pt.k) ? pt.k : null,
          d: Number.isFinite(pt.d) ? pt.d : null,
        }),
        { k: null, d: null }
      ),
    emptyStoch
  );

  const obv = safeCompute(
    () =>
      padLeft(
        OBV.calculate({ close: closes, volume: volumes }),
        n,
        (v) => (Number.isFinite(v) ? v : null),
        null
      ),
    emptyNums
  );

  const atr14 = safeCompute(
    () =>
      padLeft(
        ATR.calculate({
          high: highs,
          low: lows,
          close: closes,
          period: INDICATOR_PERIODS.ATR_PERIOD,
        }),
        n,
        (v) => (Number.isFinite(v) ? v : null),
        null
      ),
    emptyNums
  );

  const cci20 = safeCompute(
    () =>
      padLeft(
        CCI.calculate({
          high: highs,
          low: lows,
          close: closes,
          period: INDICATOR_PERIODS.CCI_PERIOD,
        }),
        n,
        (v) => (Number.isFinite(v) ? v : null),
        null
      ),
    emptyNums
  );

  const mfi14 = safeCompute(
    () =>
      padLeft(
        MFI.calculate({
          high: highs,
          low: lows,
          close: closes,
          volume: volumes,
          period: INDICATOR_PERIODS.MFI_PERIOD,
        }),
        n,
        (v) => (Number.isFinite(v) ? v : null),
        null
      ),
    emptyNums
  );

  const adx14 = safeCompute(
    () =>
      padLeft(
        ADX.calculate({
          high: highs,
          low: lows,
          close: closes,
          period: INDICATOR_PERIODS.ADX_PERIOD,
        }),
        n,
        (pt) => ({
          adx: Number.isFinite(pt.adx) ? pt.adx : null,
          pdi: Number.isFinite(pt.pdi) ? pt.pdi : null,
          mdi: Number.isFinite(pt.mdi) ? pt.mdi : null,
        }),
        { adx: null, pdi: null, mdi: null }
      ),
    emptyAdx
  );

  return {
    ema9,
    ema20,
    ema50,
    ema100,
    sma200,
    bollinger,
    vwap,
    supertrend,
    ichimoku,
    psar,
    donchian,
    fvgZones,
    volumeMa20,
    rvol20,
    rsi14,
    macd,
    stochRsi,
    obv,
    atr14,
    cci20,
    mfi14,
    adx14,
  };
}
