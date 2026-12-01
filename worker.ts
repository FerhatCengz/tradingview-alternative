/**
 * [MODÜL: CLOUDFLARE WORKER GİRİŞ NOKTASI (WORKERS.DEV)]
 * Amaç: Cloudflare Workers with Static Assets üzerinde `/api/market/*` canlı piyasa
 * verisi rotalarını uç (edge) sunucudan çalıştırır; diğer tüm istekleri `dist/`
 * statik dosyalarına ve SPA yönlendirmesine devreder.
 * Mimar Notu: Tüm doğrulama ve önbellekleme mantığı `shared/marketApi.ts` üzerinden
 * tek merkezden yürütülür (DRY).
 */

import { dispatchMarketApiRequest } from './shared/marketApi.ts';

interface StaticAssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv {
  readonly ASSETS?: StaticAssetsFetcher;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/market/')) {
      return dispatchMarketApiRequest(request);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response(JSON.stringify({ error: 'Statik dosya bağlaması bulunamadı.' }), {
      status: 404,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
};
