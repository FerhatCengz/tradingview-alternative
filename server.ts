/**
 * [MODÜL: BIST PİYASA VERİSİ SUNUCUSU (EXPRESS + VITE)]
 * Amaç: Yerel geliştirme ve Node.js üretim ortamlarında Vite arayüzünü ve ortak
 * `/api/market/*` canlı piyasa verisi uç noktalarını tek sunucudan sunar.
 * Mimar Notu: İş mantığı tekrarı önlemek (DRY) için tüm piyasa verisi doğrulama,
 * önbellekleme ve Yahoo/TradingView istekleri `shared/marketApi.ts` modülüne devredilir.
 */

import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  handleMarketChartRequest,
  handleMarketDetailsRequest,
  handleMarketLogoRequest,
  handleMarketSearchRequest,
} from './shared/marketApi.ts';
import type { MarketApiResult } from './shared/marketApi.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

function extractSearchParams(req: Request): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value === 'string') {
      params.set(key, value);
    } else if (Array.isArray(value) && typeof value[0] === 'string') {
      params.set(key, value[0]);
    }
  }
  return params;
}

function sendMarketResult(res: Response, result: MarketApiResult): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [key, value] of Object.entries(result.headers)) {
    res.setHeader(key, value);
  }
  res.status(result.status).json(result.body);
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/market/chart', async (req: Request, res: Response) => {
    const result = await handleMarketChartRequest(extractSearchParams(req));
    sendMarketResult(res, result);
  });

  app.get('/api/market/logo', async (req: Request, res: Response) => {
    const result = await handleMarketLogoRequest(extractSearchParams(req));
    sendMarketResult(res, result);
  });

  app.get('/api/market/details', async (req: Request, res: Response) => {
    const result = await handleMarketDetailsRequest(extractSearchParams(req));
    sendMarketResult(res, result);
  });

  app.get('/api/market/search', async (req: Request, res: Response) => {
    const result = await handleMarketSearchRequest(extractSearchParams(req));
    sendMarketResult(res, result);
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
