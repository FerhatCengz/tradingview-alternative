/**
 * [MODÜL: SABİTLER VE YAPILANDIRMA]
 * Amaç: Sihirli sayı ve metinleri tamamen ortadan kaldırarak tüm BIST varsayılan
 * hisselerini, TradingView koyu tema renklerini, araç kısayollarını ve grafik sınırlarını tek merkezde tutar.
 */

import {
  ActiveIndicator,
  ChartLayoutPreset,
  ChartPaneConfig,
  ChartStyle,
  DrawingToolType,
  IndicatorCategory,
  IndicatorDefinition,
  IndicatorId,
  StockMeta,
  TimeframeKey,
  TimeframeSpec,
  WatchlistCategory,
} from '../types/chart';

export const STORAGE_PREFIX = 'bist_tv_drawings_v1_';
export const INDICATOR_STORAGE_KEY = 'bist_tv_indicators_v1';
export const ACTIVE_INDICATORS_STORAGE_KEY = 'bist_tv_active_indicators_v2';
export const FAVORITE_INDICATORS_STORAGE_KEY = 'bist_tv_favorite_indicators_v1';
export const WATCHLIST_STORAGE_KEY = 'bist_tv_watchlist_v1';
export const WATCHLIST_CATEGORIES_STORAGE_KEY = 'bist_tv_watchlist_categories_v1';
export const SESSION_STORAGE_KEY = 'bist_tv_session_v1';
export const MULTICHART_STORAGE_KEY = 'bist_tv_multichart_v1';

/** TradingView Koyu Tema renk paleti */
export const TV_COLORS = {
  BG_CANVAS: '#131722',
  BG_PANEL: '#1e222d',
  BG_HOVER: '#2a2e39',
  BORDER: '#2a2e39',
  GRID_LINE: 'rgba(42, 46, 57, 0.55)',
  TEXT_PRIMARY: '#d1d4dc',
  TEXT_SECONDARY: '#787b86',
  TEXT_BRIGHT: '#f0f3fa',
  BULL: '#26a69a',
  BULL_ALPHA: 'rgba(38, 166, 154, 0.30)',
  BULL_SOFT: 'rgba(38, 166, 154, 0.16)',
  BEAR: '#ef5350',
  BEAR_ALPHA: 'rgba(239, 83, 80, 0.30)',
  BEAR_SOFT: 'rgba(239, 83, 80, 0.16)',
  ACCENT: '#2962ff',
  ACCENT_HOVER: '#1e53e5',
  CROSSHAIR: 'rgba(149, 152, 161, 0.65)',
  LABEL_BG: '#363a45',
  EMA20: '#f59e0b',
  EMA50: '#2962ff',
  SMA200: '#ab47bc',
  BB_LINE: '#26c6da',
  BB_MID: '#fb8c00',
  BB_FILL: 'rgba(38, 198, 218, 0.08)',
  RSI_LINE: '#a78bfa',
  RSI_BAND_FILL: 'rgba(167, 139, 250, 0.08)',
  RSI_BOUND: 'rgba(120, 123, 134, 0.55)',
  MAGNET_RING: '#2962ff',
  HANDLE_FILL: '#131722',
  HANDLE_STROKE: '#2962ff',
} as const;

export const CHART_LIMITS = {
  PRICE_AXIS_WIDTH: 78,
  TIME_AXIS_HEIGHT: 28,
  VOLUME_PANE_RATIO: 0.16,
  RSI_PANE_RATIO: 0.2,
  MIN_CANDLE_SPACING: 2.5,
  MAX_CANDLE_SPACING: 52,
  DEFAULT_CANDLE_SPACING: 10,
  DEFAULT_RIGHT_OFFSET: 10,
  MIN_RIGHT_OFFSET: -15,
  MAX_RIGHT_OFFSET: 140,
  VERTICAL_PADDING_RATIO: 0.1,
  HIT_TOLERANCE_PX: 8,
  HANDLE_RADIUS_PX: 5,
  MAGNET_SNAP_PX: 18,
  ZOOM_FACTOR: 1.12,
  KEY_ZOOM_FACTOR: 1.06,
  WHEEL_ZOOM_SENSITIVITY: 0.0012,
  PINCH_ZOOM_SENSITIVITY: 0.004,
  WHEEL_DELTA_CLAMP: 80,
  WHEEL_LINE_PX: 18,
  WHEEL_PAGE_PX: 120,
  AXIS_DRAG_SENSITIVITY: 0.004,
  PROXY_TIMEOUT_MS: 4500,
  MAX_UNDO_HISTORY: 60,
} as const;

export const INDICATOR_PERIODS = {
  EMA_FAST: 9,
  EMA_SHORT: 20,
  EMA_MEDIUM: 50,
  EMA_TREND: 100,
  SMA_LONG: 200,
  BB_PERIOD: 20,
  BB_STD_DEV: 2,
  SUPERTREND_PERIOD: 10,
  SUPERTREND_MULT: 3,
  DONCHIAN_PERIOD: 20,
  RSI_PERIOD: 14,
  RSI_OVERBOUGHT: 70,
  RSI_OVERSOLD: 30,
  MACD_FAST: 12,
  MACD_SLOW: 26,
  MACD_SIGNAL: 9,
  ATR_PERIOD: 14,
  CCI_PERIOD: 20,
  MFI_PERIOD: 14,
  ADX_PERIOD: 14,
  VOLUME_MA_PERIOD: 20,
} as const;

export const INDICATOR_CATEGORY_LABELS: Record<IndicatorCategory, string> = {
  [IndicatorCategory.MOVING_AVERAGE]: 'Hareketli Ortalamalar',
  [IndicatorCategory.OSCILLATOR]: 'Osilatörler & Momentum',
  [IndicatorCategory.VOLUME]: 'Hacim & Para Akışı',
  [IndicatorCategory.VOLATILITY]: 'Volatilite & Kanallar',
  [IndicatorCategory.PRICE_ACTION]: 'Trend & Fiyat Yapısı (SMC)',
};

/** TradingView standardında zengin teknik göstergeler kataloğu (technicalindicators tabanlı) */
export const INDICATOR_CATALOG: ReadonlyArray<IndicatorDefinition> = [
  // --- ÜST KATMAN (OVERLAY) ---
  {
    id: IndicatorId.EMA9,
    name: 'EMA 9 (Üstel Hareketli Ortalama)',
    shortName: 'EMA 9',
    description: 'Kısa vadeli hızlı momentum ve scalping takibi',
    paramsLabel: '9',
    category: IndicatorCategory.MOVING_AVERAGE,
    placement: 'overlay',
    color: '#38bdf8',
    keywords: ['ema', 'ema9', 'moving average', 'hareketli ortalama', 'üstel'],
  },
  {
    id: IndicatorId.EMA20,
    name: 'EMA 20 (Üstel Hareketli Ortalama)',
    shortName: 'EMA 20',
    description: 'Kısa-orta vadeli dinamik destek ve direnç',
    paramsLabel: '20',
    category: IndicatorCategory.MOVING_AVERAGE,
    placement: 'overlay',
    color: '#f59e0b',
    keywords: ['ema', 'ema20', 'moving average', 'hareketli ortalama'],
  },
  {
    id: IndicatorId.EMA50,
    name: 'EMA 50 (Üstel Hareketli Ortalama)',
    shortName: 'EMA 50',
    description: 'Orta vadeli ana trend yönü belirleyici',
    paramsLabel: '50',
    category: IndicatorCategory.MOVING_AVERAGE,
    placement: 'overlay',
    color: '#2962ff',
    keywords: ['ema', 'ema50', 'moving average', 'trend'],
  },
  {
    id: IndicatorId.EMA100,
    name: 'EMA 100 (Üstel Hareketli Ortalama)',
    shortName: 'EMA 100',
    description: 'Kurumsal orta-uzun vade geri çekilme bölgesi',
    paramsLabel: '100',
    category: IndicatorCategory.MOVING_AVERAGE,
    placement: 'overlay',
    color: '#ec4899',
    keywords: ['ema', 'ema100', 'moving average'],
  },
  {
    id: IndicatorId.SMA200,
    name: 'SMA 200 (Basit Hareketli Ortalama)',
    shortName: 'SMA 200',
    description: 'Uzun vadeli boğa / ayı piyasa eşiği',
    paramsLabel: '200',
    category: IndicatorCategory.MOVING_AVERAGE,
    placement: 'overlay',
    color: '#ab47bc',
    keywords: ['sma', 'sma200', '200', 'basit', 'golden cross'],
  },
  {
    id: IndicatorId.BOLLINGER,
    name: 'Bollinger Bantları',
    shortName: 'BB',
    description: '20 periyot SMA ve ±2 standart sapma volatilite kanalı',
    paramsLabel: '20, 2',
    category: IndicatorCategory.VOLATILITY,
    placement: 'overlay',
    color: '#26c6da',
    keywords: ['bb', 'bollinger', 'bant', 'volatilite', 'sıkışma'],
  },
  {
    id: IndicatorId.VWAP,
    name: 'VWAP (Hacim Ağırlıklı Ortalama Fiyat)',
    shortName: 'VWAP',
    description: 'Kurumsal işlem maliyeti ve gün içi denge çizgisi',
    paramsLabel: 'Hacim',
    category: IndicatorCategory.VOLUME,
    placement: 'overlay',
    color: '#fbbf24',
    keywords: ['vwap', 'hacim ağırlıklı', 'kurumsal'],
  },
  {
    id: IndicatorId.SUPERTREND,
    name: 'Supertrend',
    shortName: 'Supertrend',
    description: 'ATR bazlı dinamik yükseliş/düşüş trend takip çizgisi',
    paramsLabel: '10, 3',
    category: IndicatorCategory.PRICE_ACTION,
    placement: 'overlay',
    color: '#26a69a',
    keywords: ['supertrend', 'trend', 'al sat', 'atr'],
  },
  {
    id: IndicatorId.ICHIMOKU,
    name: 'Ichimoku Bulutu',
    shortName: 'Ichimoku',
    description: 'Tenkan, Kijun ve Kumo (Span A/B) denge bulutu',
    paramsLabel: '9, 26, 52',
    category: IndicatorCategory.PRICE_ACTION,
    placement: 'overlay',
    color: '#22c55e',
    keywords: ['ichimoku', 'bulut', 'kumo', 'tenkan', 'kijun'],
  },
  {
    id: IndicatorId.PSAR,
    name: 'Parabolic SAR',
    shortName: 'SAR',
    description: 'Trend dönüş noktalarını ve iz süren stop seviyelerini gösterir',
    paramsLabel: '0.02, 0.2',
    category: IndicatorCategory.PRICE_ACTION,
    placement: 'overlay',
    color: '#e879f9',
    keywords: ['psar', 'parabolic', 'sar', 'stop'],
  },
  {
    id: IndicatorId.DONCHIAN,
    name: 'Donchian Kanalları',
    shortName: 'DC',
    description: '20 barlık en yüksek tepe ve en düşük dip kırılım kanalı',
    paramsLabel: '20',
    category: IndicatorCategory.VOLATILITY,
    placement: 'overlay',
    color: '#60a5fa',
    keywords: ['donchian', 'kanal', 'kırılım', 'breakout'],
  },
  {
    id: IndicatorId.FVG,
    name: 'Fair Value Gap (FVG · Adil Değer Boşluğu)',
    shortName: 'FVG',
    description: 'Smart Money (SMC) 3 mumluk kurumsal dengesizlik bölgeleri',
    paramsLabel: 'SMC',
    category: IndicatorCategory.PRICE_ACTION,
    placement: 'overlay',
    color: '#34d399',
    keywords: ['fvg', 'fair value gap', 'gap', 'smc', 'imbalance', 'boşluk'],
  },
  // --- ALT PANEL (SUBPANE) ---
  {
    id: IndicatorId.VOLUME,
    name: 'Hacim (Volume + MA 20)',
    shortName: 'Hacim',
    description: 'Renkli işlem hacmi barları ve 20 barlık hacim ortalaması',
    paramsLabel: '20',
    category: IndicatorCategory.VOLUME,
    placement: 'subpane',
    color: '#26a69a',
    keywords: ['hacim', 'volume', 'vol'],
  },
  {
    id: IndicatorId.RSI14,
    name: 'RSI (Göreceli Güç Endeksi)',
    shortName: 'RSI',
    description: '70 aşırı alım / 30 aşırı satım momentum osilatörü',
    paramsLabel: '14',
    category: IndicatorCategory.OSCILLATOR,
    placement: 'subpane',
    color: '#a78bfa',
    keywords: ['rsi', 'göreceli güç', 'aşırı alım', 'uyumsuzluk'],
  },
  {
    id: IndicatorId.MACD,
    name: 'MACD (Hareketli Ortalama Yakınsama)',
    shortName: 'MACD',
    description: 'MACD çizgisi, Sinyal çizgisi ve momentum histogramı',
    paramsLabel: '12, 26, 9',
    category: IndicatorCategory.OSCILLATOR,
    placement: 'subpane',
    color: '#2962ff',
    keywords: ['macd', 'histogram', 'sinyal', 'momentum'],
  },
  {
    id: IndicatorId.STOCH_RSI,
    name: 'Stochastic RSI',
    shortName: 'Stoch RSI',
    description: 'RSI tabanlı %K ve %D hızlı dönüş sinyali osilatörü',
    paramsLabel: '14, 14, 3, 3',
    category: IndicatorCategory.OSCILLATOR,
    placement: 'subpane',
    color: '#38bdf8',
    keywords: ['stoch', 'stochastic', 'stochrsi', 'stokastik'],
  },
  {
    id: IndicatorId.OBV,
    name: 'OBV (On-Balance Volume)',
    shortName: 'OBV',
    description: 'Kümülatif hacim akışı ile gizli alım/dağıtım takibi',
    paramsLabel: 'Akış',
    category: IndicatorCategory.VOLUME,
    placement: 'subpane',
    color: '#2dd4bf',
    keywords: ['obv', 'on balance volume', 'hacim akışı'],
  },
  {
    id: IndicatorId.ATR14,
    name: 'ATR (Ortalama Gerçek Aralık)',
    shortName: 'ATR',
    description: 'Piyasa oynaklığı (volatilite) ve stop mesafesi ölçümü',
    paramsLabel: '14',
    category: IndicatorCategory.VOLATILITY,
    placement: 'subpane',
    color: '#f97316',
    keywords: ['atr', 'volatilite', 'oynaklık', 'true range'],
  },
  {
    id: IndicatorId.CCI20,
    name: 'CCI (Emtia Kanal Endeksi)',
    shortName: 'CCI',
    description: '+100 / -100 eşikleriyle döngüsel aşırı sapma göstergesi',
    paramsLabel: '20',
    category: IndicatorCategory.OSCILLATOR,
    placement: 'subpane',
    color: '#06b6d4',
    keywords: ['cci', 'emtia', 'kanal'],
  },
  {
    id: IndicatorId.MFI14,
    name: 'MFI (Para Akışı Endeksi)',
    shortName: 'MFI',
    description: 'Hacim ağırlıklı RSI; 80/20 para giriş-çıkış bandı',
    paramsLabel: '14',
    category: IndicatorCategory.VOLUME,
    placement: 'subpane',
    color: '#10b981',
    keywords: ['mfi', 'money flow', 'para akışı'],
  },
  {
    id: IndicatorId.ADX14,
    name: 'ADX (Ortalama Yön Endeksi · +DI / -DI)',
    shortName: 'ADX',
    description: 'Trend gücünü (ADX) ve alıcı/satıcı baskısını (+DI/-DI) ölçer',
    paramsLabel: '14',
    category: IndicatorCategory.OSCILLATOR,
    placement: 'subpane',
    color: '#f43f5e',
    keywords: ['adx', 'dmi', 'di', 'trend gücü'],
  },
];

export const INDICATOR_MAP: Readonly<Record<IndicatorId, IndicatorDefinition>> =
  INDICATOR_CATALOG.reduce(
    (acc, def) => {
      acc[def.id] = def;
      return acc;
    },
    {} as Record<IndicatorId, IndicatorDefinition>
  );

export const DEFAULT_ACTIVE_INDICATORS: ReadonlyArray<ActiveIndicator> = [
  { id: IndicatorId.EMA20, visible: true },
  { id: IndicatorId.EMA50, visible: true },
  { id: IndicatorId.VOLUME, visible: true },
  { id: IndicatorId.RSI14, visible: true },
];

export const DEFAULT_FAVORITE_INDICATORS: ReadonlyArray<IndicatorId> = [
  IndicatorId.BOLLINGER,
  IndicatorId.SUPERTREND,
  IndicatorId.FVG,
  IndicatorId.VOLUME,
  IndicatorId.RSI14,
  IndicatorId.MACD,
  IndicatorId.OBV,
];

export const DEFAULT_WATCHLIST_SYMBOLS: ReadonlyArray<string> = [
  'THYAO',
  'BIMAS',
  'TUPRS',
  'ASELS',
  'AKBNK',
  'EREGL',
  'KCHOL',
  'GARAN',
  'SISE',
  'YKBNK',
];

export const CATEGORY_COLORS: ReadonlyArray<string> = [
  '#2962ff',
  '#26a69a',
  '#f59e0b',
  '#ef5350',
  '#ab47bc',
  '#26c6da',
];

export const DEFAULT_WATCHLIST_CATEGORIES: ReadonlyArray<WatchlistCategory> = [
  {
    id: 'cat_bist_ana',
    name: 'BIST Ana Takip',
    color: '#2962ff',
    collapsed: false,
    symbols: ['THYAO', 'BIMAS', 'TUPRS', 'ASELS', 'KCHOL'],
  },
  {
    id: 'cat_bankacilik',
    name: 'Bankacılık',
    color: '#26a69a',
    collapsed: false,
    symbols: ['AKBNK', 'GARAN', 'YKBNK', 'ISCTR'],
  },
  {
    id: 'cat_sanayi',
    name: 'Sanayi & Holding',
    color: '#f59e0b',
    collapsed: false,
    symbols: ['EREGL', 'SISE', 'FROTO', 'SASA'],
  },
];

/** Varsayılan BIST 30 hisseleri ve gerçekçi TL fiyat bantları */
export const DEFAULT_BIST_STOCKS: ReadonlyArray<StockMeta> = [
  {
    symbol: 'THYAO',
    name: 'Türk Hava Yolları',
    sector: 'Ulaştırma',
    basePrice: 312.5,
    dailyVolatility: 0.022,
    avgVolume: 28_500_000,
  },
  {
    symbol: 'BIMAS',
    name: 'BİM Birleşik Mağazalar',
    sector: 'Perakende',
    basePrice: 545.0,
    dailyVolatility: 0.019,
    avgVolume: 4_800_000,
  },
  {
    symbol: 'TUPRS',
    name: 'Tüpraş',
    sector: 'Enerji & Rafineri',
    basePrice: 158.4,
    dailyVolatility: 0.021,
    avgVolume: 22_000_000,
  },
  {
    symbol: 'ASELS',
    name: 'Aselsan',
    sector: 'Savunma Sanayi',
    basePrice: 74.8,
    dailyVolatility: 0.025,
    avgVolume: 42_000_000,
  },
  {
    symbol: 'AKBNK',
    name: 'Akbank',
    sector: 'Bankacılık',
    basePrice: 64.2,
    dailyVolatility: 0.026,
    avgVolume: 85_000_000,
  },
  {
    symbol: 'EREGL',
    name: 'Ereğli Demir Çelik',
    sector: 'Metal Ana',
    basePrice: 26.8,
    dailyVolatility: 0.023,
    avgVolume: 96_000_000,
  },
  {
    symbol: 'KCHOL',
    name: 'Koç Holding',
    sector: 'Holding',
    basePrice: 196.5,
    dailyVolatility: 0.022,
    avgVolume: 18_500_000,
  },
  {
    symbol: 'GARAN',
    name: 'Garanti BBVA',
    sector: 'Bankacılık',
    basePrice: 128.6,
    dailyVolatility: 0.025,
    avgVolume: 34_000_000,
  },
  {
    symbol: 'SISE',
    name: 'Şişecam',
    sector: 'Cam & Sanayi',
    basePrice: 44.3,
    dailyVolatility: 0.021,
    avgVolume: 48_000_000,
  },
  {
    symbol: 'YKBNK',
    name: 'Yapı Kredi Bankası',
    sector: 'Bankacılık',
    basePrice: 31.4,
    dailyVolatility: 0.027,
    avgVolume: 145_000_000,
  },
  {
    symbol: 'FROTO',
    name: 'Ford Otosan',
    sector: 'Otomotiv',
    basePrice: 1025.0,
    dailyVolatility: 0.021,
    avgVolume: 1_900_000,
  },
  {
    symbol: 'SASA',
    name: 'SASA Polyester',
    sector: 'Kimya & Plastik',
    basePrice: 4.35,
    dailyVolatility: 0.032,
    avgVolume: 310_000_000,
  },
  {
    symbol: 'PGSUS',
    name: 'Pegasus Hava Taşımacılığı',
    sector: 'Ulaştırma',
    basePrice: 238.0,
    dailyVolatility: 0.025,
    avgVolume: 6_200_000,
  },
  {
    symbol: 'ISCTR',
    name: 'İş Bankası (C)',
    sector: 'Bankacılık',
    basePrice: 14.15,
    dailyVolatility: 0.026,
    avgVolume: 240_000_000,
  },
];

export const TIMEFRAME_SPECS: Record<TimeframeKey, TimeframeSpec> = {
  [TimeframeKey.M15]: {
    key: TimeframeKey.M15,
    label: '15D',
    yahooInterval: '15m',
    yahooRange: '60d',
    aggregateFactor: 1,
    stepSeconds: 15 * 60,
    defaultCandleCount: 520,
  },
  [TimeframeKey.H1]: {
    key: TimeframeKey.H1,
    label: '1S',
    yahooInterval: '60m',
    yahooRange: '1y',
    aggregateFactor: 1,
    stepSeconds: 60 * 60,
    defaultCandleCount: 520,
  },
  [TimeframeKey.H4]: {
    key: TimeframeKey.H4,
    label: '4S',
    yahooInterval: '60m',
    yahooRange: '2y',
    aggregateFactor: 4,
    stepSeconds: 4 * 60 * 60,
    defaultCandleCount: 480,
  },
  [TimeframeKey.D1]: {
    key: TimeframeKey.D1,
    label: '1G',
    yahooInterval: '1d',
    yahooRange: '5y',
    aggregateFactor: 1,
    stepSeconds: 24 * 60 * 60,
    defaultCandleCount: 520,
  },
  [TimeframeKey.W1]: {
    key: TimeframeKey.W1,
    label: '1H',
    yahooInterval: '1wk',
    yahooRange: '10y',
    aggregateFactor: 1,
    stepSeconds: 7 * 24 * 60 * 60,
    defaultCandleCount: 360,
  },
};

export const TIMEFRAME_ORDER: ReadonlyArray<TimeframeKey> = [
  TimeframeKey.M15,
  TimeframeKey.H1,
  TimeframeKey.H4,
  TimeframeKey.D1,
  TimeframeKey.W1,
];

export const CHART_STYLE_LABELS: Record<ChartStyle, string> = {
  [ChartStyle.CANDLES]: 'Mumlar',
  [ChartStyle.HOLLOW]: 'İçi Boş Mumlar',
  [ChartStyle.LINE]: 'Çizgi',
  [ChartStyle.AREA]: 'Alan',
};

export interface FibLevelSpec {
  readonly ratio: number;
  readonly label: string;
  readonly color: string;
  readonly fill: string;
}

export const FIBONACCI_LEVELS: ReadonlyArray<FibLevelSpec> = [
  { ratio: 0, label: '0', color: '#787b86', fill: 'rgba(120, 123, 134, 0.08)' },
  { ratio: 0.236, label: '0.236', color: '#ef5350', fill: 'rgba(239, 83, 80, 0.08)' },
  { ratio: 0.382, label: '0.382', color: '#fb8c00', fill: 'rgba(251, 140, 0, 0.08)' },
  { ratio: 0.5, label: '0.5', color: '#26a69a', fill: 'rgba(38, 166, 154, 0.08)' },
  { ratio: 0.618, label: '0.618', color: '#2962ff', fill: 'rgba(41, 98, 255, 0.10)' },
  { ratio: 0.786, label: '0.786', color: '#26c6da', fill: 'rgba(38, 198, 218, 0.08)' },
  { ratio: 1, label: '1', color: '#ab47bc', fill: 'rgba(171, 71, 188, 0.08)' },
];

export const DRAWING_COLORS: ReadonlyArray<string> = [
  '#2962ff',
  '#26a69a',
  '#ef5350',
  '#f59e0b',
  '#ab47bc',
  '#26c6da',
  '#ec4899',
  '#d1d4dc',
];

export const STROKE_WIDTHS: ReadonlyArray<number> = [1, 2, 3, 4];

export const TEXT_FONT_SIZES: ReadonlyArray<number> = [10, 11, 12, 14, 16, 18, 20, 24, 28];

export const DEFAULT_TOOL_COLOR: Record<DrawingToolType, string> = {
  [DrawingToolType.SELECT]: '#2962ff',
  [DrawingToolType.TRENDLINE]: '#2962ff',
  [DrawingToolType.RAY]: '#2962ff',
  [DrawingToolType.HORIZONTAL]: '#f59e0b',
  [DrawingToolType.VERTICAL]: '#787b86',
  [DrawingToolType.CHANNEL]: '#26c6da',
  [DrawingToolType.FIBONACCI]: '#2962ff',
  [DrawingToolType.RECTANGLE]: '#2962ff',
  [DrawingToolType.BRUSH]: '#26a69a',
  [DrawingToolType.LONG_POSITION]: '#26a69a',
  [DrawingToolType.SHORT_POSITION]: '#ef5350',
  [DrawingToolType.TEXT]: '#f0f3fa',
  [DrawingToolType.MEASURE]: '#2962ff',
};

export const TOOL_SHORTCUT_BADGE: Partial<Record<DrawingToolType, string>> = {
  [DrawingToolType.SELECT]: '1',
  [DrawingToolType.TRENDLINE]: '2',
  [DrawingToolType.RAY]: '3',
  [DrawingToolType.HORIZONTAL]: '4',
  [DrawingToolType.VERTICAL]: '5',
  [DrawingToolType.CHANNEL]: '6',
  [DrawingToolType.FIBONACCI]: '7',
  [DrawingToolType.RECTANGLE]: '8',
  [DrawingToolType.BRUSH]: '9',
  [DrawingToolType.MEASURE]: '0',
};

export const TOOL_LABELS: Record<DrawingToolType, string> = {
  [DrawingToolType.SELECT]: 'Artı İşareti / Seçim (1 · ⌥C · Shift+C)',
  [DrawingToolType.TRENDLINE]: 'Trend Çizgisi (2 · ⌥T · Shift+T)',
  [DrawingToolType.RAY]: 'Trend Işını (3)',
  [DrawingToolType.HORIZONTAL]: 'Yatay Çizgi (4 · ⌥H · Shift+H)',
  [DrawingToolType.VERTICAL]: 'Dikey Çizgi (5 · ⌥V · Shift+V)',
  [DrawingToolType.CHANNEL]: 'Paralel Kanal (6 · Shift+P)',
  [DrawingToolType.FIBONACCI]: 'Fibonacci Düzeltmesi (7 · ⌥F · Shift+F)',
  [DrawingToolType.RECTANGLE]: 'Dikdörtgen / Arz-Talep (8 · ⌥⇧R · Alt+Shift+R)',
  [DrawingToolType.BRUSH]: 'Fırça / Serbest Çizim (9 · Shift+B)',
  [DrawingToolType.LONG_POSITION]: 'Alış Pozisyonu (Long)',
  [DrawingToolType.SHORT_POSITION]: 'Satış Pozisyonu (Short)',
  [DrawingToolType.TEXT]: 'Metin Notu (Hızlı Metin: Çizim seçiliyken yazın)',
  [DrawingToolType.MEASURE]: 'Ölçüm Cetveli (0 · Shift + Tık)',
};

export interface RangePreset {
  readonly label: string;
  readonly bars: number;
  readonly preferredTimeframe?: TimeframeKey;
}

export const BOTTOM_RANGE_PRESETS: ReadonlyArray<RangePreset> = [
  { label: '1G', bars: 36, preferredTimeframe: TimeframeKey.M15 },
  { label: '5G', bars: 50, preferredTimeframe: TimeframeKey.H1 },
  { label: '1A', bars: 24, preferredTimeframe: TimeframeKey.D1 },
  { label: '3A', bars: 66, preferredTimeframe: TimeframeKey.D1 },
  { label: '6A', bars: 130, preferredTimeframe: TimeframeKey.D1 },
  { label: '1Y', bars: 252, preferredTimeframe: TimeframeKey.D1 },
  { label: 'Tümü', bars: 1500 },
];

export interface ShortcutGroup {
  readonly title: string;
  readonly items: ReadonlyArray<{ readonly keys: string; readonly description: string }>;
}

export const REPLAY_MIN_VISIBLE_BARS = 5;

export interface ReplaySpeedOption {
  readonly multiplier: number;
  readonly label: string;
  readonly intervalMs: number;
}

export const REPLAY_SPEED_OPTIONS: ReadonlyArray<ReplaySpeedOption> = [
  { multiplier: 0.5, label: '0.5x', intervalMs: 1500 },
  { multiplier: 1, label: '1x', intervalMs: 800 },
  { multiplier: 2, label: '2x', intervalMs: 400 },
  { multiplier: 5, label: '5x', intervalMs: 180 },
  { multiplier: 10, label: '10x', intervalMs: 85 },
];

export const MULTICHART_SPLIT_LIMITS = {
  MIN: 0.22,
  MAX: 0.78,
  DEFAULT: 0.5,
} as const;

export interface ChartLayoutPresetMeta {
  readonly id: ChartLayoutPreset;
  readonly label: string;
  readonly shortLabel: string;
  readonly badgeLabel: string;
  readonly paneCount: number;
  readonly description: string;
}

export const CHART_LAYOUT_PRESETS: ReadonlyArray<ChartLayoutPresetMeta> = [
  { id: '1', label: 'Tek Grafik', shortLabel: '1', badgeLabel: '1', paneCount: 1, description: 'Tam ekran tek grafik' },
  { id: '2h', label: '2 Grafik (Yan Yana)', shortLabel: '1×2', badgeLabel: '1×2', paneCount: 2, description: 'Sol / Sağ karşılaştırma' },
  { id: '2v', label: '2 Grafik (Alt Alta)', shortLabel: '2×1', badgeLabel: '2×1', paneCount: 2, description: 'Üst / Alt zaman dilimi' },
  { id: '3', label: '3 Grafik (Sol + 2)', shortLabel: '1+2', badgeLabel: '1+2', paneCount: 3, description: 'Sol ana grafik + sağ 2 panel' },
  { id: '3t', label: '3 Grafik (Üst + 2)', shortLabel: '1/2', badgeLabel: '1/2', paneCount: 3, description: 'Üst geniş grafik + alt 2 panel' },
  { id: '3h', label: '3 Sütun (Yan Yana)', shortLabel: '1×3', badgeLabel: '1×3', paneCount: 3, description: '3 eşit dikey sütun' },
  { id: '4', label: '4 Grafik (2 × 2)', shortLabel: '2×2', badgeLabel: '2×2', paneCount: 4, description: '4’lü analiz ızgarası' },
  { id: '6', label: '6 Grafik (2 × 3)', shortLabel: '2×3', badgeLabel: '2×3', paneCount: 6, description: '6’lı piyasa tarama matrisi' },
];

export const DEFAULT_MULTICHART_PANES: ReadonlyArray<ChartPaneConfig> = [
  { id: 0, symbol: 'THYAO', timeframe: TimeframeKey.D1, chartStyle: ChartStyle.CANDLES },
  { id: 1, symbol: 'THYAO', timeframe: TimeframeKey.H1, chartStyle: ChartStyle.CANDLES },
  { id: 2, symbol: 'GARAN', timeframe: TimeframeKey.D1, chartStyle: ChartStyle.CANDLES },
  { id: 3, symbol: 'ASELS', timeframe: TimeframeKey.D1, chartStyle: ChartStyle.CANDLES },
  { id: 4, symbol: 'AKBNK', timeframe: TimeframeKey.D1, chartStyle: ChartStyle.CANDLES },
  { id: 5, symbol: 'EREGL', timeframe: TimeframeKey.D1, chartStyle: ChartStyle.CANDLES },
];

export type MultiChartTemplateId = 'mtf' | 'banks' | 'industrials' | 'scanner6';

export interface MultiChartTemplateMeta {
  readonly id: MultiChartTemplateId;
  readonly label: string;
  readonly subtitle: string;
  readonly preset: ChartLayoutPreset;
}

export const MULTICHART_WORKFLOW_TEMPLATES: ReadonlyArray<MultiChartTemplateMeta> = [
  {
    id: 'mtf',
    label: 'Çoklu Zaman Dilimi (MTF)',
    subtitle: 'Aktif hisse · 15D / 1S / 4S / 1G',
    preset: '4',
  },
  {
    id: 'banks',
    label: 'BIST Bankacılık (2×2)',
    subtitle: 'AKBNK · GARAN · YKBNK · ISCTR',
    preset: '4',
  },
  {
    id: 'industrials',
    label: 'Sanayi & Savunma (2×2)',
    subtitle: 'THYAO · ASELS · EREGL · TUPRS',
    preset: '4',
  },
  {
    id: 'scanner6',
    label: '6’lı Piyasa Tarama (2×3)',
    subtitle: 'THYAO · GARAN · AKBNK · ASELS · EREGL · BIMAS',
    preset: '6',
  },
];

export const TRADINGVIEW_SHORTCUTS: ReadonlyArray<ShortcutGroup> = [
  {
    title: 'Hızlı Tek Tuş Çizim Araçları (macOS / Win)',
    items: [
      { keys: '1', description: 'Artı İşareti / Seçim Modu' },
      { keys: '2', description: 'Trend Çizgisi' },
      { keys: '3', description: 'Trend Işını' },
      { keys: '4', description: 'İmleç Fiyatına Yatay Çizgi' },
      { keys: '5', description: 'İmleç Mumuna Dikey Çizgi' },
      { keys: '6', description: 'Paralel Kanal' },
      { keys: '7', description: 'Fibonacci Düzeltmesi' },
      { keys: '8', description: 'Dikdörtgen (Arz / Talep)' },
      { keys: '9 / 0', description: 'Fırça / Ölçüm Cetveli' },
    ],
  },
  {
    title: 'TradingView Kombinasyonları (⌥ = Option)',
    items: [
      { keys: '⌥T / Shift+T', description: 'Trend Çizgisi' },
      { keys: '⌥H / Shift+H', description: 'Yatay Çizgi At' },
      { keys: '⌥V / Shift+V', description: 'Dikey Çizgi At' },
      { keys: '⌥F / Shift+F', description: 'Fibonacci Düzeltmesi' },
      { keys: '⌥⇧R / Alt+Shift+R', description: 'Dikdörtgen / Arz-Talep Kutusu' },
      { keys: '⌥C / Shift+C', description: 'Seçim Modu' },
      { keys: 'Shift+P / Shift+B', description: 'Paralel Kanal / Fırça' },
      { keys: 'Shift + Tık', description: 'Anlık Ölçüm Cetveli' },
      { keys: 'Shift (Çizerken)', description: '0° / 45° / 90° Açı Kilidi' },
      { keys: 'M', description: 'OHLC Mıknatıs Modu Aç / Kapa' },
    ],
  },
  {
    title: 'Metin, Düzenleme ve Geçmiş',
    items: [
      { keys: 'Çizim Seçili + Yaz / Enter', description: 'Çizime Hızlı Metin Ekle' },
      { keys: 'Çizime Çift Tık', description: 'Detaylı Metin & Hizalama Penceresi' },
      { keys: '⌘S / Ctrl+S', description: 'Çizimleri ve Çalışma Alanını Kaydet' },
      { keys: '⌘Z / Ctrl+Z', description: 'Geri Al (Undo)' },
      { keys: '⌘⇧Z / Ctrl+Y', description: 'İleri Al (Redo)' },
      { keys: '⌘ / Ctrl + Sürükle', description: 'Seçili Çizimi Klonla' },
      { keys: '⌘C / ⌘V', description: 'Çizimi Kopyala / Yapıştır' },
      { keys: 'Delete / Backspace', description: 'Seçili Çizimi Sil' },
      { keys: 'Esc', description: 'Çizimi İptal Et / Seçimi Kaldır' },
    ],
  },
  {
    title: 'Grafik, Çubuk Tekrarı ve Çoklu Düzen',
    items: [
      { keys: '/', description: 'Göstergeler Penceresini Aç' },
      { keys: '⌥W / Alt+W / Shift+W', description: 'İzleme Listesine Hisse Ekle' },
      { keys: '⌥G / Alt+G / Shift+G', description: 'Tarihe Git (Belirli Tarih veya Aralık)' },
      { keys: '⌥1 – ⌥6 / Alt+1 – 6', description: 'Çoklu Düzende Paneller Arası Geçiş' },
      { keys: '⌥Enter / Alt+Enter', description: 'Aktif Paneli Tam Ekran Büyüt / Küçült' },
      { keys: '⌥P / Alt+P', description: 'Pine Script v5 Editörünü Aç / Kapat' },
      { keys: 'Boşluk (Tekrar Modunda)', description: 'Çubuk Tekrarını Oynat / Duraklat' },
      { keys: 'Shift + → / Shift + ←', description: 'Çubuk Tekrarında 1 Mum İleri / Geri' },
      { keys: 'a - z (Doğrudan Yaz)', description: 'Hızlı BIST Hisse Arama' },
      { keys: '⌥R / Shift+R', description: 'Grafik Görünümünü Sıfırla' },
      { keys: '⌥L / Shift+L', description: 'Logaritmik Ölçek Aç / Kapa' },
      { keys: '2 Parmak Sağa/Sola', description: 'Trackpad ile Akıcı Kaydırma' },
      { keys: 'Pinch / + / - / ↑↓', description: 'Hassas Yakınlaştır / Uzaklaştır' },
      { keys: 'Sağ Tık', description: 'TradingView Bağlam Menüsü' },
    ],
  },
];
