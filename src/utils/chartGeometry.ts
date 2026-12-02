/**
 * [MODÜL: GRAFİK GEOMETRİSİ VE ETKİLEŞİM MOTORU]
 * Amaç: Ekran pikselleri ile mantıksal mum/fiyat koordinatları arasındaki
 * lineer ve logaritmik dönüşümleri, mıknatıs (OHLC snap) hesaplamasını, açı
 * kilitlemesini ve tüm çizim nesnelerinin çarpışma testlerini yönetir.
 * Mimar Notu: Saf matematiksel fonksiyonlardan oluşur; React state'ine veya
 * DOM'a bağımlılığı olmadığı için deterministik ve kolayca test edilebilir.
 */

import {
  CHART_LIMITS,
  DEFAULT_FIBONACCI_ENABLED_LEVELS,
  FIBONACCI_LEVELS,
  FibLevelSpec,
  INDICATOR_MAP,
  WORKSPACE_RESIZE_LIMITS,
} from '../constants/market';
import {
  ActiveIndicator,
  Candle,
  ChartLayout,
  ChartPoint,
  DrawingObject,
  DrawingToolType,
  FibonacciDrawing,
  HitTestResult,
  IndicatorId,
  MagnetSnapResult,
  PanelRect,
  PineSubPaneLayout,
  SubPaneLayout,
  SubPaneLayoutOptions,
  TimeframeKey,
  ViewportState,
} from '../types/chart';
import { PineCompiledScript } from '../types/pine';

export interface ComputedFibonacciLevel extends FibLevelSpec {
  readonly price: number;
}

/**
 * Fibonacci çiziminin aktif oranlarını ve ters çevirme (reverse) seçeneğine göre
 * seviye fiyatlarını tek bir merkezden hesaplar (Canvas çizimi ve hit-test uyumu için).
 */
export function computeFibonacciLevelPrices(
  drawing: FibonacciDrawing
): ReadonlyArray<ComputedFibonacciLevel> {
  const activeRatioSet =
    Array.isArray(drawing.enabledLevels) && drawing.enabledLevels.length > 0
      ? new Set(drawing.enabledLevels)
      : new Set(DEFAULT_FIBONACCI_ENABLED_LEVELS);

  const selectedSpecs = FIBONACCI_LEVELS.filter((lvl) => activeRatioSet.has(lvl.ratio));
  const effectiveSpecs =
    selectedSpecs.length > 0
      ? selectedSpecs
      : FIBONACCI_LEVELS.filter((lvl) => lvl.defaultEnabled);

  const startPrice = drawing.reverse ? drawing.p1.price : drawing.p2.price;
  const endPrice = drawing.reverse ? drawing.p2.price : drawing.p1.price;
  const priceDiff = endPrice - startPrice;

  return effectiveSpecs.map((lvl) => ({
    ...lvl,
    price: startPrice + priceDiff * lvl.ratio,
  }));
}

/**
 * Fibonacci yatay çizgileri ve arka plan bantları için opsiyonel sola/sağa uzatma
 * sınırlarını (piksel cinsinden) hesaplar.
 */
export function computeFibonacciHorizontalBounds(
  x1: number,
  x2: number,
  pane: PanelRect,
  drawing: FibonacciDrawing
): {
  readonly rawLeftX: number;
  readonly rawRightX: number;
  readonly drawLeftX: number;
  readonly drawRightX: number;
} {
  const rawLeftX = Math.min(x1, x2);
  const rawRightX = Math.max(Math.max(x1, x2), rawLeftX + 40);
  const paneLeft = pane.x;
  const paneRight = pane.x + pane.width;

  const drawLeftX = drawing.extendLeft ? Math.min(paneLeft, rawLeftX) : rawLeftX;
  const drawRightX = drawing.extendRight ? Math.max(paneRight, rawRightX) : rawRightX;

  return { rawLeftX, rawRightX, drawLeftX, drawRightX };
}

/**
 * Kanvas genişliğine göre sağ fiyat ekseni genişliğini döndürür.
 * Mimar Notu: Mobil ve dar çoklu grafik panellerinde fiyat ölçeğinin grafik
 * alanını gereksiz daraltmaması için kompakt (50px) genişliğe geçilir.
 */
export function getResponsivePriceAxisWidth(canvasWidth: number): number {
  return canvasWidth < CHART_LIMITS.COMPACT_AXIS_BREAKPOINT_PX
    ? CHART_LIMITS.PRICE_AXIS_WIDTH_COMPACT
    : CHART_LIMITS.PRICE_AXIS_WIDTH;
}

/**
 * Kanvas genişliğine göre alt zaman ekseni yüksekliğini döndürür.
 */
export function getResponsiveTimeAxisHeight(canvasWidth: number): number {
  return canvasWidth < CHART_LIMITS.COMPACT_AXIS_BREAKPOINT_PX
    ? CHART_LIMITS.TIME_AXIS_HEIGHT_COMPACT
    : CHART_LIMITS.TIME_AXIS_HEIGHT;
}

/**
 * Ana grafik, yerleşik alt paneller (Hacim, RSI, MACD, vb.) ve overlay=false olan
 * Pine Script alt panellerinin piksel sınırlarını dinamik olarak hesaplar.
 * Mimar Notu: TradingView standardında kullanıcı tanımlı alt panel oranlarını,
 * daraltılmış (26px) şeritleri ve tam ekran büyütülmüş (maximized) panelleri destekler.
 */
export function computeChartLayout(
  width: number,
  height: number,
  activeIndicators: ReadonlyArray<ActiveIndicator>,
  pineSubPaneScripts: ReadonlyArray<PineCompiledScript> = [],
  options?: SubPaneLayoutOptions
): ChartLayout {
  const safeW = Math.max(width, 200);
  const safeH = Math.max(height, 180);
  const priceAxisWidth = getResponsivePriceAxisWidth(safeW);
  const timeAxisHeight = getResponsiveTimeAxisHeight(safeW);

  const plotWidth = Math.max(80, safeW - priceAxisWidth);
  const totalPlotHeight = Math.max(90, safeH - timeAxisHeight);

  const subIndicators = activeIndicators.filter(
    (ind) => INDICATOR_MAP[ind.id]?.placement === 'subpane'
  );
  const activePineSubs = pineSubPaneScripts.filter(
    (script) => !script.overlay && script.diagnostics.every((d) => d.severity !== 'error')
  );

  const totalSubCount = subIndicators.length + activePineSubs.length;
  if (totalSubCount === 0) {
    return {
      width: safeW,
      height: safeH,
      priceAxisWidth,
      timeAxisHeight,
      mainPane: { x: 0, y: 0, width: plotWidth, height: totalPlotHeight },
      subPanes: [],
      pineSubPanes: [],
    };
  }

  interface SubEntry {
    readonly key: string;
    readonly defaultRatio: number;
    readonly isCollapsed: boolean;
  }

  const entries: SubEntry[] = [
    ...subIndicators.map((ind) => ({
      key: ind.id as string,
      defaultRatio:
        ind.id === IndicatorId.VOLUME || ind.id === IndicatorId.RVOL
          ? CHART_LIMITS.VOLUME_PANE_RATIO
          : CHART_LIMITS.RSI_PANE_RATIO,
      isCollapsed: Boolean(options?.collapsedPanes?.has(ind.id)),
    })),
    ...activePineSubs.map((script) => {
      const key = `pine:${script.scriptId}`;
      return {
        key,
        defaultRatio: CHART_LIMITS.RSI_PANE_RATIO,
        isCollapsed: Boolean(options?.collapsedPanes?.has(key)),
      };
    }),
  ];

  // 1) Tek bir alt panel tam ekran büyütüldüyse (TradingView Maximize Pane)
  const maxKey = options?.maximizedPaneKey ?? null;
  if (maxKey && entries.some((e) => e.key === maxKey)) {
    const subPanes: SubPaneLayout[] = subIndicators.map((ind) => {
      const isMax = ind.id === maxKey;
      return {
        id: ind.id,
        visible: ind.visible,
        collapsed: false,
        rect: isMax
          ? { x: 0, y: 0, width: plotWidth, height: totalPlotHeight }
          : { x: 0, y: totalPlotHeight, width: plotWidth, height: 0 },
      };
    });
    const pineSubPanes: PineSubPaneLayout[] = activePineSubs.map((script) => {
      const isMax = `pine:${script.scriptId}` === maxKey;
      return {
        scriptId: script.scriptId,
        visible: script.visible,
        collapsed: false,
        rect: isMax
          ? { x: 0, y: 0, width: plotWidth, height: totalPlotHeight }
          : { x: 0, y: totalPlotHeight, width: plotWidth, height: 0 },
      };
    });

    return {
      width: safeW,
      height: safeH,
      priceAxisWidth,
      timeAxisHeight,
      mainPane: { x: 0, y: 0, width: plotWidth, height: 0 },
      subPanes,
      pineSubPanes,
    };
  }

  // 2) Ana fiyat grafiği tam ekran büyütüldüyse tüm alt panelleri geçici gizle
  if (options?.mainPaneMaximized) {
    return {
      width: safeW,
      height: safeH,
      priceAxisWidth,
      timeAxisHeight,
      mainPane: { x: 0, y: 0, width: plotWidth, height: totalPlotHeight },
      subPanes: subIndicators.map((ind) => ({
        id: ind.id,
        visible: ind.visible,
        collapsed: true,
        rect: { x: 0, y: totalPlotHeight, width: plotWidth, height: 0 },
      })),
      pineSubPanes: activePineSubs.map((script) => ({
        scriptId: script.scriptId,
        visible: script.visible,
        collapsed: true,
        rect: { x: 0, y: totalPlotHeight, width: plotWidth, height: 0 },
      })),
    };
  }

  // 3) Normal bölünmüş düzen: kullanıcı oranları + daraltılmış şeritler + minimum ana grafik koruması
  const customRatios = options?.customRatios;
  const collapsedH = WORKSPACE_RESIZE_LIMITS.SUBPANE_COLLAPSED_HEIGHT;
  const minExpandedH = WORKSPACE_RESIZE_LIMITS.SUBPANE_MIN_HEIGHT;
  const minMainH = Math.min(
    Math.floor(totalPlotHeight * 0.42),
    Math.max(WORKSPACE_RESIZE_LIMITS.MAIN_PANE_MIN_HEIGHT, Math.floor(totalPlotHeight * 0.14))
  );

  const hasCustomRatio = entries.some(
    (e) => !e.isCollapsed && typeof customRatios?.[e.key] === 'number'
  );

  let rawExpandedRatioSum = 0;
  const desiredHeights = entries.map((e) => {
    if (e.isCollapsed) return collapsedH;
    const custom = customRatios?.[e.key];
    const ratio =
      typeof custom === 'number' && Number.isFinite(custom)
        ? Math.max(
            WORKSPACE_RESIZE_LIMITS.SUBPANE_MIN_RATIO,
            Math.min(WORKSPACE_RESIZE_LIMITS.SUBPANE_MAX_RATIO, custom)
          )
        : e.defaultRatio;
    rawExpandedRatioSum += ratio;
    return ratio;
  });

  // Kullanıcı elle boyutlandırmadıysa varsayılan çoklu indikatör toplamını %56'da dengeli tut
  const defaultAutoScale =
    !hasCustomRatio && rawExpandedRatioSum > 0.56 ? 0.56 / rawExpandedRatioSum : 1;

  const paneHeights = entries.map((e, idx) => {
    if (e.isCollapsed) return collapsedH;
    return Math.max(minExpandedH, Math.round(totalPlotHeight * desiredHeights[idx] * defaultAutoScale));
  });

  // Toplam alt panel yüksekliği ana grafiği ezmesin
  const maxAllowedSubTotal = Math.max(0, totalPlotHeight - minMainH);
  const currentTotalSub = paneHeights.reduce((sum, h) => sum + h, 0);
  if (currentTotalSub > maxAllowedSubTotal) {
    const collapsedTotal = entries.reduce(
      (sum, e, idx) => sum + (e.isCollapsed ? paneHeights[idx] : 0),
      0
    );
    const expandedTotal = currentTotalSub - collapsedTotal;
    const availableForExpanded = Math.max(0, maxAllowedSubTotal - collapsedTotal);

    if (expandedTotal > 0) {
      const shrinkFactor = availableForExpanded / expandedTotal;
      for (let i = 0; i < paneHeights.length; i++) {
        if (!entries[i].isCollapsed) {
          paneHeights[i] = Math.max(
            Math.min(minExpandedH, Math.floor(availableForExpanded / Math.max(1, totalSubCount))),
            Math.floor(paneHeights[i] * shrinkFactor)
          );
        }
      }
    }
  }

  const finalSubTotal = paneHeights.reduce((sum, h) => sum + h, 0);
  const mainHeight = Math.max(0, totalPlotHeight - finalSubTotal);

  const mainPane: PanelRect = {
    x: 0,
    y: 0,
    width: plotWidth,
    height: mainHeight,
  };

  let cursorY = mainHeight;
  const subPanes: SubPaneLayout[] = [];
  const pineSubPanes: PineSubPaneLayout[] = [];

  for (let i = 0; i < subIndicators.length; i++) {
    const isVeryLast = i === totalSubCount - 1;
    const h = isVeryLast
      ? Math.max(entries[i].isCollapsed ? collapsedH : 32, totalPlotHeight - cursorY)
      : paneHeights[i];
    subPanes.push({
      id: subIndicators[i].id,
      visible: subIndicators[i].visible,
      collapsed: entries[i].isCollapsed,
      rect: {
        x: 0,
        y: cursorY,
        width: plotWidth,
        height: h,
      },
    });
    cursorY += h;
  }

  for (let j = 0; j < activePineSubs.length; j++) {
    const globalIdx = subIndicators.length + j;
    const isVeryLast = globalIdx === totalSubCount - 1;
    const h = isVeryLast
      ? Math.max(entries[globalIdx].isCollapsed ? collapsedH : 32, totalPlotHeight - cursorY)
      : paneHeights[globalIdx];
    pineSubPanes.push({
      scriptId: activePineSubs[j].scriptId,
      visible: activePineSubs[j].visible,
      collapsed: entries[globalIdx].isCollapsed,
      rect: {
        x: 0,
        y: cursorY,
        width: plotWidth,
        height: h,
      },
    });
    cursorY += h;
  }

  return {
    width: safeW,
    height: safeH,
    priceAxisWidth,
    timeAxisHeight,
    mainPane,
    subPanes,
    pineSubPanes,
  };
}

export function indexToX(
  index: number,
  candleCount: number,
  viewport: ViewportState,
  plotWidth: number
): number {
  const lastIndex = Math.max(0, candleCount - 1);
  const distanceFromRight = lastIndex - index + viewport.rightOffset;
  return plotWidth - distanceFromRight * viewport.candleSpacing;
}

export function xToIndex(
  x: number,
  candleCount: number,
  viewport: ViewportState,
  plotWidth: number
): number {
  const lastIndex = Math.max(0, candleCount - 1);
  const distanceFromRight = (plotWidth - x) / viewport.candleSpacing;
  return lastIndex + viewport.rightOffset - distanceFromRight;
}

/**
 * Sağ kenar ofsetini aktif mum dizisinin tüm geçmişini gezebilecek şekilde dinamik sınırlar.
 * Mimar Notu: Sabit -15 sınırı yerine dinamik alt sınır kullanılarak kullanıcıların 15D/1S/1G
 * grafiklerde yüzlerce-binlerce mum geriye sorunsuz kaydırabilmesi sağlanır.
 */
export function clampRightOffset(
  offset: number,
  candleCount: number,
  plotWidth: number,
  candleSpacing: number
): number {
  const safeSpacing = Math.max(1, candleSpacing);
  const minOffset = Math.min(CHART_LIMITS.MIN_RIGHT_OFFSET, -(Math.max(0, candleCount - 6)));
  const maxOffset = Math.max(
    CHART_LIMITS.MAX_RIGHT_OFFSET,
    Math.floor((plotWidth * 0.78) / safeSpacing)
  );
  return Math.max(minOffset, Math.min(maxOffset, offset));
}

/**
 * Kesirli mum indeksini mevcut mum serisine göre Unix saniye zaman damgasına dönüştürür.
 * Mimar Notu: Çizimlerin sağdaki gelecek boşluğuna veya sola taşması durumunda stepSeconds
 * ile doğrusal ekstrapolasyon yaparak zaman tutarlılığını korur.
 */
export function indexToTimestamp(
  index: number,
  candles: ReadonlyArray<Candle>,
  stepSeconds: number
): number {
  if (candles.length === 0) return Math.floor(Date.now() / 1000);
  const safeStep = Math.max(60, stepSeconds);
  const lastIdx = candles.length - 1;

  if (index <= 0) {
    return candles[0].time + index * safeStep;
  }
  if (index >= lastIdx) {
    return candles[lastIdx].time + (index - lastIdx) * safeStep;
  }

  const lo = Math.floor(index);
  const hi = Math.min(lastIdx, lo + 1);
  const frac = index - lo;
  return candles[lo].time + frac * (candles[hi].time - candles[lo].time);
}

/**
 * Unix zaman damgasını ikili arama (O(log N)) ile aktif zaman diliminin kesirli mum indeksine eşler.
 * Mimar Notu: 1G grafikte çizilen bir trendin 15D/1S/4S/1H zaman dilimlerinde birebir aynı
 * tarih ve saat noktasına oturmasını sağlar (TradingView zaman ekseni standardı).
 */
export function timestampToIndex(
  time: number,
  candles: ReadonlyArray<Candle>,
  stepSeconds: number
): number {
  if (candles.length === 0) return 0;
  const safeStep = Math.max(60, stepSeconds);
  const lastIdx = candles.length - 1;

  if (time <= candles[0].time) {
    return -(candles[0].time - time) / safeStep;
  }
  if (time >= candles[lastIdx].time) {
    return lastIdx + (time - candles[lastIdx].time) / safeStep;
  }

  let lo = 0;
  let hi = lastIdx;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (candles[mid].time <= time) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const tLo = candles[lo].time;
  const tHi = candles[hi].time;
  const span = Math.max(1, tHi - tLo);
  return lo + (time - tLo) / span;
}

function stampPointTime(
  point: ChartPoint,
  candles: ReadonlyArray<Candle>,
  stepSeconds: number
): ChartPoint {
  if (candles.length === 0) return point;
  return {
    ...point,
    time: indexToTimestamp(point.index, candles, stepSeconds),
  };
}

function projectPointToCandles(
  point: ChartPoint,
  candles: ReadonlyArray<Candle>,
  stepSeconds: number
): ChartPoint {
  if (candles.length === 0 || typeof point.time !== 'number' || !Number.isFinite(point.time)) {
    return point;
  }
  return {
    ...point,
    index: timestampToIndex(point.time, candles, stepSeconds),
  };
}

/**
 * Yeni oluşturulan veya taşınan bir çizim nesnesine güncel mum serisinin zaman damgalarını mühürler.
 */
export function stampDrawingTimestamps(
  drawing: DrawingObject,
  candles: ReadonlyArray<Candle>,
  stepSeconds: number
): DrawingObject {
  if (candles.length === 0) return drawing;

  switch (drawing.type) {
    case DrawingToolType.TRENDLINE:
    case DrawingToolType.RAY:
    case DrawingToolType.FIBONACCI:
    case DrawingToolType.RECTANGLE:
    case DrawingToolType.CHANNEL:
      return {
        ...drawing,
        p1: stampPointTime(drawing.p1, candles, stepSeconds),
        p2: stampPointTime(drawing.p2, candles, stepSeconds),
      };

    case DrawingToolType.HORIZONTAL:
      return drawing;

    case DrawingToolType.VERTICAL:
      return {
        ...drawing,
        time: indexToTimestamp(drawing.index, candles, stepSeconds),
      };

    case DrawingToolType.BRUSH:
      return {
        ...drawing,
        points: drawing.points.map((pt) => stampPointTime(pt, candles, stepSeconds)),
      };

    case DrawingToolType.LONG_POSITION:
    case DrawingToolType.SHORT_POSITION:
      return {
        ...drawing,
        startTime: indexToTimestamp(drawing.startIndex, candles, stepSeconds),
        endTime: indexToTimestamp(drawing.endIndex, candles, stepSeconds),
      };

    case DrawingToolType.TEXT:
      return {
        ...drawing,
        point: stampPointTime(drawing.point, candles, stepSeconds),
      };
  }
}

/**
 * Çizim nesnesinin kayıtlı zaman damgalarını aktif zaman diliminin mum indekslerine yansıtır.
 * Mimar Notu: Zaman damgası olmayan eski kayıtlar geriye dönük uyumlulukla index üzerinden korunur.
 */
export function projectDrawingToCandles(
  drawing: DrawingObject,
  candles: ReadonlyArray<Candle>,
  stepSeconds: number
): DrawingObject {
  if (candles.length === 0) return drawing;

  switch (drawing.type) {
    case DrawingToolType.TRENDLINE:
    case DrawingToolType.RAY:
    case DrawingToolType.FIBONACCI:
    case DrawingToolType.RECTANGLE:
    case DrawingToolType.CHANNEL:
      return {
        ...drawing,
        p1: projectPointToCandles(drawing.p1, candles, stepSeconds),
        p2: projectPointToCandles(drawing.p2, candles, stepSeconds),
      };

    case DrawingToolType.HORIZONTAL:
      return drawing;

    case DrawingToolType.VERTICAL:
      if (typeof drawing.time !== 'number' || !Number.isFinite(drawing.time)) return drawing;
      return {
        ...drawing,
        index: timestampToIndex(drawing.time, candles, stepSeconds),
      };

    case DrawingToolType.BRUSH:
      return {
        ...drawing,
        points: drawing.points.map((pt) => projectPointToCandles(pt, candles, stepSeconds)),
      };

    case DrawingToolType.LONG_POSITION:
    case DrawingToolType.SHORT_POSITION: {
      const startIndex =
        typeof drawing.startTime === 'number' && Number.isFinite(drawing.startTime)
          ? timestampToIndex(drawing.startTime, candles, stepSeconds)
          : drawing.startIndex;
      const endIndex =
        typeof drawing.endTime === 'number' && Number.isFinite(drawing.endTime)
          ? timestampToIndex(drawing.endTime, candles, stepSeconds)
          : drawing.endIndex;
      return {
        ...drawing,
        startIndex,
        endIndex,
      };
    }

    case DrawingToolType.TEXT:
      return {
        ...drawing,
        point: projectPointToCandles(drawing.point, candles, stepSeconds),
      };
  }
}

/** Eski zaman damgasız çizim kaydının tek seferlik otomatik taşınmaya ihtiyacı olup olmadığını döner */
export function drawingNeedsTimestampMigration(drawing: DrawingObject): boolean {
  switch (drawing.type) {
    case DrawingToolType.TRENDLINE:
    case DrawingToolType.RAY:
    case DrawingToolType.FIBONACCI:
    case DrawingToolType.RECTANGLE:
    case DrawingToolType.CHANNEL:
      return typeof drawing.p1.time !== 'number' || typeof drawing.p2.time !== 'number';
    case DrawingToolType.VERTICAL:
      return typeof drawing.time !== 'number';
    case DrawingToolType.BRUSH:
      return drawing.points.length > 0 && typeof drawing.points[0].time !== 'number';
    case DrawingToolType.LONG_POSITION:
    case DrawingToolType.SHORT_POSITION:
      return typeof drawing.startTime !== 'number' || typeof drawing.endTime !== 'number';
    case DrawingToolType.TEXT:
      return typeof drawing.point.time !== 'number';
    case DrawingToolType.HORIZONTAL:
      return false;
  }
}

/**
 * Fiyat değerini lineer veya logaritmik ölçeğe göre panel içi Y piksel koordinatına çevirir.
 */
export function priceToY(
  price: number,
  minPrice: number,
  maxPrice: number,
  pane: PanelRect,
  logScale: boolean = false
): number {
  if (logScale) {
    const safeMin = Math.log(Math.max(minPrice, 0.001));
    const safeMax = Math.log(Math.max(maxPrice, 0.002));
    const safeVal = Math.log(Math.max(price, 0.001));
    const span = safeMax - safeMin;
    if (span <= 1e-9) return pane.y + pane.height / 2;
    return pane.y + ((safeMax - safeVal) / span) * pane.height;
  }

  const span = maxPrice - minPrice;
  if (span <= 1e-9) {
    return pane.y + pane.height / 2;
  }
  const ratio = (maxPrice - price) / span;
  return pane.y + ratio * pane.height;
}

/**
 * Panel içi Y piksel koordinatını lineer veya logaritmik fiyat değerine çevirir.
 */
export function yToPrice(
  y: number,
  minPrice: number,
  maxPrice: number,
  pane: PanelRect,
  logScale: boolean = false
): number {
  const ratio = (y - pane.y) / Math.max(1, pane.height);

  if (logScale) {
    const safeMin = Math.log(Math.max(minPrice, 0.001));
    const safeMax = Math.log(Math.max(maxPrice, 0.002));
    const logVal = safeMax - ratio * (safeMax - safeMin);
    return Math.max(0.01, Math.exp(logVal));
  }

  const span = maxPrice - minPrice;
  return maxPrice - ratio * span;
}

export function computeVisiblePriceRange(
  candles: ReadonlyArray<Candle>,
  viewport: ViewportState,
  plotWidth: number
): { minPrice: number; maxPrice: number; startIndex: number; endIndex: number } {
  if (candles.length === 0) {
    return { minPrice: 0, maxPrice: 100, startIndex: 0, endIndex: 0 };
  }

  const rawStart = Math.floor(xToIndex(0, candles.length, viewport, plotWidth)) - 1;
  const rawEnd = Math.ceil(xToIndex(plotWidth, candles.length, viewport, plotWidth)) + 1;

  const startIndex = Math.max(0, Math.min(candles.length - 1, rawStart));
  const endIndex = Math.max(0, Math.min(candles.length - 1, rawEnd));

  if (!viewport.autoScale && viewport.manualMaxPrice > viewport.manualMinPrice) {
    return {
      minPrice: viewport.manualMinPrice,
      maxPrice: viewport.manualMaxPrice,
      startIndex,
      endIndex,
    };
  }

  let minP = Infinity;
  let maxP = -Infinity;

  for (let i = startIndex; i <= endIndex; i++) {
    const c = candles[i];
    if (c.low < minP) minP = c.low;
    if (c.high > maxP) maxP = c.high;
  }

  if (!Number.isFinite(minP) || !Number.isFinite(maxP)) {
    const last = candles[candles.length - 1];
    minP = last.low * 0.95;
    maxP = last.high * 1.05;
  }

  const range = Math.max(maxP - minP, maxP * 0.01, 0.05);
  const pad = range * CHART_LIMITS.VERTICAL_PADDING_RATIO;

  return {
    minPrice: Math.max(0.01, minP - pad),
    maxPrice: maxP + pad,
    startIndex,
    endIndex,
  };
}

export function computeNicePriceTicks(
  minPrice: number,
  maxPrice: number,
  paneHeight: number
): ReadonlyArray<number> {
  const span = maxPrice - minPrice;
  if (span <= 0 || paneHeight < 40) return [];

  const targetTickCount = Math.max(3, Math.min(10, Math.floor(paneHeight / 52)));
  const rawStep = span / targetTickCount;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const residual = rawStep / magnitude;

  let niceMultiple = 1;
  if (residual > 5) niceMultiple = 10;
  else if (residual > 2.5) niceMultiple = 5;
  else if (residual > 2) niceMultiple = 2.5;
  else if (residual > 1) niceMultiple = 2;

  const step = niceMultiple * magnitude;
  const firstTick = Math.ceil(minPrice / step) * step;
  const ticks: number[] = [];

  for (let val = firstTick; val <= maxPrice; val += step) {
    ticks.push(Number(val.toFixed(6)));
    if (ticks.length > 24) break;
  }

  return ticks;
}

/**
 * Her varlık sınıfı (BIST, Kripto, Forex, Emtia, ABD, Endeks) için hassas fiyat biçimlendirici.
 * Mimar Notu: Explicit ondalık verilmezse fiyat büyüklüğüne göre (Forex 4-5 hane, kripto kuruş 4 hane,
 * hisse/endeks 2 hane) otomatik hassasiyet seçilir.
 */
export function formatAssetPrice(price: number, explicitDecimals?: number): string {
  if (!Number.isFinite(price)) return '0,00';
  const abs = Math.abs(price);
  const decimals =
    typeof explicitDecimals === 'number'
      ? Math.max(0, Math.min(6, explicitDecimals))
      : abs >= 100
        ? 2
        : abs >= 10
          ? 2
          : abs >= 2
            ? 3
            : abs >= 0.05
              ? 4
              : 5;
  return price.toLocaleString('tr-TR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatTryPrice(price: number, explicitDecimals?: number): string {
  return formatAssetPrice(price, explicitDecimals);
}

export function formatVolumeCompact(volume: number): string {
  if (!Number.isFinite(volume) || volume <= 0) return '0';
  if (volume >= 1_000_000_000) return `${(volume / 1_000_000_000).toFixed(2)} Mr`;
  if (volume >= 1_000_000) return `${(volume / 1_000_000).toFixed(2)} Mn`;
  if (volume >= 1_000) return `${(volume / 1_000).toFixed(1)} B`;
  return String(Math.round(volume));
}

export function formatDurationCompact(totalSeconds: number): string {
  const abs = Math.abs(Math.round(totalSeconds));
  if (abs < 3600) return `${Math.max(1, Math.round(abs / 60))}d`;
  const days = Math.floor(abs / 86400);
  const hours = Math.floor((abs % 86400) / 3600);
  if (days >= 30) {
    const months = Math.floor(days / 30);
    const remDays = days % 30;
    return remDays > 0 ? `${months}a ${remDays}g` : `${months}a`;
  }
  if (days > 0) {
    return hours > 0 ? `${days}g ${hours}s` : `${days}g`;
  }
  const mins = Math.floor((abs % 3600) / 60);
  return mins > 0 ? `${hours}s ${mins}d` : `${hours}s`;
}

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

const ISTANBUL_PARTS_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Istanbul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export interface IstanbulDateParts {
  readonly year: number;
  readonly month: number; // 1..12
  readonly day: number; // 1..31
  readonly hour: number; // 0..23
  readonly minute: number; // 0..59
}

/**
 * Unix zaman damgasını (saniye) tarayıcının yerel saat diliminden bağımsız olarak
 * daima `Europe/Istanbul (UTC+3)` bileşenlerine dönüştürür.
 * Mimar Notu: Tek bir önbellekli Intl.DateTimeFormat örneği kullanıldığı için
 * 60fps canvas çizim döngüsünde ek bellek baskısı oluşturmaz.
 */
export function getIstanbulDateParts(unixSeconds: number): IstanbulDateParts {
  const safeMs = Number.isFinite(unixSeconds) ? unixSeconds * 1000 : Date.now();
  try {
    const parts = ISTANBUL_PARTS_FORMATTER.formatToParts(new Date(safeMs));
    let year = 1970;
    let month = 1;
    let day = 1;
    let hour = 0;
    let minute = 0;
    for (const part of parts) {
      if (part.type === 'year') year = Number(part.value);
      else if (part.type === 'month') month = Number(part.value);
      else if (part.type === 'day') day = Number(part.value);
      else if (part.type === 'hour') hour = Number(part.value) % 24;
      else if (part.type === 'minute') minute = Number(part.value);
    }
    return { year, month, day, hour, minute };
  } catch {
    // Fallback: Sabit UTC+3 (Türkiye kalıcı saati)
    const trt = new Date(safeMs + 3 * 3600 * 1000);
    return {
      year: trt.getUTCFullYear(),
      month: trt.getUTCMonth() + 1,
      day: trt.getUTCDate(),
      hour: trt.getUTCHours(),
      minute: trt.getUTCMinutes(),
    };
  }
}

/** İki mumun aynı İstanbul (UTC+3) takvim gününe ait olup olmadığını kontrol için anahtar üretir */
export function getIstanbulDayKey(unixSeconds: number): string {
  const p = getIstanbulDateParts(unixSeconds);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function formatCandleTimestamp(
  unixSeconds: number,
  timeframe: TimeframeKey,
  detailed: boolean = false,
  forceDayLabel: boolean = false
): string {
  const p = getIstanbulDateParts(unixSeconds);
  const day = String(p.day).padStart(2, '0');
  const month = TURKISH_MONTHS_SHORT[Math.max(0, Math.min(11, p.month - 1))];
  const year = String(p.year).slice(-2);
  const hours = String(p.hour).padStart(2, '0');
  const minutes = String(p.minute).padStart(2, '0');

  const isIntraday =
    timeframe === TimeframeKey.M15 ||
    timeframe === TimeframeKey.H1 ||
    timeframe === TimeframeKey.H4;

  if (detailed) {
    return isIntraday
      ? `${day} ${month} '${year} ${hours}:${minutes}`
      : `${day} ${month} ${p.year}`;
  }

  if (isIntraday) {
    if (forceDayLabel) {
      return `${day} ${month}`;
    }
    return `${hours}:${minutes}`;
  }

  return `${day} ${month} '${year}`;
}

export function resolveChartPointWithMagnet(
  screenX: number,
  screenY: number,
  candles: ReadonlyArray<Candle>,
  viewport: ViewportState,
  layout: ChartLayout,
  minPrice: number,
  maxPrice: number,
  magnetEnabled: boolean
): MagnetSnapResult {
  const rawIndex = xToIndex(screenX, candles.length, viewport, layout.mainPane.width);
  const rawPrice = yToPrice(screenY, minPrice, maxPrice, layout.mainPane, viewport.logScale);

  if (!magnetEnabled || candles.length === 0) {
    return {
      point: { index: rawIndex, price: rawPrice },
      snapped: false,
      screenX,
      screenY,
      ohlcLabel: null,
    };
  }

  const nearestIdx = Math.max(0, Math.min(candles.length - 1, Math.round(rawIndex)));
  const candle = candles[nearestIdx];
  const candleX = indexToX(nearestIdx, candles.length, viewport, layout.mainPane.width);

  const candidates: ReadonlyArray<{ price: number; label: 'A' | 'Y' | 'D' | 'K' }> = [
    { price: candle.high, label: 'Y' },
    { price: candle.low, label: 'D' },
    { price: candle.open, label: 'A' },
    { price: candle.close, label: 'K' },
  ];

  let bestCandidate = candidates[0];
  let bestDist = Infinity;
  let bestY = screenY;

  for (const item of candidates) {
    const cy = priceToY(item.price, minPrice, maxPrice, layout.mainPane, viewport.logScale);
    const dist = Math.hypot(candleX - screenX, cy - screenY);
    if (dist < bestDist) {
      bestDist = dist;
      bestCandidate = item;
      bestY = cy;
    }
  }

  if (bestDist <= Math.max(CHART_LIMITS.MAGNET_SNAP_PX * 3.5, viewport.candleSpacing * 2.5)) {
    return {
      point: { index: nearestIdx, price: bestCandidate.price },
      snapped: true,
      screenX: candleX,
      screenY: bestY,
      ohlcLabel: bestCandidate.label,
    };
  }

  return {
    point: { index: rawIndex, price: rawPrice },
    snapped: false,
    screenX,
    screenY,
    ohlcLabel: null,
  };
}

export function applyShiftAngleLock(
  origin: ChartPoint,
  target: ChartPoint,
  candlesCount: number,
  viewport: ViewportState,
  layout: ChartLayout,
  minPrice: number,
  maxPrice: number
): ChartPoint {
  const x1 = indexToX(origin.index, candlesCount, viewport, layout.mainPane.width);
  const y1 = priceToY(origin.price, minPrice, maxPrice, layout.mainPane, viewport.logScale);
  const x2 = indexToX(target.index, candlesCount, viewport, layout.mainPane.width);
  const y2 = priceToY(target.price, minPrice, maxPrice, layout.mainPane, viewport.logScale);

  const dx = x2 - x1;
  const dy = y2 - y1;
  const distance = Math.hypot(dx, dy);
  if (distance < 1) return target;

  const angle = Math.atan2(dy, dx);
  const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);

  const lockedX = x1 + Math.cos(snappedAngle) * distance;
  const lockedY = y1 + Math.sin(snappedAngle) * distance;

  return {
    index: xToIndex(lockedX, candlesCount, viewport, layout.mainPane.width),
    price: yToPrice(lockedY, minPrice, maxPrice, layout.mainPane, viewport.logScale),
  };
}

function distancePointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);

  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** Bir noktanın (x1, y1)'den (x2, y2) yönüne sonsuza giden ışına olan uzaklığı */
function distancePointToRay(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);

  const t = Math.max(0, ((px - x1) * dx + (py - y1) * dy) / lenSq);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function getDrawingHandles(
  drawing: DrawingObject,
  candleCount: number,
  viewport: ViewportState,
  layout: ChartLayout,
  minPrice: number,
  maxPrice: number
): ReadonlyArray<{ id: string; x: number; y: number }> {
  const toX = (idx: number) => indexToX(idx, candleCount, viewport, layout.mainPane.width);
  const toY = (p: number) =>
    priceToY(p, minPrice, maxPrice, layout.mainPane, viewport.logScale);

  switch (drawing.type) {
    case DrawingToolType.TRENDLINE:
    case DrawingToolType.RAY:
    case DrawingToolType.FIBONACCI:
    case DrawingToolType.RECTANGLE:
      return [
        { id: 'p1', x: toX(drawing.p1.index), y: toY(drawing.p1.price) },
        { id: 'p2', x: toX(drawing.p2.index), y: toY(drawing.p2.price) },
      ];

    case DrawingToolType.HORIZONTAL:
      return [{ id: 'price', x: layout.mainPane.width * 0.5, y: toY(drawing.price) }];

    case DrawingToolType.VERTICAL:
      return [{ id: 'index', x: toX(drawing.index), y: layout.mainPane.height * 0.5 }];

    case DrawingToolType.CHANNEL: {
      const midIdx = (drawing.p1.index + drawing.p2.index) / 2;
      const midPrice = (drawing.p1.price + drawing.p2.price) / 2 + drawing.priceOffset;
      return [
        { id: 'p1', x: toX(drawing.p1.index), y: toY(drawing.p1.price) },
        { id: 'p2', x: toX(drawing.p2.index), y: toY(drawing.p2.price) },
        { id: 'offset', x: toX(midIdx), y: toY(midPrice) },
      ];
    }

    case DrawingToolType.BRUSH: {
      if (drawing.points.length === 0) return [];
      const first = drawing.points[0];
      const last = drawing.points[drawing.points.length - 1];
      return [
        { id: 'start', x: toX(first.index), y: toY(first.price) },
        { id: 'end', x: toX(last.index), y: toY(last.price) },
      ];
    }

    case DrawingToolType.LONG_POSITION:
    case DrawingToolType.SHORT_POSITION: {
      const xStart = toX(drawing.startIndex);
      const xEnd = toX(drawing.endIndex);
      const xMid = (xStart + xEnd) / 2;
      return [
        { id: 'entry_left', x: xStart, y: toY(drawing.entryPrice) },
        { id: 'entry_right', x: xEnd, y: toY(drawing.entryPrice) },
        { id: 'target', x: xMid, y: toY(drawing.targetPrice) },
        { id: 'stop', x: xMid, y: toY(drawing.stopPrice) },
      ];
    }

    case DrawingToolType.TEXT:
      return [{ id: 'point', x: toX(drawing.point.index), y: toY(drawing.point.price) }];
  }
}

export function hitTestDrawings(
  px: number,
  py: number,
  drawings: ReadonlyArray<DrawingObject>,
  selectedId: string | null,
  candleCount: number,
  viewport: ViewportState,
  layout: ChartLayout,
  minPrice: number,
  maxPrice: number,
  hitTolerancePx?: number
): HitTestResult | null {
  // Mimar Notu: Dokunmatik ekranlarda parmak ucu toleransını büyütmek için
  // isteğe bağlı hitTolerancePx desteği sağlanır; masaüstü varsayılanı korunur.
  const tol =
    typeof hitTolerancePx === 'number' && Number.isFinite(hitTolerancePx) && hitTolerancePx > 0
      ? hitTolerancePx
      : CHART_LIMITS.HIT_TOLERANCE_PX;
  const toX = (idx: number) => indexToX(idx, candleCount, viewport, layout.mainPane.width);
  const toY = (p: number) =>
    priceToY(p, minPrice, maxPrice, layout.mainPane, viewport.logScale);

  if (selectedId) {
    const selected = drawings.find((d) => d.id === selectedId);
    if (selected) {
      const handles = getDrawingHandles(
        selected,
        candleCount,
        viewport,
        layout,
        minPrice,
        maxPrice
      );
      for (const h of handles) {
        if (Math.hypot(px - h.x, py - h.y) <= tol + 4) {
          return { drawingId: selected.id, handle: h.id };
        }
      }
    }
  }

  for (let i = drawings.length - 1; i >= 0; i--) {
    const d = drawings[i];

    const handles = getDrawingHandles(d, candleCount, viewport, layout, minPrice, maxPrice);
    for (const h of handles) {
      if (Math.hypot(px - h.x, py - h.y) <= tol + 3) {
        return { drawingId: d.id, handle: h.id };
      }
    }

    switch (d.type) {
      case DrawingToolType.TRENDLINE: {
        const dist = distancePointToSegment(
          px,
          py,
          toX(d.p1.index),
          toY(d.p1.price),
          toX(d.p2.index),
          toY(d.p2.price)
        );
        if (dist <= tol) return { drawingId: d.id, handle: null };
        break;
      }

      case DrawingToolType.RAY: {
        const dist = distancePointToRay(
          px,
          py,
          toX(d.p1.index),
          toY(d.p1.price),
          toX(d.p2.index),
          toY(d.p2.price)
        );
        if (dist <= tol) return { drawingId: d.id, handle: null };
        break;
      }

      case DrawingToolType.HORIZONTAL: {
        if (Math.abs(py - toY(d.price)) <= tol) {
          return { drawingId: d.id, handle: null };
        }
        break;
      }

      case DrawingToolType.VERTICAL: {
        if (Math.abs(px - toX(d.index)) <= tol) {
          return { drawingId: d.id, handle: null };
        }
        break;
      }

      case DrawingToolType.CHANNEL: {
        const x1 = toX(d.p1.index);
        const y1 = toY(d.p1.price);
        const x2 = toX(d.p2.index);
        const y2 = toY(d.p2.price);
        const y1b = toY(d.p1.price + d.priceOffset);
        const y2b = toY(d.p2.price + d.priceOffset);

        const dist1 = distancePointToSegment(px, py, x1, y1, x2, y2);
        const dist2 = distancePointToSegment(px, py, x1, y1b, x2, y2b);
        if (dist1 <= tol || dist2 <= tol) {
          return { drawingId: d.id, handle: null };
        }
        const minX = Math.min(x1, x2);
        const maxX = Math.max(x1, x2);
        if (px >= minX && px <= maxX && Math.abs(x2 - x1) > 1) {
          const t = (px - x1) / (x2 - x1);
          const lineA = y1 + t * (y2 - y1);
          const lineB = y1b + t * (y2b - y1b);
          if (py >= Math.min(lineA, lineB) && py <= Math.max(lineA, lineB)) {
            return { drawingId: d.id, handle: null };
          }
        }
        break;
      }

      case DrawingToolType.FIBONACCI: {
        const x1 = toX(d.p1.index);
        const y1 = toY(d.p1.price);
        const x2 = toX(d.p2.index);
        const y2 = toY(d.p2.price);

        // 1) Çapraz kılavuz çizgisi (p1 - p2) üzerinde tıklama
        if (distancePointToSegment(px, py, x1, y1, x2, y2) <= tol) {
          return { drawingId: d.id, handle: null };
        }

        const bounds = computeFibonacciHorizontalBounds(x1, x2, layout.mainPane, d);
        const levels = computeFibonacciLevelPrices(d);

        // 2) Sağa/sola uzatılmış olanlar dahil tüm aktif seviye çizgileri üzerinde tıklama
        if (px >= bounds.drawLeftX - tol / 2 && px <= bounds.drawRightX + tol / 2) {
          for (const lvl of levels) {
            const ly = toY(lvl.price);
            if (Math.abs(py - ly) <= tol) {
              return { drawingId: d.id, handle: null };
            }
          }
        }

        // 3) Asıl p1-p2 kutusu içinde herhangi bir noktaya tıklama
        const minY = Math.min(y1, y2) - tol / 2;
        const maxY = Math.max(y1, y2) + tol / 2;
        if (
          px >= bounds.rawLeftX - tol / 2 &&
          px <= bounds.rawRightX + tol / 2 &&
          py >= minY &&
          py <= maxY
        ) {
          return { drawingId: d.id, handle: null };
        }
        break;
      }

      case DrawingToolType.RECTANGLE: {
        const x1 = toX(d.p1.index);
        const y1 = toY(d.p1.price);
        const x2 = toX(d.p2.index);
        const y2 = toY(d.p2.price);
        const minX = Math.min(x1, x2) - tol / 2;
        const maxX = Math.max(x1, x2) + tol / 2;
        const minY = Math.min(y1, y2) - tol / 2;
        const maxY = Math.max(y1, y2) + tol / 2;
        if (px >= minX && px <= maxX && py >= minY && py <= maxY) {
          return { drawingId: d.id, handle: null };
        }
        break;
      }

      case DrawingToolType.BRUSH: {
        for (let j = 0; j < d.points.length - 1; j++) {
          const a = d.points[j];
          const b = d.points[j + 1];
          const dist = distancePointToSegment(
            px,
            py,
            toX(a.index),
            toY(a.price),
            toX(b.index),
            toY(b.price)
          );
          if (dist <= tol + 2) {
            return { drawingId: d.id, handle: null };
          }
        }
        break;
      }

      case DrawingToolType.LONG_POSITION:
      case DrawingToolType.SHORT_POSITION: {
        const x1 = toX(d.startIndex);
        const x2 = toX(d.endIndex);
        const yTop = Math.min(toY(d.entryPrice), toY(d.targetPrice), toY(d.stopPrice));
        const yBot = Math.max(toY(d.entryPrice), toY(d.targetPrice), toY(d.stopPrice));
        const minX = Math.min(x1, x2);
        const maxX = Math.max(x1, x2);
        if (px >= minX && px <= maxX && py >= yTop && py <= yBot) {
          return { drawingId: d.id, handle: null };
        }
        break;
      }

      case DrawingToolType.TEXT: {
        const tx = toX(d.point.index);
        const ty = toY(d.point.price);
        const estWidth = Math.max(54, d.text.length * 8.2 + 16);
        const estHeight = 26;
        if (px >= tx - 6 && px <= tx + estWidth && py >= ty - estHeight && py <= ty + 8) {
          return { drawingId: d.id, handle: null };
        }
        break;
      }
    }
  }

  return null;
}

export function translateDrawing(
  drawing: DrawingObject,
  deltaIndex: number,
  deltaPrice: number
): DrawingObject {
  switch (drawing.type) {
    case DrawingToolType.TRENDLINE:
    case DrawingToolType.RAY:
    case DrawingToolType.FIBONACCI:
    case DrawingToolType.RECTANGLE:
      return {
        ...drawing,
        p1: { index: drawing.p1.index + deltaIndex, price: drawing.p1.price + deltaPrice },
        p2: { index: drawing.p2.index + deltaIndex, price: drawing.p2.price + deltaPrice },
      };

    case DrawingToolType.HORIZONTAL:
      return {
        ...drawing,
        price: Math.max(0.01, drawing.price + deltaPrice),
      };

    case DrawingToolType.VERTICAL:
      return {
        ...drawing,
        index: drawing.index + deltaIndex,
      };

    case DrawingToolType.CHANNEL:
      return {
        ...drawing,
        p1: { index: drawing.p1.index + deltaIndex, price: drawing.p1.price + deltaPrice },
        p2: { index: drawing.p2.index + deltaIndex, price: drawing.p2.price + deltaPrice },
      };

    case DrawingToolType.BRUSH:
      return {
        ...drawing,
        points: drawing.points.map((pt) => ({
          index: pt.index + deltaIndex,
          price: Math.max(0.01, pt.price + deltaPrice),
        })),
      };

    case DrawingToolType.LONG_POSITION:
    case DrawingToolType.SHORT_POSITION:
      return {
        ...drawing,
        startIndex: drawing.startIndex + deltaIndex,
        endIndex: drawing.endIndex + deltaIndex,
        entryPrice: Math.max(0.01, drawing.entryPrice + deltaPrice),
        targetPrice: Math.max(0.01, drawing.targetPrice + deltaPrice),
        stopPrice: Math.max(0.01, drawing.stopPrice + deltaPrice),
      };

    case DrawingToolType.TEXT:
      return {
        ...drawing,
        point: {
          index: drawing.point.index + deltaIndex,
          price: Math.max(0.01, drawing.point.price + deltaPrice),
        },
      };
  }
}

export function updateDrawingHandle(
  drawing: DrawingObject,
  handleId: string,
  newPoint: ChartPoint
): DrawingObject {
  switch (drawing.type) {
    case DrawingToolType.TRENDLINE:
    case DrawingToolType.RAY:
    case DrawingToolType.FIBONACCI:
    case DrawingToolType.RECTANGLE:
      if (handleId === 'p1') return { ...drawing, p1: newPoint };
      if (handleId === 'p2') return { ...drawing, p2: newPoint };
      return drawing;

    case DrawingToolType.HORIZONTAL:
      return { ...drawing, price: Math.max(0.01, newPoint.price) };

    case DrawingToolType.VERTICAL:
      return { ...drawing, index: newPoint.index };

    case DrawingToolType.CHANNEL: {
      if (handleId === 'p1') return { ...drawing, p1: newPoint };
      if (handleId === 'p2') return { ...drawing, p2: newPoint };
      if (handleId === 'offset') {
        const midBasePrice = (drawing.p1.price + drawing.p2.price) / 2;
        return { ...drawing, priceOffset: newPoint.price - midBasePrice };
      }
      return drawing;
    }

    case DrawingToolType.BRUSH:
      return drawing;

    case DrawingToolType.LONG_POSITION: {
      if (handleId === 'entry_left') {
        return {
          ...drawing,
          startIndex: Math.min(newPoint.index, drawing.endIndex - 1),
          entryPrice: Math.max(0.01, newPoint.price),
        };
      }
      if (handleId === 'entry_right') {
        return {
          ...drawing,
          endIndex: Math.max(newPoint.index, drawing.startIndex + 1),
        };
      }
      if (handleId === 'target') {
        return {
          ...drawing,
          targetPrice: Math.max(drawing.entryPrice + 0.01, newPoint.price),
        };
      }
      if (handleId === 'stop') {
        return {
          ...drawing,
          stopPrice: Math.max(0.01, Math.min(drawing.entryPrice - 0.01, newPoint.price)),
        };
      }
      return drawing;
    }

    case DrawingToolType.SHORT_POSITION: {
      if (handleId === 'entry_left') {
        return {
          ...drawing,
          startIndex: Math.min(newPoint.index, drawing.endIndex - 1),
          entryPrice: Math.max(0.01, newPoint.price),
        };
      }
      if (handleId === 'entry_right') {
        return {
          ...drawing,
          endIndex: Math.max(newPoint.index, drawing.startIndex + 1),
        };
      }
      if (handleId === 'target') {
        return {
          ...drawing,
          targetPrice: Math.max(0.01, Math.min(drawing.entryPrice - 0.01, newPoint.price)),
        };
      }
      if (handleId === 'stop') {
        return {
          ...drawing,
          stopPrice: Math.max(drawing.entryPrice + 0.01, newPoint.price),
        };
      }
      return drawing;
    }

    case DrawingToolType.TEXT:
      return { ...drawing, point: newPoint };
  }
}
