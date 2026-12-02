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
import {
  Candle,
  MarketAssetClass,
  StockMeta,
  SymbolDetailsData,
  TimeframeKey,
} from '../types/chart';
import { formatAssetPrice } from '../utils/chartGeometry';
import { SymbolLogo } from './SymbolLogo';

interface SymbolDetailsPanelProps {
  readonly meta: StockMeta;
  readonly candles: ReadonlyArray<Candle>;
  readonly timeframe?: TimeframeKey;
  readonly isReplayMode?: boolean;
  readonly height: number;
  readonly collapsed: boolean;
  readonly isResizing: boolean;
  readonly onStartResize: (e: React.MouseEvent) => void;
  readonly onResetHeight: () => void;
  readonly onToggleCollapsed: () => void;
  readonly isMobileSheet?: boolean;
}

const DETAILS_CLIENT_CACHE = new Map<
  string,
  { readonly expiresAt: number; readonly data: SymbolDetailsData }
>();
const CLIENT_CACHE_TTL_MS = 60_000;
const SYMBOL_NOTES_STORAGE_PREFIX = 'bist_tv_symbol_note_v1_';
const SECONDS_PER_DAY = 86_400;
const VOLUME_AVG_WINDOW = 30;
const WEEK52_LOOKBACK_SEC = 365 * SECONDS_PER_DAY;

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

function formatTvLastUpdate(timestampSec: number, includeYear = false): string {
  const d = new Date(timestampSec * 1000);
  try {
    const parts = new Intl.DateTimeFormat('tr-TR', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      day: '2-digit',
      month: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const year = parts.find((p) => p.type === 'year')?.value ?? '';
    const day = parts.find((p) => p.type === 'day')?.value ?? '';
    const monthNum = Number(parts.find((p) => p.type === 'month')?.value ?? '1');
    const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
    const monthLabel = TURKISH_MONTHS_SHORT[Math.max(0, Math.min(11, monthNum - 1))];
    return includeYear
      ? `${Number(day)} ${monthLabel} ${year} ${hour}:${minute} GMT+3`
      : `${Number(day)} ${monthLabel} ${hour}:${minute} GMT+3`;
  } catch {
    const base = `${d.getDate()} ${TURKISH_MONTHS_SHORT[d.getMonth()]} ${includeYear ? `${d.getFullYear()} ` : ''}${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} GMT+3`;
    return base;
  }
}

/** İstanbul saat diliminde YYYY-MM-DD gün anahtarı üretir (gün içi tekrar aralığı için) */
function getIstanbulDayKey(timestampSec: number): string {
  const d = new Date(timestampSec * 1000);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year')?.value ?? '0000';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const day = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${day}`;
  } catch {
    return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
  }
}

/**
 * Verilen mum dizisinin son anına kadar (gelecek verisi sızdırmadan) hedef zamandaki
 * kapanışa göre yüzdesel performans hesaplar.
 */
function computeHistoricalPerfPct(
  candles: ReadonlyArray<Candle>,
  targetTimeSec: number
): number | null {
  if (candles.length < 2) return null;
  const first = candles[0];
  const last = candles[candles.length - 1];
  // Veri seti hedef tarihe kadar geriye uzanmıyorsa yanıltıcı değer gösterme
  if (first.time > targetTimeSec + 3 * SECONDS_PER_DAY) return null;

  // İkili arama ile targetTimeSec değerine eşit veya ondan küçük en son mumu bul
  let lo = 0;
  let hi = candles.length - 1;
  let foundIdx = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].time <= targetTimeSec) {
      foundIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const baseClose = candles[foundIdx]?.close ?? 0;
  if (baseClose <= 0) return null;
  return ((last.close - baseClose) / baseClose) * 100;
}

/**
 * Yalnızca seçili/tekrarlanan ana kadar olan mumlarla (sıfır gelecek sızıntısı)
 * TradingView tarzı [-1, +1] teknik özet puanı hesaplar.
 */
function computePointInTimeTechnicalScore(candles: ReadonlyArray<Candle>): number | null {
  const n = candles.length;
  if (n < 15) return null;
  const lastClose = candles[n - 1].close;
  if (lastClose <= 0) return null;

  let scoreSum = 0;
  let weightSum = 0;

  // 1) Hareketli ortalama hizalanması (SMA 10, 20, 50, 200)
  const maPeriods = [10, 20, 50, 200] as const;
  for (const period of maPeriods) {
    if (n < period) continue;
    let sum = 0;
    for (let i = n - period; i < n; i++) {
      sum += candles[i].close;
    }
    const sma = sum / period;
    const diffRatio = (lastClose - sma) / Math.max(1e-9, sma);
    const vote = diffRatio > 0.002 ? 1 : diffRatio < -0.002 ? -1 : 0;
    scoreSum += vote * 1.25;
    weightSum += 1.25;
  }

  // 2) RSI(14) osilatör katkısı
  let gains = 0;
  let losses = 0;
  for (let i = n - 14; i < n; i++) {
    const delta = candles[i].close - candles[i - 1].close;
    if (delta >= 0) gains += delta;
    else losses -= delta;
  }
  const avgGain = gains / 14;
  const avgLoss = losses / 14;
  const rsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  const rsiVote = rsi > 55 && rsi < 75 ? 1 : rsi < 45 && rsi > 25 ? -1 : rsi >= 75 ? -0.5 : rsi <= 25 ? 0.5 : 0;
  scoreSum += rsiVote;
  weightSum += 1;

  // 3) 10 mumluk momentum (ROC)
  const prev10 = candles[n - 11].close;
  if (prev10 > 0) {
    const roc = (lastClose - prev10) / prev10;
    const rocVote = roc > 0.01 ? 1 : roc < -0.01 ? -1 : 0;
    scoreSum += rocVote;
    weightSum += 1;
  }

  if (weightSum <= 0) return null;
  return Math.max(-1, Math.min(1, scoreSum / weightSum));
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

function getRvolStrengthMeta(rvol: number): {
  readonly label: string;
  readonly colorClass: string;
  readonly badgeClass: string;
} {
  if (rvol >= 2.0) {
    return {
      label: 'Çok Yüksek',
      colorClass: 'text-[#f59e0b]',
      badgeClass: 'bg-[#f59e0b]/15 text-[#f59e0b] border-[#f59e0b]/30',
    };
  }
  if (rvol >= 1.5) {
    return {
      label: 'Yüksek',
      colorClass: 'text-[#60a5fa]',
      badgeClass: 'bg-[#2962ff]/15 text-[#60a5fa] border-[#2962ff]/30',
    };
  }
  if (rvol >= 0.7) {
    return {
      label: 'Normal',
      colorClass: 'text-[#26a69a]',
      badgeClass: 'bg-[#26a69a]/12 text-[#26a69a] border-[#26a69a]/25',
    };
  }
  return {
    label: 'Düşük',
    colorClass: 'text-[#9598a1]',
    badgeClass: 'bg-[#2a2e39] text-[#9598a1] border-[#363a45]',
  };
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
  timeframe = TimeframeKey.D1,
  isReplayMode = false,
  height,
  collapsed,
  isResizing,
  onStartResize,
  onResetHeight,
  onToggleCollapsed,
  isMobileSheet = false,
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

  // Grafik mumlarından (ve Çubuk Tekrarı sırasında kesinlikle o ana kadar olan mumlardan) tüm tarihsel metrikleri hesapla
  const candleStats = useMemo(() => {
    if (candles.length === 0) return null;
    const last = candles[candles.length - 1];
    const isIntraday =
      timeframe === TimeframeKey.M15 ||
      timeframe === TimeframeKey.H1 ||
      timeframe === TimeframeKey.H4;
    const isWeekly = timeframe === TimeframeKey.W1;

    // 1) Son 30 mumluk hareketli ortalama hacim (tekrarlanan ana kadar)
    const volStart = Math.max(0, candles.length - VOLUME_AVG_WINDOW);
    let volSum30 = 0;
    let volCount30 = 0;
    for (let i = volStart; i < candles.length; i++) {
      if (candles[i].volume > 0) {
        volSum30 += candles[i].volume;
        volCount30++;
      }
    }
    const avgVol30 = volCount30 > 0 ? volSum30 / volCount30 : null;

    // 2) Gün içi zaman dilimlerinde o günün tekrarlanan ana kadarki Açılış/Yüksek/Düşük aralığı
    let dayOpen = last.open;
    let dayHigh = last.high;
    let dayLow = last.low;
    if (isIntraday) {
      const targetDayKey = getIstanbulDayKey(last.time);
      for (let i = candles.length - 1; i >= 0; i--) {
        const c = candles[i];
        if (getIstanbulDayKey(c.time) !== targetDayKey) break;
        dayOpen = c.open;
        if (c.high > dayHigh) dayHigh = c.high;
        if (c.low < dayLow) dayLow = c.low;
      }
    }

    // 3) 52 Haftalık (son 365 gün) aralık — kesinlikle tekrarlanan andan geriye doğru
    const w52Cutoff = last.time - WEEK52_LOOKBACK_SEC;
    let hi52 = -Infinity;
    let lo52 = Infinity;
    for (let i = candles.length - 1; i >= 0; i--) {
      const c = candles[i];
      if (c.time < w52Cutoff) break;
      if (c.high > hi52) hi52 = c.high;
      if (c.low < lo52) lo52 = c.low;
    }

    // 4) Tekrarlanan ana göre 1H / 1A / 3A / 6A / YBB / 1Y performans
    const lastDate = new Date(last.time * 1000);
    const ytdStartSec = Math.floor(Date.UTC(lastDate.getUTCFullYear(), 0, 1) / 1000);
    const perf = {
      w: computeHistoricalPerfPct(candles, last.time - 7 * SECONDS_PER_DAY),
      m1: computeHistoricalPerfPct(candles, last.time - 30 * SECONDS_PER_DAY),
      m3: computeHistoricalPerfPct(candles, last.time - 90 * SECONDS_PER_DAY),
      m6: computeHistoricalPerfPct(candles, last.time - 180 * SECONDS_PER_DAY),
      ytd: computeHistoricalPerfPct(candles, ytdStartSec),
      y1: computeHistoricalPerfPct(candles, last.time - 365 * SECONDS_PER_DAY),
    };

    // 5) Tekrarlanan ana göre teknik özet puanı
    const technicalScore = computePointInTimeTechnicalScore(candles);

    return {
      barVolume: last.volume > 0 ? last.volume : null,
      avgVol30,
      avgVolLabel: isIntraday
        ? `Ort. hacim (${VOLUME_AVG_WINDOW} mum)`
        : isWeekly
          ? `Ort. hacim (${VOLUME_AVG_WINDOW}H)`
          : 'Ort. hacim (30G)',
      rangeLabel: isWeekly ? 'Haftalık Aralık' : 'Günlük Aralık',
      dayOpen,
      dayHigh,
      dayLow,
      hi52: Number.isFinite(hi52) ? hi52 : null,
      lo52: Number.isFinite(lo52) ? lo52 : null,
      perf,
      technicalScore,
    };
  }, [candles, timeframe]);

  if (!latestCandle || !candleStats) return null;

  // Mimar Notu: Çubuk Tekrarı (Bar Replay) aktifken canlı piyasa detaylarından hiçbir fiyat,
  // hacim, aralık veya performans verisi kullanılmaz; tüm değerler o anki muma kilitlenir.
  const candleChange = prevCandle ? latestCandle.close - prevCandle.close : 0;
  const candleChangePct =
    prevCandle && prevCandle.close > 0 ? (candleChange / prevCandle.close) * 100 : 0;

  const displayPrice = isReplayMode ? latestCandle.close : (details?.close ?? latestCandle.close);
  const displayChangeAbs = isReplayMode
    ? candleChange
    : (details?.changeAbs ?? candleChange);
  const displayChangePct = isReplayMode
    ? candleChangePct
    : (details?.change ?? candleChangePct);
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
  const lastUpdateText = formatTvLastUpdate(latestCandle.time, isReplayMode);

  const currentVol = isReplayMode
    ? candleStats.barVolume
    : (details?.volume ?? candleStats.barVolume);
  const avgVol30 = isReplayMode
    ? candleStats.avgVol30
    : (details?.averageVolume30d ?? candleStats.avgVol30);
  const avgVolLabel = isReplayMode ? candleStats.avgVolLabel : 'Ort. hacim (30G)';
  const volSum = (currentVol ?? 0) + (avgVol30 ?? 0);
  const volLeftPct =
    currentVol !== null && avgVol30 !== null && volSum > 0
      ? Math.max(8, Math.min(92, (currentVol / volSum) * 100))
      : 50;

  const dayHigh = isReplayMode ? candleStats.dayHigh : (details?.high ?? candleStats.dayHigh);
  const dayLow = isReplayMode ? candleStats.dayLow : (details?.low ?? candleStats.dayLow);
  const dayOpen = isReplayMode ? candleStats.dayOpen : (details?.open ?? candleStats.dayOpen);
  const rangeLabel = isReplayMode ? candleStats.rangeLabel : 'Günlük Aralık';
  const dayRangePct =
    dayHigh > dayLow
      ? Math.max(0, Math.min(100, ((displayPrice - dayLow) / (dayHigh - dayLow)) * 100))
      : 50;

  const w52High = isReplayMode
    ? candleStats.hi52
    : (details?.week52High ?? candleStats.hi52);
  const w52Low = isReplayMode
    ? candleStats.lo52
    : (details?.week52Low ?? candleStats.lo52);
  const w52RangePct =
    w52High !== null && w52Low !== null && w52High > w52Low
      ? Math.max(0, Math.min(100, ((displayPrice - w52Low) / (w52High - w52Low)) * 100))
      : 50;

  const rvol =
    currentVol !== null && avgVol30 !== null && avgVol30 > 0 ? currentVol / avgVol30 : null;

  const barRangePct =
    dayLow > 0 ? ((dayHigh - dayLow) / dayLow) * 100 : null;
  const distFrom52HighPct =
    w52High !== null && w52High > 0 ? ((displayPrice - w52High) / w52High) * 100 : null;
  const distFrom52LowPct =
    w52Low !== null && w52Low > 0 ? ((displayPrice - w52Low) / w52Low) * 100 : null;

  const perfItems: ReadonlyArray<{ readonly label: string; readonly value: number | null }> =
    isReplayMode
      ? [
          { label: '1H', value: candleStats.perf.w },
          { label: '1A', value: candleStats.perf.m1 },
          { label: '3A', value: candleStats.perf.m3 },
          { label: '6A', value: candleStats.perf.m6 },
          { label: 'YBB', value: candleStats.perf.ytd },
          { label: '1Y', value: candleStats.perf.y1 },
        ]
      : [
          { label: '1H', value: details?.perfW ?? candleStats.perf.w },
          { label: '1A', value: details?.perf1M ?? candleStats.perf.m1 },
          { label: '3A', value: details?.perf3M ?? candleStats.perf.m3 },
          { label: '6A', value: details?.perf6M ?? candleStats.perf.m6 },
          { label: 'YBB', value: details?.perfYtd ?? candleStats.perf.ytd },
          { label: '1Y', value: details?.perfY ?? candleStats.perf.y1 },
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

  const effectiveTechScore = isReplayMode
    ? candleStats.technicalScore
    : (details?.recommendAll ?? candleStats.technicalScore);
  const techRating =
    effectiveTechScore !== null && effectiveTechScore !== undefined
      ? getTechnicalRatingMeta(effectiveTechScore)
      : null;

  return (
    <div
      style={
        collapsed
          ? undefined
          : isMobileSheet
            ? { maxHeight: '38%' }
            : { height: `${height}px` }
      }
      className="relative border-t-2 border-[#2a2e39] bg-[#131722] shrink-0 flex flex-col min-h-0"
    >
      {/* Üst Sürüklenebilir Yatay Ayırıcı (TradingView Panel Splitter — Sadece Masaüstü) */}
      {!isMobileSheet && (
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
      )}

      {collapsed ? (
        <button
          type="button"
          onClick={onToggleCollapsed}
          title="Enstrüman detay kartını genişlet"
          className={`px-3 flex items-center justify-between gap-2 hover:bg-[#1e222d] transition-colors cursor-pointer ${
            isMobileSheet ? 'h-12' : 'h-9'
          }`}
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
            {isReplayMode && (
              <span className="px-1 py-0.2 rounded-sm bg-[#2962ff]/20 text-[#60a5fa] text-[9px] font-semibold">
                TEKRAR
              </span>
            )}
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
                {isReplayMode && (
                  <span className="px-1.5 py-0.5 rounded-sm bg-[#2962ff]/20 border border-[#2962ff]/40 text-[#60a5fa] font-mono text-[9px] font-semibold shrink-0">
                    TEKRAR
                  </span>
                )}
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setCompactMode((prev) => !prev)}
                  title={compactMode ? 'Detaylı istatistikleri göster' : 'Kompakt görünüm'}
                  aria-label="Görünüm modu"
                  className={`rounded flex items-center justify-center transition-colors cursor-pointer ${
                    isMobileSheet ? 'w-9 h-9' : 'w-6 h-6'
                  } ${
                    compactMode
                      ? 'text-[#60a5fa] bg-[#2962ff]/15'
                      : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                  }`}
                >
                  <LayoutGrid className={isMobileSheet ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
                </button>
                <button
                  type="button"
                  onClick={() => setNotesOpen((prev) => !prev)}
                  title={`${meta.symbol} için hızlı not ekle / düzenle`}
                  aria-label="Sembol notu"
                  className={`rounded flex items-center justify-center transition-colors cursor-pointer ${
                    isMobileSheet ? 'w-9 h-9' : 'w-6 h-6'
                  } ${
                    notesOpen || noteText.trim().length > 0
                      ? 'text-[#60a5fa] bg-[#2962ff]/15'
                      : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                  }`}
                >
                  <SquarePen className={isMobileSheet ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
                </button>
                <button
                  type="button"
                  onClick={onToggleCollapsed}
                  title="Detay panelini daralt"
                  aria-label="Detay panelini daralt"
                  className={`rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors cursor-pointer ${
                    isMobileSheet ? 'w-9 h-9' : 'w-6 h-6'
                  }`}
                >
                  <ChevronDown className={isMobileSheet ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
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

          {/* 2. TRADINGVIEW BÜYÜK FİYAT BLOĞU + GECİKME (G) / TEKRAR (T) / PARA BİRİMİ + SATIR İÇİ DEĞİŞİM */}
          <div className="space-y-1.5">
            <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
              <span className="text-[28px] leading-none font-semibold tracking-tight text-[#f0f3fa] tabular-nums">
                {formatAssetPrice(displayPrice, meta.decimals)}
              </span>

              <div className="inline-flex flex-col justify-end leading-none self-center">
                <span
                  title={
                    isReplayMode
                      ? 'Çubuk Tekrarı — seçili geçmiş ana ait veri'
                      : isDelayed
                        ? 'Gecikmeli piyasa verisi'
                        : 'Anlık canlı piyasa akışı'
                  }
                  className={`text-[9.5px] font-bold leading-none ${
                    isReplayMode
                      ? 'text-[#60a5fa]'
                      : isDelayed
                        ? 'text-[#f59e0b]'
                        : 'text-[#089981]'
                  }`}
                >
                  {isReplayMode ? 'T' : isDelayed ? 'G' : '●'}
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

            {/* PİYASA AÇIK / KAPALI veya TEKRAR MODU DURUMU + TARİH */}
            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px]">
              {isReplayMode ? (
                <>
                  <span className="inline-flex items-center gap-1.5 text-[#60a5fa] font-medium">
                    <span className="w-2 h-2 rounded-full bg-[#2962ff] shrink-0" />
                    <span>Tekrar modu</span>
                  </span>
                  <span className="text-[#787b86]">An: {lastUpdateText}</span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 text-[#b2b5be]">
                    {sessionStatus.isOpen ? (
                      <span className="w-2 h-2 rounded-full bg-[#089981] shrink-0" />
                    ) : (
                      <span className="w-2.5 h-[3px] rounded-full bg-[#787b86] shrink-0" />
                    )}
                    <span>{sessionStatus.label}</span>
                  </span>
                  <span className="text-[#787b86]">Son güncelleme: {lastUpdateText}</span>
                </>
              )}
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
                className="w-full bg-[#131722] border border-[#2a2e39] focus:border-[#2962ff] rounded px-2 py-1.5 text-base md:text-[11px] text-[#f0f3fa] placeholder-[#787b86] outline-none resize-none"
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
                    <div className="text-[11px] text-[#787b86]">{avgVolLabel}</div>
                    <div className="text-[13px] font-medium text-[#f0f3fa] tabular-nums mt-0.5">
                      {formatTvCompactVolume(avgVol30)}
                    </div>
                  </div>
                )}
              </div>

              {avgVol30 !== null && (
                <div
                  className="h-[5px] w-full rounded-full flex gap-[2px] overflow-hidden bg-[#2a2e39]"
                  title={`Hacim: ${formatTvCompactVolume(currentVol)} · ${avgVolLabel}: ${formatTvCompactVolume(avgVol30)}${rvol !== null ? ` (${rvol.toFixed(2)}x)` : ''}`}
                >
                  <div
                    className="h-full bg-[#2962ff] rounded-l-full transition-all duration-200"
                    style={{ width: `${volLeftPct.toFixed(1)}%` }}
                  />
                  <div
                    className="h-full bg-[#26a69a] rounded-r-full flex-1 transition-all duration-200"
                  />
                </div>
              )}

              {rvol !== null && (() => {
                const rvolMeta = getRvolStrengthMeta(rvol);
                return (
                  <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                    <span className="text-[#787b86]">Göreceli hacim (RVOL)</span>
                    <div className="flex items-center gap-1.5 font-mono tabular-nums">
                      <span className={`font-semibold ${rvolMeta.colorClass}`}>
                        {rvol.toFixed(2).replace('.', ',')}x
                      </span>
                      <span
                        className={`px-1.5 py-0.2 rounded border text-[9.5px] font-sans font-medium ${rvolMeta.badgeClass}`}
                      >
                        {rvolMeta.label}
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* 4. GENİŞLETİLMİŞ TRADINGVIEW İSTATİSTİKLERİ (Aralıklar · Performans · Temel Veriler · Teknik Özet) */}
          {!compactMode && (
            <div className="space-y-3 pt-2 border-t border-[#2a2e39]">
              {/* GÜNLÜK / HAFTALIK ARALIK + 52 HAFTALIK ARALIK ÇUBUKLARI */}
              <div className="space-y-2.5">
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-[#787b86]">{rangeLabel}</span>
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

              {/* TEMEL İSTATİSTİKLER (Tekrar modunda gelecek verisi sızdırmayan anlık mum istatistikleri) */}
              {isReplayMode ? (
                <div className="pt-2 border-t border-[#2a2e39]/80">
                  <div className="text-[11px] font-semibold text-[#d1d4dc] mb-1.5">
                    O Anki İstatistikler
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                    {rvol !== null && (
                      <div>
                        <div className="text-[#787b86]">Göreceli Hacim</div>
                        <div className="font-mono tabular-nums text-[#f0f3fa]">
                          {rvol.toFixed(2).replace('.', ',')}x
                        </div>
                      </div>
                    )}
                    {barRangePct !== null && (
                      <div>
                        <div className="text-[#787b86]">Aralık Genişliği</div>
                        <div className="font-mono tabular-nums text-[#f0f3fa]">
                          %{barRangePct.toFixed(2).replace('.', ',')}
                        </div>
                      </div>
                    )}
                    {distFrom52HighPct !== null && (
                      <div>
                        <div className="text-[#787b86]">52H Zirveden</div>
                        <div className="font-mono tabular-nums text-[#f23645]">
                          {distFrom52HighPct.toFixed(2).replace('.', ',')}%
                        </div>
                      </div>
                    )}
                    {distFrom52LowPct !== null && (
                      <div>
                        <div className="text-[#787b86]">52H Dipten</div>
                        <div className="font-mono tabular-nums text-[#26a69a]">
                          +{distFrom52LowPct.toFixed(2).replace('.', ',')}%
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                (details?.marketCap !== null ||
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
                          <div className="text-[#787b86]">Göreceli Hacim</div>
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
                )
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
