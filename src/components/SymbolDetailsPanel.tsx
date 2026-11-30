/**
 * [MODÜL: TRADINGVIEW TARZI ENSTRÜMAN DETAY PANELİ]
 * Amaç: Sağ İzleme Listesi'nin alt bölümünde TradingView ile birebir aynı görsel
 * hiyerarşide resmi şirket unvanı, sektör/endüstri, gecikme göstergeli büyük fiyat
 * bloğu, piyasa açık/kapalı durumu, Hacim vs. Ort. hacim (30G) çift renkli çubuğu,
 * Günlük/52H aralık kaydırıcıları, 6'lı Performans ızgarası, temel çarpanlar ve
 * sembol bazlı hızlı not alanı sunar.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, LayoutGrid, SquarePen } from 'lucide-react';
import { Candle, MarketAssetClass, StockMeta, SymbolDetailsData } from '../types/chart';
import { formatAssetPrice } from '../utils/chartGeometry';
import { SymbolLogo } from './SymbolLogo';

interface SymbolDetailsPanelProps {
  readonly meta: StockMeta;
  readonly candles: ReadonlyArray<Candle>;
  readonly height: number;
  readonly collapsed: boolean;
  readonly isResizing: boolean;
  readonly onStartResize: (e: React.MouseEvent) => void;
  readonly onResetHeight: () => void;
  readonly onToggleCollapsed: () => void;
}

const DETAILS_CLIENT_CACHE = new Map<
  string,
  { readonly expiresAt: number; readonly data: SymbolDetailsData }
>();
const CLIENT_CACHE_TTL_MS = 60_000;
const SYMBOL_NOTES_STORAGE_PREFIX = 'bist_tv_symbol_note_v1_';

const TURKISH_MONTHS_SHORT = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
] as const;

/** TradingView tarzı Türkçe kompakt hacim / piyasa değeri biçimleyici (örn. "23,87 M") */
function formatTvCompactVolume(value: number): string {
  const abs = Math.abs(value);
  const formatTr = (n: number, decimals = 2) =>
    n.toLocaleString('tr-TR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  if (abs >= 1_000_000_000_000) return `${formatTr(value / 1_000_000_000_000)} T`;
  if (abs >= 1_000_000_000) return `${formatTr(value / 1_000_000_000)} B`;
  if (abs >= 1_000_000) return `${formatTr(value / 1_000_000)} M`;
  if (abs >= 1_000) return `${formatTr(value / 1_000)} K`;
  return value.toLocaleString('tr-TR', { maximumFractionDigits: abs < 10 ? 2 : 0 });
}

function formatTvLastUpdate(timestampSec: number): string {
  const d = new Date(timestampSec * 1000);
  try {
    const parts = new Intl.DateTimeFormat('tr-TR', {
      timeZone: 'Europe/Istanbul',
      day: '2-digit',
      month: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const day = parts.find((p) => p.type === 'day')?.value ?? '';
    const monthNum = Number(parts.find((p) => p.type === 'month')?.value ?? '1');
    const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
    const monthLabel = TURKISH_MONTHS_SHORT[Math.max(0, Math.min(11, monthNum - 1))];
    return `${Number(day)} ${monthLabel} ${hour}:${minute} GMT+3`;
  } catch {
    return `${d.getDate()} ${TURKISH_MONTHS_SHORT[d.getMonth()]} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} GMT+3`;
  }
}

/** Piyasa sınıfına göre canlı açık/kapalı seans durumunu İstanbul saatine göre hesaplar */
function computeMarketSessionStatus(market: MarketAssetClass): {
  readonly isOpen: boolean;
  readonly label: string;
} {
  if (market === MarketAssetClass.CRYPTO) {
    return { isOpen: true, label: 'Piyasa açık · 7/24' };
  }

  const now = new Date();
  let weekday = now.getDay();
  let hour = now.getHours();
  let minute = now.getMinutes();

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Europe/Istanbul',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const wdStr = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
    const wdMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    weekday = wdMap[wdStr] ?? weekday;
    hour = Number(parts.find((p) => p.type === 'hour')?.value ?? hour);
    minute = Number(parts.find((p) => p.type === 'minute')?.value ?? minute);
  } catch {
    // Yerel saat yedeği
  }

  const isWeekend = weekday === 0 || weekday === 6;
  if (isWeekend) {
    return { isOpen: false, label: 'Piyasa kapalı' };
  }

  const totalMin = hour * 60 + minute;

  if (market === MarketAssetClass.BIST) {
    const open = totalMin >= 10 * 60 && totalMin <= 18 * 60 + 10;
    return { isOpen: open, label: open ? 'Piyasa açık' : 'Piyasa kapalı' };
  }
  if (market === MarketAssetClass.US_STOCK) {
    const open = totalMin >= 16 * 60 + 30 && totalMin <= 23 * 60;
    return { isOpen: open, label: open ? 'Piyasa açık' : 'Piyasa kapalı' };
  }
  if (market === MarketAssetClass.FOREX || market === MarketAssetClass.COMMODITY) {
    return { isOpen: true, label: 'Piyasa açık' };
  }

  const open = totalMin >= 10 * 60 && totalMin <= 23 * 60;
  return { isOpen: open, label: open ? 'Piyasa açık' : 'Piyasa kapalı' };
}

function getTechnicalRatingMeta(score: number): {
  readonly label: string;
  readonly colorClass: string;
  readonly barColor: string;
  readonly pct: number;
} {
  const clamped = Math.max(-1, Math.min(1, score));
  const pct = ((clamped + 1) / 2) * 100;
  if (clamped >= 0.5) {
    return { label: 'Güçlü Al', colorClass: 'text-[#089981]', barColor: '#089981', pct };
  }
  if (clamped >= 0.1) {
    return { label: 'Al', colorClass: 'text-[#26a69a]', barColor: '#26a69a', pct };
  }
  if (clamped <= -0.5) {
    return { label: 'Güçlü Sat', colorClass: 'text-[#f23645]', barColor: '#f23645', pct };
  }
  if (clamped <= -0.1) {
    return { label: 'Sat', colorClass: 'text-[#ef5350]', barColor: '#ef5350', pct };
  }
  return { label: 'Nötr', colorClass: 'text-[#b2b5be]', barColor: '#787b86', pct };
}

function loadSymbolNote(symbol: string): string {
  try {
    return window.localStorage.getItem(`${SYMBOL_NOTES_STORAGE_PREFIX}${symbol}`) ?? '';
  } catch {
    return '';
  }
}

function saveSymbolNote(symbol: string, text: string): void {
  try {
    if (text.trim()) {
      window.localStorage.setItem(`${SYMBOL_NOTES_STORAGE_PREFIX}${symbol}`, text);
    } else {
      window.localStorage.removeItem(`${SYMBOL_NOTES_STORAGE_PREFIX}${symbol}`);
    }
  } catch {
    // Yerel depolama doluysa sessizce geç
  }
}

export const SymbolDetailsPanel: React.FC<SymbolDetailsPanelProps> = ({
  meta,
  candles,
  height,
  collapsed,
  isResizing,
  onStartResize,
  onResetHeight,
  onToggleCollapsed,
}) => {
  const [details, setDetails] = useState<SymbolDetailsData | null>(null);
  const [compactMode, setCompactMode] = useState<boolean>(false);
  const [notesOpen, setNotesOpen] = useState<boolean>(false);
  const [noteText, setNoteText] = useState<string>(() => loadSymbolNote(meta.symbol));

  useEffect(() => {
    setNoteText(loadSymbolNote(meta.symbol));
  }, [meta.symbol]);

  // Seçili sembol için gerçek TradingView şirket unvanı, sektör, 30G ort. hacim ve temel verileri çek
  useEffect(() => {
    const cacheKey = `${meta.symbol}::${meta.exchange}::${meta.market}`;
    const cached = DETAILS_CLIENT_CACHE.get(cacheKey);
    if (cached && Date.now() <= cached.expiresAt) {
      setDetails(cached.data);
      return;
    }

    setDetails(null);
    const controller = new AbortController();
    const url = `/api/market/details?symbol=${encodeURIComponent(meta.symbol)}&exchange=${encodeURIComponent(meta.exchange)}&market=${encodeURIComponent(meta.market)}`;

    fetch(url, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<SymbolDetailsData>) : null))
      .then((data) => {
        if (!data || controller.signal.aborted) return;
        DETAILS_CLIENT_CACHE.set(cacheKey, {
          expiresAt: Date.now() + CLIENT_CACHE_TTL_MS,
          data,
        });
        setDetails(data);
      })
      .catch(() => {
        // Ağ hatasında grafik mumlarından türetilen yerel veriler kusursuz çalışmaya devam eder
      });

    return () => controller.abort();
  }, [meta.exchange, meta.market, meta.symbol]);

  const latestCandle = candles.length > 0 ? candles[candles.length - 1] : null;
  const prevCandle = candles.length > 1 ? candles[candles.length - 2] : latestCandle;

  // Grafik mumlarından yedek 30G ort. hacim ve 52H aralık hesabı
  const candleStats = useMemo(() => {
    if (candles.length === 0) return null;
    const recent30 = candles.slice(-30);
    const avgVol30 =
      recent30.reduce((sum, c) => sum + (c.volume > 0 ? c.volume : 0), 0) /
      Math.max(1, recent30.length);

    const recent252 = candles.slice(-252);
    let hi52 = -Infinity;
    let lo52 = Infinity;
    for (const c of recent252) {
      if (c.high > hi52) hi52 = c.high;
      if (c.low < lo52) lo52 = c.low;
    }

    return {
      avgVol30: avgVol30 > 0 ? avgVol30 : null,
      hi52: Number.isFinite(hi52) ? hi52 : null,
      lo52: Number.isFinite(lo52) ? lo52 : null,
    };
  }, [candles]);

  if (!latestCandle) return null;

  const displayPrice = details?.close ?? latestCandle.close;
  const fallbackChange = prevCandle ? latestCandle.close - prevCandle.close : 0;
  const fallbackChangePct =
    prevCandle && prevCandle.close > 0 ? (fallbackChange / prevCandle.close) * 100 : 0;
  const displayChangeAbs = details?.changeAbs ?? fallbackChange;
  const displayChangePct = details?.change ?? fallbackChangePct;
  const isUp = displayChangeAbs >= 0;

  const displayName = details?.fullName ?? meta.name;
  const displayExchange = details?.exchange ?? meta.exchange;
  const displayCurrency = details?.currency ?? meta.currency;
  const sectorLine =
    details?.sector && details?.industry
      ? `${details.sector} · ${details.industry}`
      : details?.sector ?? details?.industry ?? meta.sector;

  const isDelayed =
    details?.updateMode?.includes('delayed') ??
    (meta.market === MarketAssetClass.BIST || meta.market === MarketAssetClass.INDEX);

  const sessionStatus = computeMarketSessionStatus(meta.market);
  const lastUpdateText = formatTvLastUpdate(latestCandle.time);

  const currentVol = details?.volume ?? (latestCandle.volume > 0 ? latestCandle.volume : null);
  const avgVol30 = details?.averageVolume30d ?? candleStats?.avgVol30 ?? null;
  const volSum = (currentVol ?? 0) + (avgVol30 ?? 0);
  const volLeftPct =
    currentVol !== null && avgVol30 !== null && volSum > 0
      ? Math.max(8, Math.min(92, (currentVol / volSum) * 100))
      : 50;

  const dayHigh = details?.high ?? latestCandle.high;
  const dayLow = details?.low ?? latestCandle.low;
  const dayOpen = details?.open ?? latestCandle.open;
  const dayRangePct =
    dayHigh > dayLow
      ? Math.max(0, Math.min(100, ((displayPrice - dayLow) / (dayHigh - dayLow)) * 100))
      : 50;

  const w52High = details?.week52High ?? candleStats?.hi52 ?? null;
  const w52Low = details?.week52Low ?? candleStats?.lo52 ?? null;
  const w52RangePct =
    w52High !== null && w52Low !== null && w52High > w52Low
      ? Math.max(0, Math.min(100, ((displayPrice - w52Low) / (w52High - w52Low)) * 100))
      : 50;

  const rvol =
    currentVol !== null && avgVol30 !== null && avgVol30 > 0 ? currentVol / avgVol30 : null;

  const perfItems: ReadonlyArray<{ readonly label: string; readonly value: number | null }> = [
    { label: '1H', value: details?.perfW ?? null },
    { label: '1A', value: details?.perf1M ?? null },
    { label: '3A', value: details?.perf3M ?? null },
    { label: '6A', value: details?.perf6M ?? null },
    { label: 'YBB', value: details?.perfYtd ?? null },
    { label: '1Y', value: details?.perfY ?? null },
  ];
  const hasAnyPerf = perfItems.some((p) => p.value !== null);

  const enrichedMeta: StockMeta =
    details?.logoId && !meta.logoId
      ? {
          ...meta,
          logoId: details.logoId,
          secondaryLogoId: details.secondaryLogoId ?? meta.secondaryLogoId,
        }
      : meta;

  const techRating =
    details?.recommendAll !== null && details?.recommendAll !== undefined
      ? getTechnicalRatingMeta(details.recommendAll)
      : null;

  return (
    <div
      style={collapsed ? undefined : { height: `${height}px` }}
      className="relative border-t-2 border-[#2a2e39] bg-[#131722] shrink-0 flex flex-col min-h-0"
    >
      {/* Üst Sürüklenebilir Yatay Ayırıcı (TradingView Panel Splitter) */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Enstrüman detay yüksekliğini ayarla"
        onMouseDown={onStartResize}
        onDoubleClick={onResetHeight}
        title="Detay paneli yüksekliğini sürükleyerek ayarla (Çift tık: sıfırla)"
        className="group absolute -top-2 left-0 right-0 h-3.5 cursor-row-resize z-20 flex items-center"
      >
        <div
          className={`w-full h-[2px] transition-colors ${
            isResizing ? 'bg-[#2962ff]' : 'bg-transparent group-hover:bg-[#2962ff]/90'
          }`}
        />
      </div>

      {collapsed ? (
        <button
          type="button"
          onClick={onToggleCollapsed}
          title="Enstrüman detay kartını genişlet"
          className="h-9 px-3 flex items-center justify-between gap-2 hover:bg-[#1e222d] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <SymbolLogo
              symbol={enrichedMeta.symbol}
              meta={enrichedMeta}
              size="xs"
              ringColor="#131722"
            />
            <span className="font-semibold text-xs text-[#f0f3fa] truncate">
              {enrichedMeta.symbol}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums text-[11px]">
            <span className="text-[#f0f3fa] font-medium">
              {formatAssetPrice(displayPrice, meta.decimals)}
            </span>
            <span className={isUp ? 'text-[#089981]' : 'text-[#f23645]'}>
              {displayChangePct >= 0 ? '+' : ''}
              {displayChangePct.toFixed(2).replace('.', ',')}%
            </span>
            <ChevronUp className="w-3.5 h-3.5 text-[#787b86]" />
          </div>
        </button>
      ) : (
        <div className="flex-1 overflow-y-auto px-3.5 py-3 min-h-0 space-y-3">
          {/* 1. ÜST BAŞLIK: LOGO + SEMBOL + HIZLI İŞLEM İKONLARI */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <SymbolLogo
                  symbol={enrichedMeta.symbol}
                  meta={enrichedMeta}
                  size="md"
                  ringColor="#131722"
                />
                <span className="font-semibold text-[15px] tracking-tight text-[#f0f3fa] truncate">
                  {enrichedMeta.symbol}
                </span>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setCompactMode((prev) => !prev)}
                  title={compactMode ? 'Detaylı istatistikleri göster' : 'Kompakt görünüm'}
                  aria-label="Görünüm modu"
                  className={`w-6 h-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                    compactMode
                      ? 'text-[#60a5fa] bg-[#2962ff]/15'
                      : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setNotesOpen((prev) => !prev)}
                  title={`${meta.symbol} için hızlı not ekle / düzenle`}
                  aria-label="Sembol notu"
                  className={`w-6 h-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                    notesOpen || noteText.trim().length > 0
                      ? 'text-[#60a5fa] bg-[#2962ff]/15'
                      : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                  }`}
                >
                  <SquarePen className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onToggleCollapsed}
                  title="Detay panelini daralt"
                  aria-label="Detay panelini daralt"
                  className="w-6 h-6 rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* RESMİ ŞİRKET UNVANI · BORSA + SEKTÖR · ENDÜSTRİ */}
            <div className="space-y-0.5">
              <p
                className="text-[11.5px] text-[#d1d4dc] leading-snug break-words"
                title={displayName}
              >
                <span>{displayName}</span>
                <span className="text-[#787b86] mx-1">·</span>
                <span className="text-[#b2b5be] font-medium">{displayExchange}</span>
              </p>
              {sectorLine && (
                <p className="text-[11px] text-[#787b86] leading-snug truncate" title={sectorLine}>
                  {sectorLine}
                </p>
              )}
            </div>
          </div>

          {/* 2. TRADINGVIEW BÜYÜK FİYAT BLOĞU + GECİKME (G) / PARA BİRİMİ + SATIR İÇİ DEĞİŞİM */}
          <div className="space-y-1.5">
            <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
              <span className="text-[28px] leading-none font-semibold tracking-tight text-[#f0f3fa] tabular-nums">
                {formatAssetPrice(displayPrice, meta.decimals)}
              </span>

              <div className="inline-flex flex-col justify-end leading-none self-center">
                <span
                  title={isDelayed ? 'Gecikmeli piyasa verisi' : 'Anlık canlı piyasa akışı'}
                  className={`text-[9.5px] font-bold leading-none ${
                    isDelayed ? 'text-[#f59e0b]' : 'text-[#089981]'
                  }`}
                >
                  {isDelayed ? 'G' : '●'}
                </span>
                <span className="text-[10.5px] font-medium text-[#b2b5be] leading-none mt-0.5">
                  {displayCurrency}
                </span>
              </div>

              <div
                className={`inline-flex items-baseline gap-1.5 text-[14px] font-semibold tabular-nums ${
                  isUp ? 'text-[#089981]' : 'text-[#f23645]'
                }`}
              >
                <span>
                  {displayChangeAbs >= 0 ? '+' : ''}
                  {formatAssetPrice(displayChangeAbs, meta.decimals)}
                </span>
                <span>
                  {displayChangePct >= 0 ? '+' : ''}
                  {displayChangePct.toFixed(2).replace('.', ',')}%
                </span>
              </div>
            </div>

            {/* PİYASA AÇIK / KAPALI DURUMU + SON GÜNCELLEME */}
            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[#b2b5be]">
                {sessionStatus.isOpen ? (
                  <span className="w-2 h-2 rounded-full bg-[#089981] shrink-0" />
                ) : (
                  <span className="w-2.5 h-[3px] rounded-full bg-[#787b86] shrink-0" />
                )}
                <span>{sessionStatus.label}</span>
              </span>
              <span className="text-[#787b86]">Son güncelleme: {lastUpdateText}</span>
            </div>
          </div>

          {/* HIZLI SEMBOL NOTU (Kalem İkonu ile Açılır) */}
          {notesOpen && (
            <div className="rounded bg-[#1e222d] border border-[#2a2e39] p-2 space-y-1">
              <div className="flex items-center justify-between text-[10px] text-[#787b86]">
                <span className="font-medium text-[#d1d4dc]">{meta.symbol} Notlarım</span>
                <span>Otomatik kaydedilir</span>
              </div>
              <textarea
                value={noteText}
                onChange={(e) => {
                  const val = e.target.value;
                  setNoteText(val);
                  saveSymbolNote(meta.symbol, val);
                }}
                rows={2}
                placeholder="Destek/direnç, bilanço veya işlem planı notu..."
                className="w-full bg-[#131722] border border-[#2a2e39] focus:border-[#2962ff] rounded px-2 py-1.5 text-[11px] text-[#f0f3fa] placeholder-[#787b86] outline-none resize-none"
              />
            </div>
          )}

          {/* 3. TRADINGVIEW HACİM vs. ORT. HACİM (30G) ÇİFT RENKLİ KARŞILAŞTIRMA ÇUBUĞU */}
          {currentVol !== null && (
            <div className="space-y-1.5 pt-0.5">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div className="text-[11px] text-[#787b86]">Hacim</div>
                  <div className="text-[13px] font-medium text-[#f0f3fa] tabular-nums mt-0.5">
                    {formatTvCompactVolume(currentVol)}
                  </div>
                </div>
                {avgVol30 !== null && (
                  <div className="text-right">
                    <div className="text-[11px] text-[#787b86]">Ort. hacim (30G)</div>
                    <div className="text-[13px] font-medium text-[#f0f3fa] tabular-nums mt-0.5">
                      {formatTvCompactVolume(avgVol30)}
                    </div>
                  </div>
                )}
              </div>

              {avgVol30 !== null && (
                <div
                  className="h-[5px] w-full rounded-full flex gap-[2px] overflow-hidden bg-[#2a2e39]"
                  title={`Hacim: ${formatTvCompactVolume(currentVol)} · 30G Ortalama: ${formatTvCompactVolume(avgVol30)}${rvol !== null ? ` (${rvol.toFixed(2)}x)` : ''}`}
                >
                  <div
                    className="h-full bg-[#2962ff] rounded-l-full transition-all duration-300"
                    style={{ width: `${volLeftPct.toFixed(1)}%` }}
                  />
                  <div
                    className="h-full bg-[#26a69a] rounded-r-full flex-1 transition-all duration-300"
                  />
                </div>
              )}
            </div>
          )}

          {/* 4. GENİŞLETİLMİŞ TRADINGVIEW İSTATİSTİKLERİ (Aralıklar · Performans · Temel Veriler · Teknik Özet) */}
          {!compactMode && (
            <div className="space-y-3 pt-2 border-t border-[#2a2e39]">
              {/* GÜNLÜK ARALIK + 52 HAFTALIK ARALIK ÇUBUKLARI */}
              <div className="space-y-2.5">
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-[#787b86]">Günlük Aralık</span>
                    <span className="text-[10px] text-[#787b86] font-mono tabular-nums">
                      Açılış: {formatAssetPrice(dayOpen, meta.decimals)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11.5px] font-mono tabular-nums text-[#d1d4dc] mb-1">
                    <span>{formatAssetPrice(dayLow, meta.decimals)}</span>
                    <span>{formatAssetPrice(dayHigh, meta.decimals)}</span>
                  </div>
                  <div className="relative h-1.5 rounded-full bg-[#2a2e39]">
                    <div
                      className="absolute top-0 bottom-0 left-0 rounded-full bg-[#2962ff]/55"
                      style={{ width: `${dayRangePct.toFixed(1)}%` }}
                    />
                    <div
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#f0f3fa] border-2 border-[#2962ff] shadow"
                      style={{ left: `${dayRangePct.toFixed(1)}%` }}
                    />
                  </div>
                </div>

                {w52Low !== null && w52High !== null && w52High > w52Low && (
                  <div>
                    <div className="text-[11px] text-[#787b86] mb-1">52 Haftalık Aralık</div>
                    <div className="flex items-center justify-between text-[11.5px] font-mono tabular-nums text-[#d1d4dc] mb-1">
                      <span>{formatAssetPrice(w52Low, meta.decimals)}</span>
                      <span>{formatAssetPrice(w52High, meta.decimals)}</span>
                    </div>
                    <div className="relative h-1.5 rounded-full bg-[#2a2e39]">
                      <div
                        className="absolute top-0 bottom-0 left-0 rounded-full bg-[#26a69a]/55"
                        style={{ width: `${w52RangePct.toFixed(1)}%` }}
                      />
                      <div
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#f0f3fa] border-2 border-[#26a69a] shadow"
                        style={{ left: `${w52RangePct.toFixed(1)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* TEMEL İSTATİSTİKLER (Piyasa Değeri, F/K, HBK, Beta, Göreli Hacim) */}
              {(details?.marketCap !== null ||
                details?.peRatio !== null ||
                details?.beta !== null ||
                rvol !== null) && (
                <div className="pt-2 border-t border-[#2a2e39]/80">
                  <div className="text-[11px] font-semibold text-[#d1d4dc] mb-1.5">
                    Temel İstatistikler
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                    {details?.marketCap !== null && details?.marketCap !== undefined && (
                      <div>
                        <div className="text-[#787b86]">Piyasa Değeri</div>
                        <div className="font-mono tabular-nums text-[#f0f3fa]">
                          {formatTvCompactVolume(details.marketCap)}
                        </div>
                      </div>
                    )}
                    {rvol !== null && (
                      <div>
                        <div className="text-[#787b86]">Göreli Hacim</div>
                        <div className="font-mono tabular-nums text-[#f0f3fa]">
                          {rvol.toFixed(2).replace('.', ',')}x
                        </div>
                      </div>
                    )}
                    {details?.peRatio !== null && details?.peRatio !== undefined && (
                      <div>
                        <div className="text-[#787b86]">F/K Oranı (TTM)</div>
                        <div className="font-mono tabular-nums text-[#f0f3fa]">
                          {details.peRatio.toFixed(2).replace('.', ',')}
                        </div>
                      </div>
                    )}
                    {details?.eps !== null && details?.eps !== undefined && (
                      <div>
                        <div className="text-[#787b86]">HBK (TTM)</div>
                        <div className="font-mono tabular-nums text-[#f0f3fa]">
                          {details.eps.toFixed(2).replace('.', ',')}
                        </div>
                      </div>
                    )}
                    {details?.beta !== null && details?.beta !== undefined && (
                      <div>
                        <div className="text-[#787b86]">Beta (1Y)</div>
                        <div className="font-mono tabular-nums text-[#f0f3fa]">
                          {details.beta.toFixed(2).replace('.', ',')}
                        </div>
                      </div>
                    )}
                    {details?.dividendYield !== null && details?.dividendYield !== undefined && (
                      <div>
                        <div className="text-[#787b86]">Temettü Verimi</div>
                        <div className="font-mono tabular-nums text-[#f0f3fa]">
                          %{details.dividendYield.toFixed(2).replace('.', ',')}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TRADINGVIEW 6'LI PERFORMANS IZGARASI */}
              {hasAnyPerf && (
                <div className="pt-2 border-t border-[#2a2e39]/80">
                  <div className="text-[11px] font-semibold text-[#d1d4dc] mb-1.5">Performans</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {perfItems.map((item) => {
                      const val = item.value;
                      const pos = val !== null && val >= 0;
                      return (
                        <div
                          key={item.label}
                          className={`rounded px-1.5 py-1.5 text-center border ${
                            val === null
                              ? 'bg-[#1e222d] border-[#2a2e39] text-[#787b86]'
                              : pos
                                ? 'bg-[#089981]/12 border-[#089981]/25 text-[#26a69a]'
                                : 'bg-[#f23645]/12 border-[#f23645]/25 text-[#f23645]'
                          }`}
                        >
                          <div className="font-mono tabular-nums text-[11px] font-semibold leading-tight">
                            {val === null
                              ? '—'
                              : `${val >= 0 ? '+' : ''}${val.toFixed(2).replace('.', ',')}%`}
                          </div>
                          <div className="text-[9.5px] text-[#787b86] mt-0.5">{item.label}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TEKNİK DEĞERLENDİRME ÖZETİ */}
              {techRating && (
                <div className="pt-2 border-t border-[#2a2e39]/80">
                  <div className="flex items-center justify-between text-[11px] mb-1.5">
                    <span className="font-semibold text-[#d1d4dc]">Teknikler</span>
                    <span className={`font-semibold ${techRating.colorClass}`}>
                      {techRating.label}
                    </span>
                  </div>
                  <div className="relative h-1.5 rounded-full overflow-hidden flex gap-[2px]">
                    <div className="flex-1 bg-[#f23645]/75" />
                    <div className="flex-1 bg-[#ef5350]/55" />
                    <div className="flex-1 bg-[#787b86]/45" />
                    <div className="flex-1 bg-[#26a69a]/55" />
                    <div className="flex-1 bg-[#089981]/80" />
                    <div
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white border-2 border-[#131722] shadow"
                      style={{ left: `${techRating.pct.toFixed(1)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[9.5px] text-[#787b86] mt-1">
                    <span>Sat</span>
                    <span>Nötr</span>
                    <span>Al</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
