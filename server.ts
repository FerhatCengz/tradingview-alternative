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

const SYMBOL_REGEX = /^[A-Z0-9]{2,10}$/;
const ALLOWED_INTERVALS = new Set(['5m', '15m', '30m', '60m', '1d', '1wk']);
const ALLOWED_RANGES = new Set(['5d', '1mo', '60d', '3mo', '6mo', '1y', '2y', '5y', '10y', 'max']);

const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 160;
const UPSTREAM_TIMEOUT_MS = 7_500;
const YAHOO_HOSTS: ReadonlyArray<string> = [
  'query1.finance.yahoo.com',
  'query2.finance.yahoo.com',
];

interface CacheEntry {
  readonly expiresAt: number;
  readonly payload: unknown;
}

const marketCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<unknown>>();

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

async function fetchYahooUpstream(symbol: string, interval: string, range: string): Promise<unknown> {
  let lastError = 'Yahoo Finance erişilemedi.';

  for (const host of YAHOO_HOSTS) {
    const upstreamUrl = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}.IS?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`;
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
   * BIST canlı OHLCV grafik verisi vekil uç noktası.
   * Girdi doğrulaması (OWASP): Sembol, periyot ve tarih aralığı sıkı beyaz listeden geçirilerek
   * SSRF ve URL enjeksiyonu riskleri tamamen bertaraf edilir.
   */
  app.get('/api/market/chart', async (req: Request, res: Response) => {
    const rawSymbol = typeof req.query.symbol === 'string' ? req.query.symbol.trim().toUpperCase() : '';
    const symbol = rawSymbol.replace(/\.IS$/i, '');
    const interval = typeof req.query.interval === 'string' ? req.query.interval.trim() : '1d';
    const range = typeof req.query.range === 'string' ? req.query.range.trim() : '5y';

    if (!SYMBOL_REGEX.test(symbol)) {
      console.warn(`[UYARI] Geçersiz BIST sembol isteği reddedildi: "${rawSymbol}"`);
      res.status(400).json({ error: 'Geçersiz BIST hisse kodu.' });
      return;
    }

    if (!ALLOWED_INTERVALS.has(interval) || !ALLOWED_RANGES.has(range)) {
      console.warn(
        `[UYARI] İzin verilmeyen zaman dilimi parametresi reddedildi: interval=${interval}, range=${range}`
      );
      res.status(400).json({ error: 'Geçersiz zaman dilimi veya tarih aralığı.' });
      return;
    }

    const cacheKey = `${symbol}_${interval}_${range}`;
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
        pending = fetchYahooUpstream(symbol, interval, range).finally(() => {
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
        `[KRİTİK_HATA] ${symbol}.IS (${interval}/${range}) canlı piyasa verisi çekilemedi: ${reason}`
      );
      res.status(502).json({
        error: 'Canlı piyasa verisi alınamadı.',
        detail: reason,
      });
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
