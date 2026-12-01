/**
 * [MODÜL: TİP TANIMLARI]
 * Amaç: Grafik motoru, piyasa verisi, çizim nesneleri, grafik stilleri ve
 * indikatörler için değişmez (immutable) ve katı tipli sözleşmeleri tanımlar.
 * Mimar Notu: Tüm çizim nesneleri ayrıştırılmış birleşim (Discriminated Union)
 * olarak modellendi; derleyici her araç dalında eksik özellik kalmamasını garantiler.
 */

export enum TimeframeKey {
  M15 = '15D',
  H1 = '1S',
  H4 = '4S',
  D1 = '1G',
  W1 = '1H',
}

export enum DataSourceMode {
  LIVE = 'LIVE',
  SIMULATION = 'SIMULATION',
}

export enum ChartStyle {
  CANDLES = 'candles',
  HOLLOW = 'hollow',
  LINE = 'line',
  AREA = 'area',
}

export enum DrawingToolType {
  SELECT = 'select',
  TRENDLINE = 'trendline',
  RAY = 'ray',
  HORIZONTAL = 'horizontal',
  VERTICAL = 'vertical',
  CHANNEL = 'channel',
  FIBONACCI = 'fibonacci',
  RECTANGLE = 'rectangle',
  BRUSH = 'brush',
  LONG_POSITION = 'long',
  SHORT_POSITION = 'short',
  TEXT = 'text',
  MEASURE = 'measure',
}

export enum LineStyle {
  SOLID = 'solid',
  DASHED = 'dashed',
}

export interface Candle {
  readonly time: number; // Unix saniye damgası
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volume: number;
}

export enum MarketAssetClass {
  BIST = 'BIST',
  CRYPTO = 'CRYPTO',
  FOREX = 'FOREX',
  COMMODITY = 'COMMODITY',
  US_STOCK = 'US_STOCK',
  INDEX = 'INDEX',
}

export interface StockMeta {
  readonly symbol: string;
  readonly yahooSymbol: string;
  readonly market: MarketAssetClass;
  readonly exchange: string;
  readonly currency: string;
  readonly currencySymbol: string;
  readonly decimals: number;
  readonly name: string;
  readonly sector: string;
  readonly basePrice: number;
  readonly dailyVolatility: number;
  readonly avgVolume: number;
  readonly aliases?: ReadonlyArray<string>;
  /** TradingView s3-symbol-logo SVG kimliği (örn. "crypto/XTVCBTC", "turk-hava-yollari", "country/US") */
  readonly logoId?: string;
  /** Çift bayraklı Forex pariteleri için karşıt para birimi SVG kimliği (örn. "country/TR") */
  readonly secondaryLogoId?: string;
}

/** TradingView sağ detay kartı için canlı enstrüman meta ve istatistik verisi */
export interface SymbolDetailsData {
  readonly symbol: string;
  readonly exchange: string;
  readonly fullName: string | null;
  readonly sector: string | null;
  readonly industry: string | null;
  readonly currency: string | null;
  readonly updateMode: string | null;
  readonly close: number | null;
  readonly open: number | null;
  readonly high: number | null;
  readonly low: number | null;
  readonly change: number | null;
  readonly changeAbs: number | null;
  readonly volume: number | null;
  readonly averageVolume30d: number | null;
  readonly averageVolume10d: number | null;
  readonly marketCap: number | null;
  readonly peRatio: number | null;
  readonly eps: number | null;
  readonly beta: number | null;
  readonly dividendYield: number | null;
  readonly week52High: number | null;
  readonly week52Low: number | null;
  readonly perfW: number | null;
  readonly perf1M: number | null;
  readonly perf3M: number | null;
  readonly perf6M: number | null;
  readonly perfYtd: number | null;
  readonly perfY: number | null;
  readonly recommendAll: number | null;
  readonly logoId: string | null;
  readonly secondaryLogoId: string | null;
}

export interface TimeframeSpec {
  readonly key: TimeframeKey;
  readonly label: string;
  readonly yahooInterval: string;
  readonly yahooRange: string;
  readonly aggregateFactor: number;
  readonly stepSeconds: number;
  readonly defaultCandleCount: number;
}

export enum IndicatorId {
  EMA9 = 'ema9',
  EMA20 = 'ema20',
  EMA50 = 'ema50',
  EMA100 = 'ema100',
  SMA200 = 'sma200',
  BOLLINGER = 'bollinger',
  VWAP = 'vwap',
  SUPERTREND = 'supertrend',
  ICHIMOKU = 'ichimoku',
  PSAR = 'psar',
  DONCHIAN = 'donchian',
  FVG = 'fvg',
  GOLD_CANDLE = 'goldCandle',
  GOLD_CANDLE_BEAR = 'goldCandleBear',
  VOLUME = 'volume',
  RVOL = 'rvol',
  RSI14 = 'rsi14',
  MACD = 'macd',
  STOCH_RSI = 'stochRsi',
  OBV = 'obv',
  ATR14 = 'atr14',
  CCI20 = 'cci20',
  MFI14 = 'mfi14',
  ADX14 = 'adx14',
}

export enum IndicatorCategory {
  MOVING_AVERAGE = 'moving_average',
  OSCILLATOR = 'oscillator',
  VOLUME = 'volume',
  VOLATILITY = 'volatility',
  PRICE_ACTION = 'price_action',
}

export type IndicatorPlacement = 'overlay' | 'subpane';

export interface IndicatorDefinition {
  readonly id: IndicatorId;
  readonly name: string;
  readonly shortName: string;
  readonly description: string;
  readonly paramsLabel: string;
  readonly category: IndicatorCategory;
  readonly placement: IndicatorPlacement;
  readonly color: string;
  readonly keywords: ReadonlyArray<string>;
}

export interface ActiveIndicator {
  readonly id: IndicatorId;
  readonly visible: boolean;
}

/** Geriye dönük yerel depolama uyumluluğu için eski indikatör sözleşmesi */
export interface LegacyIndicatorConfig {
  readonly ema20: boolean;
  readonly ema50: boolean;
  readonly sma200: boolean;
  readonly bollinger: boolean;
  readonly volume: boolean;
  readonly rsi14: boolean;
}

export interface BollingerPoint {
  readonly upper: number | null;
  readonly middle: number | null;
  readonly lower: number | null;
}

export interface SupertrendPoint {
  readonly value: number | null;
  readonly direction: 'up' | 'down' | null;
}

export interface IchimokuPoint {
  readonly conversion: number | null;
  readonly base: number | null;
  readonly spanA: number | null;
  readonly spanB: number | null;
}

export interface DonchianPoint {
  readonly upper: number | null;
  readonly middle: number | null;
  readonly lower: number | null;
}

export interface FvgZone {
  readonly startIndex: number;
  readonly endIndex: number;
  readonly top: number;
  readonly bottom: number;
  readonly direction: 'bullish' | 'bearish';
}

export interface MacdPoint {
  readonly macd: number | null;
  readonly signal: number | null;
  readonly histogram: number | null;
}

export interface StochRsiPoint {
  readonly k: number | null;
  readonly d: number | null;
}

export interface AdxPoint {
  readonly adx: number | null;
  readonly pdi: number | null;
  readonly mdi: number | null;
}

export interface IndicatorSeries {
  readonly ema9: ReadonlyArray<number | null>;
  readonly ema20: ReadonlyArray<number | null>;
  readonly ema50: ReadonlyArray<number | null>;
  readonly ema100: ReadonlyArray<number | null>;
  readonly sma200: ReadonlyArray<number | null>;
  readonly bollinger: ReadonlyArray<BollingerPoint>;
  readonly vwap: ReadonlyArray<number | null>;
  readonly supertrend: ReadonlyArray<SupertrendPoint>;
  readonly ichimoku: ReadonlyArray<IchimokuPoint>;
  readonly psar: ReadonlyArray<number | null>;
  readonly donchian: ReadonlyArray<DonchianPoint>;
  readonly fvgZones: ReadonlyArray<FvgZone>;
  readonly volumeMa20: ReadonlyArray<number | null>;
  readonly rvol20: ReadonlyArray<number | null>;
  readonly rsi14: ReadonlyArray<number | null>;
  readonly macd: ReadonlyArray<MacdPoint>;
  readonly stochRsi: ReadonlyArray<StochRsiPoint>;
  readonly obv: ReadonlyArray<number | null>;
  readonly atr14: ReadonlyArray<number | null>;
  readonly cci20: ReadonlyArray<number | null>;
  readonly mfi14: ReadonlyArray<number | null>;
  readonly adx14: ReadonlyArray<AdxPoint>;
}

/**
 * Grafik koordinat sistemindeki mantıksal bir nokta.
 * Mimar Notu: Mum indeksiyle birlikte Unix zaman damgası (time) da saklanır; böylece
 * 1G üzerinde çizilen bir trend veya kutu 15D/1S/4S/1H zaman dilimlerinde de birebir
 * aynı tarih ve fiyat koordinatında görünür.
 */
export interface ChartPoint {
  readonly index: number;
  readonly price: number;
  readonly time?: number;
}

export type TextVerticalAlign = 'top' | 'middle' | 'bottom';
export type TextHorizontalAlign = 'left' | 'center' | 'right';

/**
 * Herhangi bir çizim nesnesine eklenebilen TradingView metin etiketi sözleşmesi.
 * Mimar Notu: DrawingBase üzerinde opsiyonel tutularak eski localStorage çizimleriyle
 * %100 geriye dönük uyumluluk korunur.
 */
export interface DrawingLabel {
  readonly text: string;
  readonly color: string;
  readonly fontSize: number;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly vAlign: TextVerticalAlign;
  readonly hAlign: TextHorizontalAlign;
}

export interface DrawingBase {
  readonly id: string;
  readonly color: string;
  readonly lineWidth: number;
  readonly lineStyle: LineStyle;
  readonly label?: DrawingLabel;
}

export interface TrendlineDrawing extends DrawingBase {
  readonly type: DrawingToolType.TRENDLINE;
  readonly p1: ChartPoint;
  readonly p2: ChartPoint;
}

export interface RayDrawing extends DrawingBase {
  readonly type: DrawingToolType.RAY;
  readonly p1: ChartPoint;
  readonly p2: ChartPoint;
}

export interface HorizontalDrawing extends DrawingBase {
  readonly type: DrawingToolType.HORIZONTAL;
  readonly price: number;
}

export interface VerticalDrawing extends DrawingBase {
  readonly type: DrawingToolType.VERTICAL;
  readonly index: number;
  readonly time?: number;
}

export interface ChannelDrawing extends DrawingBase {
  readonly type: DrawingToolType.CHANNEL;
  readonly p1: ChartPoint;
  readonly p2: ChartPoint;
  readonly priceOffset: number;
}

export type FibonacciLabelPosition = 'left' | 'right';

export interface FibonacciStyleOptions {
  readonly extendRight?: boolean;
  readonly extendLeft?: boolean;
  readonly reverse?: boolean;
  readonly showPrices?: boolean;
  readonly showBackground?: boolean;
  readonly labelPosition?: FibonacciLabelPosition;
  readonly enabledLevels?: ReadonlyArray<number>;
}

export interface FibonacciDrawing extends DrawingBase, FibonacciStyleOptions {
  readonly type: DrawingToolType.FIBONACCI;
  readonly p1: ChartPoint;
  readonly p2: ChartPoint;
}

export interface RectangleDrawing extends DrawingBase {
  readonly type: DrawingToolType.RECTANGLE;
  readonly p1: ChartPoint;
  readonly p2: ChartPoint;
}

export interface BrushDrawing extends DrawingBase {
  readonly type: DrawingToolType.BRUSH;
  readonly points: ReadonlyArray<ChartPoint>;
}

export interface PositionStyleOptions {
  /** R:R pozisyon büyüklüğü hesabı için portföy tutarı (varsayılan: 100.000) */
  readonly accountSize?: number;
  /** İşlem başı riske edilen sermaye yüzdesi (varsayılan: %1) */
  readonly riskPercent?: number;
  /** Grafik üzerinde detaylı kâr/zarar ve adet bantlarını göster (varsayılan: true) */
  readonly showStats?: boolean;
}

export interface PositionDrawing extends DrawingBase, PositionStyleOptions {
  readonly type: DrawingToolType.LONG_POSITION | DrawingToolType.SHORT_POSITION;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly startTime?: number;
  readonly endTime?: number;
  readonly entryPrice: number;
  readonly targetPrice: number;
  readonly stopPrice: number;
}

export interface TextDrawing extends DrawingBase {
  readonly type: DrawingToolType.TEXT;
  readonly point: ChartPoint;
  readonly text: string;
  readonly fontSize: number;
  readonly bold?: boolean;
  readonly italic?: boolean;
}

export interface MeasureOverlay {
  readonly p1: ChartPoint;
  readonly p2: ChartPoint;
}

export type DrawingObject =
  | TrendlineDrawing
  | RayDrawing
  | HorizontalDrawing
  | VerticalDrawing
  | ChannelDrawing
  | FibonacciDrawing
  | RectangleDrawing
  | BrushDrawing
  | PositionDrawing
  | TextDrawing;

export interface ViewportState {
  readonly rightOffset: number;
  readonly candleSpacing: number;
  readonly autoScale: boolean;
  readonly logScale: boolean;
  readonly percentScale: boolean;
  readonly manualMinPrice: number;
  readonly manualMaxPrice: number;
}

export interface PanelRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface SubPaneLayout {
  readonly id: IndicatorId;
  readonly visible: boolean;
  readonly collapsed?: boolean;
  readonly rect: PanelRect;
}

export interface PineSubPaneLayout {
  readonly scriptId: string;
  readonly visible: boolean;
  readonly collapsed?: boolean;
  readonly rect: PanelRect;
}

export interface SubPaneLayoutOptions {
  /** Alt panel anahtarına (indikatör ID veya "pine:<id>") göre kullanıcı tanımlı yükseklik oranları */
  readonly customRatios?: Readonly<Record<string, number>>;
  /** Daraltılmış (yalnızca başlık şeridi gösteren) alt panel anahtarları */
  readonly collapsedPanes?: ReadonlySet<string>;
  /** Tam ekran büyütülmüş tek alt panel anahtarı */
  readonly maximizedPaneKey?: string | null;
  /** Ana fiyat grafiğinin tüm alt panelleri gizleyerek tam ekran büyütülmesi */
  readonly mainPaneMaximized?: boolean;
}

export interface WorkspaceLayoutDimensions {
  readonly watchlistWidth: number;
  readonly watchlistDetailsHeight: number;
  readonly watchlistDetailsCollapsed: boolean;
  readonly pineDrawerHeight: number;
  readonly subPaneRatios: Readonly<Record<string, number>>;
}

export interface ChartLayout {
  readonly width: number;
  readonly height: number;
  readonly priceAxisWidth: number;
  readonly timeAxisHeight: number;
  readonly mainPane: PanelRect;
  readonly subPanes: ReadonlyArray<SubPaneLayout>;
  readonly pineSubPanes: ReadonlyArray<PineSubPaneLayout>;
}

export interface MagnetSnapResult {
  readonly point: ChartPoint;
  readonly snapped: boolean;
  readonly screenX: number;
  readonly screenY: number;
  readonly ohlcLabel: 'A' | 'Y' | 'D' | 'K' | null;
}

export interface CrosshairState {
  readonly visible: boolean;
  readonly x: number;
  readonly y: number;
  readonly hoveredIndex: number | null;
  readonly hoveredPrice: number | null;
  readonly activePane: 'main' | IndicatorId | string | null;
}

export interface HitTestResult {
  readonly drawingId: string;
  readonly handle: string | null;
}

export interface MarketFetchResult {
  readonly symbol: string;
  readonly candles: ReadonlyArray<Candle>;
  readonly source: DataSourceMode;
  readonly fetchedAt: number;
  readonly warningMessage: string | null;
}

export interface WatchlistEntry {
  readonly symbol: string;
  readonly name: string;
  readonly price: number;
  readonly changePct: number;
}

export interface WatchlistCategory {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly collapsed: boolean;
  readonly symbols: ReadonlyArray<string>;
}

export interface WorkspaceBackupPayload {
  readonly version: number;
  readonly exportedAt: string;
  readonly drawingsBySymbol: Readonly<Record<string, ReadonlyArray<DrawingObject>>>;
  readonly watchlistCategories: ReadonlyArray<WatchlistCategory>;
  readonly activeIndicators: ReadonlyArray<ActiveIndicator>;
  readonly favoriteIndicators?: ReadonlyArray<IndicatorId>;
}

export type ChartLayoutPreset = '1' | '2h' | '2v' | '3' | '3t' | '3h' | '4' | '6';

export interface ChartPaneConfig {
  readonly id: number;
  readonly symbol: string;
  readonly timeframe: TimeframeKey;
  readonly chartStyle: ChartStyle;
}

export interface SyncedTimeRange {
  readonly sourcePaneIndex: number;
  readonly rightTimestamp: number;
  readonly visibleSpanSec: number;
  readonly nonce: number;
}

export interface MultiChartConfig {
  readonly preset: ChartLayoutPreset;
  readonly activePaneIndex: number;
  readonly syncSymbol: boolean;
  readonly syncTimeframe: boolean;
  readonly syncCrosshair: boolean;
  readonly syncTimeRange: boolean;
  readonly colSplit: number;
  readonly rowSplit: number;
  readonly panes: ReadonlyArray<ChartPaneConfig>;
}
