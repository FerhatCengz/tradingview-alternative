/**
 * [MODÜL: PİYASA VERİSİ SERVİSİ]
 * Amaç: Borsa İstanbul (BIST) hisseleri için Yahoo Finance API üzerinden CORS proxy
 * yardımıyla canlı OHLCV verisi çeker; ağ veya CORS kısıtlamasında çökmeden
 * hissenin gerçek fiyat bandına uygun simüle edilmiş veri üretir.
 * Mimar Notu: Proxy sunucuları zaman zaman yanıt vermeyebilir; bu riski yönetmek için
 * her proxy isteği AbortController zaman aşımı ile korunur ve sıralı yedekleme uygulanır.
 */

import {
  CHART_LIMITS,
  DEFAULT_BIST_STOCKS,
  TIMEFRAME_SPECS,
} from '../constants/market';
import {
  Candle,
  DataSourceMode,
  MarketAssetClass,
  MarketFetchResult,
  StockMeta,
  TimeframeKey,
} from '../types/chart';

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      timestamp?: Array<number | null>;
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
    error?: {
      code?: string;
      description?: string;
    } | null;
  };
}

const CORS_PROXIES: ReadonlyArray<{
  readonly name: string;
  readonly buildUrl: (targetUrl: string) => string;
  readonly unwrap: (rawJson: unknown) => unknown;
}> = [
  {
    name: 'corsproxy.io',
    buildUrl: (targetUrl) => `https://corsproxy.io/?${encodeURIComponent(targetUrl)}`,
    unwrap: (rawJson) => rawJson,
  },
  {
    name: 'allorigins.win',
    buildUrl: (targetUrl) =>
      `https://api.allorigins.win/get?url=${encodeURIComponent(targetUrl)}`,
    unwrap: (rawJson) => {
      if (
        typeof rawJson === 'object' &&
        rawJson !== null &&
        'contents' in rawJson &&
        typeof (rawJson as { contents: unknown }).contents === 'string'
      ) {
        return JSON.parse((rawJson as { contents: string }).contents);
      }
      return rawJson;
    },
  },
];

/** Hızlı O(1) sembol, Yahoo kodu ve Türkçe/İngilizce takma ad arama haritası */
const INSTRUMENT_LOOKUP: ReadonlyMap<string, StockMeta> = (() => {
  const map = new Map<string, StockMeta>();
  for (const item of DEFAULT_BIST_STOCKS) {
    map.set(item.symbol.toUpperCase(), item);
    map.set(item.yahooSymbol.toUpperCase(), item);
    if (item.yahooSymbol.toUpperCase().endsWith('.IS')) {
      map.set(item.yahooSymbol.toUpperCase().slice(0, -3), item);
    }
    if (item.aliases) {
      for (const alias of item.aliases) {
        const key = alias.trim().toUpperCase();
        if (key && !map.has(key)) {
          map.set(key, item);
        }
        const compact = key.replace(/[\s/]/g, '');
        if (compact && !map.has(compact)) {
          map.set(compact, item);
        }
      }
    }
  }
  return map;
})();

/**
 * Kullanıcıdan gelen piyasa sembolünü temizler ve bilinen bir katalog
 * enstrümanıysa (veya takma adıysa, örn. ALTIN -> XAUUSD, BTC -> BTCUSDT)
 * kanonik koda dönüştürür.
 * Mimar Notu: Çoklu piyasa kodlarındaki `-`, `=`, `.`, `^` karakterlerine izin verirken
 * tehlikeli karakterleri ve uzun dizileri kesin olarak keser.
 */
export function sanitizeMarketSymbol(rawInput: string): string {
  const trimmed = rawInput.trim().toUpperCase();
  if (!trimmed) return 'THYAO';

  const directMatch = INSTRUMENT_LOOKUP.get(trimmed);
  if (directMatch) return directMatch.symbol;

  const compact = trimmed.replace(/[\s/]/g, '');
  const compactMatch = INSTRUMENT_LOOKUP.get(compact);
  if (compactMatch) return compactMatch.symbol;

  const strippedIs = compact.replace(/\.IS$/i, '');
  const strippedMatch = INSTRUMENT_LOOKUP.get(strippedIs);
  if (strippedMatch) return strippedMatch.symbol;

  const cleaned = compact.replace(/[^A-Z0-9.^=-]/g, '').slice(0, 16);
  if (!cleaned || cleaned.includes('..')) {
    return 'THYAO';
  }
  return cleaned;
}

/** Geriye dönük uyumluluk için dışa aktarılan takma ad */
export const sanitizeBistSymbol = sanitizeMarketSymbol;

/**
 * Verilen sembol için tanımlı çoklu piyasa meta verisini döner; katalogda yoksa
 * Yahoo sonekine (-USD, =X, =F, ^, .IS) göre piyasa sınıfını ve hassasiyetini akıllıca çıkarır.
 */
export function resolveStockMeta(symbol: string): StockMeta {
  const clean = sanitizeMarketSymbol(symbol);
  const found = INSTRUMENT_LOOKUP.get(clean);
  if (found) {
    return found;
  }

  const seed = hashString(clean);

  // Kripto soneki (örn. PEPE-USD, SUI-USD veya SUIUSDT)
  if (clean.endsWith('-USD') || (clean.endsWith('USDT') && clean.length >= 6)) {
    const baseCoin = clean.endsWith('-USD') ? clean.slice(0, -4) : clean.slice(0, -4);
    return {
      symbol: clean,
      yahooSymbol: clean.endsWith('-USD') ? clean : `${baseCoin}-USD`,
      name: `${baseCoin} / US Dollar`,
      sector: 'Kripto Para',
      market: MarketAssetClass.CRYPTO,
      exchange: 'CRYPTO',
      currency: 'USD',
      currencySymbol: '$',
      decimals: 4,
      basePrice: Number((1.2 + (seed % 180) + (seed % 97) / 100).toFixed(4)),
      dailyVolatility: 0.048,
      avgVolume: 250_000_000 + (seed % 600_000_000),
    };
  }

  // Forex soneki (=X)
  if (clean.endsWith('=X')) {
    const pair = clean.slice(0, -2);
    return {
      symbol: clean,
      yahooSymbol: clean,
      name: `${pair} Paritesi`,
      sector: 'Forex & Döviz',
      market: MarketAssetClass.FOREX,
      exchange: 'FOREX',
      currency: 'FX',
      currencySymbol: '',
      decimals: 4,
      basePrice: Number((0.85 + ((seed % 120) / 100)).toFixed(4)),
      dailyVolatility: 0.006,
      avgVolume: 750_000,
    };
  }

  // Emtia vadeli soneki (=F)
  if (clean.endsWith('=F')) {
    return {
      symbol: clean,
      yahooSymbol: clean,
      name: `${clean} Vadeli Emtia`,
      sector: 'Emtia',
      market: MarketAssetClass.COMMODITY,
      exchange: 'FUTURES',
      currency: 'USD',
      currencySymbol: '$',
      decimals: 2,
      basePrice: Number((65 + (seed % 400)).toFixed(2)),
      dailyVolatility: 0.018,
      avgVolume: 85_000,
    };
  }

  // Küresel endeks öneki (^)
  if (clean.startsWith('^')) {
    return {
      symbol: clean,
      yahooSymbol: clean,
      name: `${clean} Endeksi`,
      sector: 'Küresel Endeks',
      market: MarketAssetClass.INDEX,
      exchange: 'INDEX',
      currency: 'PUAN',
      currencySymbol: '',
      decimals: 2,
      basePrice: Number((3500 + (seed % 12000)).toFixed(2)),
      dailyVolatility: 0.012,
      avgVolume: 400_000_000,
    };
  }

  // Varsayılan özel BIST hissesi (örn. KRDMD, VESTL, TAVHL, EKGYO)
  const bareBist = clean.replace(/\.IS$/i, '');
  const priceBand = 18 + (seed % 260) + (seed % 97) / 100;
  return {
    symbol: bareBist,
    yahooSymbol: `${bareBist}.IS`,
    name: `${bareBist} (Borsa İstanbul)`,
    sector: 'BIST',
    market: MarketAssetClass.BIST,
    exchange: 'BIST',
    currency: 'TRY',
    currencySymbol: '₺',
    decimals: 2,
    basePrice: Number(priceBand.toFixed(2)),
    dailyVolatility: 0.024,
    avgVolume: 8_500_000 + (seed % 25_000_000),
  };
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/**
 * Deterministik sözde rastgele sayı üreteci (Mulberry32).
 * Mimar Notu: Aynı sembol + zaman dilimi seçildiğinde tutarlı grafik üretir,
 * sayfa yenilendiğinde kullanıcının çizdiği trend/destek çizgileri fiyatla uyumlu kalır.
 */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Box-Muller dönüşümü ile standart normal dağılım üretir.
 */
function nextGaussian(rand: () => number): number {
  const u1 = Math.max(rand(), 1e-7);
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Enstrümanın piyasa sınıfına ve ondalık hassasiyetine uygun fiyat yuvarlaması.
 * Mimar Notu: BIST hisseleri TL adım kurallarına, Forex/Kripto/Emtia kendi ondalık basamaklarına uyar.
 */
function roundPriceForAsset(price: number, meta: StockMeta): number {
  if (meta.market === MarketAssetClass.BIST) {
    if (price >= 100) return Math.round(price * 4) / 4;
    if (price >= 50) return Math.round(price * 10) / 10;
    if (price >= 20) return Math.round(price * 50) / 50;
    return Math.round(price * 100) / 100;
  }
  const factor = Math.pow(10, meta.decimals);
  return Math.round(price * factor) / factor;
}

const TRT_OFFSET_SEC = 3 * 3600;
const DAY_SECONDS = 86_400;

/**
 * Verilen piyasa sınıfı ve zaman dilimi için yalnızca geçerli borsa seans
 * saatlerine (ör. BIST için Pzt-Cum 10:00-18:00 UTC+3) ait zaman damgaları üretir.
 * Mimar Notu: BIST hisselerinde gece 04:00 veya hafta sonu mumları oluşmasını
 * kesin olarak engeller; Kripto için 7/24 kesintisiz zaman akışını korur.
 */
function generateMarketSessionTimestamps(
  meta: StockMeta,
  timeframe: TimeframeKey,
  count: number
): number[] {
  const nowSec = Math.floor(Date.now() / 1000);
  const spec = TIMEFRAME_SPECS[timeframe];

  // Kripto 7/24 işlem görür; UTC+3 saat sınırlarına hizalı ardışık mumlar üret
  if (meta.market === MarketAssetClass.CRYPTO) {
    const step = spec.stepSeconds;
    const localNow = nowSec + TRT_OFFSET_SEC;
    const alignedLocal = localNow - (localNow % step);
    const alignedEnd = alignedLocal - TRT_OFFSET_SEC;
    const result: number[] = new Array(count);
    for (let i = 0; i < count; i++) {
      result[i] = alignedEnd - (count - 1 - i) * step;
    }
    return result;
  }

  // Haftalık zaman dilimi: Her zaman Pazartesi 10:00 TRT (BIST/Genel)
  if (timeframe === TimeframeKey.W1) {
    const trtNow = new Date((nowSec + TRT_OFFSET_SEC) * 1000);
    const dow = trtNow.getUTCDay(); // 0=Paz, 1=Pzt ... 6=Cmt
    const daysSinceMonday = dow === 0 ? 6 : dow - 1;
    let mondayUtcSec =
      Math.floor(
        Date.UTC(trtNow.getUTCFullYear(), trtNow.getUTCMonth(), trtNow.getUTCDate() - daysSinceMonday, 10, 0, 0) /
          1000
      ) - TRT_OFFSET_SEC;
    if (mondayUtcSec > nowSec) {
      mondayUtcSec -= 7 * DAY_SECONDS;
    }
    const result: number[] = new Array(count);
    for (let i = 0; i < count; i++) {
      result[i] = mondayUtcSec - (count - 1 - i) * 7 * DAY_SECONDS;
    }
    return result;
  }

  // Seans saatleri (TRT / UTC+3 dakika cinsinden gün başından itibaren)
  const buildDaySlotsMinutes = (): number[] => {
    if (timeframe === TimeframeKey.D1) {
      return meta.market === MarketAssetClass.US_STOCK || meta.market === MarketAssetClass.INDEX
        ? [16 * 60 + 30]
        : [10 * 60];
    }

    if (meta.market === MarketAssetClass.BIST) {
      if (timeframe === TimeframeKey.H4) {
        return [10 * 60, 14 * 60];
      }
      if (timeframe === TimeframeKey.H1) {
        // TradingView BIST 1S mumları: 10:00, 11:00, ..., 17:00
        return [600, 660, 720, 780, 840, 900, 960, 1020];
      }
      // 15D: 10:00 .. 17:45 (32 mum/gün)
      const slots: number[] = [];
      for (let m = 10 * 60; m < 18 * 60; m += 15) {
        slots.push(m);
      }
      return slots;
    }

    if (meta.market === MarketAssetClass.US_STOCK || meta.market === MarketAssetClass.INDEX) {
      // ABD borsaları TRT (UTC+3): 16:30 - 23:00
      if (timeframe === TimeframeKey.H4) {
        return [16 * 60 + 30, 20 * 60 + 30];
      }
      if (timeframe === TimeframeKey.H1) {
        return [16 * 60 + 30, 17 * 60 + 30, 18 * 60 + 30, 19 * 60 + 30, 20 * 60 + 30, 21 * 60 + 30, 22 * 60 + 30];
      }
      const slots: number[] = [];
      for (let m = 16 * 60 + 30; m < 23 * 60; m += 15) {
        slots.push(m);
      }
      return slots;
    }

    // Forex ve Emtia: Pzt-Cum 24 saat
    const stepMin = Math.round(spec.stepSeconds / 60);
    const slots: number[] = [];
    for (let m = 0; m < 24 * 60; m += stepMin) {
      slots.push(m);
    }
    return slots;
  };

  const daySlotsMin = buildDaySlotsMinutes();
  const collectedDescending: number[] = [];

  const trtNow = new Date((nowSec + TRT_OFFSET_SEC) * 1000);
  let cursorYear = trtNow.getUTCFullYear();
  let cursorMonth = trtNow.getUTCMonth();
  let cursorDay = trtNow.getUTCDate();

  let safetyDays = 0;
  while (collectedDescending.length < count && safetyDays < 4000) {
    const dayDate = new Date(Date.UTC(cursorYear, cursorMonth, cursorDay, 0, 0, 0));
    const dow = dayDate.getUTCDay();

    // Hafta sonlarını (Cumartesi=6, Pazar=0) atla
    if (dow !== 0 && dow !== 6) {
      const midnightTrtUtcSec = Math.floor(dayDate.getTime() / 1000) - TRT_OFFSET_SEC;
      for (let s = daySlotsMin.length - 1; s >= 0 && collectedDescending.length < count; s--) {
        const ts = midnightTrtUtcSec + daySlotsMin[s] * 60;
        if (ts <= nowSec) {
          collectedDescending.push(ts);
        }
      }
    }

    cursorDay -= 1;
    safetyDays += 1;
  }

  collectedDescending.reverse();
  return collectedDescending;
}

/**
 * Gerçekçi çoklu piyasa OHLCV verisi üretir (canlı veri kesintisi veya izleme listesi önizlemesi için).
 */
export function generateSimulatedBistData(
  symbol: string,
  timeframe: TimeframeKey
): ReadonlyArray<Candle> {
  const meta = resolveStockMeta(symbol);
  const spec = TIMEFRAME_SPECS[timeframe];
  const count = spec.defaultCandleCount;
  const seed = hashString(`${meta.symbol}_${timeframe}_MARKET_V1`);
  const rand = createSeededRandom(seed);

  // Zaman dilimine göre volatilite ölçekleme (kare kök zaman yasası)
  const timeScale = Math.sqrt(Math.max(spec.stepSeconds / DAY_SECONDS, 0.04));
  const barVolatility = meta.dailyVolatility * timeScale;

  // Son mumun güncel fiyata yakın bitmesi için önce ham getirileri üretip sonra ölçekliyoruz
  const closes: number[] = new Array(count);
  let regimeDrift = (rand() - 0.45) * barVolatility * 0.45;
  let price = meta.basePrice * (0.86 + rand() * 0.22);

  for (let i = 0; i < count; i++) {
    if (i % 32 === 0 || rand() < 0.03) {
      regimeDrift = (rand() - 0.48) * barVolatility * 0.55;
    }

    const meanPull = ((meta.basePrice - price) / meta.basePrice) * 0.015;
    const shock = nextGaussian(rand) * barVolatility;
    const pctChange = Math.max(-0.095, Math.min(0.095, regimeDrift + meanPull + shock));

    price = Math.max(meta.basePrice * 0.35, price * (1 + pctChange));
    closes[i] = price;
  }

  const finalScale = meta.basePrice / closes[count - 1];
  const timestamps = generateMarketSessionTimestamps(meta, timeframe, count);
  const candles: Candle[] = [];

  const minFloor = Math.max(1 / Math.pow(10, meta.decimals), meta.basePrice * 0.05);

  let prevClose = roundPriceForAsset(closes[0] * finalScale, meta);

  for (let i = 0; i < count; i++) {
    const close = roundPriceForAsset(closes[i] * finalScale, meta);
    const gapFactor = meta.market === MarketAssetClass.CRYPTO ? 0.02 : 0.16;
    const gap = i === 0 ? 0 : nextGaussian(rand) * barVolatility * gapFactor * prevClose;
    const open = roundPriceForAsset(Math.max(minFloor, prevClose + gap), meta);

    const bodyTop = Math.max(open, close);
    const bodyBottom = Math.min(open, close);
    const bodyRange = Math.max(bodyTop - bodyBottom, close * barVolatility * 0.35);

    const upperWick = Math.abs(nextGaussian(rand)) * bodyRange * 0.55;
    const lowerWick = Math.abs(nextGaussian(rand)) * bodyRange * 0.55;

    const high = roundPriceForAsset(bodyTop + upperWick, meta);
    const low = roundPriceForAsset(Math.max(minFloor, bodyBottom - lowerWick), meta);

    const moveIntensity = Math.abs(close - open) / Math.max(open * barVolatility, 1e-6);
    const volumeScale = (spec.stepSeconds / DAY_SECONDS) * (0.55 + rand() * 0.75 + moveIntensity * 0.55);
    const volume =
      meta.avgVolume > 0
        ? Math.max(100, Math.round(meta.avgVolume * Math.max(volumeScale, 0.08)))
        : 0;

    const time = timestamps[i];
    candles.push({ time, open, high, low, close, volume });
    prevClose = close;
  }

  return candles;
}

/**
 * Yahoo Finance API ham yanıtını doğrular ve temiz Candle dizisine dönüştürür.
 * Mimar Notu: Yahoo API bazen eksik/null mum verileri dönebilir; tek tek doğrulama
 * yaparak Canvas motoruna NaN sızmasını kesin olarak engelleriz.
 */
function parseYahooChartResponse(
  payload: unknown,
  aggregateFactor: number,
  meta: StockMeta
): ReadonlyArray<Candle> {
  const data = payload as YahooChartResponse;
  const result = data?.chart?.result?.[0];
  const timestamps = result?.timestamp;
  const quote = result?.indicators?.quote?.[0];

  if (!timestamps || !quote || timestamps.length === 0) {
    throw new Error('Yahoo Finance yanıtında geçerli OHLCV serisi bulunamadı.');
  }

  const rawCandles: Candle[] = [];
  const opens = quote.open ?? [];
  const highs = quote.high ?? [];
  const lows = quote.low ?? [];
  const closes = quote.close ?? [];
  const volumes = quote.volume ?? [];

  for (let i = 0; i < timestamps.length; i++) {
    const t = timestamps[i];
    const o = opens[i];
    const h = highs[i];
    const l = lows[i];
    const c = closes[i];
    const v = volumes[i];

    if (
      typeof t !== 'number' ||
      typeof o !== 'number' ||
      typeof h !== 'number' ||
      typeof l !== 'number' ||
      typeof c !== 'number' ||
      !Number.isFinite(o) ||
      !Number.isFinite(h) ||
      !Number.isFinite(l) ||
      !Number.isFinite(c) ||
      o <= 0 ||
      h <= 0 ||
      l <= 0 ||
      c <= 0
    ) {
      continue;
    }

    const safeHigh = Math.max(h, o, c);
    const safeLow = Math.min(l, o, c);
    const safeVolume = typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;

    rawCandles.push({
      time: t,
      open: o,
      high: safeHigh,
      low: safeLow,
      close: c,
      volume: safeVolume,
    });
  }

  if (rawCandles.length < 15) {
    throw new Error(`Yetersiz mum verisi (${rawCandles.length} adet).`);
  }

  if (aggregateFactor <= 1) {
    return rawCandles;
  }

  return aggregateCandles(rawCandles, aggregateFactor, meta);
}

/**
 * 1 saatlik mumları 4 saatlik mumlara seans sınırlarına saygılı biçimde birleştirir.
 * Mimar Notu: Basit `i += 4` dilimlemesi BIST gibi günde 8-9 saat açık piyasalarda
 * iki farklı işlem gününü tek mumda karıştırıyordu; bu yüzden İstanbul (UTC+3)
 * takvim günü ve seans bloğu bazlı gruplama yapılır.
 */
function aggregateCandles(
  candles: ReadonlyArray<Candle>,
  factor: number,
  meta: StockMeta
): ReadonlyArray<Candle> {
  const buckets = new Map<string, Candle[]>();
  const bucketOrder: string[] = [];

  for (const bar of candles) {
    const trtSec = bar.time + TRT_OFFSET_SEC;
    const trtDate = new Date(trtSec * 1000);
    const dayKey = `${trtDate.getUTCFullYear()}-${trtDate.getUTCMonth() + 1}-${trtDate.getUTCDate()}`;
    const hourTrt = trtDate.getUTCHours();

    let bucketKey: string;
    if (meta.market === MarketAssetClass.BIST) {
      // BIST 4S: Sabah seansı (< 14:00 TRT) ve öğleden sonra seansı (>= 14:00 TRT)
      const sessionHalf = hourTrt < 14 ? 'AM' : 'PM';
      bucketKey = `${dayKey}_${sessionHalf}`;
    } else if (
      meta.market === MarketAssetClass.US_STOCK ||
      meta.market === MarketAssetClass.INDEX
    ) {
      // ABD borsaları TRT: İlk 4 saat (< 20:00 TRT) ve kapanış 4 saati (>= 20:00 TRT)
      const sessionHalf = hourTrt < 20 ? 'AM' : 'PM';
      bucketKey = `${dayKey}_${sessionHalf}`;
    } else {
      // Kripto / Forex / Emtia: 4 saatlik UTC+3 blokları
      const block = Math.floor(trtSec / (factor * 3600));
      bucketKey = String(block);
    }

    let list = buckets.get(bucketKey);
    if (!list) {
      list = [];
      buckets.set(bucketKey, list);
      bucketOrder.push(bucketKey);
    }
    list.push(bar);
  }

  const grouped: Candle[] = [];
  for (const key of bucketOrder) {
    const slice = buckets.get(key);
    if (!slice || slice.length === 0) continue;

    let high = -Infinity;
    let low = Infinity;
    let volume = 0;

    for (const bar of slice) {
      if (bar.high > high) high = bar.high;
      if (bar.low < low) low = bar.low;
      volume += bar.volume;
    }

    grouped.push({
      time: slice[0].time,
      open: slice[0].open,
      high,
      low,
      close: slice[slice.length - 1].close,
      volume,
    });
  }

  return grouped;
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timerId = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
  } finally {
    window.clearTimeout(timerId);
  }
}

/**
 * Seçilen piyasa enstrümanı (BIST, Kripto, Forex, Emtia, ABD Hisse, Endeks) ve
 * zaman dilimi için canlı Yahoo Finance verisini çeker; ağ/erişim hatasında
 * enstrümanın kendi fiyat bandına uygun simülasyon moduna geçer.
 */
export async function fetchBistMarketData(
  rawSymbol: string,
  timeframe: TimeframeKey
): Promise<MarketFetchResult> {
  const meta = resolveStockMeta(rawSymbol);
  const symbol = meta.symbol;
  const yahooTicker = meta.yahooSymbol;
  const spec = TIMEFRAME_SPECS[timeframe];
  const yahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooTicker)}?interval=${spec.yahooInterval}&range=${spec.yahooRange}`;

  const serverProxyUrl = `/api/market/chart?ticker=${encodeURIComponent(yahooTicker)}&interval=${encodeURIComponent(spec.yahooInterval)}&range=${encodeURIComponent(spec.yahooRange)}`;

  console.info(
    `[PİYASA_VERİSİ] ${symbol} (${yahooTicker} · ${meta.exchange} · ${spec.label}) için canlı Yahoo Finance verisi isteniyor...`
  );

  // 1. Öncelik: Kendi Express sunucu vekilimiz (CORS kesintisi yok, 30sn önbellekli, yüksek hız)
  try {
    const response = await fetchWithTimeout(serverProxyUrl, 7500);
    if (response.ok) {
      const rawJson: unknown = await response.json();
      const candles = parseYahooChartResponse(rawJson, spec.aggregateFactor, meta);
      console.info(
        `[BAŞARILI] ${symbol} (${yahooTicker}) canlı verisi yerel sunucu üzerinden yüklendi (${candles.length} mum).`
      );
      return {
        symbol,
        candles,
        source: DataSourceMode.LIVE,
        fetchedAt: Date.now(),
        warningMessage: null,
      };
    }
    console.warn(
      `[UYARI] Yerel piyasa sunucusu ${yahooTicker} için HTTP ${response.status} döndü. Yedek CORS vekillerine geçiliyor.`
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Bilinmeyen ağ hatası';
    console.warn(`[UYARI] Yerel piyasa sunucusuna erişilemedi: ${reason}`);
  }

  // 2. Yedek: Kamuya açık CORS vekilleri
  for (const proxy of CORS_PROXIES) {
    try {
      const proxiedUrl = proxy.buildUrl(yahooUrl);
      const response = await fetchWithTimeout(proxiedUrl, CHART_LIMITS.PROXY_TIMEOUT_MS);

      if (!response.ok) {
        console.warn(
          `[UYARI] ${proxy.name} proxy yanıtı başarısız oldu (HTTP ${response.status}). Sıradaki kaynak deneniyor.`
        );
        continue;
      }

      const rawJson: unknown = await response.json();
      const unwrapped = proxy.unwrap(rawJson);
      const candles = parseYahooChartResponse(unwrapped, spec.aggregateFactor, meta);

      console.info(
        `[BAŞARILI] ${symbol} (${yahooTicker}) canlı verisi ${proxy.name} üzerinden yüklendi (${candles.length} mum).`
      );

      return {
        symbol,
        candles,
        source: DataSourceMode.LIVE,
        fetchedAt: Date.now(),
        warningMessage: null,
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Bilinmeyen ağ hatası';
      console.warn(
        `[UYARI] ${proxy.name} üzerinden ${yahooTicker} verisi alınamadı: ${reason}`
      );
    }
  }

  // Tüm canlı proxy kaynakları başarısız olursa sistem kesinlikle çökmez; simülasyon devreye girer.
  console.warn(
    `[SİMÜLASYON_MODU] Canlı piyasa verisine erişilemedi (CORS/Ağ kısıtlaması). ${symbol} (${yahooTicker}) için gerçekçi simülasyon verisi üretiliyor.`
  );

  const simulatedCandles = generateSimulatedBistData(symbol, timeframe);
  return {
    symbol,
    candles: simulatedCandles,
    source: DataSourceMode.SIMULATION,
    fetchedAt: Date.now(),
    warningMessage:
      'Ağ kısıtlaması nedeniyle canlı Yahoo Finance verisine ulaşılamadı; gerçekçi simülasyon aktif.',
  };
}
