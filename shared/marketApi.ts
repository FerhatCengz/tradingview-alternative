/**
 * [MODÜL: ORTAK PİYASA VERİSİ API ÇEKİRDEĞİ]
 * Amaç: Node.js (Express), Cloudflare Workers (workers.dev) ve Cloudflare Pages
 * Functions (pages.dev) ortamlarında tek kaynak (DRY) olarak çalışan, standart
 * Web Fetch API uyumlu canlı piyasa verisi, logo ve detay vekil çekirdeği.
 * Mimar Notu (Güvenlik): Tüm sorgu parametreleri sıkı beyaz listeden geçirilir;
 * dış istekler yalnızca sabit HTTPS Yahoo Finance ve TradingView alan adlarına
 * yönlendirilir, böylece istenmeyen adres yönlendirmeleri kesin olarak engellenir.
 */

const YAHOO_TICKER_REGEX = /^[A-Z0-9^][A-Z0-9.=^-]{0,19}$/;
const BARE_BIST_REGEX = /^[A-Z0-9]{2,10}$/;
const ALLOWED_INTERVALS = new Set(['5m', '15m', '30m', '60m', '1d', '1wk']);
const ALLOWED_RANGES = new Set([
  '5d',
  '1mo',
  '60d',
  '3mo',
  '6mo',
  '1y',
  '2y',
  '5y',
  '10y',
  'max',
]);

const CACHE_TTL_MS = 45_000;
const MAX_CACHE_ENTRIES = 320;
const LOGO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_LOGO_CACHE_ENTRIES = 500;
const DETAILS_CACHE_TTL_MS = 60_000;
const MAX_DETAILS_CACHE_ENTRIES = 300;
const UPSTREAM_TIMEOUT_MS = 7_500;

const LOGO_QUERY_REGEX = /^[A-Z0-9._^-]{1,18}$/;
const LOGO_EXCHANGE_REGEX = /^[A-Z]{2,12}$/;
const SAFE_LOGOID_REGEX = /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)?$/;
const ALLOWED_MARKETS = new Set([
  'BIST',
  'CRYPTO',
  'FOREX',
  'COMMODITY',
  'US_STOCK',
  'INDEX',
]);

const YAHOO_HOSTS: ReadonlyArray<string> = [
  'query1.finance.yahoo.com',
  'query2.finance.yahoo.com',
];

const YAHOO_HEADER_PROFILES: ReadonlyArray<Readonly<Record<string, string>>> = [
  {
    Accept: '*/*',
    'User-Agent': 'Mozilla/5.0',
  },
  {
    Accept: '*/*',
    'User-Agent': 'YahooFinance/1.0',
  },
];

const TRADINGVIEW_REQUEST_HEADERS: Readonly<Record<string, string>> = {
  Accept: 'application/json',
  Origin: 'https://www.tradingview.com',
  Referer: 'https://www.tradingview.com/',
};

export interface MarketApiResult {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
}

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
  Aluminum: 'Alüminyum',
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
  Textiles: 'Tekstil',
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

const marketCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const logoCache = new Map<string, { readonly expiresAt: number; readonly data: LogoPayload }>();
const detailsCache = new Map<
  string,
  { readonly expiresAt: number; readonly data: SymbolDetailsPayload }
>();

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
  if (
    exchange === 'COMEX' ||
    exchange === 'NYMEX' ||
    exchange === 'ICE' ||
    exchange === 'CBOT'
  ) {
    return '';
  }
  if (market === 'CRYPTO') return 'BINANCE';
  if (market === 'FOREX') return 'FX';
  if (market === 'BIST') return 'BIST';
  return '';
}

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

  if (/[.=-]|^\^/.test(legacy)) {
    return YAHOO_TICKER_REGEX.test(legacy) ? legacy : null;
  }

  return BARE_BIST_REGEX.test(legacy) ? `${legacy}.IS` : null;
}

async function fetchYahooUpstream(
  yahooTicker: string,
  interval: string,
  range: string
): Promise<unknown> {
  let lastError = 'Yahoo Finance erişilemedi.';

  for (let hostIdx = 0; hostIdx < YAHOO_HOSTS.length; hostIdx++) {
    const host = YAHOO_HOSTS[hostIdx];
    const headers = YAHOO_HEADER_PROFILES[hostIdx % YAHOO_HEADER_PROFILES.length];
    const upstreamUrl = `https://${host}/v8/finance/chart/${encodeURIComponent(yahooTicker)}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    try {
      const response = await fetch(upstreamUrl, {
        method: 'GET',
        signal: controller.signal,
        headers,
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

function extractValidatedLogos(hit: Record<string, unknown>): LogoPayload {
  const directLogo = typeof hit.logoid === 'string' ? hit.logoid : null;
  const baseLogo =
    typeof hit['base-currency-logoid'] === 'string'
      ? (hit['base-currency-logoid'] as string)
      : null;
  const quoteLogo =
    typeof hit['currency-logoid'] === 'string' ? (hit['currency-logoid'] as string) : null;

  if (directLogo && SAFE_LOGOID_REGEX.test(directLogo)) {
    return { logoId: directLogo, secondaryLogoId: null };
  }

  if (baseLogo && SAFE_LOGOID_REGEX.test(baseLogo)) {
    const secondaryLogoId =
      quoteLogo &&
      SAFE_LOGOID_REGEX.test(quoteLogo) &&
      baseLogo.startsWith('country/') &&
      quoteLogo.startsWith('country/')
        ? quoteLogo
        : null;
    return { logoId: baseLogo, secondaryLogoId };
  }

  return { logoId: null, secondaryLogoId: null };
}

/**
 * `/api/market/chart` uç noktası: Çoklu piyasa canlı OHLCV verisi.
 */
export async function handleMarketChartRequest(
  params: URLSearchParams
): Promise<MarketApiResult> {
  const rawTicker = params.get('ticker') ?? '';
  const rawSymbol = params.get('symbol') ?? '';
  const interval = (params.get('interval') ?? '1d').trim();
  const range = (params.get('range') ?? '5y').trim();

  const yahooTicker = resolveValidatedYahooTicker(rawTicker, rawSymbol);
  if (!yahooTicker) {
    console.warn(
      `[UYARI] Geçersiz piyasa sembol isteği reddedildi: ticker="${rawTicker}" symbol="${rawSymbol}"`
    );
    return {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
      body: { error: 'Geçersiz piyasa sembolü.' },
    };
  }

  if (!ALLOWED_INTERVALS.has(interval) || !ALLOWED_RANGES.has(range)) {
    console.warn(
      `[UYARI] İzin verilmeyen zaman dilimi parametresi reddedildi: interval=${interval}, range=${range}`
    );
    return {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
      body: { error: 'Geçersiz zaman dilimi veya tarih aralığı.' },
    };
  }

  const cacheKey = `${yahooTicker}_${interval}_${range}`;
  const cached = readCache(cacheKey);
  if (cached !== null) {
    return {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=20, s-maxage=30',
        'X-Market-Cache': 'HIT',
      },
      body: cached,
    };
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
    return {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=20, s-maxage=30',
        'X-Market-Cache': 'MISS',
      },
      body: payload,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Bilinmeyen ağ hatası';
    console.error(
      `[KRİTİK_HATA] ${yahooTicker} (${interval}/${range}) canlı piyasa verisi çekilemedi: ${reason}`
    );
    return {
      status: 502,
      headers: { 'Cache-Control': 'no-store' },
      body: { error: 'Canlı piyasa verisi alınamadı.' },
    };
  }
}

/**
 * `/api/market/logo` uç noktası: TradingView resmi SVG logo kimliği çözümleyici.
 */
export async function handleMarketLogoRequest(
  params: URLSearchParams
): Promise<MarketApiResult> {
  const rawSym = (params.get('symbol') ?? '').trim().toUpperCase();
  const rawExch = (params.get('exchange') ?? '').trim().toUpperCase();

  if (!rawSym || rawSym.includes('..') || !LOGO_QUERY_REGEX.test(rawSym)) {
    return {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
      body: { error: 'Geçersiz logo sembolü.' },
    };
  }

  const safeExch = rawExch && LOGO_EXCHANGE_REGEX.test(rawExch) ? rawExch : '';
  const cacheKey = `${rawSym}::${safeExch}`;
  const cached = logoCache.get(cacheKey);
  if (cached && Date.now() <= cached.expiresAt) {
    return {
      status: 200,
      headers: { 'Cache-Control': 'public, max-age=86400, s-maxage=86400' },
      body: cached.data,
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5_000);
  try {
    const searchUrl = `https://symbol-search.tradingview.com/symbol_search/v3/?text=${encodeURIComponent(rawSym)}&exchange=${encodeURIComponent(safeExch)}&lang=en&domain=production`;
    const upstream = await fetch(searchUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: TRADINGVIEW_REQUEST_HEADERS,
    });

    let data: LogoPayload = { logoId: null, secondaryLogoId: null };

    if (upstream.ok) {
      const json = (await upstream.json()) as {
        symbols?: Array<Record<string, unknown>>;
      };
      const list = Array.isArray(json?.symbols) ? json.symbols : [];
      const hit =
        list.find(
          (item) => typeof item?.symbol === 'string' && item.symbol.toUpperCase() === rawSym
        ) ?? list[0];

      if (hit && typeof hit === 'object') {
        data = extractValidatedLogos(hit);
      }
    }

    if (logoCache.size >= MAX_LOGO_CACHE_ENTRIES) {
      const oldest = logoCache.keys().next().value;
      if (typeof oldest === 'string') logoCache.delete(oldest);
    }
    logoCache.set(cacheKey, { expiresAt: Date.now() + LOGO_CACHE_TTL_MS, data });

    return {
      status: 200,
      headers: { 'Cache-Control': 'public, max-age=86400, s-maxage=86400' },
      body: data,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Bilinmeyen ağ hatası';
    console.warn(`[UYARI] ${rawSym} için TradingView logo kimliği çözülemedi: ${reason}`);
    return {
      status: 200,
      headers: { 'Cache-Control': 'public, max-age=300' },
      body: { logoId: null, secondaryLogoId: null },
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * `/api/market/details` uç noktası: Şirket unvanı, Türkçe sektör, ortalama hacim ve temel istatistikler.
 */
export async function handleMarketDetailsRequest(
  params: URLSearchParams
): Promise<MarketApiResult> {
  const rawSym = (params.get('symbol') ?? '').trim().toUpperCase();
  const rawExch = (params.get('exchange') ?? '').trim().toUpperCase();
  const rawMarket = (params.get('market') ?? '').trim().toUpperCase();

  if (!rawSym || rawSym.includes('..') || !LOGO_QUERY_REGEX.test(rawSym)) {
    return {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
      body: { error: 'Geçersiz detay sembolü.' },
    };
  }

  const safeExch = rawExch && LOGO_EXCHANGE_REGEX.test(rawExch) ? rawExch : '';
  const safeMarket = ALLOWED_MARKETS.has(rawMarket) ? rawMarket : '';
  const cacheKey = `${rawSym}::${safeExch}::${safeMarket}`;

  const cached = detailsCache.get(cacheKey);
  if (cached && Date.now() <= cached.expiresAt) {
    return {
      status: 200,
      headers: { 'Cache-Control': 'public, max-age=30, s-maxage=45' },
      body: cached.data,
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6_000);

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
        headers: TRADINGVIEW_REQUEST_HEADERS,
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
          const logos = extractValidatedLogos(hit);
          logoId = logos.logoId;
          secondaryLogoId = logos.secondaryLogoId;
        }
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Bilinmeyen hata';
      console.warn(`[UYARI] ${rawSym} sembol araması tamamlanamadı: ${reason}`);
    }

    let scannerRec: Record<string, unknown> | null = null;
    const candidatePair = `${resolvedTvExchange}:${resolvedTvSymbol}`;
    try {
      const scannerUrl = `https://scanner.tradingview.com/symbol?symbol=${encodeURIComponent(candidatePair)}&fields=${encodeURIComponent(TV_SCANNER_FIELDS)}&no_404=true`;
      const scanRes = await fetch(scannerUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: TRADINGVIEW_REQUEST_HEADERS,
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

    return {
      status: 200,
      headers: { 'Cache-Control': 'public, max-age=30, s-maxage=45' },
      body: payload,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Bilinmeyen ağ hatası';
    console.warn(`[UYARI] ${rawSym} enstrüman detayları alınamadı: ${reason}`);
    return {
      status: 502,
      headers: { 'Cache-Control': 'no-store' },
      body: { error: 'Enstrüman detayları alınamadı.' },
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_SEARCH_CACHE_ENTRIES = 250;
const SEARCH_QUERY_REGEX = /^[a-zA-Z0-9\s._^=çğıöşüÇĞİÖŞÜ&-]{1,40}$/;
const US_EXCHANGES = new Set(['NASDAQ', 'NYSE', 'AMEX', 'NYSE ARCA', 'ARCA', 'BATS']);
const CRYPTO_EXCHANGES = new Set([
  'BINANCE',
  'COINBASE',
  'BYBIT',
  'OKX',
  'KRAKEN',
  'BITSTAMP',
  'KUCOIN',
  'GATEIO',
]);

interface SearchSymbolItem {
  readonly symbol: string;
  readonly yahooSymbol: string;
  readonly name: string;
  readonly exchange: string;
  readonly market: 'BIST' | 'CRYPTO' | 'FOREX' | 'COMMODITY' | 'US_STOCK' | 'INDEX';
  readonly currency: string;
  readonly currencySymbol: string;
  readonly decimals: number;
  readonly logoId: string | null;
  readonly secondaryLogoId: string | null;
}

const searchCache = new Map<
  string,
  { readonly expiresAt: number; readonly items: ReadonlyArray<SearchSymbolItem> }
>();

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]*>/g, '').trim();
}

function mapTvSearchHitToItem(
  hit: Record<string, unknown>
): SearchSymbolItem | null {
  const rawSym = typeof hit.symbol === 'string' ? stripHtmlTags(hit.symbol).toUpperCase() : '';
  const rawExch = typeof hit.exchange === 'string' ? stripHtmlTags(hit.exchange).toUpperCase() : '';
  const rawType = typeof hit.type === 'string' ? hit.type.toLowerCase() : '';
  const rawDesc =
    typeof hit.description === 'string' ? stripHtmlTags(hit.description) : rawSym;

  if (!rawSym || rawSym.length > 16 || !/^[A-Z0-9.^=-]+$/.test(rawSym)) {
    return null;
  }

  const logos = extractValidatedLogos(hit);

  // 1) Borsa İstanbul (BIST)
  if (rawExch === 'BIST') {
    const isIndex = rawType === 'index' || rawSym.startsWith('XU') || rawSym.startsWith('X');
    const yahooSymbol =
      rawSym === 'XU100'
        ? 'XU100.IS'
        : rawSym === 'XU030'
          ? 'XU030.IS'
          : `${rawSym}.IS`;
    return {
      symbol: rawSym,
      yahooSymbol,
      name: rawDesc || `${rawSym} (Borsa İstanbul)`,
      exchange: 'BIST',
      market: isIndex && (rawSym === 'XU100' || rawSym === 'XU030') ? 'BIST' : 'BIST',
      currency: isIndex && rawSym.startsWith('XU') ? 'PUAN' : 'TRY',
      currencySymbol: isIndex && rawSym.startsWith('XU') ? '' : '₺',
      decimals: 2,
      logoId: logos.logoId,
      secondaryLogoId: logos.secondaryLogoId,
    };
  }

  // 2) ABD Borsaları (NASDAQ / NYSE / AMEX)
  if (
    US_EXCHANGES.has(rawExch) &&
    (rawType === 'stock' || rawType === 'fund' || rawType === 'dr' || rawType === 'etf')
  ) {
    const cleanTicker = rawSym.replace(/\./g, '-');
    return {
      symbol: rawSym,
      yahooSymbol: cleanTicker,
      name: rawDesc || rawSym,
      exchange: rawExch === 'NYSE ARCA' ? 'NYSE' : rawExch,
      market: 'US_STOCK',
      currency: 'USD',
      currencySymbol: '$',
      decimals: 2,
      logoId: logos.logoId,
      secondaryLogoId: logos.secondaryLogoId,
    };
  }

  // 3) Kripto (Binance / Coinbase / vb. USDT veya USD çiftleri)
  if (
    (rawType === 'spot' || rawType === 'crypto') &&
    (CRYPTO_EXCHANGES.has(rawExch) || rawSym.endsWith('USDT'))
  ) {
    let base = '';
    if (rawSym.endsWith('USDT') && rawSym.length >= 6) {
      base = rawSym.slice(0, -4);
    } else if (rawSym.endsWith('USD') && rawSym.length >= 5) {
      base = rawSym.slice(0, -3);
    } else {
      return null;
    }
    if (!/^[A-Z0-9]{2,10}$/.test(base)) return null;
    const displaySym = `${base}USDT`;
    return {
      symbol: displaySym,
      yahooSymbol: `${base}-USD`,
      name: rawDesc || `${base} / TetherUS`,
      exchange: 'CRYPTO',
      market: 'CRYPTO',
      currency: 'USD',
      currencySymbol: '$',
      decimals: 4,
      logoId: logos.logoId,
      secondaryLogoId: logos.secondaryLogoId,
    };
  }

  // 4) Forex Pariteleri (6 harfli kur çiftleri)
  if (rawType === 'forex' && /^[A-Z]{6}$/.test(rawSym)) {
    return {
      symbol: rawSym,
      yahooSymbol: `${rawSym}=X`,
      name: rawDesc || `${rawSym.slice(0, 3)} / ${rawSym.slice(3)}`,
      exchange: 'FOREX',
      market: 'FOREX',
      currency: 'FX',
      currencySymbol: '',
      decimals: 4,
      logoId: logos.logoId,
      secondaryLogoId: logos.secondaryLogoId,
    };
  }

  // 5) Küresel Endeksler
  if (rawType === 'index' && /^[A-Z0-9]{2,8}$/.test(rawSym) && rawExch !== 'CRYPTOCAP') {
    return {
      symbol: rawSym,
      yahooSymbol: `^${rawSym}`,
      name: rawDesc || rawSym,
      exchange: rawExch || 'INDEX',
      market: 'INDEX',
      currency: 'PUAN',
      currencySymbol: '',
      decimals: 2,
      logoId: logos.logoId,
      secondaryLogoId: logos.secondaryLogoId,
    };
  }

  // 6) Emtia / Vadeli
  if (
    rawType === 'futures' &&
    ['COMEX', 'NYMEX', 'CBOT', 'ICEUS', 'ICE'].includes(rawExch) &&
    /^[A-Z]{1,4}1!$/.test(rawSym)
  ) {
    const root = rawSym.slice(0, -2);
    return {
      symbol: `${root}=F`,
      yahooSymbol: `${root}=F`,
      name: rawDesc || `${root} Vadeli Emtia`,
      exchange: rawExch,
      market: 'COMMODITY',
      currency: 'USD',
      currencySymbol: '$',
      decimals: 2,
      logoId: logos.logoId,
      secondaryLogoId: logos.secondaryLogoId,
    };
  }

  return null;
}

/**
 * `/api/market/search` uç noktası: Katalogda bulunmayan tüm BIST, ABD, Kripto,
 * Forex ve Endeks enstrümanlarını TradingView üzerinden canlı arar.
 */
export async function handleMarketSearchRequest(
  params: URLSearchParams
): Promise<MarketApiResult> {
  const rawQuery = (params.get('q') ?? '').trim();
  const rawMarket = (params.get('market') ?? '').trim().toUpperCase();

  if (rawQuery.length < 2 || rawQuery.length > 40 || !SEARCH_QUERY_REGEX.test(rawQuery)) {
    return {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
      body: { error: 'Arama sorgusu 2–40 karakter arasında geçerli metin olmalıdır.', results: [] },
    };
  }

  const safeMarket = ALLOWED_MARKETS.has(rawMarket) ? rawMarket : '';
  const cacheKey = `${rawQuery.toUpperCase()}::${safeMarket}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() <= cached.expiresAt) {
    return {
      status: 200,
      headers: { 'Cache-Control': 'public, max-age=120, s-maxage=300' },
      body: { results: cached.items },
    };
  }

  let exchangeFilter = '';
  let searchType = '';
  if (safeMarket === 'BIST') {
    exchangeFilter = 'BIST';
  } else if (safeMarket === 'CRYPTO') {
    searchType = 'crypto';
  } else if (safeMarket === 'FOREX') {
    searchType = 'forex';
  } else if (safeMarket === 'COMMODITY') {
    searchType = 'futures';
  } else if (safeMarket === 'US_STOCK') {
    searchType = 'stocks';
  } else if (safeMarket === 'INDEX') {
    searchType = 'index';
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5_000);

  try {
    const searchUrl = `https://symbol-search.tradingview.com/symbol_search/v3/?text=${encodeURIComponent(rawQuery)}&hl=0&exchange=${encodeURIComponent(exchangeFilter)}&lang=tr&search_type=${encodeURIComponent(searchType)}&domain=production&sort_by_country=TR`;
    const upstream = await fetch(searchUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: TRADINGVIEW_REQUEST_HEADERS,
    });

    const mapped: SearchSymbolItem[] = [];
    const seen = new Set<string>();

    if (upstream.ok) {
      const json = (await upstream.json()) as {
        symbols?: Array<Record<string, unknown>>;
      };
      const list = Array.isArray(json?.symbols) ? json.symbols : [];

      for (const rawHit of list) {
        if (!rawHit || typeof rawHit !== 'object') continue;
        const item = mapTvSearchHitToItem(rawHit);
        if (!item) continue;
        if (safeMarket && item.market !== safeMarket) continue;

        const dedupeKey = `${item.symbol}::${item.market}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        mapped.push(item);

        if (mapped.length >= 16) break;
      }
    }

    if (searchCache.size >= MAX_SEARCH_CACHE_ENTRIES) {
      const oldest = searchCache.keys().next().value;
      if (typeof oldest === 'string') searchCache.delete(oldest);
    }
    searchCache.set(cacheKey, {
      expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
      items: mapped,
    });

    return {
      status: 200,
      headers: { 'Cache-Control': 'public, max-age=120, s-maxage=300' },
      body: { results: mapped },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Bilinmeyen ağ hatası';
    console.warn(`[UYARI] "${rawQuery}" için canlı sembol araması başarısız oldu: ${reason}`);
    return {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
      body: { results: [] },
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

function toJsonResponse(result: MarketApiResult, headOnly = false): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const [key, value] of Object.entries(result.headers)) {
    headers.set(key, value);
  }
  return new Response(headOnly ? null : JSON.stringify(result.body), {
    status: result.status,
    headers,
  });
}

/**
 * Cloudflare Workers ve Cloudflare Pages Functions için standart Web Fetch API yönlendiricisi.
 * Mimar Notu: Yalnızca GET/HEAD yöntemlerini kabul eder; bilinmeyen alt rotaları 404 ile kapatır.
 */
export async function dispatchMarketApiRequest(request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return toJsonResponse({
      status: 405,
      headers: { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' },
      body: { error: 'Yalnızca GET istekleri desteklenir.' },
    });
  }

  const isHead = request.method === 'HEAD';
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '');

  let result: MarketApiResult;
  if (pathname === '/api/market/chart') {
    result = await handleMarketChartRequest(url.searchParams);
  } else if (pathname === '/api/market/logo') {
    result = await handleMarketLogoRequest(url.searchParams);
  } else if (pathname === '/api/market/details') {
    result = await handleMarketDetailsRequest(url.searchParams);
  } else if (pathname === '/api/market/search') {
    result = await handleMarketSearchRequest(url.searchParams);
  } else {
    result = {
      status: 404,
      headers: { 'Cache-Control': 'no-store' },
      body: { error: 'Bilinmeyen piyasa API uç noktası.' },
    };
  }

  return toJsonResponse(result, isHead);
}
