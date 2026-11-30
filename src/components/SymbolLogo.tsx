/**
 * [MODÜL: TRADINGVIEW SEMBOL LOGOSU BİLEŞENİ (SVG)]
 * Amaç: Her piyasa enstrümanı (BIST, Kripto, Forex, Emtia, ABD Hisse, Endeks) için
 * resmi TradingView s3-symbol-logo SVG ikonlarını (Forex paritelerinde çift üst üste
 * ülke bayrağı dahil) keskin ve yüksek kontrastlı olarak gösterir.
 * Mimar Notu: Katalog dışı özel sembollerde /api/market/logo uç noktası üzerinden
 * tek seferlik önbellekli logo kimliği çözülür; ağ/yükleme hatasında kırık görsel yerine
 * enstrüman sınıf renginde temiz monogram rozeti gösterilir (Graceful Degradation).
 */

import React, { useEffect, useState } from 'react';
import {
  buildTradingViewLogoUrl,
  MARKET_CLASS_META,
} from '../constants/market';
import { resolveStockMeta } from '../services/marketDataService';
import { MarketAssetClass, StockMeta } from '../types/chart';

export type SymbolLogoSize = 'xs' | 'sm' | 'md' | 'lg';

interface SymbolLogoProps {
  readonly symbol: string;
  readonly meta?: StockMeta;
  readonly size?: SymbolLogoSize;
  readonly ringColor?: string;
  readonly className?: string;
}

interface ResolvedLogoIds {
  readonly logoId: string | null;
  readonly secondaryLogoId: string | null;
}

const SIZE_PX: Record<SymbolLogoSize, number> = {
  xs: 16,
  sm: 18,
  md: 20,
  lg: 28,
};

const FONT_CLASS: Record<SymbolLogoSize, string> = {
  xs: 'text-[8px]',
  sm: 'text-[9px]',
  md: 'text-[9px]',
  lg: 'text-[11px]',
};

/** Katalog dışı özel semboller için oturum içi logo kimliği önbelleği */
const dynamicLogoCache = new Map<string, ResolvedLogoIds>();
const dynamicLogoPending = new Map<string, Promise<ResolvedLogoIds>>();

function inferLookupExchange(meta: StockMeta): string {
  switch (meta.market) {
    case MarketAssetClass.BIST:
      return 'BIST';
    case MarketAssetClass.CRYPTO:
      return 'BINANCE';
    case MarketAssetClass.FOREX:
      return 'FX';
    case MarketAssetClass.US_STOCK:
      return 'NASDAQ';
    default:
      return '';
  }
}

function fetchDynamicLogoIds(symbol: string, exchange: string): Promise<ResolvedLogoIds> {
  const key = `${symbol}::${exchange}`;
  const cached = dynamicLogoCache.get(key);
  if (cached) return Promise.resolve(cached);

  const pending = dynamicLogoPending.get(key);
  if (pending) return pending;

  const querySymbol = symbol.replace(/\.IS$/i, '').replace(/-USD$/i, 'USDT');
  const req = fetch(
    `/api/market/logo?symbol=${encodeURIComponent(querySymbol)}&exchange=${encodeURIComponent(exchange)}`
  )
    .then(async (res) => {
      if (!res.ok) return { logoId: null, secondaryLogoId: null };
      const json = (await res.json()) as Partial<ResolvedLogoIds>;
      return {
        logoId: typeof json.logoId === 'string' ? json.logoId : null,
        secondaryLogoId: typeof json.secondaryLogoId === 'string' ? json.secondaryLogoId : null,
      };
    })
    .catch(() => ({ logoId: null, secondaryLogoId: null }))
    .then((resolved) => {
      dynamicLogoCache.set(key, resolved);
      dynamicLogoPending.delete(key);
      return resolved;
    });

  dynamicLogoPending.set(key, req);
  return req;
}

export const SymbolLogo = React.memo(function SymbolLogo({
  symbol,
  meta: explicitMeta,
  size = 'sm',
  ringColor = '#1e222d',
  className = '',
}: SymbolLogoProps) {
  const meta = explicitMeta ?? resolveStockMeta(symbol);
  const px = SIZE_PX[size];

  const [dynamicIds, setDynamicIds] = useState<ResolvedLogoIds | null>(() => {
    if (meta.logoId) return null;
    const key = `${meta.symbol}::${inferLookupExchange(meta)}`;
    return dynamicLogoCache.get(key) ?? null;
  });
  const [primaryFailed, setPrimaryFailed] = useState(false);
  const [secondaryFailed, setSecondaryFailed] = useState(false);

  const effectiveLogoId = meta.logoId ?? dynamicIds?.logoId ?? null;
  const effectiveSecondaryLogoId = meta.secondaryLogoId ?? dynamicIds?.secondaryLogoId ?? null;

  useEffect(() => {
    setPrimaryFailed(false);
    setSecondaryFailed(false);
  }, [effectiveLogoId, effectiveSecondaryLogoId]);

  useEffect(() => {
    if (meta.logoId) {
      setDynamicIds(null);
      return;
    }
    const exch = inferLookupExchange(meta);
    const key = `${meta.symbol}::${exch}`;
    const existing = dynamicLogoCache.get(key);
    if (existing) {
      setDynamicIds(existing);
      return;
    }

    let cancelled = false;
    fetchDynamicLogoIds(meta.symbol, exch).then((resolved) => {
      if (!cancelled) setDynamicIds(resolved);
    });
    return () => {
      cancelled = true;
    };
  }, [meta]);

  const marketStyle = MARKET_CLASS_META[meta.market];
  const fallbackChars = meta.symbol.replace(/^\^/, '').slice(0, 2);

  // 1. Çift Bayraklı Forex Paritesi (TradingView stili üst üste binen 2 dairesel bayrak)
  if (effectiveLogoId && effectiveSecondaryLogoId && !primaryFailed && !secondaryFailed) {
    const circlePx = Math.round(px * 0.72);
    return (
      <span
        className={`relative inline-block shrink-0 select-none ${className}`}
        style={{ width: px, height: px }}
        aria-hidden="true"
      >
        <img
          src={buildTradingViewLogoUrl(effectiveSecondaryLogoId)}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setSecondaryFailed(true)}
          className="absolute right-0 bottom-0 rounded-full object-cover bg-[#2a2e39]"
          style={{ width: circlePx, height: circlePx }}
        />
        <img
          src={buildTradingViewLogoUrl(effectiveLogoId)}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setPrimaryFailed(true)}
          className="absolute left-0 top-0 rounded-full object-cover bg-[#2a2e39]"
          style={{
            width: circlePx,
            height: circlePx,
            boxShadow: `0 0 0 1.5px ${ringColor}`,
          }}
        />
      </span>
    );
  }

  // 2. Tekli Resmi TradingView SVG Logosu
  if (effectiveLogoId && !primaryFailed) {
    return (
      <img
        src={buildTradingViewLogoUrl(effectiveLogoId)}
        alt={meta.symbol}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setPrimaryFailed(true)}
        className={`rounded-full object-cover shrink-0 bg-[#2a2e39] select-none ${className}`}
        style={{ width: px, height: px }}
      />
    );
  }

  // 3. Güvenli Monogram Yedek Rozeti (SVG yüklenemezse kırık görsel yerine temiz rozet)
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full shrink-0 font-mono font-bold text-white select-none ${FONT_CLASS[size]} ${className}`}
      style={{
        width: px,
        height: px,
        backgroundColor: marketStyle.dotColor,
      }}
      aria-hidden="true"
    >
      {fallbackChars}
    </span>
  );
});
