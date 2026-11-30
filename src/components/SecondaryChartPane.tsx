/**
 * [MODÜL: PROFESYONEL YARDIMCI ÇOKLU GRAFİK PANELİ (PRO SECONDARY CHART PANE)]
 * Amaç: Çoklu Grafik Düzeni'nde aktif düzenleme paneli dışındaki hücreleri tam yetenekli
 * bağımsız grafiklere dönüştürür:
 * - Panel içi anlık BIST hisse arama/değiştirme açılır penceresi
 * - Akıcı sürükle-kaydır (Pan) vs tıkla-aktifleştir ayrımı (>4px eşiği)
 * - Panel bazlı Log / % / Oto ölçek, görünüm sıfırlama, panel yer değiştirme (Swap) ve tam ekran büyütme
 * - Sembol, Zaman Dilimi, Tarih Aralığı ve Artı İşareti senkronizasyonu
 * - Çubuk Tekrarı sırasında aynı hissede sıfır gelecek sızıntısı koruması
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  Maximize2,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  CHART_LIMITS,
  DEFAULT_BIST_STOCKS,
  MARKET_CLASS_META,
  MARKET_CLASS_ORDER,
  TIMEFRAME_ORDER,
  TIMEFRAME_SPECS,
  WORKSPACE_RESIZE_LIMITS,
} from '../constants/market';
import {
  fetchBistMarketData,
  resolveStockMeta,
  sanitizeBistSymbol,
} from '../services/marketDataService';
import {
  ActiveIndicator,
  Candle,
  ChartPaneConfig,
  CrosshairState,
  MarketAssetClass,
  SyncedTimeRange,
  TimeframeKey,
  ViewportState,
} from '../types/chart';
import { renderTradingChart } from '../utils/canvasRenderer';
import {
  clampRightOffset,
  computeChartLayout,
  computeVisiblePriceRange,
  formatAssetPrice,
  indexToTimestamp,
  indexToX,
  priceToY,
  projectDrawingToCandles,
  timestampToIndex,
  xToIndex,
  yToPrice,
} from '../utils/chartGeometry';
import { computeAllIndicators } from '../utils/indicators';
import { loadDrawingsForSymbol } from '../utils/storageService';
import { SymbolLogo } from './SymbolLogo';

export interface SecondaryChartPaneProps {
  readonly paneIndex: number;
  readonly config: ChartPaneConfig;
  readonly activeIndicators: ReadonlyArray<ActiveIndicator>;
  readonly drawingsVisible: boolean;
  readonly drawingsRevision: number;
  readonly refreshToken: number;
  readonly syncedTimestamp: number | null;
  readonly syncedTimeRange: SyncedTimeRange | null;
  readonly replayCutTimestamp: number | null;
  readonly subPaneRatios?: Readonly<Record<string, number>>;
  readonly onChangeSubPaneRatios?: (
    updater: (prev: Readonly<Record<string, number>>) => Readonly<Record<string, number>>
  ) => void;
  readonly onActivate: (paneIndex: number) => void;
  readonly onChangeSymbol: (paneIndex: number, nextSymbol: string) => void;
  readonly onChangeTimeframe: (paneIndex: number, nextTf: TimeframeKey) => void;
  readonly onSwapWithActive: (paneIndex: number) => void;
  readonly onMaximizePane: (paneIndex: number) => void;
  readonly onHoverTimestamp: (timestamp: number | null) => void;
  readonly onPublishTimeRange: (
    paneIndex: number,
    rightTimestamp: number,
    visibleSpanSec: number
  ) => void;
}

const INITIAL_PANE_VIEWPORT: ViewportState = {
  candleSpacing: CHART_LIMITS.DEFAULT_CANDLE_SPACING,
  rightOffset: CHART_LIMITS.DEFAULT_RIGHT_OFFSET,
  autoScale: true,
  logScale: false,
  percentScale: false,
  manualMinPrice: 0,
  manualMaxPrice: 100,
};

const EMPTY_CROSSHAIR: CrosshairState = {
  visible: false,
  x: 0,
  y: 0,
  hoveredIndex: null,
  hoveredPrice: null,
  activePane: null,
};

const PAN_ACTIVATE_THRESHOLD_PX = 4;

type PaneDragState =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'pan';
      readonly startX: number;
      readonly startY: number;
      readonly initialRightOffset: number;
      readonly initialMinPrice: number;
      readonly initialMaxPrice: number;
      readonly hasDragged: boolean;
    }
  | {
      readonly kind: 'scale_price';
      readonly startY: number;
      readonly initialMinPrice: number;
      readonly initialMaxPrice: number;
    }
  | {
      readonly kind: 'scale_time';
      readonly startX: number;
      readonly initialSpacing: number;
    };

export function SecondaryChartPane({
  paneIndex,
  config,
  activeIndicators,
  drawingsVisible,
  drawingsRevision,
  refreshToken,
  syncedTimestamp,
  syncedTimeRange,
  replayCutTimestamp,
  subPaneRatios,
  onChangeSubPaneRatios,
  onActivate,
  onChangeSymbol,
  onChangeTimeframe,
  onSwapWithActive,
  onMaximizePane,
  onHoverTimestamp,
  onPublishTimeRange,
}: SecondaryChartPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const symbolMenuRef = useRef<HTMLDivElement | null>(null);
  const symbolInputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<PaneDragState>({ kind: 'idle' });
  const lastAppliedSyncNonceRef = useRef<number>(-1);

  const [candles, setCandles] = useState<ReadonlyArray<Candle>>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [viewport, setViewport] = useState<ViewportState>(INITIAL_PANE_VIEWPORT);
  const [localCrosshair, setLocalCrosshair] = useState<CrosshairState>(EMPTY_CROSSHAIR);
  const [cursorStyle, setCursorStyle] = useState<string>('crosshair');
  const [symbolMenuOpen, setSymbolMenuOpen] = useState<boolean>(false);
  const [symbolQuery, setSymbolQuery] = useState<string>('');
  const [draggingSubIdx, setDraggingSubIdx] = useState<number | null>(null);
  const [marketTab, setMarketTab] = useState<'ALL' | MarketAssetClass>('ALL');
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 480,
    height: 320,
  });

  const stockMeta = useMemo(() => resolveStockMeta(config.symbol), [config.symbol]);
  const stepSeconds = TIMEFRAME_SPECS[config.timeframe].stepSeconds;

  const filteredStocks = useMemo(() => {
    const q = symbolQuery.trim().toUpperCase();
    return DEFAULT_BIST_STOCKS.filter((s) => {
      if (marketTab !== 'ALL' && s.market !== marketTab) return false;
      if (!q) return true;
      return (
        s.symbol.includes(q) ||
        s.yahooSymbol.toUpperCase().includes(q) ||
        s.name.toUpperCase().includes(q) ||
        s.sector.toUpperCase().includes(q) ||
        s.exchange.toUpperCase().includes(q) ||
        (s.aliases?.some((a) => a.toUpperCase().includes(q)) ?? false)
      );
    });
  }, [symbolQuery, marketTab]);

  // Panel içi sembol arama açılır menüsü dış tıklama & odak yönetimi
  useEffect(() => {
    if (!symbolMenuOpen) return;
    window.setTimeout(() => symbolInputRef.current?.focus(), 15);
    const handleOutside = (e: MouseEvent) => {
      if (symbolMenuRef.current && !symbolMenuRef.current.contains(e.target as Node)) {
        setSymbolMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSymbolMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [symbolMenuOpen]);

  // Canlı BIST piyasa verisi çek
  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    fetchBistMarketData(config.symbol, config.timeframe).then((res) => {
      if (cancelled) return;
      setCandles(res.candles);
      setIsLoading(false);
      setViewport((prev) => ({
        ...INITIAL_PANE_VIEWPORT,
        logScale: prev.logScale,
        percentScale: prev.percentScale,
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [config.symbol, config.timeframe, refreshToken]);

  // Aynı sembolde Çubuk Tekrarı aktifse gelecek mumları kesinlikle gizle
  const displayCandles = useMemo(() => {
    if (replayCutTimestamp === null || candles.length === 0) return candles;
    const rawIdx = Math.floor(timestampToIndex(replayCutTimestamp, candles, stepSeconds));
    const safeEnd = Math.max(1, Math.min(candles.length, rawIdx + 1));
    return candles.slice(0, safeEnd);
  }, [candles, replayCutTimestamp, stepSeconds]);

  // Kayıtlı çizimleri bu panelin zaman dilimine projekte et
  const projectedDrawings = useMemo(() => {
    if (displayCandles.length === 0) return [];
    const saved = loadDrawingsForSymbol(config.symbol);
    return saved.map((d) => projectDrawingToCandles(d, displayCandles, stepSeconds));
  }, [config.symbol, displayCandles, drawingsRevision, stepSeconds]);

  const indicatorSeries = useMemo(() => computeAllIndicators(displayCandles), [displayCandles]);
  const layout = useMemo(
    () =>
      computeChartLayout(canvasSize.width, canvasSize.height, activeIndicators, [], {
        customRatios: subPaneRatios,
      }),
    [canvasSize.width, canvasSize.height, activeIndicators, subPaneRatios]
  );

  // Yardımcı panel içi indikatör alt panel sürükleme (RSI, MACD, Hacim...)
  const handleStartSecondarySubResize = useCallback(
    (subIdx: number, e: React.MouseEvent) => {
      if (!onChangeSubPaneRatios) return;
      e.preventDefault();
      e.stopPropagation();
      const totalPlotH = Math.max(90, layout.height - layout.timeAxisHeight);
      const targetPane = layout.subPanes[subIdx];
      if (!targetPane) return;

      const startY = e.clientY;
      const startHeights = layout.subPanes.map((p) => p.rect.height);
      const startKeys = layout.subPanes.map((p) => p.id as string);
      const minSubH = WORKSPACE_RESIZE_LIMITS.SUBPANE_MIN_HEIGHT;
      const minMainH = Math.max(WORKSPACE_RESIZE_LIMITS.MAIN_PANE_MIN_HEIGHT, totalPlotH * 0.14);

      setDraggingSubIdx(subIdx);
      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = 'row-resize';
      document.body.style.userSelect = 'none';

      const onMove = (ev: MouseEvent) => {
        const deltaY = ev.clientY - startY;
        const nextHeights = [...startHeights];
        if (subIdx === 0) {
          const otherSum = startHeights.slice(1).reduce((a, b) => a + b, 0);
          const maxForFirst = Math.max(minSubH, totalPlotH - minMainH - otherSum);
          nextHeights[0] = Math.max(minSubH, Math.min(maxForFirst, startHeights[0] - deltaY));
        } else {
          const pairSum = startHeights[subIdx - 1] + startHeights[subIdx];
          const nextUpper = Math.max(
            minSubH,
            Math.min(pairSum - minSubH, startHeights[subIdx - 1] + deltaY)
          );
          nextHeights[subIdx - 1] = nextUpper;
          nextHeights[subIdx] = Math.max(minSubH, pairSum - nextUpper);
        }

        onChangeSubPaneRatios((prev) => {
          const next = { ...prev };
          for (let i = 0; i < startKeys.length; i++) {
            next[startKeys[i]] = Math.max(
              WORKSPACE_RESIZE_LIMITS.SUBPANE_MIN_RATIO,
              Math.min(WORKSPACE_RESIZE_LIMITS.SUBPANE_MAX_RATIO, nextHeights[i] / totalPlotH)
            );
          }
          return next;
        });
      };

      const onUp = () => {
        setDraggingSubIdx(null);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [layout.height, layout.subPanes, layout.timeAxisHeight, onChangeSubPaneRatios]
  );

  // Tarih Aralığı Senkronizasyonu: Başka panelden gelen zaman aralığını bu panele uygula
  useEffect(() => {
    if (!syncedTimeRange || syncedTimeRange.sourcePaneIndex === paneIndex) return;
    if (syncedTimeRange.nonce === lastAppliedSyncNonceRef.current) return;
    if (displayCandles.length === 0 || layout.mainPane.width <= 40) return;

    lastAppliedSyncNonceRef.current = syncedTimeRange.nonce;
    const targetBars = Math.max(8, syncedTimeRange.visibleSpanSec / Math.max(60, stepSeconds));
    const nextSpacing = Math.max(
      CHART_LIMITS.MIN_CANDLE_SPACING,
      Math.min(CHART_LIMITS.MAX_CANDLE_SPACING, layout.mainPane.width / targetBars)
    );
    const rightIdx = timestampToIndex(syncedTimeRange.rightTimestamp, displayCandles, stepSeconds);
    const lastIdx = displayCandles.length - 1;
    const rawOffset = rightIdx - lastIdx;
    const clampedOffset = clampRightOffset(
      rawOffset,
      displayCandles.length,
      layout.mainPane.width,
      nextSpacing
    );

    setViewport((prev) => ({
      ...prev,
      candleSpacing: nextSpacing,
      rightOffset: clampedOffset,
    }));
  }, [displayCandles, layout.mainPane.width, paneIndex, stepSeconds, syncedTimeRange]);

  const publishRangeFromViewport = useCallback(
    (nextVp: ViewportState) => {
      if (displayCandles.length === 0 || layout.mainPane.width <= 40) return;
      const rightIdx = xToIndex(
        layout.mainPane.width,
        displayCandles.length,
        nextVp,
        layout.mainPane.width
      );
      const rightTs = indexToTimestamp(rightIdx, displayCandles, stepSeconds);
      const visibleSpanSec = (layout.mainPane.width / nextVp.candleSpacing) * stepSeconds;
      onPublishTimeRange(paneIndex, rightTs, visibleSpanSec);
    },
    [displayCandles, layout.mainPane.width, onPublishTimeRange, paneIndex, stepSeconds]
  );

  // Başka panelden gelen senkronize tarih damgasını yerel artı işaretine dönüştür
  const effectiveCrosshair = useMemo<CrosshairState>(() => {
    if (localCrosshair.visible) return localCrosshair;
    if (syncedTimestamp === null || displayCandles.length === 0) return EMPTY_CROSSHAIR;

    const rawIdx = Math.round(timestampToIndex(syncedTimestamp, displayCandles, stepSeconds));
    if (rawIdx < 0 || rawIdx >= displayCandles.length) return EMPTY_CROSSHAIR;

    const x = indexToX(rawIdx, displayCandles.length, viewport, layout.mainPane.width);
    if (x < 0 || x > layout.mainPane.width) return EMPTY_CROSSHAIR;

    const { minPrice, maxPrice } = computeVisiblePriceRange(
      displayCandles,
      viewport,
      layout.mainPane.width
    );
    const candle = displayCandles[rawIdx];
    const y = priceToY(candle.close, minPrice, maxPrice, layout.mainPane, viewport.logScale);

    return {
      visible: true,
      x,
      y: Math.max(layout.mainPane.y, Math.min(layout.mainPane.height - 1, y)),
      hoveredIndex: rawIdx,
      hoveredPrice: candle.close,
      activePane: 'main',
    };
  }, [displayCandles, layout.mainPane, localCrosshair, stepSeconds, syncedTimestamp, viewport]);

  const hudData = useMemo(() => {
    if (displayCandles.length === 0) return null;
    const idx =
      effectiveCrosshair.hoveredIndex !== null &&
      effectiveCrosshair.hoveredIndex >= 0 &&
      effectiveCrosshair.hoveredIndex < displayCandles.length
        ? effectiveCrosshair.hoveredIndex
        : displayCandles.length - 1;
    const candle = displayCandles[idx];
    const prevClose = idx > 0 ? displayCandles[idx - 1].close : candle.open;
    const change = candle.close - prevClose;
    const changePct = prevClose > 0 ? (change / prevClose) * 100 : 0;
    return {
      candle,
      change,
      changePct,
      isUp: candle.close >= candle.open,
    };
  }, [displayCandles, effectiveCrosshair.hoveredIndex]);

  // Boyut izleyici
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // High-DPI Canvas çizim döngüsü
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const targetW = Math.floor(canvasSize.width * dpr);
    const targetH = Math.floor(canvasSize.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const frameId = window.requestAnimationFrame(() => {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderTradingChart({
        ctx,
        layout,
        candles: displayCandles,
        chartStyle: config.chartStyle,
        activeIndicators,
        indicatorSeries,
        viewport,
        timeframe: config.timeframe,
        drawings: projectedDrawings,
        draftDrawing: null,
        measureOverlay: null,
        selectedDrawingId: null,
        drawingsVisible,
        crosshair: effectiveCrosshair,
        magnetSnap: null,
        priceDecimals: stockMeta.decimals,
        currencySymbol: stockMeta.currencySymbol,
      });
      ctx.restore();
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [
    activeIndicators,
    canvasSize,
    config.chartStyle,
    config.timeframe,
    displayCandles,
    drawingsVisible,
    effectiveCrosshair,
    indicatorSeries,
    layout,
    projectedDrawings,
    stockMeta.currencySymbol,
    stockMeta.decimals,
    viewport,
  ]);

  // Fare tekerleği & macOS Trackpad yakınlaştırma / yatay kaydırma
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (displayCandles.length === 0) return;

      const modeMultiplier =
        e.deltaMode === 1
          ? CHART_LIMITS.WHEEL_LINE_PX
          : e.deltaMode === 2
            ? CHART_LIMITS.WHEEL_PAGE_PX
            : 1;
      const normX = e.deltaX * modeMultiplier;
      const normY = e.deltaY * modeMultiplier;

      if (!e.ctrlKey && Math.abs(normX) > Math.abs(normY) * 1.15 && Math.abs(normX) > 0.5) {
        setViewport((prev) => {
          const nextVp: ViewportState = {
            ...prev,
            rightOffset: clampRightOffset(
              prev.rightOffset + normX / prev.candleSpacing,
              displayCandles.length,
              layout.mainPane.width,
              prev.candleSpacing
            ),
          };
          publishRangeFromViewport(nextVp);
          return nextVp;
        });
        return;
      }

      if (Math.abs(normY) < 0.25) return;
      const clampedY = Math.max(
        -CHART_LIMITS.WHEEL_DELTA_CLAMP,
        Math.min(CHART_LIMITS.WHEEL_DELTA_CLAMP, normY)
      );
      const sensitivity = e.ctrlKey
        ? CHART_LIMITS.PINCH_ZOOM_SENSITIVITY
        : CHART_LIMITS.WHEEL_ZOOM_SENSITIVITY;
      const factor = Math.exp(-clampedY * sensitivity);

      const rect = canvas.getBoundingClientRect();
      const mouseX = Math.max(0, Math.min(layout.mainPane.width, e.clientX - rect.left));

      setViewport((prev) => {
        const anchorIndex = xToIndex(mouseX, displayCandles.length, prev, layout.mainPane.width);
        const nextSpacing = Math.max(
          CHART_LIMITS.MIN_CANDLE_SPACING,
          Math.min(CHART_LIMITS.MAX_CANDLE_SPACING, prev.candleSpacing * factor)
        );
        if (Math.abs(nextSpacing - prev.candleSpacing) < 1e-4) return prev;
        const lastIdx = Math.max(0, displayCandles.length - 1);
        const rawOffset = anchorIndex - lastIdx + (layout.mainPane.width - mouseX) / nextSpacing;
        const nextVp: ViewportState = {
          ...prev,
          candleSpacing: nextSpacing,
          rightOffset: clampRightOffset(
            rawOffset,
            displayCandles.length,
            layout.mainPane.width,
            nextSpacing
          ),
        };
        publishRangeFromViewport(nextVp);
        return nextVp;
      });
    };

    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [displayCandles.length, layout.mainPane.width, publishRangeFromViewport]);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 && e.button !== 1) return;
      setSymbolMenuOpen(false);
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect || displayCandles.length === 0) {
        onActivate(paneIndex);
        return;
      }
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const { minPrice, maxPrice } = computeVisiblePriceRange(
        displayCandles,
        viewport,
        layout.mainPane.width
      );

      // Sağ fiyat ekseni ölçeklendirme
      if (x >= layout.mainPane.width && y < layout.mainPane.height) {
        dragRef.current = {
          kind: 'scale_price',
          startY: y,
          initialMinPrice: minPrice,
          initialMaxPrice: maxPrice,
        };
        setCursorStyle('ns-resize');
        return;
      }

      // Alt zaman ekseni yatay ölçeklendirme
      if (y >= layout.height - layout.timeAxisHeight && x < layout.mainPane.width) {
        dragRef.current = {
          kind: 'scale_time',
          startX: x,
          initialSpacing: viewport.candleSpacing,
        };
        setCursorStyle('ew-resize');
        return;
      }

      // Sürükleyerek kaydır (Pan); sürükleme <4px kalırsa mouseUp'ta paneli aktifleştir
      dragRef.current = {
        kind: 'pan',
        startX: x,
        startY: y,
        initialRightOffset: viewport.rightOffset,
        initialMinPrice: minPrice,
        initialMaxPrice: maxPrice,
        hasDragged: false,
      };
      setCursorStyle('grabbing');
    },
    [displayCandles, layout, onActivate, paneIndex, viewport]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (displayCandles.length === 0) return;
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      const { minPrice, maxPrice } = computeVisiblePriceRange(
        displayCandles,
        viewport,
        layout.mainPane.width
      );

      const drag = dragRef.current;

      if (drag.kind === 'pan') {
        const dx = x - drag.startX;
        const dy = y - drag.startY;
        if (!drag.hasDragged && Math.hypot(dx, dy) > PAN_ACTIVATE_THRESHOLD_PX) {
          dragRef.current = { ...drag, hasDragged: true };
        }
        if (drag.hasDragged || Math.hypot(dx, dy) > PAN_ACTIVATE_THRESHOLD_PX) {
          const deltaBars = -dx / viewport.candleSpacing;
          const nextOffset = clampRightOffset(
            drag.initialRightOffset + deltaBars,
            displayCandles.length,
            layout.mainPane.width,
            viewport.candleSpacing
          );
          setViewport((prev) => {
            const nextVp: ViewportState = !prev.autoScale
              ? {
                  ...prev,
                  rightOffset: nextOffset,
                  manualMinPrice: Math.max(
                    0.01,
                    drag.initialMinPrice +
                      (dy * (drag.initialMaxPrice - drag.initialMinPrice)) /
                        Math.max(1, layout.mainPane.height)
                  ),
                  manualMaxPrice: Math.max(
                    0.05,
                    drag.initialMaxPrice +
                      (dy * (drag.initialMaxPrice - drag.initialMinPrice)) /
                        Math.max(1, layout.mainPane.height)
                  ),
                }
              : { ...prev, rightOffset: nextOffset };
            publishRangeFromViewport(nextVp);
            return nextVp;
          });
        }
        return;
      }

      if (drag.kind === 'scale_price') {
        const dy = y - drag.startY;
        const scaleFactor = Math.exp(dy * CHART_LIMITS.AXIS_DRAG_SENSITIVITY);
        const center = (drag.initialMinPrice + drag.initialMaxPrice) / 2;
        const halfSpan = ((drag.initialMaxPrice - drag.initialMinPrice) / 2) * scaleFactor;
        const clampedHalf = Math.max(center * 0.004, Math.min(center * 4, halfSpan));
        setViewport((prev) => ({
          ...prev,
          autoScale: false,
          manualMinPrice: Math.max(0.01, center - clampedHalf),
          manualMaxPrice: center + clampedHalf,
        }));
        return;
      }

      if (drag.kind === 'scale_time') {
        const dx = drag.startX - x;
        const factor = Math.exp(dx * CHART_LIMITS.AXIS_DRAG_SENSITIVITY);
        const nextSpacing = Math.max(
          CHART_LIMITS.MIN_CANDLE_SPACING,
          Math.min(CHART_LIMITS.MAX_CANDLE_SPACING, drag.initialSpacing * factor)
        );
        setViewport((prev) => {
          const nextVp = { ...prev, candleSpacing: nextSpacing };
          publishRangeFromViewport(nextVp);
          return nextVp;
        });
        return;
      }

      const inMain = x >= 0 && x <= layout.mainPane.width && y >= 0 && y <= layout.mainPane.height;
      const hoveredIdx = Math.round(
        xToIndex(x, displayCandles.length, viewport, layout.mainPane.width)
      );
      const clampedIdx =
        hoveredIdx >= 0 && hoveredIdx < displayCandles.length ? hoveredIdx : null;

      setLocalCrosshair({
        visible: x < layout.mainPane.width && y < layout.height - layout.timeAxisHeight,
        x,
        y,
        hoveredIndex: clampedIdx,
        hoveredPrice: inMain
          ? yToPrice(y, minPrice, maxPrice, layout.mainPane, viewport.logScale)
          : null,
        activePane: inMain ? 'main' : null,
      });

      if (x >= layout.mainPane.width && y < layout.mainPane.height) {
        setCursorStyle('ns-resize');
      } else if (y >= layout.height - layout.timeAxisHeight && x < layout.mainPane.width) {
        setCursorStyle('ew-resize');
      } else {
        setCursorStyle('crosshair');
      }

      onHoverTimestamp(clampedIdx !== null ? displayCandles[clampedIdx].time : null);
    },
    [displayCandles, layout, onHoverTimestamp, publishRangeFromViewport, viewport]
  );

  const handleMouseUp = useCallback(() => {
    const drag = dragRef.current;
    dragRef.current = { kind: 'idle' };
    setCursorStyle('crosshair');
    if (drag.kind === 'pan' && !drag.hasDragged) {
      onActivate(paneIndex);
    }
  }, [onActivate, paneIndex]);

  const handleMouseLeave = useCallback(() => {
    dragRef.current = { kind: 'idle' };
    setCursorStyle('crosshair');
    setLocalCrosshair(EMPTY_CROSSHAIR);
    onHoverTimestamp(null);
  }, [onHoverTimestamp]);

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      if (e.clientX - rect.left >= layout.mainPane.width) {
        setViewport((prev) => ({ ...prev, autoScale: true }));
      }
    },
    [layout.mainPane.width]
  );

  const handleSelectInlineStock = useCallback(
    (rawTicker: string) => {
      const clean = sanitizeBistSymbol(rawTicker);
      onChangeSymbol(paneIndex, clean);
      setSymbolQuery('');
      setSymbolMenuOpen(false);
    },
    [onChangeSymbol, paneIndex]
  );

  return (
    <section
      ref={containerRef}
      aria-label={`Panel ${paneIndex + 1}: ${config.symbol} ${TIMEFRAME_SPECS[config.timeframe].label}`}
      className="relative w-full h-full min-w-0 min-h-0 bg-[#131722] overflow-hidden group"
    >
      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        onDoubleClick={handleDoubleClick}
        className="block w-full h-full"
        style={{ cursor: cursorStyle }}
      />

      {/* SOL ÜST KOMPAKT BAŞLIK: PANEL NO · SEMBOL SEÇİCİ · PERİYOT · OHLC */}
      <div className="absolute top-1.5 left-2 right-44 pointer-events-none select-none flex flex-wrap items-center gap-x-1.5 gap-y-1 z-20 text-[11px]">
        {/* Panel Numarası (Tıkla → Aktif Düzenleme Paneli Yap) */}
        <button
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => onActivate(paneIndex)}
          title={`Panel ${paneIndex + 1} · Aktif düzenleme paneli yap (Alt+${paneIndex + 1})`}
          className="pointer-events-auto w-5 h-5 rounded-sm bg-[#1e222d]/90 hover:bg-[#2962ff] border border-[#2a2e39] hover:border-[#2962ff] font-mono text-[10px] font-semibold text-[#787b86] hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          {paneIndex + 1}
        </button>

        {/* Panel İçi Doğrudan Sembol Değiştirici */}
        <div
          ref={symbolMenuRef}
          onMouseDown={(e) => e.stopPropagation()}
          className="relative pointer-events-auto"
        >
          <button
            type="button"
            onClick={() => setSymbolMenuOpen((prev) => !prev)}
            title="Bu panelin sembolünü değiştir"
            className="flex items-center gap-1.5 h-5 px-1.5 rounded-sm bg-[#1e222d]/90 hover:bg-[#2a2e39] border border-[#2a2e39] text-[#f0f3fa] font-semibold transition-colors cursor-pointer"
          >
            <SymbolLogo symbol={stockMeta.symbol} meta={stockMeta} size="xs" ringColor="#1e222d" />
            <span>{stockMeta.symbol}</span>
            <span className="text-[9px] font-mono text-[#787b86] hidden sm:inline">
              {stockMeta.exchange}
            </span>
            <ChevronDown className="w-2.5 h-2.5 text-[#787b86]" />
          </button>

          {symbolMenuOpen && (
            <div className="absolute left-0 top-6 w-72 bg-[#1e222d] border border-[#2a2e39] rounded-md shadow-2xl overflow-hidden z-40">
              <div className="p-1.5 border-b border-[#2a2e39] flex items-center gap-1.5 bg-[#131722]">
                <Search className="w-3 h-3 text-[#787b86] shrink-0" />
                <input
                  ref={symbolInputRef}
                  type="text"
                  value={symbolQuery}
                  onChange={(e) => setSymbolQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const first = filteredStocks[0]?.symbol ?? symbolQuery;
                      if (first.trim().length >= 2) handleSelectInlineStock(first);
                    }
                  }}
                  placeholder="Ara: BTC, ALTIN, EURUSD, THYAO, AAPL..."
                  className="w-full bg-transparent text-[11px] text-[#f0f3fa] placeholder-[#787b86] outline-none"
                />
              </div>
              <div className="flex items-center gap-0.5 px-1.5 py-1 border-b border-[#2a2e39] bg-[#181c27] overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setMarketTab('ALL')}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap cursor-pointer ${
                    marketTab === 'ALL'
                      ? 'bg-[#2962ff] text-white'
                      : 'text-[#787b86] hover:text-[#f0f3fa] hover:bg-[#2a2e39]'
                  }`}
                >
                  Tümü
                </button>
                {MARKET_CLASS_ORDER.map((mKey) => {
                  const mMeta = MARKET_CLASS_META[mKey];
                  const active = marketTab === mKey;
                  return (
                    <button
                      key={mKey}
                      type="button"
                      onClick={() => setMarketTab(mKey)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#2962ff] text-white'
                          : 'text-[#787b86] hover:text-[#f0f3fa] hover:bg-[#2a2e39]'
                      }`}
                    >
                      {mMeta.label}
                    </button>
                  );
                })}
              </div>
              <div className="max-h-56 overflow-y-auto py-1">
                {filteredStocks.map((st) => {
                  const mMeta = MARKET_CLASS_META[st.market];
                  return (
                    <button
                      key={st.symbol}
                      type="button"
                      onClick={() => handleSelectInlineStock(st.symbol)}
                      className={`w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left text-[11px] transition-colors cursor-pointer ${
                        st.symbol === config.symbol
                          ? 'bg-[#2962ff]/20 text-[#60a5fa]'
                          : 'text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <SymbolLogo symbol={st.symbol} meta={st} size="sm" ringColor="#1e222d" />
                        <span className="font-mono font-semibold shrink-0">{st.symbol}</span>
                        <span className="text-[10px] text-[#787b86] truncate">{st.name}</span>
                      </div>
                      <span
                        className={`px-1 py-0.2 rounded border text-[9px] font-mono shrink-0 ${mMeta.badgeClass}`}
                      >
                        {st.exchange}
                      </span>
                    </button>
                  );
                })}
                {symbolQuery.trim().length >= 2 &&
                  !filteredStocks.some(
                    (s) => s.symbol === sanitizeBistSymbol(symbolQuery)
                  ) && (
                    <button
                      type="button"
                      onClick={() => handleSelectInlineStock(symbolQuery)}
                      className="w-full px-2.5 py-1.5 text-left text-[11px] text-[#60a5fa] hover:bg-[#2a2e39] cursor-pointer"
                    >
                      + “{sanitizeBistSymbol(symbolQuery)}” yükle
                    </button>
                  )}
              </div>
            </div>
          )}
        </div>

        {/* Hızlı Zaman Dilimi Seçici */}
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="pointer-events-auto flex items-center gap-0.5 bg-[#1e222d]/85 rounded-sm px-0.5 py-0.5 border border-[#2a2e39]/80"
        >
          {TIMEFRAME_ORDER.map((tf) => {
            const active = tf === config.timeframe;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => onChangeTimeframe(paneIndex, tf)}
                className={`px-1 py-0.5 rounded-sm font-mono text-[10px] leading-none transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2962ff]/25 text-[#60a5fa] font-semibold'
                    : 'text-[#787b86] hover:text-[#f0f3fa] hover:bg-[#2a2e39]'
                }`}
              >
                {TIMEFRAME_SPECS[tf].label}
              </button>
            );
          })}
        </div>

        {/* Canlı OHLCV Özeti */}
        {hudData && (
          <div className="flex items-center gap-1.5 font-mono tabular-nums text-[11px]">
            <span className="hidden xl:inline text-[#787b86]">
              A{' '}
              <span className={hudData.isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
                {formatAssetPrice(hudData.candle.open, stockMeta.decimals)}
              </span>
            </span>
            <span className="hidden xl:inline text-[#787b86]">
              Y{' '}
              <span className={hudData.isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
                {formatAssetPrice(hudData.candle.high, stockMeta.decimals)}
              </span>
            </span>
            <span className="hidden xl:inline text-[#787b86]">
              D{' '}
              <span className={hudData.isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
                {formatAssetPrice(hudData.candle.low, stockMeta.decimals)}
              </span>
            </span>
            <span className={hudData.isUp ? 'text-[#26a69a] font-medium' : 'text-[#ef5350] font-medium'}>
              {formatAssetPrice(hudData.candle.close, stockMeta.decimals)}
            </span>
            <span className={hudData.change >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
              {hudData.change >= 0 ? '+' : ''}
              {hudData.changePct.toFixed(2)}%
            </span>
          </div>
        )}
      </div>

      {/* SAĞ ÜST MİKRO ARAÇ ÇUBUĞU: ÖLÇEK (% / log / oto) · SIFIRLA · YER DEĞİŞTİR · BÜYÜT */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute top-1.5 right-20 flex items-center gap-0.5 bg-[#1e222d]/90 border border-[#2a2e39] rounded-sm p-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity z-20"
      >
        <button
          type="button"
          onClick={() => setViewport((prev) => ({ ...prev, percentScale: !prev.percentScale }))}
          title="Yüzde Ölçeği (%)"
          className={`px-1 h-5 rounded-sm font-mono text-[10px] transition-colors cursor-pointer ${
            viewport.percentScale
              ? 'bg-[#2962ff]/25 text-[#60a5fa] font-semibold'
              : 'text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
          }`}
        >
          %
        </button>
        <button
          type="button"
          onClick={() => setViewport((prev) => ({ ...prev, logScale: !prev.logScale }))}
          title="Logaritmik Ölçek"
          className={`px-1 h-5 rounded-sm font-mono text-[10px] transition-colors cursor-pointer ${
            viewport.logScale
              ? 'bg-[#2962ff]/25 text-[#60a5fa] font-semibold'
              : 'text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
          }`}
        >
          log
        </button>
        <button
          type="button"
          onClick={() => setViewport((prev) => ({ ...prev, autoScale: !prev.autoScale }))}
          title="Otomatik Ölçek"
          className={`px-1 h-5 rounded-sm font-mono text-[10px] transition-colors cursor-pointer ${
            viewport.autoScale
              ? 'bg-[#2962ff]/25 text-[#60a5fa] font-semibold'
              : 'text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
          }`}
        >
          oto
        </button>

        <div className="w-px h-3.5 bg-[#2a2e39] mx-0.5" />

        <button
          type="button"
          onClick={() =>
            setViewport((prev) => ({
              ...INITIAL_PANE_VIEWPORT,
              logScale: prev.logScale,
              percentScale: prev.percentScale,
            }))
          }
          title="Bu panelin görünümünü sıfırla"
          aria-label="Görünümü sıfırla"
          className="w-5 h-5 rounded-sm text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa] flex items-center justify-center transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
        </button>

        <button
          type="button"
          onClick={() => onSwapWithActive(paneIndex)}
          title="Aktif panel ile yer değiştir"
          aria-label="Aktif panel ile yer değiştir"
          className="w-5 h-5 rounded-sm text-[#787b86] hover:bg-[#2a2e39] hover:text-[#60a5fa] flex items-center justify-center transition-colors cursor-pointer"
        >
          <ArrowLeftRight className="w-3 h-3" />
        </button>

        <button
          type="button"
          onClick={() => onMaximizePane(paneIndex)}
          title="Bu grafiği tam ekran büyüt (Alt+Enter)"
          aria-label="Paneli büyüt"
          className="w-5 h-5 rounded-sm text-[#787b86] hover:bg-[#2962ff] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <Maximize2 className="w-3 h-3" />
        </button>
      </div>

      {/* YARDIMCI PANEL İÇİ SÜRÜKLENEBİLİR ALT PANEL AYIRICILARI (RSI / MACD / HACİM) */}
      {onChangeSubPaneRatios &&
        layout.subPanes.map((pane, idx) =>
          pane.rect.height > 4 && pane.rect.y > 0 ? (
            <div
              key={`sec_split_${pane.id}`}
              role="separator"
              aria-orientation="horizontal"
              aria-label="Alt gösterge yüksekliğini ayarla"
              onMouseDown={(e) => handleStartSecondarySubResize(idx, e)}
              onDoubleClick={() => onChangeSubPaneRatios(() => ({}))}
              title="Gösterge yüksekliğini sürükleyerek ayarla (Çift tık: sıfırla)"
              style={{ top: `${pane.rect.y}px` }}
              className="group/split absolute left-0 right-0 -translate-y-1/2 h-2.5 cursor-row-resize z-20 flex items-center"
            >
              <div
                className={`w-full h-[2px] transition-colors ${
                  draggingSubIdx === idx
                    ? 'bg-[#2962ff]'
                    : 'bg-transparent group-hover/split:bg-[#2962ff]/85'
                }`}
              />
            </div>
          ) : null
        )}

      {/* İNCE YÜKLEME GÖSTERGESİ */}
      {isLoading && (
        <div className="absolute inset-0 bg-[#131722]/55 flex items-center justify-center pointer-events-none z-20">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded bg-[#1e222d] border border-[#2a2e39] text-[11px] text-[#d1d4dc]">
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#2962ff]" />
            <span className="font-mono font-semibold text-[#f0f3fa]">{config.symbol}</span>
            <span className="text-[#787b86]">·</span>
            <span className="font-mono text-[#2962ff]">
              {TIMEFRAME_SPECS[config.timeframe].label}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
