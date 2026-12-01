/**
 * [MODÜL: CLOUDFLARE PAGES FUNCTIONS ADAPTÖRÜ (PAGES.DEV)]
 * Amaç: Proje Cloudflare Pages (*.pages.dev) üzerine dağıtıldığında `/api/market/*`
 * isteklerini otomatik olarak yakalar ve ortak canlı piyasa API çekirdeğine yönlendirir.
 */

import { dispatchMarketApiRequest } from '../../../shared/marketApi.ts';

interface PagesFunctionContext {
  readonly request: Request;
}

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  return dispatchMarketApiRequest(context.request);
}
