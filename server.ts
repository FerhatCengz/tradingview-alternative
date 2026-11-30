/**
 * [MODÜL: BIST PİYASA VERİSİ SUNUCUSU (EXPRESS + VITE)]
 * Amaç: Tarayıcı CORS kısıtlamaları ve güvenilmez üçüncü parti proxy kesintileri olmadan
 * Yahoo Finance üzerinden Borsa İstanbul (.IS) canlı OHLCV verilerini doğrudan, hızlı ve
 * önbellekli biçimde frontend uygulamasına sunar.
 * Mimar Notu: Hem geliştirme (tsx server.ts + vite.middlewares) hem üretim (node server.ts + dist/)
 * ortamlarında ek derleme gerektirmemesi için Node 22 uyumlu saf tip sözdizimi kullanılmıştır.
 */

import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

const YAHOO_TICKER_REGEX = /^[A-Z0-9^][A-Z0-9.=^-]{0,19}$/;
const BARE_BIST_REGEX = /^[A-Z0-9]{2,10}$/;
const ALLOWED_INTERVALS = new Set(['5m', '15m', '30m', '60m', '1d', '1wk']);
const ALLOWED_RANGES = new Set(['5d', '1mo', '60d', '3mo', '6mo', '1y', '2y', '5y', '10y', 'max']);

const CACHE_TTL_MS = 45_000;
const MAX_CACHE_ENTRIES = 320;
const LOGO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_LOGO_CACHE_ENTRIES = 500;
const UPSTREAM_TIMEOUT_MS = 7_500;
const LOGO_QUERY_REGEX = /^[A-Z0-9._^-]{1,18}$/;
const LOGO_EXCHANGE_REGEX = /^[A-Z]{2,12}$/;
const SAFE_LOGOID_REGEX = /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)?$/;
const YAHOO_HOSTS: ReadonlyArray<string> = [
  'query1.finance.yahoo.com',
  'query2.finance.yahoo.com',
];

const DETAILS_CACHE_TTL_MS = 60_000;
const MAX_DETAILS_CACHE_ENTRIES = 300;
const ALLOWED_MARKETS = new Set(['BIST', 'CRYPTO', 'FOREX', 'COMMODITY', 'US_STOCK', 'INDEX']);

interface CacheEntry {
  readonly expiresAt: number;
  readonly payload: unknown;
}

interface LogoPayload {
  readonly logoId: string | null;
  readonly secondaryLogoId: string | null;
}

interface SymbolDetailsPayload {
  readonly symbol: string;
  readonly exchange: string;
  readonly fullName: string | null;
  readonly sector: string | null;
  readonly industry: string | null;
  readonly currency: string | null;
  readonly updateMode: string | null;
  readonly close: number | null;
  readonly open: number | null;
  readonly high: number | null;
  readonly low: number | null;
  readonly change: number | null;
  readonly changeAbs: number | null;
  readonly volume: number | null;
  readonly averageVolume30d: number | null;
  readonly averageVolume10d: number | null;
  readonly marketCap: number | null;
  readonly peRatio: number | null;
  readonly eps: number | null;
  readonly beta: number | null;
  readonly dividendYield: number | null;
  readonly week52High: number | null;
  readonly week52Low: number | null;
  readonly perfW: number | null;
  readonly perf1M: number | null;
  readonly perf3M: number | null;
  readonly perf6M: number | null;
  readonly perfYtd: number | null;
  readonly perfY: number | null;
  readonly recommendAll: number | null;
  readonly logoId: string | null;
  readonly secondaryLogoId: string | null;
}

const TV_SECTOR_TR: Readonly<Record<string, string>> = {
  Utilities: 'Elektrik, Su, Gaz Hizmetleri',
  Finance: 'Finans',
  'Producer Manufacturing': 'Üretici İmalat',
  'Process Industries': 'İşleme Sanayii',
  'Non-Energy Minerals': 'Enerji Dışı Mineraller',
  'Energy Minerals': 'Enerji Mineralleri',
  Transportation: 'Ulaştırma',
  'Consumer Durables': 'Dayanıklı Tüketim',
  'Consumer Non-Durables': 'Dayanıksız Tüketim',
  'Consumer Services': 'Tüketici Hizmetleri',
  'Retail Trade': 'Perakende Ticaret',
  'Distribution Services': 'Dağıtım Hizmetleri',
  'Electronic Technology': 'Elektronik Teknoloji',
  'Technology Services': 'Teknoloji Hizmetleri',
  Communications: 'İletişim',
  'Health Technology': 'Sağlık Teknolojisi',
  'Health Services': 'Sağlık Hizmetleri',
  'Industrial Services': 'Endüstriyel Hizmetler',
  'Commercial Services': 'Ticari Hizmetler',
  Miscellaneous: 'Çeşitli',
};

const TV_INDUSTRY_TR: Readonly<Record<string, string>> = {
  'Gas Distributors': 'Gaz Distribütörleri',
  'Electric Utilities': 'Elektrik Hizmetleri',
  'Water Utilities': 'Su Hizmetleri',
  'Major Banks': 'Büyük Bankalar',
  'Regional Banks': 'Bölgesel Bankalar',
  'Financial Conglomerates': 'Finans Holdingleri',
  'Investment Banks/Brokers': 'Yatırım Bankacılığı / Aracı Kurum',
  'Finance/Rental/Leasing': 'Finansman & Kiralama',
  'Multi-Line Insurance': 'Çok Branşlı Sigorta',
  'Real Estate Development': 'Gayrimenkul Geliştirme',
  'Real Estate Investment Trusts': 'Gayrimenkul Yatırım Ortaklığı',
  'Metal Fabrication': 'Metal İşleme',
  Steel: 'Demir ve Çelik',
  'Precious Metals': 'Kıymetli Madenler',
  'Aluminum': 'Alüminyum',
  'Construction Materials': 'İnşaat Malzemeleri',
  'Engineering & Construction': 'Mühendislik ve İnşaat',
  'Industrial Machinery': 'Endüstriyel Makine',
  'Electrical Products': 'Elektrikli Ürünler',
  'Motor Vehicles': 'Motorlu Taşıtlar',
  'Auto Parts: OEM': 'Otomotiv Yan Sanayi',
  'Trucks/Construction/Farm Machinery': 'Tarım ve İş Makineleri',
  'Aerospace & Defense': 'Havacılık ve Savunma',
  Airlines: 'Havayolları',
  'Air Freight/Couriers': 'Hava Kargo ve Lojistik',
  'Marine Shipping': 'Deniz Taşımacılığı',
  'Oil Refining/Marketing': 'Petrol Rafinaj ve Pazarlama',
  'Integrated Oil': 'Entegre Petrol',
  'Chemicals: Major Diversified': 'Kimya Sanayi',
  'Chemicals: Specialty': 'Özel Kimyasallar',
  'Chemicals: Agricultural': 'Tarım Kimyasalları ve Gübre',
  'Containers/Packaging': 'Ambalaj ve Paketleme',
  'Textiles': 'Tekstil',
  'Apparel/Footwear': 'Giyim ve Ayakkabı',
  'Food: Major Diversified': 'Gıda Sanayi',
  'Food: Specialty/Candy': 'Özel Gıda ve Şekerleme',
  'Beverages: Non-Alcoholic': 'Alkolsüz İçecekler',
  'Beverages: Alcoholic': 'Alkollü İçecekler',
  'Food Retail': 'Gıda Perakendeciliği',
  'Department Stores': 'Mağazacılık',
  'Specialty Stores': 'Uzmanlaşmış Perakende',
  'Home Furnishings': 'Ev Eşyaları ve Mobilya',
  'Household/Personal Care': 'Ev ve Kişisel Bakım',
  'Wireless Telecommunications': 'Kablosuz Telekomünikasyon',
  'Major Telecommunications': 'Telekomünikasyon',
  'Packaged Software': 'Paket Yazılım',
  'Internet Software/Services': 'İnternet Yazılım ve Hizmetleri',
  'Information Technology Services': 'Bilgi Teknolojisi Hizmetleri',
  Semiconductors: 'Yarı İletkenler',
  'Computer Processing Hardware': 'Bilgisayar Donanımı',
  'Telecommunications Equipment': 'Telekom Ekipmanları',
  'Pharmaceuticals: Major': 'İlaç Sanayi',
  'Hospital/Nursing Management': 'Hastane ve Sağlık İşletmeciliği',
  'Industrial Conglomerates': 'Sanayi Holdingleri',
  'Hotels/Resorts/Cruise lines': 'Otel ve Turizm',
  'Electronic Equipment/Instruments': 'Elektronik Ekipman',
};

const TV_SCANNER_FIELDS = [
  'description',
  'name',
  'exchange',
  'sector',
  'industry',
  'close',
  'open',
  'high',
  'low',
  'change',
  'change_abs',
  'volume',
  'average_volume_30d_calc',
  'average_volume_10d_calc',
  'market_cap_basic',
  'price_earnings_ttm',
  'earnings_per_share_basic_ttm',
  'beta_1_year',
  'dividend_yield_recent',
  'price_52_week_high',
  'price_52_week_low',
  'Perf.W',
  'Perf.1M',
  'Perf.3M',
  'Perf.6M',
  'Perf.YTD',
  'Perf.Y',
  'Recommend.All',
  'currency',
  'update_mode',
].join(',');

function toFiniteOrNull(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function translateSectorTr(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  return TV_SECTOR_TR[trimmed] ?? trimmed;
}

function translateIndustryTr(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  return TV_INDUSTRY_TR[trimmed] ?? trimmed;
}

function resolveTvExchangeHint(exchange: string, market: string): string {
  if (exchange === 'BIST') return 'BIST';
  if (exchange === 'CRYPTO' || exchange === 'BINANCE') return 'BINANCE';
  if (exchange === 'FOREX') return 'FX';
  if (exchange === 'NASDAQ') return 'NASDAQ';
  if (exchange === 'NYSE') return 'NYSE';
  if (exchange === 'COMEX' || exchange === 'NYMEX' || exchange === 'ICE' || exchange === 'CBOT') {
    return '';
  }
  if (market === 'CRYPTO') return 'BINANCE';
  if (market === 'FOREX') return 'FX';
  if (market === 'BIST') return 'BIST';
  return '';
}

const marketCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const logoCache = new Map<string, { readonly expiresAt: number; readonly data: LogoPayload }>();
const detailsCache = new Map<
  string,
  { readonly expiresAt: number; readonly data: SymbolDetailsPayload }
>();

function readCache(key: string): unknown | null {
  const entry = marketCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    marketCache.delete(key);
    return null;
  }
  return entry.payload;
}

function writeCache(key: string, payload: unknown): void {
  if (marketCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = marketCache.keys().next().value;
    if (typeof oldestKey === 'string') {
      marketCache.delete(oldestKey);
    }
  }
  marketCache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    payload,
  });
}

/**
 * Gelen piyasa sembolünü güvenli Yahoo Finance ticker formatına doğrular.
 * Mimar Notu (Güvenlik): Yalnızca sıkı karakter beyaz listesine uyan semboller kabul edilir;
 * yol geçişi (`..`), eğik çizgi (`/`) veya URL enjeksiyon karakterleri kesin olarak reddedilir.
 */
function resolveValidatedYahooTicker(rawTicker: string, rawLegacySymbol: string): string | null {
  const candidate = rawTicker.trim().toUpperCase();
  if (candidate.length > 0) {
    if (candidate.includes('..') || !YAHOO_TICKER_REGEX.test(candidate)) {
      return null;
    }
    return candidate;
  }

  const legacy = rawLegacySymbol.trim().toUpperCase();
  if (!legacy || legacy.includes('..')) return null;

  // Eğer sembol halihazırda Yahoo soneki/öneki (.IS, -USD, =X, =F, ^) taşıyorsa doğrudan doğrula
  if (/[.=-]|^\^/.test(legacy)) {
    return YAHOO_TICKER_REGEX.test(legacy) ? legacy : null;
  }

  // Geriye dönük uyumluluk: Yalın BIST sembolleri için .IS ekle
  return BARE_BIST_REGEX.test(legacy) ? `${legacy}.IS` : null;
}

async function fetchYahooUpstream(yahooTicker: string, interval: string, range: string): Promise<unknown> {
  let lastError = 'Yahoo Finance erişilemedi.';

  for (const host of YAHOO_HOSTS) {
    const upstreamUrl = `https://${host}/v8/finance/chart/${encodeURIComponent(yahooTicker)}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    try {
      const response = await fetch(upstreamUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          Accept: '*/*',
          'User-Agent': 'Mozilla/5.0',
        },
      });

      if (response.ok) {
        return await response.json();
      }
      lastError = `${host} HTTP ${response.status} yanıtı döndü.`;
      console.warn(`[UYARI] ${lastError} Yedek Yahoo sunucusu deneniyor...`);
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'Bilinmeyen ağ hatası';
      console.warn(`[UYARI] ${host} isteği başarısız oldu: ${lastError}`);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw new Error(lastError);
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');

  /**
   * Çoklu piyasa (BIST, Kripto, Forex, Emtia, ABD Hisse, Küresel Endeks) canlı OHLCV vekil uç noktası.
   * Girdi doğrulaması: Ticker, periyot ve tarih aralığı sıkı beyaz listeden geçirilir;
   * dış istekler yalnızca sabit Yahoo Finance alan adlarına (HTTPS) yönlendirilir.
   */
  app.get('/api/market/chart', async (req: Request, res: Response) => {
    const rawTicker = typeof req.query.ticker === 'string' ? req.query.ticker : '';
    const rawSymbol = typeof req.query.symbol === 'string' ? req.query.symbol : '';
    const interval = typeof req.query.interval === 'string' ? req.query.interval.trim() : '1d';
    const range = typeof req.query.range === 'string' ? req.query.range.trim() : '5y';

    const yahooTicker = resolveValidatedYahooTicker(rawTicker, rawSymbol);
    if (!yahooTicker) {
      console.warn(`[UYARI] Geçersiz piyasa sembol isteği reddedildi: ticker="${rawTicker}" symbol="${rawSymbol}"`);
      res.status(400).json({ error: 'Geçersiz piyasa sembolü.' });
      return;
    }

    if (!ALLOWED_INTERVALS.has(interval) || !ALLOWED_RANGES.has(range)) {
      console.warn(
        `[UYARI] İzin verilmeyen zaman dilimi parametresi reddedildi: interval=${interval}, range=${range}`
      );
      res.status(400).json({ error: 'Geçersiz zaman dilimi veya tarih aralığı.' });
      return;
    }

    const cacheKey = `${yahooTicker}_${interval}_${range}`;
    const cached = readCache(cacheKey);
    if (cached !== null) {
      res.setHeader('Cache-Control', 'public, max-age=15');
      res.setHeader('X-Market-Cache', 'HIT');
      res.json(cached);
      return;
    }

    try {
      let pending = inFlightRequests.get(cacheKey);
      if (!pending) {
        pending = fetchYahooUpstream(yahooTicker, interval, range).finally(() => {
          inFlightRequests.delete(cacheKey);
        });
        inFlightRequests.set(cacheKey, pending);
      }
      const payload = await pending;
      writeCache(cacheKey, payload);
      res.setHeader('Cache-Control', 'public, max-age=15');
      res.setHeader('X-Market-Cache', 'MISS');
      res.json(payload);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Bilinmeyen ağ hatası';
      console.error(
        `[KRİTİK_HATA] ${yahooTicker} (${interval}/${range}) canlı piyasa verisi çekilemedi: ${reason}`
      );
      res.status(502).json({
        error: 'Canlı piyasa verisi alınamadı.',
        detail: reason,
      });
    }
  });

  /**
   * Özel / katalog dışı semboller için TradingView resmi SVG logo kimliğini çözer ve önbellekler.
   * Mimar Notu (Güvenlik): Yalnızca sabit TradingView sembol arama alan adına (HTTPS) istek atılır;
   * dönen logo kimlikleri katı regex doğrulamasından geçirilmeden istemciye iletilmez.
   */
  app.get('/api/market/logo', async (req: Request, res: Response) => {
    const rawSym = typeof req.query.symbol === 'string' ? req.query.symbol.trim().toUpperCase() : '';
    const rawExch =
      typeof req.query.exchange === 'string' ? req.query.exchange.trim().toUpperCase() : '';

    if (!rawSym || rawSym.includes('..') || !LOGO_QUERY_REGEX.test(rawSym)) {
      res.status(400).json({ error: 'Geçersiz logo sembolü.' });
      return;
    }

    const safeExch = rawExch && LOGO_EXCHANGE_REGEX.test(rawExch) ? rawExch : '';
    const cacheKey = `${rawSym}::${safeExch}`;
    const cached = logoCache.get(cacheKey);
    if (cached && Date.now() <= cached.expiresAt) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.json(cached.data);
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5_000);
    try {
      const searchUrl = `https://symbol-search.tradingview.com/symbol_search/v3/?text=${encodeURIComponent(rawSym)}&exchange=${encodeURIComponent(safeExch)}&lang=en&domain=production`;
      const upstream = await fetch(searchUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          Origin: 'https://www.tradingview.com',
          Referer: 'https://www.tradingview.com/',
        },
      });

      let logoId: string | null = null;
      let secondaryLogoId: string | null = null;

      if (upstream.ok) {
        const json = (await upstream.json()) as {
          symbols?: Array<Record<string, unknown>>;
        };
        const list = Array.isArray(json?.symbols) ? json.symbols : [];
        const hit =
          list.find((item) => typeof item?.symbol === 'string' && item.symbol.toUpperCase() === rawSym) ??
          list[0];

        if (hit && typeof hit === 'object') {
          const directLogo = typeof hit.logoid === 'string' ? hit.logoid : null;
          const baseLogo =
            typeof hit['base-currency-logoid'] === 'string'
              ? (hit['base-currency-logoid'] as string)
              : null;
          const quoteLogo =
            typeof hit['currency-logoid'] === 'string' ? (hit['currency-logoid'] as string) : null;

          if (directLogo && SAFE_LOGOID_REGEX.test(directLogo)) {
            logoId = directLogo;
          } else if (baseLogo && SAFE_LOGOID_REGEX.test(baseLogo)) {
            logoId = baseLogo;
            if (
              quoteLogo &&
              SAFE_LOGOID_REGEX.test(quoteLogo) &&
              baseLogo.startsWith('country/') &&
              quoteLogo.startsWith('country/')
            ) {
              secondaryLogoId = quoteLogo;
            }
          }
        }
      }

      const data: LogoPayload = { logoId, secondaryLogoId };
      if (logoCache.size >= MAX_LOGO_CACHE_ENTRIES) {
        const oldest = logoCache.keys().next().value;
        if (typeof oldest === 'string') logoCache.delete(oldest);
      }
      logoCache.set(cacheKey, { expiresAt: Date.now() + LOGO_CACHE_TTL_MS, data });

      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.json(data);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Bilinmeyen ağ hatası';
      console.warn(`[UYARI] ${rawSym} için TradingView logo kimliği çözülemedi: ${reason}`);
      res.json({ logoId: null, secondaryLogoId: null });
    } finally {
      clearTimeout(timeoutId);
    }
  });

  /**
   * TradingView sağ alt detay kartı için gerçek şirket unvanı, Türkçe sektör/endüstri,
   * 30 günlük ortalama hacim, 52 haftalık aralık, temel çarpanlar ve dönem performanslarını döndürür.
   */
  app.get('/api/market/details', async (req: Request, res: Response) => {
    const rawSym = typeof req.query.symbol === 'string' ? req.query.symbol.trim().toUpperCase() : '';
    const rawExch =
      typeof req.query.exchange === 'string' ? req.query.exchange.trim().toUpperCase() : '';
    const rawMarket =
      typeof req.query.market === 'string' ? req.query.market.trim().toUpperCase() : '';

    if (!rawSym || rawSym.includes('..') || !LOGO_QUERY_REGEX.test(rawSym)) {
      res.status(400).json({ error: 'Geçersiz detay sembolü.' });
      return;
    }

    const safeExch = rawExch && LOGO_EXCHANGE_REGEX.test(rawExch) ? rawExch : '';
    const safeMarket = ALLOWED_MARKETS.has(rawMarket) ? rawMarket : '';
    const cacheKey = `${rawSym}::${safeExch}::${safeMarket}`;

    const cached = detailsCache.get(cacheKey);
    if (cached && Date.now() <= cached.expiresAt) {
      res.setHeader('Cache-Control', 'public, max-age=30');
      res.json(cached.data);
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6_000);
    const tvHeaders = {
      Accept: 'application/json',
      Origin: 'https://www.tradingview.com',
      Referer: 'https://www.tradingview.com/',
    };

    try {
      const exchHint = resolveTvExchangeHint(safeExch, safeMarket);
      const searchUrl = `https://symbol-search.tradingview.com/symbol_search/v3/?text=${encodeURIComponent(rawSym)}&exchange=${encodeURIComponent(exchHint)}&lang=tr&domain=production`;

      let resolvedTvExchange = exchHint || safeExch || 'BIST';
      let resolvedTvSymbol = rawSym;
      let officialName: string | null = null;
      let logoId: string | null = null;
      let secondaryLogoId: string | null = null;

      try {
        const searchRes = await fetch(searchUrl, {
          method: 'GET',
          signal: controller.signal,
          headers: tvHeaders,
        });
        if (searchRes.ok) {
          const searchJson = (await searchRes.json()) as {
            symbols?: Array<Record<string, unknown>>;
          };
          const list = Array.isArray(searchJson?.symbols) ? searchJson.symbols : [];
          const hit =
            list.find(
              (item) => typeof item?.symbol === 'string' && item.symbol.toUpperCase() === rawSym
            ) ?? list[0];

          if (hit && typeof hit === 'object') {
            if (typeof hit.description === 'string' && hit.description.trim()) {
              officialName = hit.description.trim();
            }
            if (typeof hit.exchange === 'string' && hit.exchange.trim()) {
              resolvedTvExchange = hit.exchange.trim().toUpperCase();
            }
            if (typeof hit.symbol === 'string' && hit.symbol.trim()) {
              resolvedTvSymbol = hit.symbol.trim().toUpperCase();
            }
            const directLogo = typeof hit.logoid === 'string' ? hit.logoid : null;
            const baseLogo =
              typeof hit['base-currency-logoid'] === 'string'
                ? (hit['base-currency-logoid'] as string)
                : null;
            const quoteLogo =
              typeof hit['currency-logoid'] === 'string'
                ? (hit['currency-logoid'] as string)
                : null;
            if (directLogo && SAFE_LOGOID_REGEX.test(directLogo)) {
              logoId = directLogo;
            } else if (baseLogo && SAFE_LOGOID_REGEX.test(baseLogo)) {
              logoId = baseLogo;
              if (
                quoteLogo &&
                SAFE_LOGOID_REGEX.test(quoteLogo) &&
                baseLogo.startsWith('country/') &&
                quoteLogo.startsWith('country/')
              ) {
                secondaryLogoId = quoteLogo;
              }
            }
          }
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Bilinmeyen hata';
        console.warn(`[UYARI] ${rawSym} sembol araması tamamlanamadı: ${reason}`);
      }

      // TradingView Scanner API üzerinden hacim, 30G ort. hacim, sektör, temel veriler ve performans çek
      let scannerRec: Record<string, unknown> | null = null;
      const candidatePair = `${resolvedTvExchange}:${resolvedTvSymbol}`;
      try {
        const scannerUrl = `https://scanner.tradingview.com/symbol?symbol=${encodeURIComponent(candidatePair)}&fields=${encodeURIComponent(TV_SCANNER_FIELDS)}&no_404=true`;
        const scanRes = await fetch(scannerUrl, {
          method: 'GET',
          signal: controller.signal,
          headers: tvHeaders,
        });
        if (scanRes.ok) {
          const parsed: unknown = await scanRes.json();
          if (parsed && typeof parsed === 'object') {
            scannerRec = parsed as Record<string, unknown>;
          }
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Bilinmeyen hata';
        console.warn(`[UYARI] ${candidatePair} TradingView tarayıcı verisi alınamadı: ${reason}`);
      }

      const scannerDesc =
        scannerRec && typeof scannerRec.description === 'string' && scannerRec.description.trim()
          ? scannerRec.description.trim()
          : null;

      const payload: SymbolDetailsPayload = {
        symbol: rawSym,
        exchange:
          (scannerRec && typeof scannerRec.exchange === 'string' && scannerRec.exchange.trim()) ||
          resolvedTvExchange ||
          safeExch ||
          'BIST',
        fullName: officialName ?? scannerDesc,
        sector: translateSectorTr(scannerRec?.sector),
        industry: translateIndustryTr(scannerRec?.industry),
        currency:
          scannerRec && typeof scannerRec.currency === 'string' ? scannerRec.currency : null,
        updateMode:
          scannerRec && typeof scannerRec.update_mode === 'string' ? scannerRec.update_mode : null,
        close: toFiniteOrNull(scannerRec?.close),
        open: toFiniteOrNull(scannerRec?.open),
        high: toFiniteOrNull(scannerRec?.high),
        low: toFiniteOrNull(scannerRec?.low),
        change: toFiniteOrNull(scannerRec?.change),
        changeAbs: toFiniteOrNull(scannerRec?.change_abs),
        volume: toFiniteOrNull(scannerRec?.volume),
        averageVolume30d: toFiniteOrNull(scannerRec?.average_volume_30d_calc),
        averageVolume10d: toFiniteOrNull(scannerRec?.average_volume_10d_calc),
        marketCap: toFiniteOrNull(scannerRec?.market_cap_basic),
        peRatio: toFiniteOrNull(scannerRec?.price_earnings_ttm),
        eps: toFiniteOrNull(scannerRec?.earnings_per_share_basic_ttm),
        beta: toFiniteOrNull(scannerRec?.beta_1_year),
        dividendYield: toFiniteOrNull(scannerRec?.dividend_yield_recent),
        week52High: toFiniteOrNull(scannerRec?.price_52_week_high),
        week52Low: toFiniteOrNull(scannerRec?.price_52_week_low),
        perfW: toFiniteOrNull(scannerRec?.['Perf.W']),
        perf1M: toFiniteOrNull(scannerRec?.['Perf.1M']),
        perf3M: toFiniteOrNull(scannerRec?.['Perf.3M']),
        perf6M: toFiniteOrNull(scannerRec?.['Perf.6M']),
        perfYtd: toFiniteOrNull(scannerRec?.['Perf.YTD']),
        perfY: toFiniteOrNull(scannerRec?.['Perf.Y']),
        recommendAll: toFiniteOrNull(scannerRec?.['Recommend.All']),
        logoId,
        secondaryLogoId,
      };

      if (detailsCache.size >= MAX_DETAILS_CACHE_ENTRIES) {
        const oldest = detailsCache.keys().next().value;
        if (typeof oldest === 'string') detailsCache.delete(oldest);
      }
      detailsCache.set(cacheKey, {
        expiresAt: Date.now() + DETAILS_CACHE_TTL_MS,
        data: payload,
      });

      res.setHeader('Cache-Control', 'public, max-age=30');
      res.json(payload);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Bilinmeyen ağ hatası';
      console.warn(`[UYARI] ${rawSym} enstrüman detayları alınamadı: ${reason}`);
      res.status(502).json({ error: 'Enstrüman detayları alınamadı.' });
    } finally {
      clearTimeout(timeoutId);
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.info(
      `[BAŞARILI] BIST Teknik Analiz Sunucusu http://${HOST}:${PORT} adresinde başlatıldı (${IS_PROD ? 'Üretim' : 'Geliştirme'} modu).`
    );
  });
}

startServer().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`[KRİTİK_HATA] Sunucu başlatılırken beklenmeyen hata oluştu: ${msg}`);
  process.exit(1);
});
