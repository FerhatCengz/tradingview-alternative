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

interface CacheEntry {
  readonly expiresAt: number;
  readonly payload: unknown;
}

interface LogoPayload {
  readonly logoId: string | null;
  readonly secondaryLogoId: string | null;
}

const marketCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const logoCache = new Map<string, { readonly expiresAt: number; readonly data: LogoPayload }>();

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
