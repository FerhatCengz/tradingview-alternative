/**
 * [MODÜL: HTML5 CANVAS ÇİZİM MOTORU]
 * Amaç: High-DPI HTML5 Canvas üzerinde TradingView koyu tema estetiğinde
 * Mum/İçi Boş Mum/Çizgi/Alan grafik tiplerini, logaritmik ve yüzde eksenlerini,
 * indikatörleri, tüm çizim araçlarını (Işın, Dikey, Fırça, Ölçüm Cetveli dahil),
 * alt panelleri (Hacim & RSI) ve artı işaretini (Crosshair) 60fps çizer.
 */

import {
  CHART_LIMITS,
  DEFAULT_POSITION_OPTIONS,
  GOLD_CANDLE_BEAR_STYLE,
  GOLD_CANDLE_STYLE,
  INDICATOR_MAP,
  INDICATOR_PERIODS,
  TIMEFRAME_SPECS,
  TV_COLORS,
} from '../constants/market';
import {
  ActiveIndicator,
  AdxPoint,
  Candle,
  ChartLayout,
  ChartStyle,
  CrosshairState,
  DonchianPoint,
  DrawingObject,
  DrawingToolType,
  FvgZone,
  IchimokuPoint,
  IndicatorId,
  IndicatorSeries,
  LineStyle,
  MacdPoint,
  MagnetSnapResult,
  MeasureOverlay,
  PanelRect,
  PineSubPaneLayout,
  StochRsiPoint,
  SubPaneLayout,
  SupertrendPoint,
  TimeframeKey,
  ViewportState,
} from '../types/chart';
import {
  PineBoxOutput,
  PineCompiledScript,
  PineHlineOutput,
  PineLabelOutput,
  PineLineOutput,
  PinePlotOutput,
  PineShapeOutput,
  PineXloc,
} from '../types/pine';
import {
  computeFibonacciHorizontalBounds,
  computeFibonacciLevelPrices,
  computeNicePriceTicks,
  computeVisiblePriceRange,
  formatCandleTimestamp,
  formatDurationCompact,
  formatTryPrice,
  formatVolumeCompact,
  getDrawingHandles,
  getIstanbulDayKey,
  indexToX,
  priceToY,
  timestampToIndex,
  xToIndex,
  yToPrice,
} from './chartGeometry';

export interface RenderChartParams {
  readonly ctx: CanvasRenderingContext2D;
  readonly layout: ChartLayout;
  readonly candles: ReadonlyArray<Candle>;
  readonly chartStyle: ChartStyle;
  readonly activeIndicators: ReadonlyArray<ActiveIndicator>;
  readonly indicatorSeries: IndicatorSeries;
  readonly viewport: ViewportState;
  readonly timeframe: TimeframeKey;
  readonly drawings: ReadonlyArray<DrawingObject>;
  readonly draftDrawing: DrawingObject | null;
  readonly measureOverlay: MeasureOverlay | null;
  readonly selectedDrawingId: string | null;
  readonly drawingsVisible: boolean;
  readonly crosshair: CrosshairState;
  readonly magnetSnap: MagnetSnapResult | null;
  readonly highlightedCandleIndex?: number | null;
  readonly replaySelectIndex?: number | null;
  readonly pineOutputs?: ReadonlyArray<PineCompiledScript>;
  readonly priceDecimals?: number;
  readonly currencySymbol?: string;
}

interface SubPaneScale {
  readonly id: string;
  readonly pane: PanelRect;
  readonly min: number;
  readonly max: number;
  readonly padTop: number;
  readonly padBottom: number;
  readonly ticks: ReadonlyArray<number>;
  readonly formatVal: (val: number) => string;
  readonly lastVal: number | null;
  readonly badgeColor: string;
}

const FONT_MONO_11 = '500 11px "JetBrains Mono", monospace';
const FONT_MONO_10 = '500 10px "JetBrains Mono", monospace';
const FONT_SANS_12 = '600 12px "Plus Jakarta Sans", sans-serif';

function snapPx(value: number): number {
  return Math.floor(value) + 0.5;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(41, 98, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(41, 98, 255, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawReplayCutOverlay(
  ctx: CanvasRenderingContext2D,
  layout: ChartLayout,
  candles: ReadonlyArray<Candle>,
  viewport: ViewportState,
  timeframe: TimeframeKey,
  cutIndex: number
): void {
  if (cutIndex < 0 || cutIndex >= candles.length) return;
  const plotW = layout.mainPane.width;
  const fullChartH = layout.height - layout.timeAxisHeight;
  const cutX = snapPx(indexToX(cutIndex, candles.length, viewport, plotW));

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, plotW, fullChartH);
  ctx.clip();

  // Kesim çizgisinin sağında kalan gelecek mumları ve alt panel indikatörlerini karartarak gizlenecek alanı göster
  if (cutX < plotW) {
    const maskStartX = Math.max(0, cutX);
    ctx.fillStyle = 'rgba(19, 23, 34, 0.72)';
    ctx.fillRect(maskStartX, 0, plotW - maskStartX, fullChartH);
  }

  // Kesim çizgisi (TradingView mavi kesikli dikey rehber)
  if (cutX >= 0 && cutX <= plotW) {
    ctx.strokeStyle = TV_COLORS.ACCENT;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(cutX, 0);
    ctx.lineTo(cutX, fullChartH);
    ctx.stroke();
    ctx.setLineDash([]);

    // Üst rehber etiketi ("✂ Buradan başlat · <tarih>")
    const dateLabel = formatCandleTimestamp(candles[cutIndex].time, timeframe, true);
    const badgeText = `✂ Buradan başlat · ${dateLabel}`;
    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    const textW = ctx.measureText(badgeText).width;
    const padX = 10;
    const boxW = textW + padX * 2;
    const boxH = 24;
    const boxX = Math.max(8, Math.min(plotW - boxW - 8, cutX - boxW / 2));
    const boxY = 34;

    ctx.fillStyle = TV_COLORS.ACCENT;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 4);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, boxX + padX, boxY + boxH / 2 + 0.5);
  }

  ctx.restore();
}

export function renderTradingChart(params: RenderChartParams): void {
  const {
    ctx,
    layout,
    candles,
    chartStyle,
    activeIndicators,
    indicatorSeries,
    viewport,
    timeframe,
    drawings,
    draftDrawing,
    measureOverlay,
    selectedDrawingId,
    drawingsVisible,
    crosshair,
    magnetSnap,
    highlightedCandleIndex,
    replaySelectIndex,
    pineOutputs = [],
    priceDecimals,
    currencySymbol = '₺',
  } = params;

  const visiblePineOverlays = pineOutputs.filter(
    (s) => s.overlay && s.visible && s.diagnostics.every((d) => d.severity !== 'error')
  );
  // Mimar Notu: TradingView standardında overlay=false olan scriptler dahi barcolor() ile ana mumları boyayabilir.
  const visiblePineBarColorScripts = pineOutputs.filter(
    (s) => s.visible && s.barcolors.length > 0 && s.diagnostics.every((d) => d.severity !== 'error')
  );
  const pineById = new Map<string, PineCompiledScript>();
  for (const s of pineOutputs) {
    pineById.set(s.scriptId, s);
  }

  ctx.fillStyle = TV_COLORS.BG_CANVAS;
  ctx.fillRect(0, 0, layout.width, layout.height);

  if (candles.length === 0) {
    ctx.fillStyle = TV_COLORS.TEXT_SECONDARY;
    ctx.font = FONT_SANS_12;
    ctx.textAlign = 'center';
    ctx.fillText('Piyasa verisi yükleniyor...', layout.width / 2, layout.height / 2);
    return;
  }

  const visibleIndicatorIds = new Set<IndicatorId>();
  for (const item of activeIndicators) {
    if (item.visible) visibleIndicatorIds.add(item.id);
  }
  const isVisible = (id: IndicatorId) => visibleIndicatorIds.has(id);

  const { minPrice, maxPrice, startIndex, endIndex } = computeVisiblePriceRange(
    candles,
    viewport,
    layout.mainPane.width
  );

  // Yüzde ölçeği aktifken görünür ilk mum baz fiyat olarak alınır (TradingView standardı)
  const percentBasePrice = candles[startIndex]?.close ?? candles[0].close;

  const priceTicks =
    layout.mainPane.height > 4
      ? computeNicePriceTicks(minPrice, maxPrice, layout.mainPane.height)
      : [];
  const timeTicks = computeTimeTickIndices(candles, viewport, layout.mainPane.width);
  const stepSeconds = TIMEFRAME_SPECS[timeframe].stepSeconds;

  // 1. Ana Grafik Paneli (Bir alt panel tam ekran büyütüldüğünde mainPane.height === 0 olur)
  if (layout.mainPane.height > 4) {
  ctx.save();
  clipRect(ctx, layout.mainPane);

  drawMainGrid(ctx, layout, candles.length, viewport, minPrice, maxPrice, priceTicks, timeTicks);

  // Tarihe Git (⌥G / Alt+G) hedef mum vurgu sütunu ve kılavuz çizgisi
  if (
    typeof highlightedCandleIndex === 'number' &&
    highlightedCandleIndex >= 0 &&
    highlightedCandleIndex < candles.length
  ) {
    const hx = indexToX(highlightedCandleIndex, candles.length, viewport, layout.mainPane.width);
    if (hx >= -20 && hx <= layout.mainPane.width + 20) {
      const bandW = Math.max(8, Math.min(28, viewport.candleSpacing * 1.4));
      ctx.save();
      ctx.fillStyle = 'rgba(41, 98, 255, 0.14)';
      ctx.fillRect(hx - bandW / 2, layout.mainPane.y, bandW, layout.mainPane.height);
      ctx.strokeStyle = 'rgba(41, 98, 255, 0.78)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(snapPx(hx), layout.mainPane.y);
      ctx.lineTo(snapPx(hx), layout.mainPane.y + layout.mainPane.height);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Mumların arkasında kalan dolgu/kanal üst katman göstergeleri
  if (isVisible(IndicatorId.FVG)) {
    drawFvgZones(
      ctx,
      indicatorSeries.fvgZones,
      startIndex,
      endIndex,
      candles.length,
      viewport,
      layout.mainPane,
      minPrice,
      maxPrice
    );
  }

  if (isVisible(IndicatorId.ICHIMOKU)) {
    drawIchimokuCloud(
      ctx,
      indicatorSeries.ichimoku,
      startIndex,
      endIndex,
      candles.length,
      viewport,
      layout.mainPane,
      minPrice,
      maxPrice
    );
  }

  if (isVisible(IndicatorId.DONCHIAN)) {
    drawDonchianChannels(
      ctx,
      indicatorSeries.donchian,
      startIndex,
      endIndex,
      candles.length,
      viewport,
      layout.mainPane,
      minPrice,
      maxPrice
    );
  }

  if (isVisible(IndicatorId.BOLLINGER)) {
    drawBollingerBands(
      ctx,
      indicatorSeries.bollinger,
      startIndex,
      endIndex,
      candles.length,
      viewport,
      layout.mainPane,
      minPrice,
      maxPrice
    );
  }

  // Pine Script arka plan vurguları (bgcolor), alan dolguları (fill) ve kutular (box) — mumların arkasında
  const mainValToY = (val: number) =>
    priceToY(val, minPrice, maxPrice, layout.mainPane, viewport.logScale);
  for (const script of visiblePineOverlays) {
    drawPineBgColors(ctx, script, startIndex, endIndex, candles.length, viewport, layout.mainPane);
    drawPineFills(
      ctx,
      script,
      startIndex,
      endIndex,
      candles.length,
      viewport,
      layout.mainPane,
      mainValToY
    );
    drawPineBoxes(
      ctx,
      script.boxes,
      candles,
      stepSeconds,
      viewport,
      layout.mainPane,
      mainValToY
    );
  }

  // Seçili Grafik Stiline Göre Fiyat Serisi
  if (chartStyle === ChartStyle.LINE || chartStyle === ChartStyle.AREA) {
    drawPriceLineOrArea(
      ctx,
      candles,
      startIndex,
      endIndex,
      viewport,
      layout.mainPane,
      minPrice,
      maxPrice,
      chartStyle === ChartStyle.AREA
    );
  } else {
    const goldBullVisible = isVisible(IndicatorId.GOLD_CANDLE);
    const goldBearVisible = isVisible(IndicatorId.GOLD_CANDLE_BEAR);
    const hasBarColorOverrides =
      goldBullVisible || goldBearVisible || visiblePineBarColorScripts.length > 0;
    const resolveBarColor = hasBarColorOverrides
      ? (barIndex: number): BarColorOverride | null => {
          let override: BarColorOverride | null = null;
          if (goldBullVisible || goldBearVisible) {
            const bar = candles[barIndex];
            const rvol = indicatorSeries.rvol20[barIndex];
            const isHighRvol =
              bar !== undefined &&
              rvol !== null &&
              rvol !== undefined &&
              Number.isFinite(rvol) &&
              rvol >= INDICATOR_PERIODS.RVOL_EXTREME_THRESHOLD;
            if (isHighRvol) {
              if (goldBullVisible && bar.close > bar.open) {
                override = {
                  body: GOLD_CANDLE_STYLE.BODY,
                  wick: GOLD_CANDLE_STYLE.WICK,
                  border: GOLD_CANDLE_STYLE.BORDER,
                  glow: GOLD_CANDLE_STYLE.GLOW,
                };
              } else if (goldBearVisible && bar.close < bar.open) {
                override = {
                  body: GOLD_CANDLE_BEAR_STYLE.BODY,
                  wick: GOLD_CANDLE_BEAR_STYLE.WICK,
                  border: GOLD_CANDLE_BEAR_STYLE.BORDER,
                  glow: GOLD_CANDLE_BEAR_STYLE.GLOW,
                };
              }
            }
          }
          // Pine Script barcolor() çıktıları son eklenen öncelikli olacak şekilde uygulanır
          for (const script of visiblePineBarColorScripts) {
            for (const bc of script.barcolors) {
              const pineColor = bc.colors[barIndex];
              if (pineColor) {
                if (isGoldToneHex(pineColor)) {
                  override = {
                    body: pineColor,
                    wick: GOLD_CANDLE_STYLE.WICK,
                    border: GOLD_CANDLE_STYLE.BORDER,
                    glow: GOLD_CANDLE_STYLE.GLOW,
                  };
                } else if (isGoldBearToneHex(pineColor)) {
                  override = {
                    body: pineColor,
                    wick: GOLD_CANDLE_BEAR_STYLE.WICK,
                    border: GOLD_CANDLE_BEAR_STYLE.BORDER,
                    glow: GOLD_CANDLE_BEAR_STYLE.GLOW,
                  };
                } else {
                  override = { body: pineColor, wick: pineColor };
                }
              }
            }
          }
          return override;
        }
      : null;

    drawCandlesticks(
      ctx,
      candles,
      startIndex,
      endIndex,
      viewport,
      layout.mainPane,
      minPrice,
      maxPrice,
      chartStyle === ChartStyle.HOLLOW,
      resolveBarColor
    );
  }

  // Mumların üzerinde çizilen trend / ortalama üst katman göstergeleri
  if (isVisible(IndicatorId.EMA9)) {
    drawLineSeries(
      ctx,
      indicatorSeries.ema9,
      INDICATOR_MAP[IndicatorId.EMA9].color,
      1.4,
      startIndex,
      endIndex,
      candles.length,
      viewport,
      layout.mainPane,
      minPrice,
      maxPrice
    );
  }
  if (isVisible(IndicatorId.EMA20)) {
    drawLineSeries(
      ctx,
      indicatorSeries.ema20,
      INDICATOR_MAP[IndicatorId.EMA20].color,
      1.5,
      startIndex,
      endIndex,
      candles.length,
      viewport,
      layout.mainPane,
      minPrice,
      maxPrice
    );
  }
  if (isVisible(IndicatorId.EMA50)) {
    drawLineSeries(
      ctx,
      indicatorSeries.ema50,
      INDICATOR_MAP[IndicatorId.EMA50].color,
      1.5,
      startIndex,
      endIndex,
      candles.length,
      viewport,
      layout.mainPane,
      minPrice,
      maxPrice
    );
  }
  if (isVisible(IndicatorId.EMA100)) {
    drawLineSeries(
      ctx,
      indicatorSeries.ema100,
      INDICATOR_MAP[IndicatorId.EMA100].color,
      1.5,
      startIndex,
      endIndex,
      candles.length,
      viewport,
      layout.mainPane,
      minPrice,
      maxPrice
    );
  }
  if (isVisible(IndicatorId.SMA200)) {
    drawLineSeries(
      ctx,
      indicatorSeries.sma200,
      INDICATOR_MAP[IndicatorId.SMA200].color,
      1.75,
      startIndex,
      endIndex,
      candles.length,
      viewport,
      layout.mainPane,
      minPrice,
      maxPrice
    );
  }
  if (isVisible(IndicatorId.VWAP)) {
    drawLineSeries(
      ctx,
      indicatorSeries.vwap,
      INDICATOR_MAP[IndicatorId.VWAP].color,
      1.75,
      startIndex,
      endIndex,
      candles.length,
      viewport,
      layout.mainPane,
      minPrice,
      maxPrice
    );
  }
  if (isVisible(IndicatorId.SUPERTREND)) {
    drawSupertrendSeries(
      ctx,
      indicatorSeries.supertrend,
      startIndex,
      endIndex,
      candles.length,
      viewport,
      layout.mainPane,
      minPrice,
      maxPrice
    );
  }
  if (isVisible(IndicatorId.PSAR)) {
    drawPsarDots(
      ctx,
      indicatorSeries.psar,
      INDICATOR_MAP[IndicatorId.PSAR].color,
      startIndex,
      endIndex,
      candles.length,
      viewport,
      layout.mainPane,
      minPrice,
      maxPrice
    );
  }

  // Pine Script üst katman çizgileri, yatay seviyeleri, line/label nesneleri ve AL/SAT işaretleri
  for (const script of visiblePineOverlays) {
    drawPineHlines(ctx, script.hlines, layout.mainPane, mainValToY);
    drawPinePlots(
      ctx,
      script.plots,
      startIndex,
      endIndex,
      candles.length,
      viewport,
      layout.mainPane,
      mainValToY,
      null
    );
    drawPineLines(
      ctx,
      script.lines,
      candles,
      stepSeconds,
      viewport,
      layout.mainPane,
      mainValToY
    );
    drawPineShapes(
      ctx,
      script.shapes,
      candles,
      startIndex,
      endIndex,
      viewport,
      layout.mainPane,
      mainValToY,
      true
    );
    drawPineLabels(
      ctx,
      script.labels,
      candles,
      stepSeconds,
      viewport,
      layout.mainPane,
      mainValToY
    );
  }

  // Son kapanış fiyatının yatay kesikli kılavuz çizgisi
  const lastCandle = candles[candles.length - 1];
  const lastY = snapPx(
    priceToY(lastCandle.close, minPrice, maxPrice, layout.mainPane, viewport.logScale)
  );
  const lastColor = lastCandle.close >= lastCandle.open ? TV_COLORS.BULL : TV_COLORS.BEAR;
  ctx.save();
  ctx.strokeStyle = hexToRgba(lastColor, 0.45);
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(0, lastY);
  ctx.lineTo(layout.mainPane.width, lastY);
  ctx.stroke();
  ctx.restore();

  // Çizim nesneleri
  if (drawingsVisible) {
    for (const drawing of drawings) {
      drawSingleObject(
        ctx,
        drawing,
        drawing.id === selectedDrawingId,
        candles.length,
        viewport,
        layout,
        minPrice,
        maxPrice,
        priceDecimals,
        currencySymbol
      );
    }
    if (draftDrawing) {
      drawSingleObject(
        ctx,
        draftDrawing,
        true,
        candles.length,
        viewport,
        layout,
        minPrice,
        maxPrice,
        priceDecimals,
        currencySymbol
      );
    }
  }

  // TradingView Ölçüm Cetveli (Shift + Tık veya Cetvel aracı)
  if (measureOverlay) {
    drawMeasureOverlay(
      ctx,
      measureOverlay,
      candles.length,
      viewport,
      layout,
      minPrice,
      maxPrice,
      timeframe,
      priceDecimals,
      currencySymbol
    );
  }

  // Mıknatıs yapışma göstergesi
  if (magnetSnap && magnetSnap.snapped) {
    drawMagnetIndicator(ctx, magnetSnap);
  }

  ctx.restore();
  }

  // 2. Dinamik Alt Paneller (Hacim, RSI, MACD, StochRSI, OBV, ATR, CCI, MFI, ADX + Pine Alt Panelleri)
  const subPaneScales = new Map<string, SubPaneScale>();
  for (const subPane of layout.subPanes) {
    if (subPane.rect.height <= 4) continue;
    const scale = drawDynamicSubPane(
      ctx,
      subPane,
      candles,
      indicatorSeries,
      startIndex,
      endIndex,
      viewport,
      timeTicks
    );
    if (scale) {
      subPaneScales.set(subPane.id, scale);
    }
  }

  for (const pineSub of layout.pineSubPanes) {
    if (pineSub.rect.height <= 4) continue;
    const script = pineById.get(pineSub.scriptId);
    if (!script) continue;
    const scale = drawPineSubPane(
      ctx,
      pineSub,
      script,
      candles,
      stepSeconds,
      startIndex,
      endIndex,
      viewport,
      timeTicks,
      crosshair.hoveredIndex
    );
    if (scale) {
      subPaneScales.set(`pine:${pineSub.scriptId}`, scale);
    }
  }

  // Dikey çizgileri alt paneller boyunca da uzat (TradingView davranışı)
  if (drawingsVisible) {
    const allDrw = draftDrawing ? [...drawings, draftDrawing] : drawings;
    for (const d of allDrw) {
      if (d.type !== DrawingToolType.VERTICAL) continue;
      const vx = snapPx(indexToX(d.index, candles.length, viewport, layout.mainPane.width));
      if (vx < 0 || vx > layout.mainPane.width) continue;
      ctx.save();
      ctx.strokeStyle = d.color;
      ctx.lineWidth = d.lineWidth;
      if (d.lineStyle === LineStyle.DASHED) ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(vx, layout.mainPane.height);
      ctx.lineTo(vx, layout.height - layout.timeAxisHeight);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 3.5. Çubuk Tekrarı (Bar Replay) Kesim Noktası Seçim Maskesi (Ana grafik + tüm alt paneller)
  if (
    replaySelectIndex !== null &&
    replaySelectIndex !== undefined &&
    replaySelectIndex >= 0 &&
    replaySelectIndex < candles.length
  ) {
    drawReplayCutOverlay(ctx, layout, candles, viewport, timeframe, replaySelectIndex);
  }

  // 4. Artı İşareti (Crosshair)
  if (crosshair.visible) {
    drawCrosshairLines(ctx, layout, crosshair);
  }

  // 5. Panel ayırıcı sınırları
  drawPaneDividers(ctx, layout);

  // 6. Sağ Fiyat / Değer Ekseni
  drawRightAxis(
    ctx,
    layout,
    candles,
    viewport,
    minPrice,
    maxPrice,
    percentBasePrice,
    priceTicks,
    subPaneScales,
    drawingsVisible ? drawings : [],
    draftDrawing,
    crosshair,
    priceDecimals
  );

  // 7. Alt Zaman Ekseni
  drawBottomTimeAxis(
    ctx,
    layout,
    candles,
    viewport,
    timeframe,
    timeTicks,
    drawingsVisible ? drawings : [],
    crosshair
  );
}

function clipRect(ctx: CanvasRenderingContext2D, rect: PanelRect): void {
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.width, rect.height);
  ctx.clip();
}

function computeTimeTickIndices(
  candles: ReadonlyArray<Candle>,
  viewport: ViewportState,
  plotWidth: number
): ReadonlyArray<number> {
  const minLabelSpacingPx = 96;
  const barStep = Math.max(1, Math.ceil(minLabelSpacingPx / Math.max(1, viewport.candleSpacing)));

  const rawStart = Math.max(0, Math.floor(xToIndex(0, candles.length, viewport, plotWidth)));
  const rawEnd = Math.min(
    candles.length - 1,
    Math.ceil(xToIndex(plotWidth, candles.length, viewport, plotWidth))
  );

  const alignedStart = Math.ceil(rawStart / barStep) * barStep;
  const indices: number[] = [];
  for (let i = alignedStart; i <= rawEnd; i += barStep) {
    indices.push(i);
  }
  return indices;
}

function drawMainGrid(
  ctx: CanvasRenderingContext2D,
  layout: ChartLayout,
  candleCount: number,
  viewport: ViewportState,
  minPrice: number,
  maxPrice: number,
  priceTicks: ReadonlyArray<number>,
  timeTicks: ReadonlyArray<number>
): void {
  ctx.strokeStyle = TV_COLORS.GRID_LINE;
  ctx.lineWidth = 1;

  ctx.beginPath();
  for (const tick of priceTicks) {
    const y = snapPx(priceToY(tick, minPrice, maxPrice, layout.mainPane, viewport.logScale));
    ctx.moveTo(0, y);
    ctx.lineTo(layout.mainPane.width, y);
  }

  for (const idx of timeTicks) {
    const x = snapPx(indexToX(idx, candleCount, viewport, layout.mainPane.width));
    ctx.moveTo(x, 0);
    ctx.lineTo(x, layout.mainPane.height);
  }
  ctx.stroke();
}

interface BarColorOverride {
  readonly body: string;
  readonly wick: string;
  readonly border?: string;
  readonly glow?: string;
}

const GOLD_HEX_SET = new Set([
  '#f5b800',
  '#ffd700',
  '#ffd54f',
  '#fbbf24',
  '#f59e0b',
  '#eab308',
  '#facc15',
  'gold',
]);

const GOLD_BEAR_HEX_SET = new Set([
  '#e040fb',
  '#d946ef',
  '#ea80fc',
  '#c026d3',
  '#ec4899',
  'fuchsia',
  'magenta',
]);

function isGoldToneHex(color: string): boolean {
  return GOLD_HEX_SET.has(color.trim().toLowerCase());
}

function isGoldBearToneHex(color: string): boolean {
  return GOLD_BEAR_HEX_SET.has(color.trim().toLowerCase());
}

function drawCandlesticks(
  ctx: CanvasRenderingContext2D,
  candles: ReadonlyArray<Candle>,
  startIndex: number,
  endIndex: number,
  viewport: ViewportState,
  pane: PanelRect,
  minPrice: number,
  maxPrice: number,
  hollowBull: boolean,
  resolveBarColor: ((barIndex: number) => BarColorOverride | null) | null
): void {
  const candleWidth = Math.max(1, Math.floor(viewport.candleSpacing * 0.72));
  const halfWidth = Math.floor(candleWidth / 2);

  for (let i = startIndex; i <= endIndex; i++) {
    const c = candles[i];
    const centerX = Math.round(indexToX(i, candles.length, viewport, pane.width));
    const wickX = centerX + 0.5;

    const openY = priceToY(c.open, minPrice, maxPrice, pane, viewport.logScale);
    const closeY = priceToY(c.close, minPrice, maxPrice, pane, viewport.logScale);
    const highY = priceToY(c.high, minPrice, maxPrice, pane, viewport.logScale);
    const lowY = priceToY(c.low, minPrice, maxPrice, pane, viewport.logScale);

    const isBull = c.close >= c.open;
    const defaultColor = isBull ? TV_COLORS.BULL : TV_COLORS.BEAR;
    const override = resolveBarColor ? resolveBarColor(i) : null;
    const bodyColor = override ? override.body : defaultColor;
    const wickColor = override ? override.wick : defaultColor;

    const bodyTop = Math.round(Math.min(openY, closeY));
    const bodyBottom = Math.round(Math.max(openY, closeY));
    const bodyHeight = Math.max(1, bodyBottom - bodyTop);

    // Gold Mum vurgusu için hafif dış parlama halesi (yüksek hacimli mumları anında öne çıkarır)
    if (override?.glow && candleWidth >= 3) {
      ctx.fillStyle = override.glow;
      ctx.fillRect(
        centerX - halfWidth - 1,
        bodyTop - 1,
        candleWidth + 2,
        bodyHeight + 2
      );
    }

    ctx.strokeStyle = wickColor;
    ctx.lineWidth = 1;

    if (hollowBull && isBull && candleWidth >= 4 && !override?.border) {
      // İçi boş yükseliş mumu: fitilleri gövdenin içinden geçirme
      ctx.beginPath();
      ctx.moveTo(wickX, Math.round(highY));
      ctx.lineTo(wickX, bodyTop);
      ctx.moveTo(wickX, bodyBottom);
      ctx.lineTo(wickX, Math.round(lowY));
      ctx.stroke();

      ctx.strokeStyle = bodyColor;
      ctx.strokeRect(
        centerX - halfWidth + 0.5,
        bodyTop + 0.5,
        Math.max(1, candleWidth - 1),
        Math.max(1, bodyHeight - 1)
      );
    } else {
      ctx.beginPath();
      ctx.moveTo(wickX, Math.round(highY));
      ctx.lineTo(wickX, Math.round(lowY));
      ctx.stroke();

      ctx.fillStyle = bodyColor;
      if (candleWidth <= 2) {
        ctx.fillRect(centerX, bodyTop, 1, bodyHeight);
      } else {
        ctx.fillRect(centerX - halfWidth, bodyTop, candleWidth, bodyHeight);
        if (override?.border && candleWidth >= 4) {
          ctx.strokeStyle = override.border;
          ctx.lineWidth = 1;
          ctx.strokeRect(
            centerX - halfWidth + 0.5,
            bodyTop + 0.5,
            Math.max(1, candleWidth - 1),
            Math.max(1, bodyHeight - 1)
          );
        }
      }
    }
  }
}

function drawPriceLineOrArea(
  ctx: CanvasRenderingContext2D,
  candles: ReadonlyArray<Candle>,
  startIndex: number,
  endIndex: number,
  viewport: ViewportState,
  pane: PanelRect,
  minPrice: number,
  maxPrice: number,
  fillArea: boolean
): void {
  const from = Math.max(0, startIndex - 1);
  const to = Math.min(candles.length - 1, endIndex + 1);
  if (to <= from) return;

  const pts: Array<{ x: number; y: number }> = [];
  for (let i = from; i <= to; i++) {
    pts.push({
      x: indexToX(i, candles.length, viewport, pane.width),
      y: priceToY(candles[i].close, minPrice, maxPrice, pane, viewport.logScale),
    });
  }

  ctx.save();
  if (fillArea) {
    const grad = ctx.createLinearGradient(0, pane.y, 0, pane.y + pane.height);
    grad.addColorStop(0, 'rgba(41, 98, 255, 0.28)');
    grad.addColorStop(1, 'rgba(41, 98, 255, 0.01)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.lineTo(pts[pts.length - 1].x, pane.y + pane.height);
    ctx.lineTo(pts[0].x, pane.y + pane.height);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = TV_COLORS.ACCENT;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
  ctx.restore();
}

function drawLineSeries(
  ctx: CanvasRenderingContext2D,
  series: ReadonlyArray<number | null>,
  color: string,
  lineWidth: number,
  startIndex: number,
  endIndex: number,
  candleCount: number,
  viewport: ViewportState,
  pane: PanelRect,
  minPrice: number,
  maxPrice: number
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.beginPath();

  let started = false;
  const from = Math.max(0, startIndex - 1);
  const to = Math.min(series.length - 1, endIndex + 1);

  for (let i = from; i <= to; i++) {
    const val = series[i];
    if (val === null || !Number.isFinite(val)) {
      started = false;
      continue;
    }
    const x = indexToX(i, candleCount, viewport, pane.width);
    const y = priceToY(val, minPrice, maxPrice, pane, viewport.logScale);
    if (!started) {
      ctx.moveTo(x, y);
      started = true;
    } else {
      ctx.lineTo(x, y);
    }
  }
  ctx.stroke();
  ctx.restore();
}

function drawBollingerBands(
  ctx: CanvasRenderingContext2D,
  bollinger: ReadonlyArray<{ upper: number | null; middle: number | null; lower: number | null }>,
  startIndex: number,
  endIndex: number,
  candleCount: number,
  viewport: ViewportState,
  pane: PanelRect,
  minPrice: number,
  maxPrice: number
): void {
  const from = Math.max(0, startIndex - 1);
  const to = Math.min(bollinger.length - 1, endIndex + 1);

  const upperPoints: Array<{ x: number; y: number }> = [];
  const lowerPoints: Array<{ x: number; y: number }> = [];
  const midPoints: Array<{ x: number; y: number }> = [];

  for (let i = from; i <= to; i++) {
    const pt = bollinger[i];
    if (pt.upper === null || pt.lower === null || pt.middle === null) continue;
    const x = indexToX(i, candleCount, viewport, pane.width);
    upperPoints.push({ x, y: priceToY(pt.upper, minPrice, maxPrice, pane, viewport.logScale) });
    lowerPoints.push({ x, y: priceToY(pt.lower, minPrice, maxPrice, pane, viewport.logScale) });
    midPoints.push({ x, y: priceToY(pt.middle, minPrice, maxPrice, pane, viewport.logScale) });
  }

  if (upperPoints.length < 2) return;

  ctx.save();
  ctx.fillStyle = TV_COLORS.BB_FILL;
  ctx.beginPath();
  ctx.moveTo(upperPoints[0].x, upperPoints[0].y);
  for (let i = 1; i < upperPoints.length; i++) ctx.lineTo(upperPoints[i].x, upperPoints[i].y);
  for (let i = lowerPoints.length - 1; i >= 0; i--) ctx.lineTo(lowerPoints[i].x, lowerPoints[i].y);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = TV_COLORS.BB_LINE;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(upperPoints[0].x, upperPoints[0].y);
  for (let i = 1; i < upperPoints.length; i++) ctx.lineTo(upperPoints[i].x, upperPoints[i].y);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(lowerPoints[0].x, lowerPoints[0].y);
  for (let i = 1; i < lowerPoints.length; i++) ctx.lineTo(lowerPoints[i].x, lowerPoints[i].y);
  ctx.stroke();

  ctx.strokeStyle = TV_COLORS.BB_MID;
  ctx.lineWidth = 1.1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(midPoints[0].x, midPoints[0].y);
  for (let i = 1; i < midPoints.length; i++) ctx.lineTo(midPoints[i].x, midPoints[i].y);
  ctx.stroke();
  ctx.restore();
}

function drawDonchianChannels(
  ctx: CanvasRenderingContext2D,
  donchian: ReadonlyArray<DonchianPoint>,
  startIndex: number,
  endIndex: number,
  candleCount: number,
  viewport: ViewportState,
  pane: PanelRect,
  minPrice: number,
  maxPrice: number
): void {
  const from = Math.max(0, startIndex - 1);
  const to = Math.min(donchian.length - 1, endIndex + 1);
  const upperPts: Array<{ x: number; y: number }> = [];
  const lowerPts: Array<{ x: number; y: number }> = [];
  const midPts: Array<{ x: number; y: number }> = [];

  for (let i = from; i <= to; i++) {
    const pt = donchian[i];
    if (pt.upper === null || pt.lower === null || pt.middle === null) continue;
    const x = indexToX(i, candleCount, viewport, pane.width);
    upperPts.push({ x, y: priceToY(pt.upper, minPrice, maxPrice, pane, viewport.logScale) });
    lowerPts.push({ x, y: priceToY(pt.lower, minPrice, maxPrice, pane, viewport.logScale) });
    midPts.push({ x, y: priceToY(pt.middle, minPrice, maxPrice, pane, viewport.logScale) });
  }
  if (upperPts.length < 2) return;

  ctx.save();
  ctx.fillStyle = 'rgba(96, 165, 250, 0.06)';
  ctx.beginPath();
  ctx.moveTo(upperPts[0].x, upperPts[0].y);
  for (let i = 1; i < upperPts.length; i++) ctx.lineTo(upperPts[i].x, upperPts[i].y);
  for (let i = lowerPts.length - 1; i >= 0; i--) ctx.lineTo(lowerPts[i].x, lowerPts[i].y);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#60a5fa';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(upperPts[0].x, upperPts[0].y);
  for (let i = 1; i < upperPts.length; i++) ctx.lineTo(upperPts[i].x, upperPts[i].y);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(lowerPts[0].x, lowerPts[0].y);
  for (let i = 1; i < lowerPts.length; i++) ctx.lineTo(lowerPts[i].x, lowerPts[i].y);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(96, 165, 250, 0.55)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(midPts[0].x, midPts[0].y);
  for (let i = 1; i < midPts.length; i++) ctx.lineTo(midPts[i].x, midPts[i].y);
  ctx.stroke();
  ctx.restore();
}

function drawIchimokuCloud(
  ctx: CanvasRenderingContext2D,
  ichimoku: ReadonlyArray<IchimokuPoint>,
  startIndex: number,
  endIndex: number,
  candleCount: number,
  viewport: ViewportState,
  pane: PanelRect,
  minPrice: number,
  maxPrice: number
): void {
  const from = Math.max(0, startIndex - 1);
  const to = Math.min(ichimoku.length - 1, endIndex + 1);

  ctx.save();
  // Kumo bulutunu segment bazında boya (Span A >= Span B yeşil, aksi kırmızı)
  for (let i = from; i < to; i++) {
    const a = ichimoku[i];
    const b = ichimoku[i + 1];
    if (
      a.spanA === null ||
      a.spanB === null ||
      b.spanA === null ||
      b.spanB === null
    ) {
      continue;
    }
    const x1 = indexToX(i, candleCount, viewport, pane.width);
    const x2 = indexToX(i + 1, candleCount, viewport, pane.width);
    const ya1 = priceToY(a.spanA, minPrice, maxPrice, pane, viewport.logScale);
    const yb1 = priceToY(a.spanB, minPrice, maxPrice, pane, viewport.logScale);
    const ya2 = priceToY(b.spanA, minPrice, maxPrice, pane, viewport.logScale);
    const yb2 = priceToY(b.spanB, minPrice, maxPrice, pane, viewport.logScale);

    const isBull = a.spanA + b.spanA >= a.spanB + b.spanB;
    ctx.fillStyle = isBull ? 'rgba(38, 166, 154, 0.14)' : 'rgba(239, 83, 80, 0.14)';
    ctx.beginPath();
    ctx.moveTo(x1, ya1);
    ctx.lineTo(x2, ya2);
    ctx.lineTo(x2, yb2);
    ctx.lineTo(x1, yb1);
    ctx.closePath();
    ctx.fill();
  }

  // Span A, Span B, Tenkan (conversion), Kijun (base) çizgileri
  const spanASeries = ichimoku.map((p) => p.spanA);
  const spanBSeries = ichimoku.map((p) => p.spanB);
  const convSeries = ichimoku.map((p) => p.conversion);
  const baseSeries = ichimoku.map((p) => p.base);

  drawLineSeries(ctx, spanASeries, 'rgba(38, 166, 154, 0.65)', 1, startIndex, endIndex, candleCount, viewport, pane, minPrice, maxPrice);
  drawLineSeries(ctx, spanBSeries, 'rgba(239, 83, 80, 0.65)', 1, startIndex, endIndex, candleCount, viewport, pane, minPrice, maxPrice);
  drawLineSeries(ctx, convSeries, '#2962ff', 1.35, startIndex, endIndex, candleCount, viewport, pane, minPrice, maxPrice);
  drawLineSeries(ctx, baseSeries, '#ef5350', 1.35, startIndex, endIndex, candleCount, viewport, pane, minPrice, maxPrice);
  ctx.restore();
}

function drawSupertrendSeries(
  ctx: CanvasRenderingContext2D,
  supertrend: ReadonlyArray<SupertrendPoint>,
  startIndex: number,
  endIndex: number,
  candleCount: number,
  viewport: ViewportState,
  pane: PanelRect,
  minPrice: number,
  maxPrice: number
): void {
  const from = Math.max(0, startIndex - 1);
  const to = Math.min(supertrend.length - 1, endIndex + 1);

  ctx.save();
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  let activeDir: 'up' | 'down' | null = null;
  let pathOpen = false;

  const flush = () => {
    if (pathOpen) {
      ctx.stroke();
      pathOpen = false;
    }
  };

  for (let i = from; i <= to; i++) {
    const pt = supertrend[i];
    if (pt.value === null || pt.direction === null || !Number.isFinite(pt.value)) {
      flush();
      activeDir = null;
      continue;
    }
    const x = indexToX(i, candleCount, viewport, pane.width);
    const y = priceToY(pt.value, minPrice, maxPrice, pane, viewport.logScale);

    if (pt.direction !== activeDir) {
      flush();
      activeDir = pt.direction;
      ctx.strokeStyle = activeDir === 'up' ? TV_COLORS.BULL : TV_COLORS.BEAR;
      ctx.beginPath();
      ctx.moveTo(x, y);
      pathOpen = true;
    } else {
      ctx.lineTo(x, y);
    }
  }
  flush();
  ctx.restore();
}

function drawPsarDots(
  ctx: CanvasRenderingContext2D,
  psar: ReadonlyArray<number | null>,
  color: string,
  startIndex: number,
  endIndex: number,
  candleCount: number,
  viewport: ViewportState,
  pane: PanelRect,
  minPrice: number,
  maxPrice: number
): void {
  const from = Math.max(0, startIndex);
  const to = Math.min(psar.length - 1, endIndex);
  const radius = Math.max(1.5, Math.min(2.6, viewport.candleSpacing * 0.18));

  ctx.save();
  ctx.fillStyle = color;
  for (let i = from; i <= to; i++) {
    const val = psar[i];
    if (val === null || !Number.isFinite(val)) continue;
    const x = indexToX(i, candleCount, viewport, pane.width);
    const y = priceToY(val, minPrice, maxPrice, pane, viewport.logScale);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFvgZones(
  ctx: CanvasRenderingContext2D,
  zones: ReadonlyArray<FvgZone>,
  startIndex: number,
  endIndex: number,
  candleCount: number,
  viewport: ViewportState,
  pane: PanelRect,
  minPrice: number,
  maxPrice: number
): void {
  if (zones.length === 0) return;

  ctx.save();
  for (const zone of zones) {
    if (zone.endIndex < startIndex - 2 || zone.startIndex > endIndex + 2) continue;
    const x1 = indexToX(zone.startIndex, candleCount, viewport, pane.width);
    const x2 = indexToX(zone.endIndex, candleCount, viewport, pane.width);
    const yTop = priceToY(zone.top, minPrice, maxPrice, pane, viewport.logScale);
    const yBottom = priceToY(zone.bottom, minPrice, maxPrice, pane, viewport.logScale);

    const rx = Math.min(x1, x2);
    const rw = Math.max(4, Math.abs(x2 - x1));
    const ry = Math.min(yTop, yBottom);
    const rh = Math.max(2, Math.abs(yBottom - yTop));

    const isBull = zone.direction === 'bullish';
    ctx.fillStyle = isBull ? 'rgba(38, 166, 154, 0.14)' : 'rgba(239, 83, 80, 0.14)';
    ctx.strokeStyle = isBull ? 'rgba(38, 166, 154, 0.45)' : 'rgba(239, 83, 80, 0.45)';
    ctx.lineWidth = 1;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeRect(snapPx(rx), snapPx(ry), rw, rh);
  }
  ctx.restore();
}

function drawSingleObject(
  ctx: CanvasRenderingContext2D,
  drawing: DrawingObject,
  isSelected: boolean,
  candleCount: number,
  viewport: ViewportState,
  layout: ChartLayout,
  minPrice: number,
  maxPrice: number,
  priceDecimals?: number,
  currencySymbol: string = '₺'
): void {
  const pane = layout.mainPane;
  const toX = (idx: number) => indexToX(idx, candleCount, viewport, pane.width);
  const toY = (p: number) => priceToY(p, minPrice, maxPrice, pane, viewport.logScale);

  ctx.save();
  ctx.strokeStyle = drawing.color;
  ctx.lineWidth = drawing.lineWidth;
  if (drawing.lineStyle === LineStyle.DASHED) {
    ctx.setLineDash([6, 4]);
  }

  switch (drawing.type) {
    case DrawingToolType.TRENDLINE: {
      const x1 = toX(drawing.p1.index);
      const y1 = toY(drawing.p1.price);
      const x2 = toX(drawing.p2.index);
      const y2 = toY(drawing.p2.price);

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      if (isSelected) {
        const pct = ((drawing.p2.price - drawing.p1.price) / Math.max(0.01, drawing.p1.price)) * 100;
        const bars = Math.round(Math.abs(drawing.p2.index - drawing.p1.index));
        const info = `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}% (${bars} mum)`;
        ctx.setLineDash([]);
        ctx.font = FONT_MONO_10;
        const tw = ctx.measureText(info).width + 10;
        const midX = (x1 + x2) / 2;
        const midY = (y1 + y2) / 2 - 18;
        ctx.fillStyle = TV_COLORS.BG_PANEL;
        ctx.fillRect(midX - tw / 2, midY - 10, tw, 18);
        ctx.strokeStyle = drawing.color;
        ctx.lineWidth = 1;
        ctx.strokeRect(midX - tw / 2, midY - 10, tw, 18);
        ctx.fillStyle = TV_COLORS.TEXT_BRIGHT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(info, midX, midY - 1);
      }
      break;
    }

    case DrawingToolType.RAY: {
      const x1 = toX(drawing.p1.index);
      const y1 = toY(drawing.p1.price);
      const x2 = toX(drawing.p2.index);
      const y2 = toY(drawing.p2.price);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      if (len > 0.5) {
        const extend = Math.max(pane.width, pane.height) * 2.5;
        ctx.lineTo(x1 + (dx / len) * extend, y1 + (dy / len) * extend);
      } else {
        ctx.lineTo(x2, y2);
      }
      ctx.stroke();
      break;
    }

    case DrawingToolType.HORIZONTAL: {
      const y = snapPx(toY(drawing.price));
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(pane.width, y);
      ctx.stroke();
      break;
    }

    case DrawingToolType.VERTICAL: {
      const x = snapPx(toX(drawing.index));
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, pane.height);
      ctx.stroke();
      break;
    }

    case DrawingToolType.CHANNEL: {
      const x1 = toX(drawing.p1.index);
      const y1 = toY(drawing.p1.price);
      const x2 = toX(drawing.p2.index);
      const y2 = toY(drawing.p2.price);
      const y1b = toY(drawing.p1.price + drawing.priceOffset);
      const y2b = toY(drawing.p2.price + drawing.priceOffset);

      ctx.save();
      ctx.fillStyle = hexToRgba(drawing.color, 0.12);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2b);
      ctx.lineTo(x1, y1b);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.moveTo(x1, y1b);
      ctx.lineTo(x2, y2b);
      ctx.stroke();

      ctx.save();
      ctx.strokeStyle = hexToRgba(drawing.color, 0.55);
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x1, (y1 + y1b) / 2);
      ctx.lineTo(x2, (y2 + y2b) / 2);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case DrawingToolType.FIBONACCI: {
      const x1 = toX(drawing.p1.index);
      const y1 = toY(drawing.p1.price);
      const x2 = toX(drawing.p2.index);
      const y2 = toY(drawing.p2.price);
      const { drawLeftX, drawRightX } = computeFibonacciHorizontalBounds(
        x1,
        x2,
        pane,
        drawing
      );
      const drawWidth = Math.max(1, drawRightX - drawLeftX);
      const showBackground = drawing.showBackground !== false;
      const showPrices = drawing.showPrices !== false;
      const labelPos = drawing.labelPosition === 'right' ? 'right' : 'left';

      // Çapraz trend kılavuzu (her zaman p1 -> p2 arasında kalır, TradingView standardı)
      ctx.save();
      ctx.strokeStyle = 'rgba(149, 152, 161, 0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();

      const computedLevels = computeFibonacciLevelPrices(drawing).map((lvl) => ({
        ...lvl,
        y: toY(lvl.price),
      }));

      // Opsiyonel yarı saydam seviye arası dolgular (sağa/sola uzatma sınırını takip eder)
      if (showBackground) {
        for (let i = 0; i < computedLevels.length - 1; i++) {
          const curr = computedLevels[i];
          const next = computedLevels[i + 1];
          ctx.fillStyle = curr.fill;
          ctx.fillRect(
            drawLeftX,
            Math.min(curr.y, next.y),
            drawWidth,
            Math.abs(next.y - curr.y)
          );
        }
      }

      ctx.font = FONT_MONO_10;
      ctx.textBaseline = 'bottom';

      // Sağa veya sola uzatıldığında grafik kaydırılsa bile etiketler görünür alanda okunur kalır
      const visibleLeftX = Math.max(pane.x, drawLeftX);
      const visibleRightX = Math.min(pane.x + pane.width, drawRightX);
      const labelX =
        labelPos === 'right' ? visibleRightX - 8 : visibleLeftX + 6;
      const shouldDrawLabel = visibleRightX - visibleLeftX >= 28;

      for (const lvl of computedLevels) {
        const ly = snapPx(lvl.y);
        const isGolden = lvl.ratio === 0.618 || lvl.ratio === 0.5;
        ctx.save();
        ctx.strokeStyle = lvl.color;
        ctx.lineWidth = isGolden
          ? Math.max(1.5, drawing.lineWidth)
          : Math.max(1, drawing.lineWidth * 0.65);
        if (drawing.lineStyle === LineStyle.DASHED) ctx.setLineDash([5, 3]);
        ctx.beginPath();
        ctx.moveTo(drawLeftX, ly);
        ctx.lineTo(drawRightX, ly);
        ctx.stroke();

        if (shouldDrawLabel) {
          ctx.fillStyle = lvl.color;
          ctx.textAlign = labelPos === 'right' ? 'right' : 'left';
          const text = showPrices
            ? `${lvl.label} (${currencySymbol}${formatTryPrice(lvl.price, priceDecimals)})`
            : lvl.label;
          ctx.fillText(text, labelX, ly - 3);
        }
        ctx.restore();
      }
      break;
    }

    case DrawingToolType.RECTANGLE: {
      const x1 = toX(drawing.p1.index);
      const y1 = toY(drawing.p1.price);
      const x2 = toX(drawing.p2.index);
      const y2 = toY(drawing.p2.price);

      const rx = Math.min(x1, x2);
      const ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1);
      const rh = Math.abs(y2 - y1);

      ctx.fillStyle = hexToRgba(drawing.color, 0.16);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(snapPx(rx), snapPx(ry), rw, rh);
      break;
    }

    case DrawingToolType.BRUSH: {
      if (drawing.points.length < 2) break;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(toX(drawing.points[0].index), toY(drawing.points[0].price));
      for (let i = 1; i < drawing.points.length; i++) {
        ctx.lineTo(toX(drawing.points[i].index), toY(drawing.points[i].price));
      }
      ctx.stroke();
      break;
    }

    case DrawingToolType.LONG_POSITION:
    case DrawingToolType.SHORT_POSITION: {
      const x1 = toX(drawing.startIndex);
      const x2 = toX(drawing.endIndex);
      const leftX = Math.min(x1, x2);
      const boxW = Math.max(56, Math.abs(x2 - x1));
      const centerX = leftX + boxW / 2;

      const entryY = toY(drawing.entryPrice);
      const targetY = toY(drawing.targetPrice);
      const stopY = toY(drawing.stopPrice);

      const isLong = drawing.type === DrawingToolType.LONG_POSITION;
      const rewardDiff = Math.abs(drawing.targetPrice - drawing.entryPrice);
      const riskDiff = Math.max(0.00001, Math.abs(drawing.entryPrice - drawing.stopPrice));
      const rrRatio = rewardDiff / riskDiff;
      const safeEntry = Math.max(0.00001, drawing.entryPrice);
      const rewardPct = (rewardDiff / safeEntry) * 100;
      const riskPct = (riskDiff / safeEntry) * 100;

      const accountSize =
        typeof drawing.accountSize === 'number' &&
        Number.isFinite(drawing.accountSize) &&
        drawing.accountSize > 0
          ? drawing.accountSize
          : DEFAULT_POSITION_OPTIONS.accountSize;
      const riskPercent =
        typeof drawing.riskPercent === 'number' &&
        Number.isFinite(drawing.riskPercent) &&
        drawing.riskPercent > 0
          ? drawing.riskPercent
          : DEFAULT_POSITION_OPTIONS.riskPercent;
      const showStats = drawing.showStats !== false;

      const riskMoney = (accountSize * riskPercent) / 100;
      const qty = riskMoney / riskDiff;
      const rewardMoney = qty * rewardDiff;
      const fmtMoney = (val: number) =>
        val >= 1000
          ? Math.round(val).toLocaleString('tr-TR')
          : val.toLocaleString('tr-TR', { maximumFractionDigits: 2 });
      const fmtQty = (val: number) =>
        val >= 100
          ? Math.round(val).toLocaleString('tr-TR')
          : val >= 1
            ? val.toLocaleString('tr-TR', { maximumFractionDigits: 2 })
            : val.toLocaleString('tr-TR', { maximumFractionDigits: 4 });

      // Kâr Bölgesi (Yeşil)
      const profitTop = Math.min(entryY, targetY);
      const profitH = Math.abs(targetY - entryY);
      ctx.fillStyle = isSelected ? 'rgba(38, 166, 154, 0.24)' : 'rgba(38, 166, 154, 0.17)';
      ctx.fillRect(leftX, profitTop, boxW, profitH);
      ctx.strokeStyle = TV_COLORS.BULL;
      ctx.lineWidth = isSelected ? 1.25 : 1;
      ctx.setLineDash([]);
      ctx.strokeRect(snapPx(leftX), snapPx(profitTop), boxW, profitH);

      // Zarar Durdur Bölgesi (Kırmızı)
      const lossTop = Math.min(entryY, stopY);
      const lossH = Math.abs(stopY - entryY);
      ctx.fillStyle = isSelected ? 'rgba(239, 83, 80, 0.24)' : 'rgba(239, 83, 80, 0.17)';
      ctx.fillRect(leftX, lossTop, boxW, lossH);
      ctx.strokeStyle = TV_COLORS.BEAR;
      ctx.strokeRect(snapPx(leftX), snapPx(lossTop), boxW, lossH);

      // Giriş Fiyatı Çizgisi
      ctx.strokeStyle = TV_COLORS.TEXT_BRIGHT;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(leftX, snapPx(entryY));
      ctx.lineTo(leftX + boxW, snapPx(entryY));
      ctx.stroke();

      ctx.font = FONT_MONO_10;
      ctx.textBaseline = 'middle';

      const isNarrowPane = pane.width < 480;
      const pillPadX = 4;

      // Mimar Notu: Etiket kutucukları dar mobil ekranlarda fiyat ekseninin arkasına
      // kesilmesin diye yatay ve dikey olarak aktif grafik panelinin sınırlarına kilitlenir.
      const drawPill = (
        label: string,
        bg: string,
        border: string,
        textColor: string,
        py: number
      ) => {
        const rawW = ctx.measureText(label).width + 14;
        const maxAllowedW = Math.max(48, pane.width - pillPadX * 2);
        const w = Math.min(rawW, maxAllowedW);
        const h = 18;
        const minPx = pane.x + pillPadX;
        const maxPx = Math.max(minPx, pane.x + pane.width - w - pillPadX);
        const px = Math.max(minPx, Math.min(maxPx, Math.round(centerX - w / 2)));
        const minPy = pane.y + pillPadX;
        const maxPy = Math.max(minPy, pane.y + pane.height - h - pillPadX);
        const topY = Math.max(minPy, Math.min(maxPy, Math.round(py - h / 2)));
        ctx.fillStyle = bg;
        ctx.fillRect(px, topY, w, h);
        ctx.strokeStyle = border;
        ctx.lineWidth = 1;
        ctx.strokeRect(snapPx(px), snapPx(topY), w, h);
        ctx.fillStyle = textColor;
        ctx.textAlign = 'center';
        ctx.fillText(label, px + w / 2, topY + h / 2, w - 8);
      };

      // Hedef (TP) ve Zarar Durdur (SL) bantları — dar ekranlarda kompakt metin
      if (showStats || isSelected) {
        const tpLabel = isNarrowPane
          ? `TP ${currencySymbol}${formatTryPrice(drawing.targetPrice, priceDecimals)} (+%${rewardPct.toFixed(1)})`
          : showStats
            ? `Hedef: ${currencySymbol}${formatTryPrice(drawing.targetPrice, priceDecimals)} (+%${rewardPct.toFixed(2)}) · +${currencySymbol}${fmtMoney(rewardMoney)}`
            : `TP ${currencySymbol}${formatTryPrice(drawing.targetPrice, priceDecimals)} (+%${rewardPct.toFixed(2)})`;
        const tpPillY = isLong ? targetY - 12 : targetY + 12;
        drawPill(tpLabel, 'rgba(20, 74, 68, 0.94)', TV_COLORS.BULL, '#d1fae5', tpPillY);

        const slLabel = isNarrowPane
          ? `SL ${currencySymbol}${formatTryPrice(drawing.stopPrice, priceDecimals)} (-%${riskPct.toFixed(1)})`
          : showStats
            ? `Stop: ${currencySymbol}${formatTryPrice(drawing.stopPrice, priceDecimals)} (-%${riskPct.toFixed(2)}) · -${currencySymbol}${fmtMoney(riskMoney)}`
            : `SL ${currencySymbol}${formatTryPrice(drawing.stopPrice, priceDecimals)} (-%${riskPct.toFixed(2)})`;
        const slPillY = isLong ? stopY + 12 : stopY - 12;
        drawPill(slLabel, 'rgba(92, 31, 34, 0.94)', TV_COLORS.BEAR, '#fee2e2', slPillY);
      }

      // Orta Giriş & Risk/Ödül Oranı (R:R) Rozeti
      const rrColor = rrRatio >= 2 ? '#26a69a' : rrRatio >= 1 ? '#f5b800' : '#ef5350';
      const centerBadgeText = isNarrowPane
        ? `${isLong ? 'LONG' : 'SHORT'} · 1:${rrRatio.toFixed(2)}${showStats ? ` · ${fmtQty(qty)} ad` : ''}`
        : showStats
          ? `${isLong ? 'LONG' : 'SHORT'} · R:R 1:${rrRatio.toFixed(2)} · Adet: ${fmtQty(qty)} · Giriş ${currencySymbol}${formatTryPrice(drawing.entryPrice, priceDecimals)}`
          : `${isLong ? 'LONG' : 'SHORT'} · R:R 1:${rrRatio.toFixed(2)}`;
      // Seçili pozisyonda mavi tutamaç noktalarının R:R yazısının üstüne binmesini önle
      const badgeW = ctx.measureText(centerBadgeText).width + 14;
      const shouldOffsetForHandles = isSelected && badgeW > boxW - 18 && profitH > 30;
      const centerPillY = shouldOffsetForHandles ? (isLong ? entryY - 13 : entryY + 13) : entryY;
      drawPill(centerBadgeText, 'rgba(24, 28, 39, 0.95)', rrColor, TV_COLORS.TEXT_BRIGHT, centerPillY);
      break;
    }

    case DrawingToolType.TEXT: {
      const x = toX(drawing.point.index);
      const y = toY(drawing.point.price);
      const rawText = drawing.text.trim() || 'Not';
      const lines = rawText.split('\n');
      const weight = drawing.bold ? '700' : '600';
      const slant = drawing.italic ? 'italic ' : '';

      ctx.font = `${slant}${weight} ${drawing.fontSize}px "Plus Jakarta Sans", sans-serif`;
      const padX = 9;
      const padY = 6;
      const lineHeight = Math.round(drawing.fontSize * 1.32);
      const maxLineW = lines.reduce((acc, line) => Math.max(acc, ctx.measureText(line).width), 24);
      const boxW = maxLineW + padX * 2;
      const boxH = lines.length * lineHeight + padY * 2;

      ctx.fillStyle = 'rgba(30, 34, 45, 0.90)';
      ctx.fillRect(x, y - boxH, boxW, boxH);
      ctx.strokeStyle = isSelected ? TV_COLORS.ACCENT : hexToRgba(drawing.color, 0.55);
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.strokeRect(snapPx(x), snapPx(y - boxH), boxW, boxH);

      ctx.fillStyle = drawing.color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], x + padX, y - boxH + padY + lineHeight * (i + 0.5));
      }
      break;
    }
  }

  // Herhangi bir çizim nesnesine atanmış TradingView metin etiketi (Trendline, Dikdörtgen, Yatay vb.)
  if (drawing.type !== DrawingToolType.TEXT && drawing.label && drawing.label.text.trim()) {
    drawDrawingLabel(ctx, drawing, candleCount, viewport, layout, minPrice, maxPrice);
  }

  if (isSelected) {
    const handles = getDrawingHandles(
      drawing,
      candleCount,
      viewport,
      layout,
      minPrice,
      maxPrice
    );
    const handleRadius =
      pane.width < 520 ? CHART_LIMITS.HANDLE_RADIUS_PX + 1.5 : CHART_LIMITS.HANDLE_RADIUS_PX;
    ctx.setLineDash([]);
    for (const handle of handles) {
      ctx.beginPath();
      ctx.arc(handle.x, handle.y, handleRadius, 0, Math.PI * 2);
      ctx.fillStyle = TV_COLORS.HANDLE_FILL;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = TV_COLORS.HANDLE_STROKE;
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Seçili çizimin üzerinde hızlı metin kutusu (|Metin ekle) konumlandırmak için
 * ekran koordinatlarını hesaplar.
 */
export function getDrawingLabelAnchorScreenPos(
  drawing: DrawingObject,
  candleCount: number,
  viewport: ViewportState,
  layout: ChartLayout,
  minPrice: number,
  maxPrice: number
): { readonly x: number; readonly y: number } {
  const pane = layout.mainPane;
  const toX = (idx: number) => indexToX(idx, candleCount, viewport, pane.width);
  const toY = (p: number) => priceToY(p, minPrice, maxPrice, pane, viewport.logScale);

  let rawX = pane.width / 2;
  let rawY = pane.height / 2;

  switch (drawing.type) {
    case DrawingToolType.TRENDLINE:
    case DrawingToolType.RAY:
    case DrawingToolType.FIBONACCI:
    case DrawingToolType.RECTANGLE:
      rawX = (toX(drawing.p1.index) + toX(drawing.p2.index)) / 2;
      rawY = (toY(drawing.p1.price) + toY(drawing.p2.price)) / 2;
      break;
    case DrawingToolType.CHANNEL:
      rawX = (toX(drawing.p1.index) + toX(drawing.p2.index)) / 2;
      rawY =
        (toY(drawing.p1.price) +
          toY(drawing.p2.price) +
          toY(drawing.p1.price + drawing.priceOffset) +
          toY(drawing.p2.price + drawing.priceOffset)) /
        4;
      break;
    case DrawingToolType.HORIZONTAL:
      rawX = pane.width / 2;
      rawY = toY(drawing.price) - 18;
      break;
    case DrawingToolType.VERTICAL:
      rawX = toX(drawing.index) + 12;
      rawY = pane.height * 0.35;
      break;
    case DrawingToolType.LONG_POSITION:
    case DrawingToolType.SHORT_POSITION:
      rawX = (toX(drawing.startIndex) + toX(drawing.endIndex)) / 2;
      rawY = toY(drawing.entryPrice) - 24;
      break;
    case DrawingToolType.BRUSH: {
      const mid = drawing.points[Math.floor(drawing.points.length / 2)];
      if (mid) {
        rawX = toX(mid.index);
        rawY = toY(mid.price) - 16;
      }
      break;
    }
    case DrawingToolType.TEXT:
      rawX = toX(drawing.point.index);
      rawY = toY(drawing.point.price) - 24;
      break;
  }

  return {
    x: Math.max(12, Math.min(pane.width - 250, rawX - 110)),
    y: Math.max(46, Math.min(pane.height - 54, rawY - 18)),
  };
}

/**
 * Çizim nesnesine ekli metin etiketini (DrawingLabel) TradingView standardında
 * açıya göre döndürerek (Trend/Işın/Kanal) veya hizalayarak (Dikdörtgen/Yatay/Dikey) çizer.
 */
function drawDrawingLabel(
  ctx: CanvasRenderingContext2D,
  drawing: DrawingObject,
  candleCount: number,
  viewport: ViewportState,
  layout: ChartLayout,
  minPrice: number,
  maxPrice: number
): void {
  const label = drawing.label;
  if (!label || !label.text.trim()) return;

  const pane = layout.mainPane;
  const toX = (idx: number) => indexToX(idx, candleCount, viewport, pane.width);
  const toY = (p: number) => priceToY(p, minPrice, maxPrice, pane, viewport.logScale);

  const lines = label.text.split('\n');
  const weight = label.bold ? '700' : '500';
  const slant = label.italic ? 'italic ' : '';
  const fontSize = Math.max(10, Math.min(28, label.fontSize || 14));
  const lineHeight = Math.round(fontSize * 1.28);

  ctx.save();
  ctx.setLineDash([]);
  ctx.font = `${slant}${weight} ${fontSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = label.color || TV_COLORS.TEXT_BRIGHT;

  const maxLineW = lines.reduce((acc, l) => Math.max(acc, ctx.measureText(l).width), 0);
  const blockH = lines.length * lineHeight;

  const drawMultilineAt = (
    cx: number,
    cy: number,
    align: CanvasTextAlign,
    angleRad: number,
    withBackdrop: boolean
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    if (Math.abs(angleRad) > 0.001) ctx.rotate(angleRad);

    if (withBackdrop) {
      const padX = 5;
      const padY = 2;
      const boxX =
        align === 'left'
          ? -padX
          : align === 'right'
            ? -(maxLineW + padX)
            : -(maxLineW / 2 + padX);
      ctx.fillStyle = 'rgba(19, 23, 34, 0.82)';
      ctx.fillRect(boxX, -blockH / 2 - padY, maxLineW + padX * 2, blockH + padY * 2);
      ctx.fillStyle = label.color || TV_COLORS.TEXT_BRIGHT;
    }

    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    const startY = -blockH / 2 + lineHeight / 2;
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], 0, startY + i * lineHeight);
    }
    ctx.restore();
  };

  switch (drawing.type) {
    case DrawingToolType.TRENDLINE:
    case DrawingToolType.RAY:
    case DrawingToolType.CHANNEL: {
      const x1 = toX(drawing.p1.index);
      const y1 = toY(drawing.p1.price);
      const x2 = toX(drawing.p2.index);
      const y2 = toY(drawing.p2.price);

      // Soldan sağa sırala ki metin asla baş aşağı dönmesin
      const leftToRight = x1 <= x2;
      const sx = leftToRight ? x1 : x2;
      const sy = leftToRight ? y1 : y2;
      const ex = leftToRight ? x2 : x1;
      const ey = leftToRight ? y2 : y1;

      const dx = ex - sx;
      const dy = ey - sy;
      const angle = Math.atan2(dy, dx);

      // Üst zaman diliminde çizilen uzun trend çizgisini 15D/1S gibi alt zaman diliminde
      // görüntülerken etiketin ekran dışına kaçmaması için görünür kesite kırp.
      let visSx = sx;
      let visSy = sy;
      let visEx = ex;
      let visEy = ey;
      if (Math.abs(dx) > 1 && (sx < 14 || ex > pane.width - 14)) {
        const clampedLeft = Math.max(sx, 14);
        const clampedRight = Math.min(ex, pane.width - 14);
        if (clampedRight > clampedLeft) {
          const tL = (clampedLeft - sx) / dx;
          const tR = (clampedRight - sx) / dx;
          visSx = clampedLeft;
          visSy = sy + dy * tL;
          visEx = clampedRight;
          visEy = sy + dy * tR;
        }
      }

      const t = label.hAlign === 'left' ? 0.14 : label.hAlign === 'right' ? 0.86 : 0.5;
      let anchorX = visSx + (visEx - visSx) * t;
      let anchorY = visSy + (visEy - visSy) * t;

      // Kanal için orta çizgi veya üst/alt banda referans al
      if (drawing.type === DrawingToolType.CHANNEL) {
        const y1b = toY(drawing.p1.price + drawing.priceOffset);
        const y2b = toY(drawing.p2.price + drawing.priceOffset);
        const syb = leftToRight ? y1b : y2b;
        const eyb = leftToRight ? y2b : y1b;
        const globalT = Math.abs(dx) > 1 ? (anchorX - sx) / dx : t;
        const baseAtT = sy + (ey - sy) * globalT;
        const otherAtT = syb + (eyb - syb) * globalT;
        if (label.vAlign === 'middle') {
          anchorY = (baseAtT + otherAtT) / 2;
        } else if (label.vAlign === 'top') {
          anchorY = Math.min(baseAtT, otherAtT);
        } else {
          anchorY = Math.max(baseAtT, otherAtT);
        }
      }

      const normalOffset =
        label.vAlign === 'top'
          ? -(blockH / 2 + 7)
          : label.vAlign === 'bottom'
            ? blockH / 2 + 7
            : 0;
      const nx = -Math.sin(angle) * normalOffset;
      const ny = Math.cos(angle) * normalOffset;

      drawMultilineAt(
        anchorX + nx,
        anchorY + ny,
        label.hAlign,
        angle,
        label.vAlign === 'middle'
      );
      break;
    }

    case DrawingToolType.HORIZONTAL: {
      const y = toY(drawing.price);
      const ax =
        label.hAlign === 'left'
          ? 14
          : label.hAlign === 'right'
            ? pane.width - 14
            : pane.width / 2;
      const ay =
        label.vAlign === 'top'
          ? y - blockH / 2 - 6
          : label.vAlign === 'bottom'
            ? y + blockH / 2 + 6
            : y;
      drawMultilineAt(ax, ay, label.hAlign, 0, label.vAlign === 'middle');
      break;
    }

    case DrawingToolType.VERTICAL: {
      const x = toX(drawing.index);
      const ay =
        label.vAlign === 'top'
          ? 36 + blockH / 2
          : label.vAlign === 'bottom'
            ? pane.height - 20 - blockH / 2
            : pane.height / 2;
      const ax = label.hAlign === 'left' ? x - 8 : x + 8;
      drawMultilineAt(ax, ay, label.hAlign === 'left' ? 'right' : 'left', 0, true);
      break;
    }

    case DrawingToolType.RECTANGLE: {
      const x1 = toX(drawing.p1.index);
      const y1 = toY(drawing.p1.price);
      const x2 = toX(drawing.p2.index);
      const y2 = toY(drawing.p2.price);
      const rawLeft = Math.min(x1, x2);
      const rawRight = Math.max(x1, x2);
      const left = Math.max(0, rawLeft);
      const right = Math.min(pane.width, rawRight);
      const useLeft = right > left + 20 ? left : rawLeft;
      const useRight = right > left + 20 ? right : rawRight;
      const top = Math.min(y1, y2);
      const bottom = Math.max(y1, y2);

      const pad = 10;
      const ax =
        label.hAlign === 'left'
          ? useLeft + pad
          : label.hAlign === 'right'
            ? useRight - pad
            : (useLeft + useRight) / 2;
      const ay =
        label.vAlign === 'top'
          ? top + pad + blockH / 2
          : label.vAlign === 'bottom'
            ? bottom - pad - blockH / 2
            : (top + bottom) / 2;
      drawMultilineAt(ax, ay, label.hAlign, 0, false);
      break;
    }

    case DrawingToolType.FIBONACCI: {
      const x1 = toX(drawing.p1.index);
      const y1 = toY(drawing.p1.price);
      const x2 = toX(drawing.p2.index);
      const y2 = toY(drawing.p2.price);
      const { drawLeftX, drawRightX } = computeFibonacciHorizontalBounds(
        x1,
        x2,
        pane,
        drawing
      );
      const clampedLeft = Math.max(pane.x, drawLeftX);
      const clampedRight = Math.min(pane.x + pane.width, drawRightX);
      const ax =
        label.hAlign === 'left'
          ? clampedLeft + 8
          : label.hAlign === 'right'
            ? clampedRight - 8
            : (clampedLeft + clampedRight) / 2;
      const ay =
        label.vAlign === 'top'
          ? Math.min(y1, y2) - blockH / 2 - 6
          : label.vAlign === 'bottom'
            ? Math.max(y1, y2) + blockH / 2 + 6
            : (y1 + y2) / 2;
      drawMultilineAt(ax, ay, label.hAlign, 0, true);
      break;
    }

    case DrawingToolType.LONG_POSITION:
    case DrawingToolType.SHORT_POSITION: {
      const left = Math.min(toX(drawing.startIndex), toX(drawing.endIndex));
      const right = Math.max(toX(drawing.startIndex), toX(drawing.endIndex));
      const top = Math.min(toY(drawing.targetPrice), toY(drawing.stopPrice));
      const bottom = Math.max(toY(drawing.targetPrice), toY(drawing.stopPrice));
      const ax =
        label.hAlign === 'left'
          ? left + 8
          : label.hAlign === 'right'
            ? right - 8
            : (left + right) / 2;
      const ay =
        label.vAlign === 'bottom'
          ? bottom + blockH / 2 + 6
          : top - blockH / 2 - 6;
      drawMultilineAt(ax, ay, label.hAlign, 0, true);
      break;
    }

    case DrawingToolType.BRUSH: {
      if (drawing.points.length === 0) break;
      const mid = drawing.points[Math.floor(drawing.points.length / 2)];
      drawMultilineAt(toX(mid.index), toY(mid.price) - blockH / 2 - 8, label.hAlign, 0, true);
      break;
    }

    default:
      break;
  }

  ctx.restore();
}

/**
 * TradingView Ölçüm Cetveli (Shift + Tık veya Cetvel aracı) çizimi.
 */
function drawMeasureOverlay(
  ctx: CanvasRenderingContext2D,
  measure: MeasureOverlay,
  candleCount: number,
  viewport: ViewportState,
  layout: ChartLayout,
  minPrice: number,
  maxPrice: number,
  timeframe: TimeframeKey,
  priceDecimals?: number,
  currencySymbol: string = '₺'
): void {
  const pane = layout.mainPane;
  const x1 = indexToX(measure.p1.index, candleCount, viewport, pane.width);
  const y1 = priceToY(measure.p1.price, minPrice, maxPrice, pane, viewport.logScale);
  const x2 = indexToX(measure.p2.index, candleCount, viewport, pane.width);
  const y2 = priceToY(measure.p2.price, minPrice, maxPrice, pane, viewport.logScale);

  const priceDiff = measure.p2.price - measure.p1.price;
  const pctDiff = (priceDiff / Math.max(0.0001, measure.p1.price)) * 100;
  const isPositive = priceDiff >= 0;
  const color = isPositive ? '#2962ff' : '#ef5350';
  const fill = isPositive ? 'rgba(41, 98, 255, 0.22)' : 'rgba(239, 83, 80, 0.22)';

  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const width = Math.abs(x2 - x1);
  const height = Math.abs(y2 - y1);

  ctx.save();
  ctx.fillStyle = fill;
  ctx.fillRect(left, top, width, height);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.strokeRect(snapPx(left), snapPx(top), width, height);

  // Merkez dikey ve yatay ok kılavuzları
  const midX = left + width / 2;
  const midY = top + height / 2;
  ctx.beginPath();
  ctx.moveTo(x1, midY);
  ctx.lineTo(x2, midY);
  ctx.moveTo(midX, y1);
  ctx.lineTo(midX, y2);
  ctx.stroke();

  // Bilgi kartı
  const bars = Math.round(Math.abs(measure.p2.index - measure.p1.index));
  const durationSec = bars * TIMEFRAME_SPECS[timeframe].stepSeconds;
  const unitSuffix = currencySymbol ? ` ${currencySymbol}` : '';
  const line1 = `${priceDiff >= 0 ? '+' : ''}${formatTryPrice(priceDiff, priceDecimals)}${unitSuffix}  (${pctDiff >= 0 ? '+' : ''}${pctDiff.toFixed(2)}%)`;
  const line2 = `${bars} çubuk · ${formatDurationCompact(durationSec)}`;

  ctx.font = FONT_MONO_11;
  const boxW = Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width) + 20;
  const boxH = 38;
  const boxX = Math.max(6, Math.min(pane.width - boxW - 6, midX - boxW / 2));
  const boxY = isPositive
    ? Math.max(6, top - boxH - 8)
    : Math.min(pane.height - boxH - 6, top + height + 8);

  ctx.fillStyle = color;
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(line1, boxX + boxW / 2, boxY + 12);
  ctx.font = FONT_MONO_10;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.fillText(line2, boxX + boxW / 2, boxY + 27);
  ctx.restore();
}

function drawMagnetIndicator(ctx: CanvasRenderingContext2D, snap: MagnetSnapResult): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(snap.screenX, snap.screenY, 7, 0, Math.PI * 2);
  ctx.strokeStyle = TV_COLORS.MAGNET_RING;
  ctx.lineWidth = 2;
  ctx.stroke();

  if (snap.ohlcLabel) {
    ctx.fillStyle = TV_COLORS.ACCENT;
    ctx.fillRect(snap.screenX + 10, snap.screenY - 9, 18, 16);
    ctx.fillStyle = '#ffffff';
    ctx.font = FONT_MONO_10;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(snap.ohlcLabel, snap.screenX + 19, snap.screenY - 1);
  }
  ctx.restore();
}

function subPaneValueToY(
  val: number,
  min: number,
  max: number,
  pane: PanelRect,
  padTop: number,
  padBottom: number
): number {
  const usable = Math.max(10, pane.height - padTop - padBottom);
  const span = Math.max(1e-9, max - min);
  const ratio = (val - min) / span;
  return pane.y + padTop + (1 - ratio) * usable;
}

function drawSubPaneTimeGrid(
  ctx: CanvasRenderingContext2D,
  pane: PanelRect,
  candleCount: number,
  viewport: ViewportState,
  timeTicks: ReadonlyArray<number>
): void {
  ctx.strokeStyle = TV_COLORS.GRID_LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const idx of timeTicks) {
    const x = snapPx(indexToX(idx, candleCount, viewport, pane.width));
    ctx.moveTo(x, pane.y);
    ctx.lineTo(x, pane.y + pane.height);
  }
  ctx.stroke();
}

function drawSubPaneLine(
  ctx: CanvasRenderingContext2D,
  series: ReadonlyArray<number | null>,
  color: string,
  lineWidth: number,
  startIndex: number,
  endIndex: number,
  candleCount: number,
  viewport: ViewportState,
  pane: PanelRect,
  valToY: (val: number) => number
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  let started = false;
  const from = Math.max(0, startIndex - 1);
  const to = Math.min(series.length - 1, endIndex + 1);
  for (let i = from; i <= to; i++) {
    const v = series[i];
    if (v === null || !Number.isFinite(v)) {
      started = false;
      continue;
    }
    const x = indexToX(i, candleCount, viewport, pane.width);
    const y = valToY(v);
    if (!started) {
      ctx.moveTo(x, y);
      started = true;
    } else {
      ctx.lineTo(x, y);
    }
  }
  ctx.stroke();
  ctx.restore();
}

function findLastValid(series: ReadonlyArray<number | null>): number | null {
  for (let i = series.length - 1; i >= 0; i--) {
    const v = series[i];
    if (v !== null && Number.isFinite(v)) return v;
  }
  return null;
}

/**
 * Dinamik alt panel çizici.
 * Not: Alt panel başlık/değer metinleri etkileşimli HTML lejantı (👁 ve × butonlarıyla)
 * tarafından çizildiği için burada üstte 24px güvenli boşluk bırakılır ve metin tekrarlanmaz.
 */
function drawDynamicSubPane(
  ctx: CanvasRenderingContext2D,
  subPane: SubPaneLayout,
  candles: ReadonlyArray<Candle>,
  series: IndicatorSeries,
  startIndex: number,
  endIndex: number,
  viewport: ViewportState,
  timeTicks: ReadonlyArray<number>
): SubPaneScale | null {
  const pane = subPane.rect;
  const padTop = 24;
  const padBottom = 8;

  ctx.save();
  clipRect(ctx, pane);
  drawSubPaneTimeGrid(ctx, pane, candles.length, viewport, timeTicks);

  // Panel daraltıldıysa (26px şerit) veya göz ikonuyla gizlendiyse eğri çizimini bastır
  if (!subPane.visible || subPane.collapsed || pane.height <= 32) {
    ctx.restore();
    return null;
  }

  let result: SubPaneScale | null = null;

  switch (subPane.id) {
    case IndicatorId.VOLUME: {
      let maxVol = 1;
      for (let i = startIndex; i <= endIndex; i++) {
        if (candles[i].volume > maxVol) maxVol = candles[i].volume;
        const ma = series.volumeMa20[i];
        if (ma !== null && ma > maxVol) maxVol = ma;
      }
      const barWidth = Math.max(1, Math.floor(viewport.candleSpacing * 0.72));
      const halfBar = Math.floor(barWidth / 2);
      const usableH = Math.max(10, pane.height - padTop - 2);

      for (let i = startIndex; i <= endIndex; i++) {
        const c = candles[i];
        const cx = Math.round(indexToX(i, candles.length, viewport, pane.width));
        const h = Math.max(1, Math.round((c.volume / maxVol) * usableH));
        const y = pane.y + pane.height - h;
        ctx.fillStyle =
          c.close >= c.open ? 'rgba(38, 166, 154, 0.48)' : 'rgba(239, 83, 80, 0.48)';
        ctx.fillRect(cx - halfBar, y, barWidth, h);
      }

      // 20 barlık hacim hareketli ortalaması
      const volToY = (v: number) => subPaneValueToY(v, 0, maxVol, pane, padTop, 2);
      drawSubPaneLine(
        ctx,
        series.volumeMa20,
        '#f59e0b',
        1.25,
        startIndex,
        endIndex,
        candles.length,
        viewport,
        pane,
        volToY
      );

      const lastC = candles[candles.length - 1];
      result = {
        id: subPane.id,
        pane,
        min: 0,
        max: maxVol,
        padTop,
        padBottom: 2,
        ticks: [maxVol, maxVol * 0.5],
        formatVal: formatVolumeCompact,
        lastVal: lastC ? lastC.volume : null,
        badgeColor: lastC && lastC.close >= lastC.open ? TV_COLORS.BULL : TV_COLORS.BEAR,
      };
      break;
    }

    case IndicatorId.RVOL: {
      let maxRvol = 2.5;
      for (let i = startIndex; i <= endIndex; i++) {
        const v = series.rvol20[i];
        if (v !== null && v > maxRvol) maxRvol = v;
      }
      const scaleMax = Math.ceil(maxRvol * 1.12 * 10) / 10;
      const valToY = (v: number) => subPaneValueToY(v, 0, scaleMax, pane, padTop, 2);

      // 1.0x baz çizgisi, 1.5x yüksek hacim ve 2.0x patlama eşik çizgileri
      const y10 = snapPx(valToY(1.0));
      const y15 = snapPx(valToY(INDICATOR_PERIODS.RVOL_HIGH_THRESHOLD));
      const y20 = snapPx(valToY(INDICATOR_PERIODS.RVOL_EXTREME_THRESHOLD));

      ctx.save();
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);

      ctx.strokeStyle = 'rgba(120, 123, 134, 0.55)';
      ctx.beginPath();
      ctx.moveTo(0, y10);
      ctx.lineTo(pane.width, y10);
      ctx.stroke();

      if (INDICATOR_PERIODS.RVOL_HIGH_THRESHOLD < scaleMax) {
        ctx.strokeStyle = 'rgba(41, 98, 255, 0.35)';
        ctx.beginPath();
        ctx.moveTo(0, y15);
        ctx.lineTo(pane.width, y15);
        ctx.stroke();
      }

      if (INDICATOR_PERIODS.RVOL_EXTREME_THRESHOLD < scaleMax) {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.42)';
        ctx.beginPath();
        ctx.moveTo(0, y20);
        ctx.lineTo(pane.width, y20);
        ctx.stroke();
      }
      ctx.restore();

      // Histogram barları (yüksek/olağanüstü hacim patlamalarını anında ayırır)
      const barWidth = Math.max(1, Math.floor(viewport.candleSpacing * 0.72));
      const halfBar = Math.floor(barWidth / 2);
      const baseY = pane.y + pane.height - 2;

      for (let i = startIndex; i <= endIndex; i++) {
        const v = series.rvol20[i];
        if (v === null) continue;
        const c = candles[i];
        const cx = Math.round(indexToX(i, candles.length, viewport, pane.width));
        const topY = valToY(v);
        const h = Math.max(1, Math.round(baseY - topY));

        if (v >= INDICATOR_PERIODS.RVOL_EXTREME_THRESHOLD) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.88)';
        } else if (v >= INDICATOR_PERIODS.RVOL_HIGH_THRESHOLD) {
          ctx.fillStyle = 'rgba(41, 98, 255, 0.82)';
        } else if (v >= INDICATOR_PERIODS.RVOL_LOW_THRESHOLD) {
          ctx.fillStyle =
            c.close >= c.open ? 'rgba(38, 166, 154, 0.62)' : 'rgba(239, 83, 80, 0.62)';
        } else {
          ctx.fillStyle = 'rgba(120, 123, 134, 0.42)';
        }
        ctx.fillRect(cx - halfBar, baseY - h, barWidth, h);
      }

      const lastRvol = findLastValid(series.rvol20);
      const badgeColor =
        lastRvol === null
          ? '#787b86'
          : lastRvol >= INDICATOR_PERIODS.RVOL_EXTREME_THRESHOLD
            ? '#f59e0b'
            : lastRvol >= INDICATOR_PERIODS.RVOL_HIGH_THRESHOLD
              ? '#2962ff'
              : lastRvol >= INDICATOR_PERIODS.RVOL_LOW_THRESHOLD
                ? TV_COLORS.BULL
                : '#787b86';

      result = {
        id: subPane.id,
        pane,
        min: 0,
        max: scaleMax,
        padTop,
        padBottom: 2,
        ticks: [scaleMax, INDICATOR_PERIODS.RVOL_EXTREME_THRESHOLD, 1.0].filter(
          (t, idx, arr) => t <= scaleMax && arr.indexOf(t) === idx
        ),
        formatVal: (v) => `${v.toFixed(2)}x`,
        lastVal: lastRvol,
        badgeColor,
      };
      break;
    }

    case IndicatorId.RSI14: {
      const valToY = (v: number) => subPaneValueToY(v, 0, 100, pane, padTop, padBottom);
      const y70 = snapPx(valToY(INDICATOR_PERIODS.RSI_OVERBOUGHT));
      const y50 = snapPx(valToY(50));
      const y30 = snapPx(valToY(INDICATOR_PERIODS.RSI_OVERSOLD));

      ctx.fillStyle = TV_COLORS.RSI_BAND_FILL;
      ctx.fillRect(0, y70, pane.width, y30 - y70);

      ctx.strokeStyle = TV_COLORS.RSI_BOUND;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y70);
      ctx.lineTo(pane.width, y70);
      ctx.moveTo(0, y30);
      ctx.lineTo(pane.width, y30);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(120, 123, 134, 0.25)';
      ctx.beginPath();
      ctx.moveTo(0, y50);
      ctx.lineTo(pane.width, y50);
      ctx.stroke();
      ctx.setLineDash([]);

      drawSubPaneLine(
        ctx,
        series.rsi14,
        TV_COLORS.RSI_LINE,
        1.6,
        startIndex,
        endIndex,
        candles.length,
        viewport,
        pane,
        valToY
      );

      result = {
        id: subPane.id,
        pane,
        min: 0,
        max: 100,
        padTop,
        padBottom,
        ticks: [70, 50, 30],
        formatVal: (v) => v.toFixed(1),
        lastVal: findLastValid(series.rsi14),
        badgeColor: '#6d28d9',
      };
      break;
    }

    case IndicatorId.MACD: {
      let minV = 0;
      let maxV = 0;
      for (let i = startIndex; i <= endIndex; i++) {
        const pt: MacdPoint | undefined = series.macd[i];
        if (!pt) continue;
        for (const v of [pt.macd, pt.signal, pt.histogram]) {
          if (v !== null && Number.isFinite(v)) {
            if (v < minV) minV = v;
            if (v > maxV) maxV = v;
          }
        }
      }
      const absMax = Math.max(0.01, Math.abs(minV), Math.abs(maxV)) * 1.12;
      const valToY = (v: number) => subPaneValueToY(v, -absMax, absMax, pane, padTop, padBottom);
      const yZero = snapPx(valToY(0));

      ctx.strokeStyle = 'rgba(120, 123, 134, 0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, yZero);
      ctx.lineTo(pane.width, yZero);
      ctx.stroke();
      ctx.setLineDash([]);

      const barW = Math.max(1, Math.floor(viewport.candleSpacing * 0.62));
      const halfBar = Math.floor(barW / 2);
      for (let i = startIndex; i <= endIndex; i++) {
        const h = series.macd[i]?.histogram;
        if (h === null || h === undefined || !Number.isFinite(h)) continue;
        const cx = Math.round(indexToX(i, candles.length, viewport, pane.width));
        const yVal = valToY(h);
        const top = Math.min(yZero, yVal);
        const height = Math.max(1, Math.abs(yVal - yZero));
        ctx.fillStyle = h >= 0 ? 'rgba(38, 166, 154, 0.55)' : 'rgba(239, 83, 80, 0.55)';
        ctx.fillRect(cx - halfBar, top, barW, height);
      }

      drawSubPaneLine(
        ctx,
        series.macd.map((p) => p.macd),
        '#2962ff',
        1.5,
        startIndex,
        endIndex,
        candles.length,
        viewport,
        pane,
        valToY
      );
      drawSubPaneLine(
        ctx,
        series.macd.map((p) => p.signal),
        '#f59e0b',
        1.35,
        startIndex,
        endIndex,
        candles.length,
        viewport,
        pane,
        valToY
      );

      const lastMacd = findLastValid(series.macd.map((p) => p.macd));
      result = {
        id: subPane.id,
        pane,
        min: -absMax,
        max: absMax,
        padTop,
        padBottom,
        ticks: [absMax * 0.75, 0, -absMax * 0.75],
        formatVal: (v) => v.toFixed(2),
        lastVal: lastMacd,
        badgeColor: '#2962ff',
      };
      break;
    }

    case IndicatorId.STOCH_RSI: {
      const valToY = (v: number) => subPaneValueToY(v, 0, 100, pane, padTop, padBottom);
      const y80 = snapPx(valToY(80));
      const y50 = snapPx(valToY(50));
      const y20 = snapPx(valToY(20));

      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.fillRect(0, y80, pane.width, y20 - y80);

      ctx.strokeStyle = TV_COLORS.RSI_BOUND;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y80);
      ctx.lineTo(pane.width, y80);
      ctx.moveTo(0, y20);
      ctx.lineTo(pane.width, y20);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(120, 123, 134, 0.25)';
      ctx.beginPath();
      ctx.moveTo(0, y50);
      ctx.lineTo(pane.width, y50);
      ctx.stroke();
      ctx.setLineDash([]);

      const kSeries = series.stochRsi.map((p: StochRsiPoint) => p.k);
      const dSeries = series.stochRsi.map((p: StochRsiPoint) => p.d);
      drawSubPaneLine(ctx, kSeries, '#38bdf8', 1.5, startIndex, endIndex, candles.length, viewport, pane, valToY);
      drawSubPaneLine(ctx, dSeries, '#f59e0b', 1.35, startIndex, endIndex, candles.length, viewport, pane, valToY);

      result = {
        id: subPane.id,
        pane,
        min: 0,
        max: 100,
        padTop,
        padBottom,
        ticks: [80, 50, 20],
        formatVal: (v) => v.toFixed(1),
        lastVal: findLastValid(kSeries),
        badgeColor: '#0284c7',
      };
      break;
    }

    case IndicatorId.OBV: {
      let minV = Infinity;
      let maxV = -Infinity;
      for (let i = startIndex; i <= endIndex; i++) {
        const v = series.obv[i];
        if (v !== null && Number.isFinite(v)) {
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
      }
      if (!Number.isFinite(minV) || !Number.isFinite(maxV)) {
        minV = -1;
        maxV = 1;
      }
      const pad = Math.max(1, (maxV - minV) * 0.1);
      const lo = minV - pad;
      const hi = maxV + pad;
      const valToY = (v: number) => subPaneValueToY(v, lo, hi, pane, padTop, padBottom);

      // Yumuşak alan dolgusu
      const pts: Array<{ x: number; y: number }> = [];
      const from = Math.max(0, startIndex - 1);
      const to = Math.min(series.obv.length - 1, endIndex + 1);
      for (let i = from; i <= to; i++) {
        const v = series.obv[i];
        if (v === null || !Number.isFinite(v)) continue;
        pts.push({ x: indexToX(i, candles.length, viewport, pane.width), y: valToY(v) });
      }
      if (pts.length >= 2) {
        const grad = ctx.createLinearGradient(0, pane.y + padTop, 0, pane.y + pane.height);
        grad.addColorStop(0, 'rgba(45, 212, 191, 0.22)');
        grad.addColorStop(1, 'rgba(45, 212, 191, 0.01)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.lineTo(pts[pts.length - 1].x, pane.y + pane.height);
        ctx.lineTo(pts[0].x, pane.y + pane.height);
        ctx.closePath();
        ctx.fill();
      }

      drawSubPaneLine(ctx, series.obv, '#2dd4bf', 1.6, startIndex, endIndex, candles.length, viewport, pane, valToY);

      result = {
        id: subPane.id,
        pane,
        min: lo,
        max: hi,
        padTop,
        padBottom,
        ticks: [hi - pad, (hi + lo) / 2, lo + pad],
        formatVal: (v) => (v < 0 ? `-${formatVolumeCompact(Math.abs(v))}` : formatVolumeCompact(v)),
        lastVal: findLastValid(series.obv),
        badgeColor: '#0d9488',
      };
      break;
    }

    case IndicatorId.ATR14: {
      let minV = Infinity;
      let maxV = -Infinity;
      for (let i = startIndex; i <= endIndex; i++) {
        const v = series.atr14[i];
        if (v !== null && Number.isFinite(v)) {
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
      }
      if (!Number.isFinite(minV) || !Number.isFinite(maxV)) {
        minV = 0;
        maxV = 1;
      }
      const pad = Math.max(0.01, (maxV - minV) * 0.12);
      const lo = Math.max(0, minV - pad);
      const hi = maxV + pad;
      const valToY = (v: number) => subPaneValueToY(v, lo, hi, pane, padTop, padBottom);

      drawSubPaneLine(ctx, series.atr14, '#f97316', 1.6, startIndex, endIndex, candles.length, viewport, pane, valToY);

      result = {
        id: subPane.id,
        pane,
        min: lo,
        max: hi,
        padTop,
        padBottom,
        ticks: [hi - pad * 0.5, (hi + lo) / 2],
        formatVal: (v) => v.toFixed(2),
        lastVal: findLastValid(series.atr14),
        badgeColor: '#ea580c',
      };
      break;
    }

    case IndicatorId.CCI20: {
      let minV = -120;
      let maxV = 120;
      for (let i = startIndex; i <= endIndex; i++) {
        const v = series.cci20[i];
        if (v !== null && Number.isFinite(v)) {
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
      }
      const pad = (maxV - minV) * 0.08;
      const lo = minV - pad;
      const hi = maxV + pad;
      const valToY = (v: number) => subPaneValueToY(v, lo, hi, pane, padTop, padBottom);

      const yPos = snapPx(valToY(100));
      const yZero = snapPx(valToY(0));
      const yNeg = snapPx(valToY(-100));

      ctx.fillStyle = 'rgba(6, 182, 212, 0.08)';
      ctx.fillRect(0, yPos, pane.width, yNeg - yPos);

      ctx.strokeStyle = TV_COLORS.RSI_BOUND;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, yPos);
      ctx.lineTo(pane.width, yPos);
      ctx.moveTo(0, yNeg);
      ctx.lineTo(pane.width, yNeg);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(120, 123, 134, 0.25)';
      ctx.beginPath();
      ctx.moveTo(0, yZero);
      ctx.lineTo(pane.width, yZero);
      ctx.stroke();
      ctx.setLineDash([]);

      drawSubPaneLine(ctx, series.cci20, '#06b6d4', 1.6, startIndex, endIndex, candles.length, viewport, pane, valToY);

      result = {
        id: subPane.id,
        pane,
        min: lo,
        max: hi,
        padTop,
        padBottom,
        ticks: [100, 0, -100],
        formatVal: (v) => v.toFixed(0),
        lastVal: findLastValid(series.cci20),
        badgeColor: '#0891b2',
      };
      break;
    }

    case IndicatorId.MFI14: {
      const valToY = (v: number) => subPaneValueToY(v, 0, 100, pane, padTop, padBottom);
      const y80 = snapPx(valToY(80));
      const y50 = snapPx(valToY(50));
      const y20 = snapPx(valToY(20));

      ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
      ctx.fillRect(0, y80, pane.width, y20 - y80);

      ctx.strokeStyle = TV_COLORS.RSI_BOUND;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y80);
      ctx.lineTo(pane.width, y80);
      ctx.moveTo(0, y20);
      ctx.lineTo(pane.width, y20);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(120, 123, 134, 0.25)';
      ctx.beginPath();
      ctx.moveTo(0, y50);
      ctx.lineTo(pane.width, y50);
      ctx.stroke();
      ctx.setLineDash([]);

      drawSubPaneLine(ctx, series.mfi14, '#10b981', 1.6, startIndex, endIndex, candles.length, viewport, pane, valToY);

      result = {
        id: subPane.id,
        pane,
        min: 0,
        max: 100,
        padTop,
        padBottom,
        ticks: [80, 50, 20],
        formatVal: (v) => v.toFixed(1),
        lastVal: findLastValid(series.mfi14),
        badgeColor: '#059669',
      };
      break;
    }

    case IndicatorId.ADX14: {
      let maxV = 60;
      for (let i = startIndex; i <= endIndex; i++) {
        const pt: AdxPoint | undefined = series.adx14[i];
        if (!pt) continue;
        for (const v of [pt.adx, pt.pdi, pt.mdi]) {
          if (v !== null && Number.isFinite(v) && v > maxV) maxV = v;
        }
      }
      const hi = Math.min(100, maxV * 1.08);
      const valToY = (v: number) => subPaneValueToY(v, 0, hi, pane, padTop, padBottom);

      const y25 = snapPx(valToY(25));
      ctx.strokeStyle = TV_COLORS.RSI_BOUND;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y25);
      ctx.lineTo(pane.width, y25);
      ctx.stroke();
      ctx.setLineDash([]);

      const adxLine = series.adx14.map((p) => p.adx);
      const pdiLine = series.adx14.map((p) => p.pdi);
      const mdiLine = series.adx14.map((p) => p.mdi);

      drawSubPaneLine(ctx, pdiLine, TV_COLORS.BULL, 1.25, startIndex, endIndex, candles.length, viewport, pane, valToY);
      drawSubPaneLine(ctx, mdiLine, TV_COLORS.BEAR, 1.25, startIndex, endIndex, candles.length, viewport, pane, valToY);
      drawSubPaneLine(ctx, adxLine, '#f43f5e', 1.8, startIndex, endIndex, candles.length, viewport, pane, valToY);

      result = {
        id: subPane.id,
        pane,
        min: 0,
        max: hi,
        padTop,
        padBottom,
        ticks: [50, 25],
        formatVal: (v) => v.toFixed(1),
        lastVal: findLastValid(adxLine),
        badgeColor: '#e11d48',
      };
      break;
    }

    default:
      break;
  }

  ctx.restore();
  return result;
}

function drawCrosshairLines(
  ctx: CanvasRenderingContext2D,
  layout: ChartLayout,
  crosshair: CrosshairState
): void {
  const totalPlotH = layout.height - layout.timeAxisHeight;
  ctx.save();
  ctx.strokeStyle = TV_COLORS.CROSSHAIR;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);

  ctx.beginPath();
  if (crosshair.x >= 0 && crosshair.x <= layout.mainPane.width) {
    const sx = snapPx(crosshair.x);
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, totalPlotH);
  }
  if (crosshair.y >= 0 && crosshair.y <= totalPlotH) {
    const sy = snapPx(crosshair.y);
    ctx.moveTo(0, sy);
    ctx.lineTo(layout.mainPane.width, sy);
  }
  ctx.stroke();
  ctx.restore();
}

function drawPaneDividers(ctx: CanvasRenderingContext2D, layout: ChartLayout): void {
  ctx.save();
  ctx.strokeStyle = TV_COLORS.BORDER;
  ctx.lineWidth = 1;
  ctx.beginPath();

  const axisX = snapPx(layout.mainPane.width);
  ctx.moveTo(axisX, 0);
  ctx.lineTo(axisX, layout.height);

  const timeY = snapPx(layout.height - layout.timeAxisHeight);
  ctx.moveTo(0, timeY);
  ctx.lineTo(layout.width, timeY);

  for (const subPane of layout.subPanes) {
    if (subPane.rect.height <= 4 || subPane.rect.y <= 0) continue;
    const py = snapPx(subPane.rect.y);
    ctx.moveTo(0, py);
    ctx.lineTo(layout.width, py);
  }
  for (const pineSub of layout.pineSubPanes) {
    if (pineSub.rect.height <= 4 || pineSub.rect.y <= 0) continue;
    const py = snapPx(pineSub.rect.y);
    ctx.moveTo(0, py);
    ctx.lineTo(layout.width, py);
  }
  ctx.stroke();
  ctx.restore();
}

function formatAxisPrice(
  price: number,
  percentScale: boolean,
  percentBasePrice: number,
  priceDecimals?: number
): string {
  if (percentScale && percentBasePrice > 0) {
    const pct = ((price - percentBasePrice) / percentBasePrice) * 100;
    return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
  }
  return formatTryPrice(price, priceDecimals);
}

function drawRightAxis(
  ctx: CanvasRenderingContext2D,
  layout: ChartLayout,
  candles: ReadonlyArray<Candle>,
  viewport: ViewportState,
  minPrice: number,
  maxPrice: number,
  percentBasePrice: number,
  priceTicks: ReadonlyArray<number>,
  subPaneScales: ReadonlyMap<string, SubPaneScale>,
  drawings: ReadonlyArray<DrawingObject>,
  draftDrawing: DrawingObject | null,
  crosshair: CrosshairState,
  priceDecimals?: number
): void {
  const axisX = layout.mainPane.width;
  const axisW = layout.priceAxisWidth;
  // Mimar Notu: Dar/mobil kanvaslarda (<= 54px eksen) daha ince tipografi ve
  // sıkı iç boşluk kullanılarak hem fiyat okunurluğu hem mum alanı maksimize edilir.
  const isCompactAxis = axisW <= CHART_LIMITS.PRICE_AXIS_WIDTH_COMPACT + 4;
  const tickPadX = isCompactAxis ? 5 : 6;
  const maxLabelW = Math.max(24, axisW - tickPadX - 2);
  const tickFont = isCompactAxis ? FONT_MONO_10 : FONT_MONO_11;

  ctx.fillStyle = TV_COLORS.BG_CANVAS;
  ctx.fillRect(axisX + 1, 0, axisW - 1, layout.height - layout.timeAxisHeight);

  ctx.font = tickFont;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  if (layout.mainPane.height > 4) {
    ctx.fillStyle = TV_COLORS.TEXT_SECONDARY;
    const edgeMargin = isCompactAxis ? 8 : 10;
    for (const tick of priceTicks) {
      const y = priceToY(tick, minPrice, maxPrice, layout.mainPane, viewport.logScale);
      if (y < edgeMargin || y > layout.mainPane.height - edgeMargin) continue;
      ctx.fillText(
        formatAxisPrice(tick, viewport.percentScale, percentBasePrice, priceDecimals),
        axisX + tickPadX,
        y,
        maxLabelW
      );
    }

    // Yatay çizgi etiketleri
    const allDrawings = draftDrawing ? [...drawings, draftDrawing] : drawings;
    for (const d of allDrawings) {
      if (d.type !== DrawingToolType.HORIZONTAL) continue;
      const y = priceToY(d.price, minPrice, maxPrice, layout.mainPane, viewport.logScale);
      if (y < 0 || y > layout.mainPane.height) continue;
      drawAxisBadge(
        ctx,
        axisX + 1,
        y,
        axisW - 2,
        formatAxisPrice(d.price, viewport.percentScale, percentBasePrice, priceDecimals),
        d.color,
        '#ffffff',
        isCompactAxis
      );
    }

    // Son kapanış fiyat etiketi
    const lastCandle = candles[candles.length - 1];
    const lastY = priceToY(lastCandle.close, minPrice, maxPrice, layout.mainPane, viewport.logScale);
    if (lastY >= 0 && lastY <= layout.mainPane.height) {
      const bg = lastCandle.close >= lastCandle.open ? TV_COLORS.BULL : TV_COLORS.BEAR;
      drawAxisBadge(
        ctx,
        axisX + 1,
        lastY,
        axisW - 2,
        formatAxisPrice(lastCandle.close, viewport.percentScale, percentBasePrice, priceDecimals),
        bg,
        '#ffffff',
        isCompactAxis
      );
    }
  }

  // Dinamik alt panel (yerleşik + Pine Script) eksen etiketleri ve son değer rozetleri
  const allSubKeys: string[] = [
    ...layout.subPanes.map((sp) => sp.id as string),
    ...layout.pineSubPanes.map((ps) => `pine:${ps.scriptId}`),
  ];

  for (const key of allSubKeys) {
    const scale = subPaneScales.get(key);
    if (!scale) continue;

    ctx.fillStyle = TV_COLORS.TEXT_SECONDARY;
    ctx.font = FONT_MONO_10;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    for (const tick of scale.ticks) {
      const ty = subPaneValueToY(
        tick,
        scale.min,
        scale.max,
        scale.pane,
        scale.padTop,
        scale.padBottom
      );
      if (ty < scale.pane.y + 8 || ty > scale.pane.y + scale.pane.height - 6) continue;
      ctx.fillText(scale.formatVal(tick), axisX + tickPadX, ty, maxLabelW);
    }

    if (scale.lastVal !== null && Number.isFinite(scale.lastVal)) {
      const ly = subPaneValueToY(
        scale.lastVal,
        scale.min,
        scale.max,
        scale.pane,
        scale.padTop,
        scale.padBottom
      );
      const clampedLy = Math.max(
        scale.pane.y + 9,
        Math.min(scale.pane.y + scale.pane.height - 9, ly)
      );
      drawAxisBadge(
        ctx,
        axisX + 1,
        clampedLy,
        axisW - 2,
        scale.formatVal(scale.lastVal),
        scale.badgeColor,
        '#ffffff',
        isCompactAxis
      );
    }
  }

  // Crosshair fiyat / gösterge değeri etiketi
  if (crosshair.visible && crosshair.activePane) {
    if (crosshair.activePane === 'main') {
      const p = yToPrice(crosshair.y, minPrice, maxPrice, layout.mainPane, viewport.logScale);
      drawAxisBadge(
        ctx,
        axisX + 1,
        crosshair.y,
        axisW - 2,
        formatAxisPrice(p, viewport.percentScale, percentBasePrice, priceDecimals),
        TV_COLORS.LABEL_BG,
        TV_COLORS.TEXT_BRIGHT,
        isCompactAxis
      );
    } else {
      const scale = subPaneScales.get(crosshair.activePane);
      if (scale) {
        const usable = Math.max(10, scale.pane.height - scale.padTop - scale.padBottom);
        const norm = 1 - (crosshair.y - scale.pane.y - scale.padTop) / usable;
        const val = scale.min + norm * (scale.max - scale.min);
        drawAxisBadge(
          ctx,
          axisX + 1,
          crosshair.y,
          axisW - 2,
          scale.formatVal(val),
          TV_COLORS.LABEL_BG,
          TV_COLORS.TEXT_BRIGHT,
          isCompactAxis
        );
      }
    }
  }
}

function drawAxisBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  centerY: number,
  width: number,
  text: string,
  bgColor: string,
  textColor: string,
  compact = false
): void {
  const height = compact ? 17 : 19;
  const padX = compact ? 4 : 6;
  const maxTextW = Math.max(20, width - padX - 2);
  ctx.fillStyle = bgColor;
  ctx.fillRect(x, Math.round(centerY - height / 2), width, height);
  ctx.fillStyle = textColor;
  ctx.font = compact ? FONT_MONO_10 : FONT_MONO_11;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX, Math.round(centerY), maxTextW);
}

function drawBottomTimeAxis(
  ctx: CanvasRenderingContext2D,
  layout: ChartLayout,
  candles: ReadonlyArray<Candle>,
  viewport: ViewportState,
  timeframe: TimeframeKey,
  timeTicks: ReadonlyArray<number>,
  drawings: ReadonlyArray<DrawingObject>,
  crosshair: CrosshairState
): void {
  const axisY = layout.height - layout.timeAxisHeight;
  const isCompactTime = layout.width < CHART_LIMITS.COMPACT_AXIS_BREAKPOINT_PX;
  const timeFont = isCompactTime ? FONT_MONO_10 : FONT_MONO_11;

  ctx.fillStyle = TV_COLORS.BG_CANVAS;
  ctx.fillRect(0, axisY + 1, layout.width, layout.timeAxisHeight - 1);

  ctx.font = timeFont;
  ctx.fillStyle = TV_COLORS.TEXT_SECONDARY;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const isIntraday =
    timeframe === TimeframeKey.M15 ||
    timeframe === TimeframeKey.H1 ||
    timeframe === TimeframeKey.H4;

  let prevDayKey: string | null = null;
  for (const idx of timeTicks) {
    if (idx < 0 || idx >= candles.length) continue;
    const x = indexToX(idx, candles.length, viewport, layout.mainPane.width);
    if (x < 28 || x > layout.mainPane.width - 28) continue;

    const currentDayKey = getIstanbulDayKey(candles[idx].time);
    const isDayTransition = isIntraday && (prevDayKey === null || currentDayKey !== prevDayKey);
    prevDayKey = currentDayKey;

    ctx.fillStyle = isDayTransition ? TV_COLORS.TEXT_PRIMARY : TV_COLORS.TEXT_SECONDARY;
    ctx.fillText(
      formatCandleTimestamp(candles[idx].time, timeframe, false, isDayTransition),
      x,
      axisY + layout.timeAxisHeight / 2
    );
  }
  ctx.fillStyle = TV_COLORS.TEXT_SECONDARY;

  // Dikey çizgilerin alt tarih etiketleri
  for (const d of drawings) {
    if (d.type !== DrawingToolType.VERTICAL) continue;
    const roundedIdx = Math.max(0, Math.min(candles.length - 1, Math.round(d.index)));
    const x = indexToX(d.index, candles.length, viewport, layout.mainPane.width);
    if (x < 0 || x > layout.mainPane.width) continue;
    const label = formatCandleTimestamp(candles[roundedIdx].time, timeframe, true);
    ctx.font = timeFont;
    const boxW = ctx.measureText(label).width + (isCompactTime ? 10 : 14);
    const boxX = Math.max(2, Math.min(layout.mainPane.width - boxW - 2, x - boxW / 2));
    ctx.fillStyle = d.color;
    ctx.fillRect(boxX, axisY + 2, boxW, layout.timeAxisHeight - 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, boxX + boxW / 2, axisY + layout.timeAxisHeight / 2);
  }

  // Crosshair tarih/saat etiketi
  if (
    crosshair.visible &&
    crosshair.hoveredIndex !== null &&
    crosshair.hoveredIndex >= 0 &&
    crosshair.hoveredIndex < candles.length
  ) {
    const hoveredCandle = candles[crosshair.hoveredIndex];
    const detailedLabel = formatCandleTimestamp(hoveredCandle.time, timeframe, true);
    ctx.font = timeFont;
    const boxW = ctx.measureText(detailedLabel).width + (isCompactTime ? 12 : 18);
    const boxX = Math.max(
      2,
      Math.min(layout.mainPane.width - boxW - 2, crosshair.x - boxW / 2)
    );

    ctx.fillStyle = TV_COLORS.LABEL_BG;
    ctx.fillRect(boxX, axisY + 2, boxW, layout.timeAxisHeight - 4);
    ctx.fillStyle = TV_COLORS.TEXT_BRIGHT;
    ctx.textAlign = 'center';
    ctx.fillText(detailedLabel, boxX + boxW / 2, axisY + layout.timeAxisHeight / 2);
  }
}

// ============================================================================
// PINE SCRIPT V5 GÖRSELLEŞTİRME KATMANI (OVERLAY & ALT PANEL)
// ============================================================================

function formatPineScalar(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${(val / 1_000).toFixed(1)}K`;
  if (abs >= 100) return val.toFixed(2);
  if (abs >= 1) return val.toFixed(2);
  return val.toFixed(3);
}

function drawPineBgColors(
  ctx: CanvasRenderingContext2D,
  script: PineCompiledScript,
  startIndex: number,
  endIndex: number,
  candleCount: number,
  viewport: ViewportState,
  pane: PanelRect
): void {
  if (script.bgcolors.length === 0) return;
  const colW = Math.max(1, viewport.candleSpacing);
  ctx.save();
  for (const bg of script.bgcolors) {
    for (let i = startIndex; i <= endIndex; i++) {
      const c = bg.colors[i];
      if (!c) continue;
      const x = indexToX(i, candleCount, viewport, pane.width);
      ctx.fillStyle = c;
      ctx.fillRect(x - colW / 2, pane.y, colW + 0.5, pane.height);
    }
  }
  ctx.restore();
}

function drawPineHlines(
  ctx: CanvasRenderingContext2D,
  hlines: ReadonlyArray<PineHlineOutput>,
  pane: PanelRect,
  valToY: (val: number) => number
): void {
  if (hlines.length === 0) return;
  ctx.save();
  for (const hl of hlines) {
    const y = snapPx(valToY(hl.price));
    if (y < pane.y || y > pane.y + pane.height) continue;
    ctx.strokeStyle = hl.color;
    ctx.lineWidth = hl.linewidth;
    if (hl.linestyle === 'dashed') ctx.setLineDash([5, 4]);
    else if (hl.linestyle === 'dotted') ctx.setLineDash([2, 3]);
    else ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(pane.x, y);
    ctx.lineTo(pane.x + pane.width, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPineFills(
  ctx: CanvasRenderingContext2D,
  script: PineCompiledScript,
  startIndex: number,
  endIndex: number,
  candleCount: number,
  viewport: ViewportState,
  pane: PanelRect,
  valToY: (val: number) => number
): void {
  if (script.fills.length === 0) return;
  const plotMap = new Map<string, ReadonlyArray<number | null>>();
  for (const p of script.plots) plotMap.set(p.id, p.values);
  const hlineMap = new Map<string, number>();
  for (const h of script.hlines) hlineMap.set(h.id, h.price);

  const getVal = (id: string, idx: number): number | null => {
    const pArr = plotMap.get(id);
    if (pArr) return pArr[idx] ?? null;
    const hVal = hlineMap.get(id);
    return hVal !== undefined ? hVal : null;
  };

  ctx.save();
  for (const fill of script.fills) {
    for (let i = Math.max(1, startIndex); i <= endIndex; i++) {
      const a0 = getVal(fill.plot1Id, i - 1);
      const a1 = getVal(fill.plot1Id, i);
      const b0 = getVal(fill.plot2Id, i - 1);
      const b1 = getVal(fill.plot2Id, i);
      if (a0 === null || a1 === null || b0 === null || b1 === null) continue;
      const fillCol = fill.colors ? fill.colors[i] : fill.color;
      if (!fillCol) continue;

      const x0 = indexToX(i - 1, candleCount, viewport, pane.width);
      const x1 = indexToX(i, candleCount, viewport, pane.width);
      ctx.fillStyle = fillCol;
      ctx.beginPath();
      ctx.moveTo(x0, valToY(a0));
      ctx.lineTo(x1, valToY(a1));
      ctx.lineTo(x1, valToY(b1));
      ctx.lineTo(x0, valToY(b0));
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawPinePlots(
  ctx: CanvasRenderingContext2D,
  plots: ReadonlyArray<PinePlotOutput>,
  startIndex: number,
  endIndex: number,
  candleCount: number,
  viewport: ViewportState,
  pane: PanelRect,
  valToY: (val: number) => number,
  zeroY: number | null
): void {
  if (plots.length === 0) return;
  const barW = Math.max(2, Math.min(14, viewport.candleSpacing * 0.64));

  for (const plot of plots) {
    if (plot.displayDataWindowOnly) continue;
    ctx.save();

    if (plot.style === 'histogram' || plot.style === 'columns') {
      const baseY = zeroY ?? pane.y + pane.height;
      for (let i = startIndex; i <= endIndex; i++) {
        const v = plot.values[i];
        if (v === null || !Number.isFinite(v)) continue;
        const col = plot.colors ? plot.colors[i] : plot.color;
        if (!col) continue;
        const x = indexToX(i, candleCount, viewport, pane.width);
        const y = valToY(v);
        const top = Math.min(y, baseY);
        const h = Math.max(1, Math.abs(baseY - y));
        ctx.fillStyle = col;
        const w = plot.style === 'histogram' ? Math.max(2, barW * 0.78) : barW;
        ctx.fillRect(Math.round(x - w / 2), Math.round(top), Math.max(1, Math.round(w)), Math.round(h));
      }
      ctx.restore();
      continue;
    }

    if (plot.style === 'circles' || plot.style === 'cross') {
      const r = Math.max(2, plot.linewidth + 1);
      for (let i = startIndex; i <= endIndex; i++) {
        const v = plot.values[i];
        if (v === null || !Number.isFinite(v)) continue;
        const col = plot.colors ? plot.colors[i] : plot.color;
        if (!col) continue;
        const x = indexToX(i, candleCount, viewport, pane.width);
        const y = valToY(v);
        if (plot.style === 'circles') {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(1.25, plot.linewidth * 0.8);
          ctx.beginPath();
          ctx.moveTo(x - r, y);
          ctx.lineTo(x + r, y);
          ctx.moveTo(x, y - r);
          ctx.lineTo(x, y + r);
          ctx.stroke();
        }
      }
      ctx.restore();
      continue;
    }

    // Alan dolgusu (area)
    if (plot.style === 'area') {
      const baseY = zeroY ?? pane.y + pane.height;
      ctx.fillStyle = hexToRgba(plot.color, 0.16);
      let openPath = false;
      let firstX = 0;
      let lastX = 0;
      ctx.beginPath();
      for (let i = startIndex; i <= endIndex; i++) {
        const v = plot.values[i];
        if (v === null || !Number.isFinite(v)) {
          if (openPath) {
            ctx.lineTo(lastX, baseY);
            ctx.lineTo(firstX, baseY);
            ctx.closePath();
            ctx.fill();
            ctx.beginPath();
            openPath = false;
          }
          continue;
        }
        const x = indexToX(i, candleCount, viewport, pane.width);
        const y = valToY(v);
        if (!openPath) {
          ctx.moveTo(x, y);
          firstX = x;
          openPath = true;
        } else {
          ctx.lineTo(x, y);
        }
        lastX = x;
      }
      if (openPath) {
        ctx.lineTo(lastX, baseY);
        ctx.lineTo(firstX, baseY);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Çizgi / Basamaklı Çizgi (dinamik bar bazlı renk değişimi destekli)
    ctx.lineWidth = plot.linewidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (plot.colors) {
      for (let i = Math.max(1, startIndex); i <= endIndex; i++) {
        const v0 = plot.values[i - 1];
        const v1 = plot.values[i];
        if (v0 === null || v1 === null || !Number.isFinite(v0) || !Number.isFinite(v1)) continue;
        const col = plot.colors[i] ?? plot.color;
        if (!col) continue;
        const x0 = indexToX(i - 1, candleCount, viewport, pane.width);
        const y0 = valToY(v0);
        const x1 = indexToX(i, candleCount, viewport, pane.width);
        const y1 = valToY(v1);
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        if (plot.style === 'stepline') {
          ctx.lineTo(x1, y0);
        }
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = plot.color;
      ctx.beginPath();
      let started = false;
      let prevY = 0;
      for (let i = startIndex; i <= endIndex; i++) {
        const v = plot.values[i];
        if (v === null || !Number.isFinite(v)) {
          started = false;
          continue;
        }
        const x = indexToX(i, candleCount, viewport, pane.width);
        const y = valToY(v);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          if (plot.style === 'stepline') ctx.lineTo(x, prevY);
          ctx.lineTo(x, y);
        }
        prevY = y;
      }
      ctx.stroke();
    }

    ctx.restore();
  }
}

function drawPineShapes(
  ctx: CanvasRenderingContext2D,
  shapes: ReadonlyArray<PineShapeOutput>,
  candles: ReadonlyArray<Candle>,
  startIndex: number,
  endIndex: number,
  viewport: ViewportState,
  pane: PanelRect,
  valToY: (val: number) => number,
  isMainPane: boolean
): void {
  if (shapes.length === 0) return;

  ctx.save();
  for (const shape of shapes) {
    for (let i = startIndex; i <= endIndex; i++) {
      if (!shape.series[i]) continue;
      const candle = candles[i];
      if (!candle) continue;

      const x = indexToX(i, candles.length, viewport, pane.width);
      const isBelow =
        shape.location === 'belowbar' || shape.location === 'bottom';

      let anchorY: number;
      if (shape.location === 'top') {
        anchorY = pane.y + 18;
      } else if (shape.location === 'bottom') {
        anchorY = pane.y + pane.height - 18;
      } else if (isMainPane) {
        anchorY = isBelow ? valToY(candle.low) + 14 : valToY(candle.high) - 14;
      } else {
        anchorY = isBelow ? pane.y + pane.height - 16 : pane.y + 16;
      }

      anchorY = Math.max(pane.y + 14, Math.min(pane.y + pane.height - 14, anchorY));

      if (shape.style === 'labelup' || shape.style === 'labeldown') {
        const text = shape.text || (shape.style === 'labelup' ? 'AL' : 'SAT');
        ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
        const tw = ctx.measureText(text).width;
        const boxW = Math.max(24, tw + 12);
        const boxH = 18;
        const boxX = Math.round(x - boxW / 2);
        const boxY = Math.round(shape.style === 'labelup' ? anchorY : anchorY - boxH);

        ctx.fillStyle = shape.color;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 3);
        ctx.fill();

        // Küçük işaretçi üçgeni
        ctx.beginPath();
        if (shape.style === 'labelup') {
          ctx.moveTo(x, boxY - 4);
          ctx.lineTo(x - 4, boxY);
          ctx.lineTo(x + 4, boxY);
        } else {
          ctx.moveTo(x, boxY + boxH + 4);
          ctx.lineTo(x - 4, boxY + boxH);
          ctx.lineTo(x + 4, boxY + boxH);
        }
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = shape.textcolor || '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, boxY + boxH / 2 + 0.5);
        continue;
      }

      // Üçgen / Ok / Elmas / Daire işaretleri
      ctx.fillStyle = shape.color;
      ctx.strokeStyle = shape.color;
      const sz = 5;

      if (shape.style === 'triangleup' || shape.style === 'arrowup') {
        ctx.beginPath();
        ctx.moveTo(x, anchorY - sz);
        ctx.lineTo(x - sz, anchorY + sz);
        ctx.lineTo(x + sz, anchorY + sz);
        ctx.closePath();
        ctx.fill();
      } else if (shape.style === 'triangledown' || shape.style === 'arrowdown') {
        ctx.beginPath();
        ctx.moveTo(x, anchorY + sz);
        ctx.lineTo(x - sz, anchorY - sz);
        ctx.lineTo(x + sz, anchorY - sz);
        ctx.closePath();
        ctx.fill();
      } else if (shape.style === 'diamond') {
        ctx.beginPath();
        ctx.moveTo(x, anchorY - sz);
        ctx.lineTo(x + sz, anchorY);
        ctx.lineTo(x, anchorY + sz);
        ctx.lineTo(x - sz, anchorY);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(x, anchorY, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      if (shape.text) {
        ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = shape.textcolor || shape.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(shape.text, x, isBelow ? anchorY + 13 : anchorY - 13);
      }
    }
  }
  ctx.restore();
}

function drawPineSubPane(
  ctx: CanvasRenderingContext2D,
  subPane: PineSubPaneLayout,
  script: PineCompiledScript,
  candles: ReadonlyArray<Candle>,
  stepSeconds: number,
  startIndex: number,
  endIndex: number,
  viewport: ViewportState,
  timeTicks: ReadonlyArray<number>,
  hoveredIndex: number | null
): SubPaneScale | null {
  const pane = subPane.rect;
  const padTop = 22;
  const padBottom = 10;

  // Görünür aralıktaki min/max değerleri (plotlar + hlinelar + line/box nesneleri)
  let minVal = Infinity;
  let maxVal = -Infinity;

  for (const plot of script.plots) {
    if (plot.displayDataWindowOnly) continue;
    for (let i = startIndex; i <= endIndex; i++) {
      const v = plot.values[i];
      if (v !== null && Number.isFinite(v)) {
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }
  }
  for (const hl of script.hlines) {
    if (Number.isFinite(hl.price)) {
      if (hl.price < minVal) minVal = hl.price;
      if (hl.price > maxVal) maxVal = hl.price;
    }
  }

  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    minVal = 0;
    maxVal = 100;
  } else if (Math.abs(maxVal - minVal) < 1e-6) {
    minVal -= 1;
    maxVal += 1;
  } else {
    const pad = (maxVal - minVal) * 0.1;
    minVal -= pad;
    maxVal += pad;
  }

  const valToY = (val: number) => subPaneValueToY(val, minVal, maxVal, pane, padTop, padBottom);
  const zeroY = minVal <= 0 && maxVal >= 0 ? valToY(0) : null;

  ctx.save();
  clipRect(ctx, pane);

  // Dikey zaman ızgarası
  ctx.strokeStyle = TV_COLORS.GRID_LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const idx of timeTicks) {
    const tx = snapPx(indexToX(idx, candles.length, viewport, pane.width));
    ctx.moveTo(tx, pane.y);
    ctx.lineTo(tx, pane.y + pane.height);
  }
  ctx.stroke();

  const isCollapsed = Boolean(subPane.collapsed) || pane.height <= 32;
  if (subPane.visible && !isCollapsed) {
    drawPineBgColors(ctx, script, startIndex, endIndex, candles.length, viewport, pane);
    drawPineBoxes(ctx, script.boxes, candles, stepSeconds, viewport, pane, valToY);
    drawPineHlines(ctx, script.hlines, pane, valToY);
    drawPineFills(ctx, script, startIndex, endIndex, candles.length, viewport, pane, valToY);
    drawPinePlots(ctx, script.plots, startIndex, endIndex, candles.length, viewport, pane, valToY, zeroY);
    drawPineLines(ctx, script.lines, candles, stepSeconds, viewport, pane, valToY);
    drawPineShapes(ctx, script.shapes, candles, startIndex, endIndex, viewport, pane, valToY, false);
    drawPineLabels(ctx, script.labels, candles, stepSeconds, viewport, pane, valToY);
  }

  // Sol üst Pine alt panel bilgi şeridi
  const refIdx =
    hoveredIndex !== null && hoveredIndex >= 0 && hoveredIndex < candles.length
      ? hoveredIndex
      : candles.length - 1;

  let cursorX = pane.x + 10;
  const labelY = pane.y + 11;
  ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = subPane.visible ? '#d1d4dc' : '#787b86';
  const titleLabel = `${script.shortTitle} [Pine]`;
  ctx.fillText(titleLabel, cursorX, labelY);
  cursorX += ctx.measureText(titleLabel).width + 10;

  ctx.font = FONT_MONO_10;
  for (const plot of script.plots.slice(0, 4)) {
    const v = plot.values[refIdx];
    const text = v !== null && Number.isFinite(v) ? formatPineScalar(v) : '—';
    const col = plot.colors?.[refIdx] ?? plot.color;
    ctx.fillStyle = subPane.visible ? col : '#787b86';
    const seg = `${plot.title}: ${text}`;
    if (cursorX + ctx.measureText(seg).width < pane.width - 12) {
      ctx.fillText(seg, cursorX, labelY);
      cursorX += ctx.measureText(seg).width + 10;
    }
  }

  ctx.restore();

  if (isCollapsed || !subPane.visible) {
    return null;
  }

  // Sağ eksen kademeleri ve son değer rozeti
  const midVal = (minVal + maxVal) / 2;
  const ticks = [maxVal, midVal, minVal];
  const primaryPlot = script.plots.find((p) => !p.displayDataWindowOnly) ?? script.plots[0];
  let lastVal: number | null = null;
  let badgeColor = primaryPlot?.color ?? TV_COLORS.ACCENT;
  if (primaryPlot) {
    for (let i = primaryPlot.values.length - 1; i >= 0; i--) {
      const v = primaryPlot.values[i];
      if (v !== null && Number.isFinite(v)) {
        lastVal = v;
        badgeColor = primaryPlot.colors?.[i] ?? primaryPlot.color;
        break;
      }
    }
  }

  return {
    id: `pine:${subPane.scriptId}`,
    pane,
    min: minVal,
    max: maxVal,
    padTop,
    padBottom,
    ticks,
    formatVal: formatPineScalar,
    lastVal,
    badgeColor,
  };
}

// ============================================================================
// PINE SCRIPT V6 ÇİZİM NESNELERİ (BOX / LINE / LABEL + TOOLTIP HIT-TEST)
// ============================================================================

function pineXToScreenX(
  rawX: number,
  xloc: PineXloc,
  candles: ReadonlyArray<Candle>,
  stepSeconds: number,
  viewport: ViewportState,
  paneWidth: number
): number {
  const idx =
    xloc === 'bar_time'
      ? timestampToIndex(rawX / 1000, candles, stepSeconds)
      : rawX;
  return indexToX(idx, candles.length, viewport, paneWidth);
}

function isTransparentCssColor(color: string | null | undefined): boolean {
  if (!color) return true;
  const trimmed = color.trim().toLowerCase();
  if (trimmed === 'transparent' || trimmed === 'none') return true;
  const rgbaMatch = trimmed.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\s*\)/);
  if (rgbaMatch && parseFloat(rgbaMatch[1]) <= 0.01) return true;
  if (/^#[0-9a-f]{8}$/.test(trimmed) && trimmed.endsWith('00')) return true;
  return false;
}

function applyPineDash(
  ctx: CanvasRenderingContext2D,
  style: string
): void {
  if (style === 'dashed' || style === 'style_dashed') {
    ctx.setLineDash([6, 4]);
  } else if (style === 'dotted' || style === 'style_dotted') {
    ctx.setLineDash([2, 3]);
  } else {
    ctx.setLineDash([]);
  }
}

function resolvePineFontPx(size: string): number {
  switch (size) {
    case 'tiny':
      return 9;
    case 'small':
      return 11;
    case 'large':
      return 14;
    case 'huge':
      return 16;
    default:
      return 12;
  }
}

function drawPineBoxes(
  ctx: CanvasRenderingContext2D,
  boxes: ReadonlyArray<PineBoxOutput>,
  candles: ReadonlyArray<Candle>,
  stepSeconds: number,
  viewport: ViewportState,
  pane: PanelRect,
  valToY: (val: number) => number
): void {
  if (boxes.length === 0 || candles.length === 0) return;

  ctx.save();
  for (const box of boxes) {
    if (!Number.isFinite(box.top) || !Number.isFinite(box.bottom)) continue;
    let x1 = pineXToScreenX(box.left, box.xloc, candles, stepSeconds, viewport, pane.width);
    let x2 = pineXToScreenX(box.right, box.xloc, candles, stepSeconds, viewport, pane.width);

    if (box.extend === 'right' || box.extend === 'both') {
      x2 = Math.max(x2, pane.x + pane.width + 4);
    }
    if (box.extend === 'left' || box.extend === 'both') {
      x1 = Math.min(x1, pane.x - 4);
    }

    const leftX = Math.min(x1, x2);
    const rightX = Math.max(x1, x2);
    if (rightX < pane.x - 10 || leftX > pane.x + pane.width + 10) continue;

    const y1 = valToY(box.top);
    const y2 = valToY(box.bottom);
    const topY = Math.min(y1, y2);
    const height = Math.max(1.5, Math.abs(y2 - y1));
    const width = Math.max(2, rightX - leftX);

    if (!isTransparentCssColor(box.bgcolor)) {
      ctx.fillStyle = box.bgcolor;
      ctx.fillRect(leftX, topY, width, height);
    }

    if (box.borderWidth > 0 && !isTransparentCssColor(box.borderColor)) {
      ctx.strokeStyle = box.borderColor;
      ctx.lineWidth = box.borderWidth;
      applyPineDash(ctx, box.borderStyle);
      ctx.strokeRect(snapPx(leftX), snapPx(topY), Math.max(1, width), Math.max(1, height));
      ctx.setLineDash([]);
    }

    if (box.text) {
      const fontPx = resolvePineFontPx(box.textSize);
      ctx.font = `600 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = box.textColor || '#d1d4dc';
      ctx.textBaseline = 'middle';
      const pad = 6;
      if (box.textHalign === 'left') {
        ctx.textAlign = 'left';
        ctx.fillText(box.text, leftX + pad, topY + height / 2);
      } else if (box.textHalign === 'right') {
        ctx.textAlign = 'right';
        ctx.fillText(box.text, rightX - pad, topY + height / 2);
      } else {
        ctx.textAlign = 'center';
        ctx.fillText(box.text, leftX + width / 2, topY + height / 2);
      }
    }
  }
  ctx.restore();
}

function drawPineLines(
  ctx: CanvasRenderingContext2D,
  lines: ReadonlyArray<PineLineOutput>,
  candles: ReadonlyArray<Candle>,
  stepSeconds: number,
  viewport: ViewportState,
  pane: PanelRect,
  valToY: (val: number) => number
): void {
  if (lines.length === 0 || candles.length === 0) return;

  ctx.save();
  for (const ln of lines) {
    if (!Number.isFinite(ln.y1) || !Number.isFinite(ln.y2)) continue;
    if (isTransparentCssColor(ln.color)) continue;

    let sx1 = pineXToScreenX(ln.x1, ln.xloc, candles, stepSeconds, viewport, pane.width);
    let sx2 = pineXToScreenX(ln.x2, ln.xloc, candles, stepSeconds, viewport, pane.width);
    let sy1 = valToY(ln.y1);
    let sy2 = valToY(ln.y2);

    const dx = sx2 - sx1;
    const dy = sy2 - sy1;
    if (Math.abs(dx) > 0.01) {
      const slope = dy / dx;
      if (ln.extend === 'right' || ln.extend === 'both') {
        const targetX = pane.x + pane.width + 8;
        if (dx > 0 && targetX > sx2) {
          sy2 = sy1 + slope * (targetX - sx1);
          sx2 = targetX;
        } else if (dx < 0 && targetX > sx1) {
          sy1 = sy2 + slope * (targetX - sx2);
          sx1 = targetX;
        }
      }
      if (ln.extend === 'left' || ln.extend === 'both') {
        const targetX = pane.x - 8;
        if (dx > 0 && targetX < sx1) {
          sy1 = sy2 + slope * (targetX - sx2);
          sx1 = targetX;
        } else if (dx < 0 && targetX < sx2) {
          sy2 = sy1 + slope * (targetX - sx1);
          sx2 = targetX;
        }
      }
    }

    const minX = Math.min(sx1, sx2);
    const maxX = Math.max(sx1, sx2);
    if (maxX < pane.x - 20 || minX > pane.x + pane.width + 20) continue;

    // Yatay çizgilerde keskin 1px piksel hizalaması uygula
    const isHoriz = Math.abs(sy1 - sy2) < 0.5;
    const py1 = isHoriz ? snapPx(sy1) : sy1;
    const py2 = isHoriz ? py1 : sy2;

    ctx.strokeStyle = ln.color;
    ctx.lineWidth = Math.max(1, ln.width);
    applyPineDash(ctx, ln.style);
    ctx.beginPath();
    ctx.moveTo(sx1, py1);
    ctx.lineTo(sx2, py2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Ok uçlu çizgi stilleri (arrow_left / arrow_right / arrow_both)
    if (ln.style === 'arrow_right' || ln.style === 'arrow_both') {
      drawLineArrowHead(ctx, sx1, py1, sx2, py2, ln.color);
    }
    if (ln.style === 'arrow_left' || ln.style === 'arrow_both') {
      drawLineArrowHead(ctx, sx2, py2, sx1, py1, ln.color);
    }
  }
  ctx.restore();
}

function drawLineArrowHead(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: string
): void {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  const size = 7;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - size * Math.cos(angle - 0.45), toY - size * Math.sin(angle - 0.45));
  ctx.lineTo(toX - size * Math.cos(angle + 0.45), toY - size * Math.sin(angle + 0.45));
  ctx.closePath();
  ctx.fill();
}

interface PineLabelBoxGeometry {
  readonly boxX: number;
  readonly boxY: number;
  readonly boxW: number;
  readonly boxH: number;
  readonly lines: ReadonlyArray<string>;
  readonly fontPx: number;
  readonly lineHeight: number;
  readonly padX: number;
  readonly padY: number;
}

function computePineLabelGeometry(
  ctx: CanvasRenderingContext2D | null,
  lbl: PineLabelOutput,
  anchorX: number,
  anchorY: number
): PineLabelBoxGeometry {
  const fontPx = resolvePineFontPx(lbl.size);
  const lineHeight = Math.round(fontPx * 1.32);
  const textLines = (lbl.text || '').split('\n');
  const transparentBg = isTransparentCssColor(lbl.color) || lbl.style === 'style_none';
  const padX = transparentBg ? 4 : 7;
  const padY = transparentBg ? 2 : 4;

  let maxTextW = 0;
  if (ctx) {
    ctx.font = `600 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
    for (const ln of textLines) {
      maxTextW = Math.max(maxTextW, ctx.measureText(ln).width);
    }
  } else {
    for (const ln of textLines) {
      maxTextW = Math.max(maxTextW, ln.length * fontPx * 0.62);
    }
  }

  const boxW = Math.max(14, maxTextW + padX * 2);
  const boxH = Math.max(fontPx + padY * 2, textLines.length * lineHeight + padY * 2);

  let boxX = anchorX - boxW / 2;
  let boxY = anchorY - boxH / 2;

  switch (lbl.style) {
    case 'style_label_lower_left':
      // Sol-alt köşe anchor'a oturur -> etiket sağda ve çizginin ÜSTÜNDE (Likidite PRO Tepe)
      boxX = anchorX + 2;
      boxY = anchorY - boxH - 2;
      break;
    case 'style_label_upper_left':
      // Sol-üst köşe anchor'a oturur -> etiket sağda ve çizginin ALTINDA (Likidite PRO Dip)
      boxX = anchorX + 2;
      boxY = anchorY + 2;
      break;
    case 'style_label_lower_right':
      boxX = anchorX - boxW - 2;
      boxY = anchorY - boxH - 2;
      break;
    case 'style_label_upper_right':
      boxX = anchorX - boxW - 2;
      boxY = anchorY + 2;
      break;
    case 'style_label_left':
      boxX = anchorX + 6;
      boxY = anchorY - boxH / 2;
      break;
    case 'style_label_right':
      boxX = anchorX - boxW - 6;
      boxY = anchorY - boxH / 2;
      break;
    case 'style_label_up':
      boxX = anchorX - boxW / 2;
      boxY = anchorY + 6;
      break;
    case 'style_label_down':
      boxX = anchorX - boxW / 2;
      boxY = anchorY - boxH - 6;
      break;
    case 'style_label_center':
    case 'style_none':
    default:
      boxX = anchorX - boxW / 2;
      boxY = anchorY - boxH / 2;
      break;
  }

  return {
    boxX,
    boxY,
    boxW,
    boxH,
    lines: textLines,
    fontPx,
    lineHeight,
    padX,
    padY,
  };
}

function drawPineLabels(
  ctx: CanvasRenderingContext2D,
  labels: ReadonlyArray<PineLabelOutput>,
  candles: ReadonlyArray<Candle>,
  stepSeconds: number,
  viewport: ViewportState,
  pane: PanelRect,
  valToY: (val: number) => number
): void {
  if (labels.length === 0 || candles.length === 0) return;

  ctx.save();
  for (const lbl of labels) {
    if (!Number.isFinite(lbl.y)) continue;
    const ax = pineXToScreenX(lbl.x, lbl.xloc, candles, stepSeconds, viewport, pane.width);
    const ay = valToY(lbl.y);

    if (ax < pane.x - 180 || ax > pane.x + pane.width + 180) continue;
    if (ay < pane.y - 60 || ay > pane.y + pane.height + 60) continue;

    // Salt geometrik işaret stilleri (metinsiz daire/üçgen/elmas/çarpı)
    if (
      !lbl.text &&
      (lbl.style === 'style_circle' ||
        lbl.style === 'style_diamond' ||
        lbl.style === 'style_triangleup' ||
        lbl.style === 'style_triangledown' ||
        lbl.style === 'style_cross' ||
        lbl.style === 'style_xcross')
    ) {
      const r = lbl.size === 'tiny' ? 3 : lbl.size === 'small' ? 4 : 5;
      ctx.fillStyle = lbl.color;
      ctx.strokeStyle = lbl.color;
      ctx.lineWidth = 1.5;
      if (lbl.style === 'style_circle') {
        ctx.beginPath();
        ctx.arc(ax, ay, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (lbl.style === 'style_diamond') {
        ctx.beginPath();
        ctx.moveTo(ax, ay - r);
        ctx.lineTo(ax + r, ay);
        ctx.lineTo(ax, ay + r);
        ctx.lineTo(ax - r, ay);
        ctx.closePath();
        ctx.fill();
      } else if (lbl.style === 'style_triangleup') {
        ctx.beginPath();
        ctx.moveTo(ax, ay - r);
        ctx.lineTo(ax - r, ay + r);
        ctx.lineTo(ax + r, ay + r);
        ctx.closePath();
        ctx.fill();
      } else if (lbl.style === 'style_triangledown') {
        ctx.beginPath();
        ctx.moveTo(ax, ay + r);
        ctx.lineTo(ax - r, ay - r);
        ctx.lineTo(ax + r, ay - r);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(ax - r, ay - r);
        ctx.lineTo(ax + r, ay + r);
        ctx.moveTo(ax + r, ay - r);
        ctx.lineTo(ax - r, ay + r);
        ctx.stroke();
      }
      continue;
    }

    if (!lbl.text) continue;

    const geom = computePineLabelGeometry(ctx, lbl, ax, ay);
    const transparentBg = isTransparentCssColor(lbl.color) || lbl.style === 'style_none';

    if (!transparentBg) {
      ctx.fillStyle = lbl.color;
      ctx.beginPath();
      ctx.roundRect(Math.round(geom.boxX), Math.round(geom.boxY), Math.round(geom.boxW), Math.round(geom.boxH), 3);
      ctx.fill();

      // TradingView işaretçi üçgeni
      if (lbl.style === 'style_label_up') {
        ctx.beginPath();
        ctx.moveTo(ax, geom.boxY - 5);
        ctx.lineTo(ax - 4, geom.boxY);
        ctx.lineTo(ax + 4, geom.boxY);
        ctx.closePath();
        ctx.fill();
      } else if (lbl.style === 'style_label_down') {
        ctx.beginPath();
        ctx.moveTo(ax, geom.boxY + geom.boxH + 5);
        ctx.lineTo(ax - 4, geom.boxY + geom.boxH);
        ctx.lineTo(ax + 4, geom.boxY + geom.boxH);
        ctx.closePath();
        ctx.fill();
      } else if (lbl.style === 'style_label_left') {
        ctx.beginPath();
        ctx.moveTo(geom.boxX - 5, ay);
        ctx.lineTo(geom.boxX, ay - 4);
        ctx.lineTo(geom.boxX, ay + 4);
        ctx.closePath();
        ctx.fill();
      } else if (lbl.style === 'style_label_right') {
        ctx.beginPath();
        ctx.moveTo(geom.boxX + geom.boxW + 5, ay);
        ctx.lineTo(geom.boxX + geom.boxW, ay - 4);
        ctx.lineTo(geom.boxX + geom.boxW, ay + 4);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.font = `600 ${geom.fontPx}px "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = 'middle';
    const alignLeft =
      lbl.style === 'style_label_lower_left' ||
      lbl.style === 'style_label_upper_left' ||
      lbl.style === 'style_label_left';
    const alignRight =
      lbl.style === 'style_label_lower_right' ||
      lbl.style === 'style_label_upper_right' ||
      lbl.style === 'style_label_right';

    ctx.textAlign = alignLeft ? 'left' : alignRight ? 'right' : 'center';
    const textX = alignLeft
      ? geom.boxX + geom.padX
      : alignRight
        ? geom.boxX + geom.boxW - geom.padX
        : geom.boxX + geom.boxW / 2;

    for (let li = 0; li < geom.lines.length; li++) {
      const ly = geom.boxY + geom.padY + geom.lineHeight * (li + 0.5);
      if (transparentBg) {
        // Şeffaf arka planda koyu kontur ile mumlar/ızgara üstünde maksimum okunurluk sağla
        ctx.strokeStyle = 'rgba(19, 23, 34, 0.92)';
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.strokeText(geom.lines[li], textX, ly);
      }
      ctx.fillStyle = lbl.textcolor || '#ffffff';
      ctx.fillText(geom.lines[li], textX, ly);
    }
  }
  ctx.restore();
}

export interface PineHoveredLabelHit {
  readonly label: PineLabelOutput;
  readonly screenX: number;
  readonly screenY: number;
}

/**
 * Fare imleci bir Pine Script `label.new(..., tooltip=...)` nesnesinin üzerindeyse
 * tooltip kartını göstermek için eşleşen etiketi ve ekran konumunu döndürür.
 */
export function hitTestPineLabelTooltip(
  mouseX: number,
  mouseY: number,
  scripts: ReadonlyArray<PineCompiledScript>,
  candles: ReadonlyArray<Candle>,
  timeframe: TimeframeKey,
  viewport: ViewportState,
  pane: PanelRect
): PineHoveredLabelHit | null {
  if (candles.length === 0 || scripts.length === 0) return null;
  if (
    mouseX < pane.x ||
    mouseX > pane.x + pane.width ||
    mouseY < pane.y ||
    mouseY > pane.y + pane.height
  ) {
    return null;
  }

  const { minPrice, maxPrice } = computeVisiblePriceRange(candles, viewport, pane.width);
  const stepSeconds = TIMEFRAME_SPECS[timeframe].stepSeconds;

  for (let si = scripts.length - 1; si >= 0; si--) {
    const script = scripts[si];
    if (!script.overlay || !script.visible || script.labels.length === 0) continue;
    for (let li = script.labels.length - 1; li >= 0; li--) {
      const lbl = script.labels[li];
      if (!lbl.tooltip) continue;
      const ax = pineXToScreenX(lbl.x, lbl.xloc, candles, stepSeconds, viewport, pane.width);
      const ay = priceToY(lbl.y, minPrice, maxPrice, pane, viewport.logScale);
      const geom = computePineLabelGeometry(null, lbl, ax, ay);
      const pad = 6;
      if (
        mouseX >= geom.boxX - pad &&
        mouseX <= geom.boxX + geom.boxW + pad &&
        mouseY >= geom.boxY - pad &&
        mouseY <= geom.boxY + geom.boxH + pad
      ) {
        return {
          label: lbl,
          screenX: Math.min(pane.width - 260, Math.max(12, geom.boxX)),
          screenY: Math.max(44, geom.boxY),
        };
      }
    }
  }
  return null;
}


