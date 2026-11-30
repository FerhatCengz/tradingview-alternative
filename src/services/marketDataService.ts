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

/**
 * Kullanıcıdan gelen BIST hisse kodunu temizler ve güvenli formata getirir.
 * Mimar Notu: URL enjeksiyonu veya bozuk sembollerin API isteğini kırmasını önler.
 */
export function sanitizeBistSymbol(rawInput: string): string {
  const cleaned = rawInput
    .trim()
    .toUpperCase()
    .replace(/\.IS$/i, '')
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10);

  return cleaned || 'THYAO';
}

/**
 * Verilen sembol için tanımlı hisse meta verisini döner; listede yoksa
 * sembolden deterministik ve tutarlı bir profil oluşturur.
 */
export function resolveStockMeta(symbol: string): StockMeta {
  const clean = sanitizeBistSymbol(symbol);
  const found = DEFAULT_BIST_STOCKS.find((s) => s.symbol === clean);
  if (found) {
    return found;
  }

  const seed = hashString(clean);
  const priceBand = 18 + (seed % 260) + ((seed % 97) / 100);
  return {
    symbol: clean,
    name: `${clean} (Borsa İstanbul)`,
    sector: 'BIST',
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
 * Mimar Notu: Aynı hisse + zaman dilimi seçildiğinde tutarlı grafik üretir,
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
 * BIST fiyat adım (tick size) kurallarına yaklaşık uyumlu yuvarlama.
 */
function roundBistPrice(price: number): number {
  if (price >= 100) return Math.round(price * 4) / 4; // 0.25 TL adımı
  if (price >= 50) return Math.round(price * 10) / 10; // 0.10 TL adımı
  if (price >= 20) return Math.round(price * 50) / 50; // 0.02 TL adımı
  return Math.round(price * 100) / 100; // 0.01 TL adımı
}

/**
 * Gerçekçi BIST OHLCV verisi üretir (trend rejimleri, fitiller ve hacim patlamalarıyla).
 */
export function generateSimulatedBistData(
  symbol: string,
  timeframe: TimeframeKey
): ReadonlyArray<Candle> {
  const meta = resolveStockMeta(symbol);
  const spec = TIMEFRAME_SPECS[timeframe];
  const count = spec.defaultCandleCount;
  const seed = hashString(`${meta.symbol}_${timeframe}_BIST_V1`);
  const rand = createSeededRandom(seed);

  // Zaman dilimine göre volatilite ölçekleme (kare kök zaman yasası)
  const dailySeconds = 86400;
  const timeScale = Math.sqrt(Math.max(spec.stepSeconds / dailySeconds, 0.04));
  const barVolatility = meta.dailyVolatility * timeScale;

  // Son mumun güncel fiyata yakın bitmesi için önce ham getirileri üretip sonra ölçekliyoruz
  const closes: number[] = new Array(count);
  let regimeDrift = (rand() - 0.45) * barVolatility * 0.45;
  let price = meta.basePrice * (0.82 + rand() * 0.24);

  for (let i = 0; i < count; i++) {
    // Her ~25-45 mumda bir piyasa rejimi (yükseliş, düşüş, yatay akümülasyon) değişir
    if (i % 32 === 0 || rand() < 0.03) {
      regimeDrift = (rand() - 0.48) * barVolatility * 0.55;
    }

    // Ortalamaya hafif dönüş (mean reversion) ile fiyatın uçuk seviyelere kaçmasını engelle
    const meanPull = ((meta.basePrice - price) / meta.basePrice) * 0.015;
    const shock = nextGaussian(rand) * barVolatility;
    const pctChange = Math.max(-0.095, Math.min(0.095, regimeDrift + meanPull + shock));

    price = Math.max(meta.basePrice * 0.35, price * (1 + pctChange));
    closes[i] = price;
  }

  // Son kapanış fiyatını hissenin bilinen fiyat bandına nazikçe hizala
  const finalScale = meta.basePrice / closes[count - 1];
  const candles: Candle[] = [];

  // BIST işlem saatlerine hizalı son zaman damgası
  const nowSec = Math.floor(Date.now() / 1000);
  const alignedEnd = nowSec - (nowSec % spec.stepSeconds);

  let prevClose = roundBistPrice(closes[0] * finalScale);

  for (let i = 0; i < count; i++) {
    const close = roundBistPrice(closes[i] * finalScale);
    // BIST açılış gap simülasyonu (küçük %0.3'lük boşluklar)
    const gap = i === 0 ? 0 : nextGaussian(rand) * barVolatility * 0.16 * prevClose;
    const open = roundBistPrice(Math.max(0.05, prevClose + gap));

    const bodyTop = Math.max(open, close);
    const bodyBottom = Math.min(open, close);
    const bodyRange = Math.max(bodyTop - bodyBottom, close * barVolatility * 0.35);

    const upperWick = Math.abs(nextGaussian(rand)) * bodyRange * 0.55;
    const lowerWick = Math.abs(nextGaussian(rand)) * bodyRange * 0.55;

    const high = roundBistPrice(bodyTop + upperWick);
    const low = roundBistPrice(Math.max(0.05, bodyBottom - lowerWick));

    // Büyük fiyat hareketlerinde işlem hacmi doğal olarak artar
    const moveIntensity = Math.abs(close - open) / Math.max(open * barVolatility, 0.001);
    const volumeScale = (spec.stepSeconds / dailySeconds) * (0.55 + rand() * 0.75 + moveIntensity * 0.55);
    const volume = Math.max(10_000, Math.round(meta.avgVolume * Math.max(volumeScale, 0.08)));

    const time = alignedEnd - (count - 1 - i) * spec.stepSeconds;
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
  aggregateFactor: number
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

  return aggregateCandles(rawCandles, aggregateFactor);
}

/**
 * 1 saatlik mumları 4 saatlik mumlara birleştirir (4S zaman dilimi desteği için).
 */
function aggregateCandles(
  candles: ReadonlyArray<Candle>,
  factor: number
): ReadonlyArray<Candle> {
  const grouped: Candle[] = [];

  for (let i = 0; i < candles.length; i += factor) {
    const slice = candles.slice(i, i + factor);
    if (slice.length === 0) continue;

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
 * Seçilen BIST hissesi ve zaman dilimi için canlı piyasa verisini çekmeye çalışır;
 * CORS/ağ hatası durumunda anında gerçekçi simülasyon moduna düşer.
 */
export async function fetchBistMarketData(
  rawSymbol: string,
  timeframe: TimeframeKey
): Promise<MarketFetchResult> {
  const symbol = sanitizeBistSymbol(rawSymbol);
  const spec = TIMEFRAME_SPECS[timeframe];
  const yahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}.IS?interval=${spec.yahooInterval}&range=${spec.yahooRange}`;

  const serverProxyUrl = `/api/market/chart?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(spec.yahooInterval)}&range=${encodeURIComponent(spec.yahooRange)}`;

  console.info(
    `[PİYASA_VERİSİ] ${symbol}.IS (${spec.label}) için canlı Yahoo Finance verisi isteniyor...`
  );

  // 1. Öncelik: Kendi Express sunucu vekilimiz (CORS kesintisi yok, 30sn önbellekli, yüksek hız)
  try {
    const response = await fetchWithTimeout(serverProxyUrl, 7500);
    if (response.ok) {
      const rawJson: unknown = await response.json();
      const candles = parseYahooChartResponse(rawJson, spec.aggregateFactor);
      console.info(
        `[BAŞARILI] ${symbol}.IS canlı verisi yerel sunucu üzerinden yüklendi (${candles.length} mum).`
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
      `[UYARI] Yerel piyasa sunucusu HTTP ${response.status} döndü. Yedek CORS vekillerine geçiliyor.`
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
      const candles = parseYahooChartResponse(unwrapped, spec.aggregateFactor);

      console.info(
        `[BAŞARILI] ${symbol}.IS canlı verisi ${proxy.name} üzerinden yüklendi (${candles.length} mum).`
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
        `[UYARI] ${proxy.name} üzerinden ${symbol}.IS verisi alınamadı: ${reason}`
      );
    }
  }

  // Tüm canlı proxy kaynakları başarısız olursa sistem kesinlikle çökmez; simülasyon devreye girer.
  console.warn(
    `[SİMÜLASYON_MODU] Canlı piyasa verisine erişilemedi (CORS/Ağ kısıtlaması). ${symbol} için gerçekçi simülasyon verisi üretiliyor.`
  );

  const simulatedCandles = generateSimulatedBistData(symbol, timeframe);
  return {
    symbol,
    candles: simulatedCandles,
    source: DataSourceMode.SIMULATION,
    fetchedAt: Date.now(),
    warningMessage:
      'CORS veya ağ kısıtlaması nedeniyle canlı Yahoo Finance verisine ulaşılamadı; gerçekçi simülasyon aktif.',
  };
}
