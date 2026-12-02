/**
 * [MODÜL: BIST TEKNİK ANALİZ TERMİNALİ - ANA UYGULAMA]
 * Amaç: TradingView arayüzü, çizim deneyimi, klavye kısayolları, bağlam menüsü,
 * geri/ileri alma geçmişi, logaritmik/yüzde ölçek ve BIST izleme listesiyle
 * eksiksiz HTML5 Canvas teknik analiz terminali.
 * Mimar Notu: 60fps etkileşim akıcılığı için sürükleme durumları ref üzerinde
 * tutulur; çizim mutasyonları değişmez (immutable) olarak geçmiş yığınına yazılır.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlignJustify,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpDown,
  BarChart2,
  Brush,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Code2,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  Infinity as InfinityIcon,
  Keyboard,
  LineChart,
  Lock,
  Magnet,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer2,
  MoveUpRight,
  PanelRight,
  Redo2,
  RefreshCw,
  Rewind,
  Ruler,
  Save,
  Search,
  Settings2,
  Square,
  Trash2,
  TrendingUp,
  Type,
  Undo2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { DrawingTextModal, PositionSettingsPayload } from './components/DrawingTextModal';
import { GoToDateModal } from './components/GoToDateModal';
import { IndicatorsModal } from './components/IndicatorsModal';
import { LayoutSelectorMenu } from './components/LayoutSelectorMenu';
import { MobileActiveTab, MobileBottomNav } from './components/MobileBottomNav';
import { MobileDrawingSheet } from './components/MobileDrawingSheet';
import { MobileMenuSheet } from './components/MobileMenuSheet';
import { PineEditorDrawer } from './components/PineEditorDrawer';
import { PineTableOverlay } from './components/PineTableOverlay';
import { IOSInstallGuideModal, OfflineIndicator } from './components/PWAInstallPrompt';
import { ReplayControlBar, ReplayPhase } from './components/ReplayControlBar';
import { SecondaryChartPane } from './components/SecondaryChartPane';
import { ShortcutsModal } from './components/ShortcutsModal';
import { SymbolLogo } from './components/SymbolLogo';
import { WatchlistSidebar } from './components/WatchlistSidebar';
import { useIsMobile, useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import {
  BOTTOM_RANGE_PRESETS,
  CHART_LAYOUT_PRESETS,
  CHART_LIMITS,
  CHART_STYLE_LABELS,
  DEFAULT_BIST_STOCKS,
  DEFAULT_POSITION_OPTIONS,
  DEFAULT_TOOL_COLOR,
  DRAWING_COLORS,
  INDICATOR_MAP,
  INDICATOR_PERIODS,
  MARKET_CLASS_META,
  MARKET_CLASS_ORDER,
  MULTICHART_SPLIT_LIMITS,
  MultiChartTemplateId,
  RangePreset,
  REPLAY_MIN_VISIBLE_BARS,
  REPLAY_SPEED_OPTIONS,
  RR_RATIO_PRESETS,
  STROKE_WIDTHS,
  TIMEFRAME_ORDER,
  TIMEFRAME_SPECS,
  TOOL_LABELS,
  TOOL_SHORTCUT_BADGE,
  WORKSPACE_RESIZE_LIMITS,
} from './constants/market';
import {
  GOLD_MUM_BEAR_PINE_SCRIPT_ID,
  GOLD_MUM_BEAR_TEMPLATE_ID,
  GOLD_MUM_PINE_SCRIPT_ID,
  GOLD_MUM_TEMPLATE_ID,
  PINE_SCRIPT_TEMPLATES,
} from './constants/pineTemplates';
import {
  fetchBistMarketData,
  registerDynamicStockMeta,
  resolveStockMeta,
  sanitizeBistSymbol,
  searchRemoteSymbols,
} from './services/marketDataService';
import {
  ActiveIndicator,
  Candle,
  ChartLayoutPreset,
  ChartPoint,
  ChartStyle,
  CrosshairState,
  DataSourceMode,
  DrawingLabel,
  DrawingObject,
  DrawingToolType,
  FibonacciStyleOptions,
  IndicatorId,
  IndicatorSeries,
  LineStyle,
  MagnetSnapResult,
  MarketAssetClass,
  MeasureOverlay,
  MultiChartConfig,
  StockMeta,
  SyncedTimeRange,
  TimeframeKey,
  ViewportState,
  WatchlistCategory,
  WorkspaceLayoutDimensions,
} from './types/chart';
import {
  getDrawingLabelAnchorScreenPos,
  hitTestPineLabelTooltip,
  renderTradingChart,
} from './utils/canvasRenderer';
import {
  applyShiftAngleLock,
  clampRightOffset,
  computeChartLayout,
  computeVisiblePriceRange,
  drawingNeedsTimestampMigration,
  formatAssetPrice,
  formatCandleTimestamp,
  formatTryPrice,
  formatVolumeCompact,
  getResponsivePriceAxisWidth,
  hitTestDrawings,
  indexToTimestamp,
  indexToX,
  priceToY,
  projectDrawingToCandles,
  resolveChartPointWithMagnet,
  stampDrawingTimestamps,
  timestampToIndex,
  translateDrawing,
  updateDrawingHandle,
  xToIndex,
  yToPrice,
} from './utils/chartGeometry';
import { PineExecutionContext, PineScriptItem, PineTemplateSpec } from './types/pine';
import { executePineScript } from './utils/pineEngine';
import { computeAllIndicators } from './utils/indicators';
import {
  buildWorkspaceBackup,
  importWorkspaceBackup,
  loadActiveIndicators,
  loadDrawingsForSymbol,
  loadFavoriteIndicators,
  loadFibonacciDefaults,
  loadLastSession,
  loadMultiChartConfig,
  loadPineScripts,
  loadWatchlistCategories,
  loadWorkspaceLayoutDimensions,
  saveActiveIndicators,
  saveDrawingsForSymbol,
  saveFavoriteIndicators,
  saveFibonacciDefaults,
  saveLastSession,
  saveMultiChartConfig,
  savePineScripts,
  saveWatchlistCategories,
  saveWorkspaceLayoutDimensions,
} from './utils/storageService';

type InteractionMode =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'pan';
      readonly startX: number;
      readonly startY: number;
      readonly initialRightOffset: number;
      readonly initialMinPrice: number;
      readonly initialMaxPrice: number;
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
    }
  | {
      readonly kind: 'drag_drawing';
      readonly drawingId: string;
      readonly handleId: string | null;
      readonly startPoint: ChartPoint;
      readonly originalDrawing: DrawingObject;
      readonly snapshotBeforeDrag: ReadonlyArray<DrawingObject>;
      readonly hasMoved: boolean;
    }
  | {
      readonly kind: 'brush';
      readonly points: Array<ChartPoint>;
    }
  | {
      readonly kind: 'measure';
      readonly anchor: ChartPoint;
      readonly isPointerDown: boolean;
      readonly startX: number;
      readonly startY: number;
    }
  | {
      readonly kind: 'creating';
      readonly tool: DrawingToolType;
      readonly step: 1 | 2;
      readonly anchor1: ChartPoint;
      readonly anchor2: ChartPoint | null;
      readonly pointerDownX: number;
      readonly pointerDownY: number;
      readonly isPointerDown: boolean;
    };

interface TextEditorModalState {
  readonly mode: 'create' | 'edit';
  readonly editingId: string | null;
  readonly point: ChartPoint;
  readonly screenX: number;
  readonly screenY: number;
  readonly value: string;
}

interface QuickTextEditorState {
  readonly drawingId: string;
  readonly value: string;
  readonly screenX: number;
  readonly screenY: number;
}

interface ContextMenuState {
  readonly x: number;
  readonly y: number;
  readonly chartPoint: ChartPoint;
  readonly targetDrawingId: string | null;
}

const INITIAL_VIEWPORT: ViewportState = {
  rightOffset: CHART_LIMITS.DEFAULT_RIGHT_OFFSET,
  candleSpacing: CHART_LIMITS.DEFAULT_CANDLE_SPACING,
  autoScale: true,
  logScale: false,
  percentScale: false,
  manualMinPrice: 0,
  manualMaxPrice: 100,
};

const INITIAL_CROSSHAIR: CrosshairState = {
  visible: false,
  x: 0,
  y: 0,
  hoveredIndex: null,
  hoveredPrice: null,
  activePane: null,
};

function createUniqueId(): string {
  return `drw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Paralel kanal aracı için keskin özel SVG ikonu */
function ParallelChannelIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <line x1="4" y1="15" x2="18" y2="5" />
      <line x1="6" y1="20" x2="20" y2="10" />
      <line x1="5" y1="17.5" x2="19" y2="7.5" strokeDasharray="2 3" strokeOpacity="0.6" />
    </svg>
  );
}

/** Dikey çizgi aracı için özel SVG ikonu */
function VerticalLineIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      className={className}
    >
      <line x1="12" y1="3" x2="12" y2="21" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
    </svg>
  );
}

/** Alış Pozisyonu (Long R:R) için TradingView tarzı yeşil üst / kırmızı alt bölge ikonu */
function LongRRIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="3" width="18" height="10" rx="1.2" fill="#26a69a" fillOpacity="0.32" stroke="#26a69a" strokeWidth="1.5" />
      <rect x="3" y="13" width="18" height="8" rx="1.2" fill="#ef5350" fillOpacity="0.32" stroke="#ef5350" strokeWidth="1.5" />
      <line x1="2.5" y1="13" x2="21.5" y2="13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="6.5" cy="13" r="1.8" fill="currentColor" />
    </svg>
  );
}

/** Satış Pozisyonu (Short R:R) için TradingView tarzı kırmızı üst / yeşil alt bölge ikonu */
function ShortRRIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="3" width="18" height="8" rx="1.2" fill="#ef5350" fillOpacity="0.32" stroke="#ef5350" strokeWidth="1.5" />
      <rect x="3" y="11" width="18" height="10" rx="1.2" fill="#26a69a" fillOpacity="0.32" stroke="#26a69a" strokeWidth="1.5" />
      <line x1="2.5" y1="11" x2="21.5" y2="11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="6.5" cy="11" r="1.8" fill="currentColor" />
    </svg>
  );
}

function formatIstanbulClock(): string {
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      timeZone: 'Europe/Istanbul',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date());
  } catch {
    return new Date().toLocaleTimeString('tr-TR', { hour12: false });
  }
}

function getPaneGridPlacement(
  preset: ChartLayoutPreset,
  slotIndex: number
): React.CSSProperties {
  switch (preset) {
    case '2h':
      return { gridColumn: slotIndex === 0 ? '1 / 2' : '2 / 3', gridRow: '1 / 2' };
    case '2v':
      return { gridColumn: '1 / 2', gridRow: slotIndex === 0 ? '1 / 2' : '2 / 3' };
    case '3':
      if (slotIndex === 0) return { gridColumn: '1 / 2', gridRow: '1 / 3' };
      if (slotIndex === 1) return { gridColumn: '2 / 3', gridRow: '1 / 2' };
      return { gridColumn: '2 / 3', gridRow: '2 / 3' };
    case '3t':
      if (slotIndex === 0) return { gridColumn: '1 / 3', gridRow: '1 / 2' };
      if (slotIndex === 1) return { gridColumn: '1 / 2', gridRow: '2 / 3' };
      return { gridColumn: '2 / 3', gridRow: '2 / 3' };
    case '3h':
      return {
        gridColumn: `${slotIndex + 1} / ${slotIndex + 2}`,
        gridRow: '1 / 2',
      };
    case '4':
      return {
        gridColumn: slotIndex % 2 === 0 ? '1 / 2' : '2 / 3',
        gridRow: slotIndex < 2 ? '1 / 2' : '2 / 3',
      };
    case '6':
      return {
        gridColumn: `${(slotIndex % 3) + 1} / ${(slotIndex % 3) + 2}`,
        gridRow: slotIndex < 3 ? '1 / 2' : '2 / 3',
      };
    default:
      return { gridColumn: '1 / 2', gridRow: '1 / 2' };
  }
}

export default function App() {
  const initialSession = useMemo(() => loadLastSession(), []);
  const isMacPlatform = useMemo(
    () =>
      typeof navigator !== 'undefined' &&
      /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent),
    []
  );
  const altLabel = isMacPlatform ? '⌥' : 'Alt+';
  const cmdLabel = isMacPlatform ? '⌘' : 'Ctrl+';

  // --- Çoklu Grafik Düzeni (Tek Gerçek Kaynak: Aktif Panel symbol/timeframe/chartStyle) ---
  // Mimar Notu: Aktif panelin sembol, zaman dilimi ve grafik tipi doğrudan multiChart
  // durumundan türetilir; böylece çoklu panel senkronizasyonu (Sembol / Zaman Dilimi) ve
  // panel geçişleri tek atomik güncelleme ile sıfır çelişkiyle çalışır.
  const [multiChart, setMultiChart] = useState<MultiChartConfig>(() =>
    loadMultiChartConfig(initialSession.symbol, initialSession.timeframe)
  );
  const [isPaneMaximized, setIsPaneMaximized] = useState<boolean>(false);
  const [externalHoverTimestamp, setExternalHoverTimestamp] = useState<number | null>(null);
  const [syncedTimeRange, setSyncedTimeRange] = useState<SyncedTimeRange | null>(null);
  const [activeSplitterAxis, setActiveSplitterAxis] = useState<'col' | 'row' | 'both' | null>(null);
  const [drawingsRevision, setDrawingsRevision] = useState<number>(0);

  const activePresetMeta = useMemo(
    () => CHART_LAYOUT_PRESETS.find((p) => p.id === multiChart.preset) ?? CHART_LAYOUT_PRESETS[0],
    [multiChart.preset]
  );
  const visiblePaneCount = activePresetMeta.paneCount;
  const safeActivePaneIndex =
    multiChart.activePaneIndex < visiblePaneCount ? multiChart.activePaneIndex : 0;
  const activePane = multiChart.panes[safeActivePaneIndex] ?? multiChart.panes[0];

  const symbol = activePane.symbol;
  const timeframe = activePane.timeframe;
  const chartStyle = activePane.chartStyle;

  const setSymbol = useCallback((nextSymbol: string) => {
    setMultiChart((prev) => ({
      ...prev,
      panes: prev.panes.map((pane, idx) =>
        prev.syncSymbol || idx === prev.activePaneIndex ? { ...pane, symbol: nextSymbol } : pane
      ),
    }));
  }, []);

  const setTimeframe = useCallback((nextTimeframe: TimeframeKey) => {
    setMultiChart((prev) => ({
      ...prev,
      panes: prev.panes.map((pane, idx) =>
        prev.syncTimeframe || idx === prev.activePaneIndex
          ? { ...pane, timeframe: nextTimeframe }
          : pane
      ),
    }));
  }, []);

  const setChartStyle = useCallback((nextStyle: ChartStyle) => {
    setMultiChart((prev) => ({
      ...prev,
      panes: prev.panes.map((pane, idx) =>
        idx === prev.activePaneIndex ? { ...pane, chartStyle: nextStyle } : pane
      ),
    }));
  }, []);

  // --- Piyasa Verisi Durumu ---
  const [candles, setCandles] = useState<ReadonlyArray<Candle>>([]);
  const [dataSource, setDataSource] = useState<DataSourceMode>(DataSourceMode.SIMULATION);
  const [dataWarning, setDataWarning] = useState<string | null>(null);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(true);
  const [refreshToken, setRefreshToken] = useState<number>(0);

  // --- Kategorili İzleme Listesi ve Panel Durumları ---
  const [watchlistCategories, setWatchlistCategories] = useState<ReadonlyArray<WatchlistCategory>>(
    () => loadWatchlistCategories()
  );
  const [activeCategoryId, setActiveCategoryId] = useState<string>(
    () => loadWatchlistCategories()[0]?.id ?? 'cat_bist_ana'
  );
  const [watchlistAddTrigger, setWatchlistAddTrigger] = useState<number>(0);
  // Mimar Notu: Mobil ve dar tabletlerde grafik tuvalini ezmemek için izleme listesi başlangıçta kapalı başlar.
  const [watchlistOpen, setWatchlistOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [mobileDrawingSheetOpen, setMobileDrawingSheetOpen] = useState<boolean>(false);
  const [mobileMenuSheetOpen, setMobileMenuSheetOpen] = useState<boolean>(false);
  const [mobileTimeframePopoverOpen, setMobileTimeframePopoverOpen] = useState<boolean>(false);
  const [installGuideOpen, setInstallGuideOpen] = useState<boolean>(false);
  const [isTouchInspecting, setIsTouchInspecting] = useState<boolean>(false);

  const isMobileViewport = useIsMobile();
  const isOnline = useOnlineStatus();
  const pwaInstall = usePWAInstall();

  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [goToDateOpen, setGoToDateOpen] = useState<boolean>(false);
  const [highlightedDateIdx, setHighlightedDateIdx] = useState<number | null>(null);
  const [clockText, setClockText] = useState<string>(() => formatIstanbulClock());

  // --- Çubuk Tekrarı (Bar Replay) Durum Makinesi ---
  // Mimar Notu: 'ready' ve 'playing' aşamalarında tüm grafik, indikatör ve çizim projeksiyonları
  // yalnızca displayCandles = candles.slice(0, replayIndex + 1) üzerinden çalışır (sıfır gelecek sızıntısı).
  const [replayPhase, setReplayPhase] = useState<ReplayPhase>('off');
  const [replayIndex, setReplayIndex] = useState<number>(0);
  const [replaySpeed, setReplaySpeed] = useState<number>(1);
  const [replayHoverIndex, setReplayHoverIndex] = useState<number | null>(null);

  // --- Popover & Bağlam Menüsü Durumları ---
  const [stockMenuOpen, setStockMenuOpen] = useState<boolean>(false);
  const [stockQuery, setStockQuery] = useState<string>('');
  const [selectedMarketTab, setSelectedMarketTab] = useState<'ALL' | MarketAssetClass>('ALL');
  const [remoteStockResults, setRemoteStockResults] = useState<ReadonlyArray<StockMeta>>([]);
  const [isSearchingRemoteStocks, setIsSearchingRemoteStocks] = useState<boolean>(false);
  const [chartStyleMenuOpen, setChartStyleMenuOpen] = useState<boolean>(false);
  const [indicatorsModalOpen, setIndicatorsModalOpen] = useState<boolean>(false);
  const [saveMenuOpen, setSaveMenuOpen] = useState<boolean>(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState<boolean>(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // --- Teknik İndikatörler (technicalindicators tabanlı 21 gösterge) ---
  const [activeIndicators, setActiveIndicators] = useState<ReadonlyArray<ActiveIndicator>>(() =>
    loadActiveIndicators()
  );
  const [favoriteIndicators, setFavoriteIndicators] = useState<ReadonlyArray<IndicatorId>>(() =>
    loadFavoriteIndicators()
  );

  // --- Yeniden Boyutlandırılabilir Çalışma Alanı Boyutları (İzleme Listesi, Detay Kartı, Alt Paneller, Pine Editör) ---
  const [workspaceLayout, setWorkspaceLayout] = useState<WorkspaceLayoutDimensions>(() =>
    loadWorkspaceLayoutDimensions()
  );
  const [collapsedSubPanes, setCollapsedSubPanes] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [maximizedSubPaneKey, setMaximizedSubPaneKey] = useState<string | null>(null);
  const [mainPaneMaximized, setMainPaneMaximized] = useState<boolean>(false);
  const [activeSubPaneSplitterIdx, setActiveSubPaneSplitterIdx] = useState<number | null>(null);

  const pineDrawerHeight = workspaceLayout.pineDrawerHeight;
  const setPineDrawerHeight = useCallback((nextHeight: number) => {
    setWorkspaceLayout((prev) =>
      prev.pineDrawerHeight === nextHeight ? prev : { ...prev, pineDrawerHeight: nextHeight }
    );
  }, []);

  // --- Pine Script v5 Editör & Çalıştırma Motoru Durumu ---
  const initialPineScripts = useMemo(() => loadPineScripts(), []);
  const [pineScripts, setPineScripts] = useState<ReadonlyArray<PineScriptItem>>(initialPineScripts);
  const [pineEditorOpen, setPineEditorOpen] = useState<boolean>(false);
  const [activePineScriptId, setActivePineScriptId] = useState<string>(
    () => initialPineScripts[0]?.id ?? 'pine_default_ema_cross'
  );
  const [pineDraftCode, setPineDraftCode] = useState<string>(
    () => initialPineScripts[0]?.code ?? ''
  );

  // --- Çizim Araçları, Modlar ve Atomik Hisse-Çizim Durumu ---
  // Mimar Notu: Hisse değişiminde eski hissenin çizimlerinin yeni hisse anahtarına
  // yanlışlıkla yazılmasını önlemek için symbol ve çizim dizisi tek atomik state'te tutulur.
  const [activeTool, setActiveTool] = useState<DrawingToolType>(DrawingToolType.SELECT);
  const [magnetEnabled, setMagnetEnabled] = useState<boolean>(false);
  const [stayInDrawingMode, setStayInDrawingMode] = useState<boolean>(false);
  const [drawingsLocked, setDrawingsLocked] = useState<boolean>(false);
  const [drawingsVisible, setDrawingsVisible] = useState<boolean>(true);

  const [drawingState, setDrawingState] = useState<{
    readonly symbol: string;
    readonly items: ReadonlyArray<DrawingObject>;
  }>(() => ({
    symbol: initialSession.symbol,
    items: loadDrawingsForSymbol(initialSession.symbol),
  }));
  const drawings = drawingState.symbol === symbol ? drawingState.items : [];

  const [undoStack, setUndoStack] = useState<ReadonlyArray<ReadonlyArray<DrawingObject>>>([]);
  const [redoStack, setRedoStack] = useState<ReadonlyArray<ReadonlyArray<DrawingObject>>>([]);
  const [clipboardDrawing, setClipboardDrawing] = useState<DrawingObject | null>(null);

  const [draftDrawing, setDraftDrawing] = useState<DrawingObject | null>(null);
  const [measureOverlay, setMeasureOverlay] = useState<MeasureOverlay | null>(null);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [textEditor, setTextEditor] = useState<TextEditorModalState | null>(null);
  const [quickTextEditor, setQuickTextEditor] = useState<QuickTextEditorState | null>(null);
  const [textModalDrawingId, setTextModalDrawingId] = useState<string | null>(null);
  const [fibDefaults, setFibDefaults] = useState<Required<FibonacciStyleOptions>>(() =>
    loadFibonacciDefaults()
  );

  // --- Grafik Görünüm ve Etkileşim Durumu ---
  const [viewport, setViewport] = useState<ViewportState>(INITIAL_VIEWPORT);
  const [crosshair, setCrosshair] = useState<CrosshairState>(INITIAL_CROSSHAIR);
  const [magnetSnap, setMagnetSnap] = useState<MagnetSnapResult | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 1000,
    height: 600,
  });
  const [cursorStyle, setCursorStyle] = useState<string>('crosshair');
  const [shortcutToast, setShortcutToast] = useState<string | null>(null);

  // --- Ref'ler ---
  const rootRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const interactionRef = useRef<InteractionMode>({ kind: 'idle' });
  const stockDropdownRef = useRef<HTMLDivElement | null>(null);
  const chartStyleDropdownRef = useRef<HTMLDivElement | null>(null);
  const saveDropdownRef = useRef<HTMLDivElement | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const clearPopoverRef = useRef<HTMLDivElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const quickTextInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const pendingGoToTimestampRef = useRef<number | null>(null);
  const multiGridRef = useRef<HTMLDivElement | null>(null);
  const syncTimeRangeNonceRef = useRef<number>(0);
  const lastAppliedActiveSyncNonceRef = useRef<number>(-1);
  const skipNextActiveTimeRangeBroadcastRef = useRef<boolean>(false);
  const replayTargetTimeRef = useRef<number | null>(null);
  const replayPhaseRef = useRef<ReplayPhase>('off');
  replayPhaseRef.current = replayPhase;

  const showShortcutToast = useCallback((message: string) => {
    setShortcutToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setShortcutToast(null);
      toastTimerRef.current = null;
    }, 2000);
  }, []);

  const flashHighlightedCandle = useCallback((candleIdx: number) => {
    setHighlightedDateIdx(candleIdx);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedDateIdx(null);
      highlightTimerRef.current = null;
    }, 2600);
  }, []);

  // İlk açılışta iframe içi klavye odağını yakala
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    };
  }, []);

  // --- Türetilmiş Veriler ---
  const stockMeta = useMemo(() => resolveStockMeta(symbol), [symbol]);
  const isReplaySliced =
    (replayPhase === 'ready' || replayPhase === 'playing') && candles.length > 0;
  const displayCandles = useMemo(() => {
    if (!isReplaySliced) return candles;
    const safeEnd = Math.max(1, Math.min(candles.length, replayIndex + 1));
    return candles.slice(0, safeEnd);
  }, [candles, isReplaySliced, replayIndex]);

  // Sağ detay paneli hem kesilmiş Tekrar Modu'nda hem de Başlangıç Seç önizlemesinde o ana kilitlenir
  const isDetailsReplayMode =
    isReplaySliced ||
    (replayPhase === 'selecting' && replayHoverIndex !== null && candles.length > 0);
  const detailsCandles = useMemo(() => {
    if (isReplaySliced) return displayCandles;
    if (replayPhase === 'selecting' && replayHoverIndex !== null && candles.length > 0) {
      const safeEnd = Math.max(1, Math.min(candles.length, replayHoverIndex + 1));
      return candles.slice(0, safeEnd);
    }
    return displayCandles;
  }, [candles, displayCandles, isReplaySliced, replayHoverIndex, replayPhase]);

  const indicatorSeries = useMemo(() => computeAllIndicators(displayCandles), [displayCandles]);

  const stepSeconds = TIMEFRAME_SPECS[timeframe].stepSeconds;

  const pineContext = useMemo<PineExecutionContext>(
    () => ({
      symbol,
      stepSeconds,
      timeframeLabel: TIMEFRAME_SPECS[timeframe].label,
    }),
    [stepSeconds, symbol, timeframe]
  );

  // Aktif Pine Script v5/v6 komut dosyalarını yalnızca görünür (Çubuk Tekrarı uyumlu) mumlar üzerinde çalıştır
  const compiledPineOutputs = useMemo(
    () =>
      pineScripts
        .filter((script) => script.enabled)
        .map((script) =>
          executePineScript(
            script.id,
            script.name,
            script.code,
            displayCandles,
            script.visible,
            pineContext
          )
        ),
    [displayCandles, pineContext, pineScripts]
  );

  const activePineOverlayOutputs = useMemo(
    () =>
      compiledPineOutputs.filter(
        (s) => s.overlay && s.diagnostics.every((d) => d.severity !== 'error')
      ),
    [compiledPineOutputs]
  );

  const activePineSubPaneOutputs = useMemo(
    () =>
      compiledPineOutputs.filter(
        (s) => !s.overlay && s.diagnostics.every((d) => d.severity !== 'error')
      ),
    [compiledPineOutputs]
  );

  const visiblePineTables = useMemo(
    () =>
      compiledPineOutputs
        .filter((s) => s.visible && s.diagnostics.every((d) => d.severity !== 'error'))
        .flatMap((s) => s.tables),
    [compiledPineOutputs]
  );

  const activePineScript = useMemo(
    () => pineScripts.find((s) => s.id === activePineScriptId) ?? pineScripts[0] ?? null,
    [activePineScriptId, pineScripts]
  );

  const isPineDraftDirty = Boolean(activePineScript && activePineScript.code !== pineDraftCode);

  const pineEditorPreview = useMemo(() => {
    if (!pineEditorOpen || !activePineScript) return null;
    return executePineScript(
      activePineScript.id,
      activePineScript.name,
      pineDraftCode,
      displayCandles,
      true,
      pineContext
    );
  }, [activePineScript, displayCandles, pineContext, pineDraftCode, pineEditorOpen]);

  const layout = useMemo(
    () =>
      computeChartLayout(
        canvasSize.width,
        canvasSize.height,
        activeIndicators,
        activePineSubPaneOutputs,
        {
          customRatios: workspaceLayout.subPaneRatios,
          collapsedPanes: collapsedSubPanes,
          maximizedPaneKey: maximizedSubPaneKey,
          mainPaneMaximized,
        }
      ),
    [
      activeIndicators,
      activePineSubPaneOutputs,
      canvasSize.height,
      canvasSize.width,
      collapsedSubPanes,
      mainPaneMaximized,
      maximizedSubPaneKey,
      workspaceLayout.subPaneRatios,
    ]
  );

  // Sıralı alt panel listesi (sürüklenebilir yatay ayırıcılar ve TradingView panel araç çubukları için)
  const orderedSubPaneEntries = useMemo(() => {
    const items: Array<{
      readonly key: string;
      readonly kind: 'indicator' | 'pine';
      readonly indicatorId?: IndicatorId;
      readonly scriptId?: string;
      readonly visible: boolean;
      readonly collapsed: boolean;
      readonly rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
    }> = [];

    for (const sp of layout.subPanes) {
      items.push({
        key: sp.id,
        kind: 'indicator',
        indicatorId: sp.id,
        visible: sp.visible,
        collapsed: Boolean(sp.collapsed),
        rect: sp.rect,
      });
    }
    for (const ps of layout.pineSubPanes) {
      items.push({
        key: `pine:${ps.scriptId}`,
        kind: 'pine',
        scriptId: ps.scriptId,
        visible: ps.visible,
        collapsed: Boolean(ps.collapsed),
        rect: ps.rect,
      });
    }
    return items;
  }, [layout.pineSubPanes, layout.subPanes]);

  const hasAnySubPanes = orderedSubPaneEntries.length > 0;

  const activeOverlayIndicators = useMemo(
    () => activeIndicators.filter((item) => INDICATOR_MAP[item.id]?.placement === 'overlay'),
    [activeIndicators]
  );

  const hoveredPineLabelTooltip = useMemo(() => {
    if (!crosshair.visible || crosshair.activePane !== 'main') return null;
    return hitTestPineLabelTooltip(
      crosshair.x,
      crosshair.y,
      activePineOverlayOutputs,
      displayCandles,
      timeframe,
      viewport,
      layout.mainPane
    );
  }, [
    activePineOverlayOutputs,
    crosshair.activePane,
    crosshair.visible,
    crosshair.x,
    crosshair.y,
    displayCandles,
    layout.mainPane,
    timeframe,
    viewport,
  ]);

  // Mimar Notu: Kayıtlı çizimlerin zaman damgaları aktif zaman diliminin mum dizisine
  // dinamik olarak yansıtılır; 1G'de çizilen bir trend 15D/1S/4S/1H'de birebir doğru yerde görünür.
  const projectedDrawings = useMemo(
    () => drawings.map((d) => projectDrawingToCandles(d, displayCandles, stepSeconds)),
    [displayCandles, drawings, stepSeconds]
  );

  const selectedDrawing = useMemo(
    () => projectedDrawings.find((d) => d.id === selectedDrawingId) ?? null,
    [projectedDrawings, selectedDrawingId]
  );

  // Başka panelden gelen senkronize tarih damgasını aktif panelin artı işaretine yansıt
  const effectiveActiveCrosshair = useMemo<CrosshairState>(() => {
    if (crosshair.visible || !multiChart.syncCrosshair || externalHoverTimestamp === null) {
      return crosshair;
    }
    if (displayCandles.length === 0) return crosshair;
    const rawIdx = Math.round(timestampToIndex(externalHoverTimestamp, displayCandles, stepSeconds));
    if (rawIdx < 0 || rawIdx >= displayCandles.length) return crosshair;

    const x = indexToX(rawIdx, displayCandles.length, viewport, layout.mainPane.width);
    if (x < 0 || x > layout.mainPane.width) return crosshair;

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
  }, [
    crosshair,
    displayCandles,
    externalHoverTimestamp,
    layout.mainPane,
    multiChart.syncCrosshair,
    stepSeconds,
    viewport,
  ]);

  const activePaneHoverTimestamp = useMemo(() => {
    if (!multiChart.syncCrosshair || !crosshair.visible || crosshair.hoveredIndex === null) {
      return null;
    }
    return displayCandles[crosshair.hoveredIndex]?.time ?? null;
  }, [crosshair.hoveredIndex, crosshair.visible, displayCandles, multiChart.syncCrosshair]);

  // --- Tarih Aralığı Senkronizasyonu (Yardımcı Panel -> Aktif Panel) ---
  // Mimar Notu: Sonsuz döngüyü önlemek için gelen güncelleme nonce ile işaretlenir
  // ve aktif panelin hemen ardından geri yayın yapması skipNextActiveTimeRangeBroadcastRef ile engellenir.
  useEffect(() => {
    if (
      !multiChart.syncTimeRange ||
      !syncedTimeRange ||
      syncedTimeRange.sourcePaneIndex === safeActivePaneIndex ||
      syncedTimeRange.nonce === lastAppliedActiveSyncNonceRef.current ||
      displayCandles.length === 0 ||
      layout.mainPane.width <= 40
    ) {
      return;
    }
    lastAppliedActiveSyncNonceRef.current = syncedTimeRange.nonce;
    const desiredBars = Math.max(8, syncedTimeRange.visibleSpanSec / stepSeconds);
    const nextSpacing = Math.max(
      CHART_LIMITS.MIN_CANDLE_SPACING,
      Math.min(CHART_LIMITS.MAX_CANDLE_SPACING, layout.mainPane.width / desiredBars)
    );
    const targetRightIndex = timestampToIndex(
      syncedTimeRange.rightTimestamp,
      displayCandles,
      stepSeconds
    );
    const rawRightOffset = targetRightIndex - (displayCandles.length - 1);
    const clampedOffset = clampRightOffset(
      rawRightOffset,
      displayCandles.length,
      layout.mainPane.width,
      nextSpacing
    );

    skipNextActiveTimeRangeBroadcastRef.current = true;
    setViewport((prev) => {
      if (
        Math.abs(prev.candleSpacing - nextSpacing) < 0.05 &&
        Math.abs(prev.rightOffset - clampedOffset) < 0.05
      ) {
        skipNextActiveTimeRangeBroadcastRef.current = false;
        return prev;
      }
      return {
        ...prev,
        candleSpacing: nextSpacing,
        rightOffset: clampedOffset,
      };
    });
  }, [
    displayCandles,
    layout.mainPane.width,
    multiChart.syncTimeRange,
    safeActivePaneIndex,
    stepSeconds,
    syncedTimeRange,
  ]);

  // --- Tarih Aralığı Senkronizasyonu (Aktif Panel -> Yardımcı Paneller) ---
  useEffect(() => {
    if (
      !multiChart.syncTimeRange ||
      visiblePaneCount <= 1 ||
      isPaneMaximized ||
      displayCandles.length === 0 ||
      layout.mainPane.width <= 40
    ) {
      return;
    }
    if (skipNextActiveTimeRangeBroadcastRef.current) {
      skipNextActiveTimeRangeBroadcastRef.current = false;
      return;
    }
    const rightIndex = xToIndex(
      layout.mainPane.width,
      displayCandles.length,
      viewport,
      layout.mainPane.width
    );
    const rightTimestamp = indexToTimestamp(rightIndex, displayCandles, stepSeconds);
    const visibleSpanSec = (layout.mainPane.width / viewport.candleSpacing) * stepSeconds;
    syncTimeRangeNonceRef.current += 1;
    setSyncedTimeRange({
      sourcePaneIndex: safeActivePaneIndex,
      rightTimestamp,
      visibleSpanSec,
      nonce: syncTimeRangeNonceRef.current,
    });
  }, [
    displayCandles,
    isPaneMaximized,
    layout.mainPane.width,
    multiChart.syncTimeRange,
    safeActivePaneIndex,
    stepSeconds,
    viewport,
    visiblePaneCount,
  ]);

  const hudCandleData = useMemo(() => {
    if (displayCandles.length === 0) return null;
    const idx =
      effectiveActiveCrosshair.hoveredIndex !== null &&
      effectiveActiveCrosshair.hoveredIndex >= 0 &&
      effectiveActiveCrosshair.hoveredIndex < displayCandles.length
        ? effectiveActiveCrosshair.hoveredIndex
        : displayCandles.length - 1;
    const candle = displayCandles[idx];
    const prevClose = idx > 0 ? displayCandles[idx - 1].close : candle.open;
    const change = candle.close - prevClose;
    const changePct = prevClose > 0 ? (change / prevClose) * 100 : 0;

    return {
      index: idx,
      candle,
      change,
      changePct,
      isUp: candle.close >= candle.open,
    };
  }, [displayCandles, effectiveActiveCrosshair.hoveredIndex]);

  // --- Atomik Çizim Güncelleme & Anlık Kalıcı Kayıt (Undo / Redo Destekli) ---
  const updateActiveDrawings = useCallback(
    (updater: (prev: ReadonlyArray<DrawingObject>) => ReadonlyArray<DrawingObject>) => {
      setDrawingState((prev) => {
        const baseItems = prev.symbol === symbol ? prev.items : loadDrawingsForSymbol(symbol);
        const nextItems = updater(baseItems);
        if (nextItems === baseItems && prev.symbol === symbol) return prev;
        saveDrawingsForSymbol(symbol, nextItems);
        setLastSavedAt(formatIstanbulClock());
        return { symbol, items: nextItems };
      });
    },
    [symbol]
  );

  const commitDrawings = useCallback(
    (updater: (prev: ReadonlyArray<DrawingObject>) => ReadonlyArray<DrawingObject>) => {
      setDrawingState((prev) => {
        const baseItems = prev.symbol === symbol ? prev.items : loadDrawingsForSymbol(symbol);
        const nextItems = updater(baseItems);
        if (nextItems === baseItems && prev.symbol === symbol) return prev;
        setUndoStack((stack) => [...stack.slice(-(CHART_LIMITS.MAX_UNDO_HISTORY - 1)), baseItems]);
        setRedoStack([]);
        saveDrawingsForSymbol(symbol, nextItems);
        setLastSavedAt(formatIstanbulClock());
        return { symbol, items: nextItems };
      });
    },
    [symbol]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setDrawingState((current) => {
        const baseItems = current.symbol === symbol ? current.items : loadDrawingsForSymbol(symbol);
        setRedoStack((r) => [...r, baseItems]);
        saveDrawingsForSymbol(symbol, previous);
        setLastSavedAt(formatIstanbulClock());
        return { symbol, items: previous };
      });
      setSelectedDrawingId(null);
      return stack.slice(0, -1);
    });
  }, [symbol]);

  const handleRedo = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1];
      setDrawingState((current) => {
        const baseItems = current.symbol === symbol ? current.items : loadDrawingsForSymbol(symbol);
        setUndoStack((u) => [...u, baseItems]);
        saveDrawingsForSymbol(symbol, next);
        setLastSavedAt(formatIstanbulClock());
        return { symbol, items: next };
      });
      setSelectedDrawingId(null);
      return stack.slice(0, -1);
    });
  }, [symbol]);

  const handleManualSave = useCallback(() => {
    const ok = saveDrawingsForSymbol(symbol, drawings);
    saveWatchlistCategories(watchlistCategories);
    saveActiveIndicators(activeIndicators);
    saveFavoriteIndicators(favoriteIndicators);
    saveLastSession(symbol, timeframe);
    const now = formatIstanbulClock();
    setLastSavedAt(now);
    if (ok) {
      console.info(`[KAYIT] ${symbol} için ${drawings.length} çizim, göstergeler ve izleme listesi kaydedildi.`);
      showShortcutToast(`${symbol} · ${drawings.length} çizim kaydedildi`);
    } else {
      showShortcutToast('Kayıt sırasında tarayıcı depolama hatası oluştu');
    }
  }, [
    activeIndicators,
    drawings,
    favoriteIndicators,
    showShortcutToast,
    symbol,
    timeframe,
    watchlistCategories,
  ]);

  const handleExportWorkspace = useCallback(() => {
    saveDrawingsForSymbol(symbol, drawings);
    const payload = buildWorkspaceBackup(watchlistCategories, activeIndicators, favoriteIndicators);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bist-analiz-yedek-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setSaveMenuOpen(false);
    showShortcutToast('Çizimler, göstergeler ve kategoriler JSON olarak indirildi');
  }, [activeIndicators, drawings, favoriteIndicators, showShortcutToast, symbol, watchlistCategories]);

  const handleImportWorkspaceFile = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const text = typeof reader.result === 'string' ? reader.result : '';
          const imported = importWorkspaceBackup(text);
          if (imported.watchlistCategories) {
            setWatchlistCategories(imported.watchlistCategories);
            setActiveCategoryId(imported.watchlistCategories[0]?.id ?? 'cat_bist_ana');
          }
          if (imported.activeIndicators) {
            setActiveIndicators(imported.activeIndicators);
          }
          if (imported.favoriteIndicators) {
            setFavoriteIndicators(imported.favoriteIndicators);
          }
          setDrawingState({ symbol, items: loadDrawingsForSymbol(symbol) });
          setLastSavedAt(formatIstanbulClock());
          setSaveMenuOpen(false);
          showShortcutToast(
            `${imported.symbolsCount} hissede ${imported.drawingsCount} çizim geri yüklendi`
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Geçersiz dosya';
          console.error(`[KRİTİK_HATA] Yedek dosyası okunamadı: ${msg}`);
          showShortcutToast('Yedek dosyası okunamadı (geçersiz JSON)');
        }
      };
      reader.readAsText(file);
    },
    [showShortcutToast, symbol]
  );

  // --- İstanbul Canlı Saati ---
  useEffect(() => {
    const timer = window.setInterval(() => setClockText(formatIstanbulClock()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // --- 1. Piyasa Verisi Çekme ---
  useEffect(() => {
    let cancelled = false;
    setIsLoadingData(true);

    fetchBistMarketData(symbol, timeframe).then((result) => {
      if (cancelled) return;
      setCandles(result.candles);
      setDataSource(result.source);
      setDataWarning(result.warningMessage);
      setIsLoadingData(false);

      const pendingTs = pendingGoToTimestampRef.current;
      const activeReplayPhase = replayPhaseRef.current;
      const activeReplayTs = replayTargetTimeRef.current;

      if (
        (activeReplayPhase === 'ready' || activeReplayPhase === 'playing') &&
        activeReplayTs !== null &&
        result.candles.length > 0
      ) {
        // Mimar Notu: Zaman dilimi değiştiğinde Çubuk Tekrarı kesim zamanı Math.floor ile korunur;
        // böylece düşük veya yüksek periyoda geçildiğinde gelecek mumlar asla sızmaz.
        const specStep = TIMEFRAME_SPECS[timeframe].stepSeconds;
        const minIdx = Math.min(REPLAY_MIN_VISIBLE_BARS, Math.max(0, result.candles.length - 1));
        const rawIdx = Math.floor(timestampToIndex(activeReplayTs, result.candles, specStep));
        const mappedIdx = Math.max(minIdx, Math.min(result.candles.length - 1, rawIdx));
        setReplayIndex(mappedIdx);
        setViewport((prev) => ({
          ...INITIAL_VIEWPORT,
          rightOffset: CHART_LIMITS.DEFAULT_RIGHT_OFFSET + 6,
          autoScale: true,
          logScale: prev.logScale,
          percentScale: prev.percentScale,
        }));
      } else if (pendingTs !== null && result.candles.length > 0) {
        pendingGoToTimestampRef.current = null;
        const specStep = TIMEFRAME_SPECS[timeframe].stepSeconds;
        const rawIdx = timestampToIndex(pendingTs, result.candles, specStep);
        const targetIdx = Math.max(0, Math.min(result.candles.length - 1, Math.round(rawIdx)));
        const lastIdx = result.candles.length - 1;
        const spacing = INITIAL_VIEWPORT.candleSpacing;
        const plotW = Math.max(200, canvasSize.width - getResponsivePriceAxisWidth(canvasSize.width));
        const desiredOffset = (plotW * 0.5) / spacing - (lastIdx - targetIdx);
        const clamped = clampRightOffset(desiredOffset, result.candles.length, plotW, spacing);

        setViewport((prev) => ({
          ...INITIAL_VIEWPORT,
          candleSpacing: spacing,
          rightOffset: clamped,
          autoScale: true,
          logScale: prev.logScale,
          percentScale: prev.percentScale,
        }));
        flashHighlightedCandle(targetIdx);
        const labelDate = formatCandleTimestamp(result.candles[targetIdx].time, timeframe, true);
        showShortcutToast(`${labelDate} tarihine gidildi`);
      } else {
        setViewport((prev) => ({
          ...INITIAL_VIEWPORT,
          logScale: prev.logScale,
          percentScale: prev.percentScale,
        }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [symbol, timeframe, refreshToken]);

  // --- 2. Hisse Değiştiğinde Kayıtlı Çizimleri Güvenle Yükle ---
  useEffect(() => {
    const restored = loadDrawingsForSymbol(symbol);
    setDrawingState({ symbol, items: restored });
    setUndoStack([]);
    setRedoStack([]);
    setSelectedDrawingId(null);
    setDraftDrawing(null);
    setMeasureOverlay(null);
    setTextEditor(null);
    setQuickTextEditor(null);
    setTextModalDrawingId(null);
    setGoToDateOpen(false);
    setHighlightedDateIdx(null);
    setContextMenu(null);
    setReplayPhase('off');
    setReplayHoverIndex(null);
    replayTargetTimeRef.current = null;
    interactionRef.current = { kind: 'idle' };
  }, [symbol]);

  // --- 3. Kalıcı Depolama Senkronizasyonu (Hisse Çakışması İmkânsız) ---
  useEffect(() => {
    if (drawingState.symbol !== symbol) return;
    saveDrawingsForSymbol(symbol, drawingState.items);
  }, [drawingState, symbol]);

  // Zaman damgasız eski kayıtlar yüklendiğinde bir defaya mahsus aktif zaman damgalarıyla mühürle
  useEffect(() => {
    if (candles.length === 0 || drawingState.symbol !== symbol) return;
    if (!drawingState.items.some(drawingNeedsTimestampMigration)) return;
    setDrawingState((prev) => {
      if (prev.symbol !== symbol) return prev;
      const migrated = prev.items.map((d) =>
        drawingNeedsTimestampMigration(d) ? stampDrawingTimestamps(d, candles, stepSeconds) : d
      );
      saveDrawingsForSymbol(symbol, migrated);
      return { symbol, items: migrated };
    });
  }, [candles, drawingState.items, drawingState.symbol, stepSeconds, symbol]);

  useEffect(() => {
    saveLastSession(symbol, timeframe);
  }, [symbol, timeframe]);

  useEffect(() => {
    saveMultiChartConfig(multiChart);
  }, [multiChart]);

  // Çizimler güncellendiğinde aynı hisseyi gösteren yardımcı panelleri anlık tazele
  useEffect(() => {
    setDrawingsRevision((rev) => rev + 1);
  }, [drawingState]);

  useEffect(() => {
    saveActiveIndicators(activeIndicators);
  }, [activeIndicators]);

  useEffect(() => {
    saveFavoriteIndicators(favoriteIndicators);
  }, [favoriteIndicators]);

  useEffect(() => {
    saveWatchlistCategories(watchlistCategories);
  }, [watchlistCategories]);

  useEffect(() => {
    saveWorkspaceLayoutDimensions(workspaceLayout);
  }, [workspaceLayout]);

  // Tarayıcı penceresi daraldığında İzleme Listesi ve Pine Editör boyutlarını grafik ezilmeyecek şekilde otomatik sınırla
  useEffect(() => {
    const handleWindowResize = () => {
      const maxWatchlist = Math.max(
        WORKSPACE_RESIZE_LIMITS.WATCHLIST_MIN_WIDTH,
        Math.min(
          WORKSPACE_RESIZE_LIMITS.WATCHLIST_MAX_WIDTH,
          window.innerWidth - WORKSPACE_RESIZE_LIMITS.CHART_MIN_CENTER_WIDTH - 48
        )
      );
      const maxPine = Math.max(
        WORKSPACE_RESIZE_LIMITS.PINE_DRAWER_MIN_HEIGHT,
        window.innerHeight - 150
      );
      setWorkspaceLayout((prev) => {
        const clampedW = Math.min(prev.watchlistWidth, maxWatchlist);
        const clampedPine = Math.min(prev.pineDrawerHeight, maxPine);
        if (clampedW === prev.watchlistWidth && clampedPine === prev.pineDrawerHeight) return prev;
        return {
          ...prev,
          watchlistWidth: clampedW,
          pineDrawerHeight: clampedPine,
        };
      });
    };
    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, []);

  // Aktif alt panel silinirse veya gizlenirse takılı kalmış tam ekran durumunu otomatik temizle
  useEffect(() => {
    if (maximizedSubPaneKey && !orderedSubPaneEntries.some((e) => e.key === maximizedSubPaneKey)) {
      setMaximizedSubPaneKey(null);
    }
    if (mainPaneMaximized && !hasAnySubPanes) {
      setMainPaneMaximized(false);
    }
  }, [hasAnySubPanes, mainPaneMaximized, maximizedSubPaneKey, orderedSubPaneEntries]);

  // --- 4. Canvas Boyut İzleyici ---
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({
          width: Math.floor(rect.width),
          height: Math.floor(rect.height),
        });
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // --- 5. High-DPI HTML5 Canvas Çizim Döngüsü ---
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
        chartStyle,
        activeIndicators,
        indicatorSeries,
        viewport,
        timeframe,
        drawings: projectedDrawings,
        draftDrawing,
        measureOverlay,
        selectedDrawingId,
        drawingsVisible,
        crosshair: effectiveActiveCrosshair,
        magnetSnap,
        highlightedCandleIndex: highlightedDateIdx,
        replaySelectIndex: replayPhase === 'selecting' ? replayHoverIndex : null,
        pineOutputs: compiledPineOutputs,
        priceDecimals: stockMeta.decimals,
        currencySymbol: stockMeta.currencySymbol,
      });
      ctx.restore();
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [
    canvasSize,
    layout,
    displayCandles,
    chartStyle,
    activeIndicators,
    indicatorSeries,
    viewport,
    timeframe,
    projectedDrawings,
    draftDrawing,
    measureOverlay,
    selectedDrawingId,
    drawingsVisible,
    effectiveActiveCrosshair,
    magnetSnap,
    highlightedDateIdx,
    replayPhase,
    stockMeta.currencySymbol,
    stockMeta.decimals,
    replayHoverIndex,
    compiledPineOutputs,
  ]);

  // Pine Script komut dosyalarını yerel depolamada kalıcılaştır
  useEffect(() => {
    savePineScripts(pineScripts);
  }, [pineScripts]);

  const handleSelectPineScript = useCallback(
    (scriptId: string) => {
      const target = pineScripts.find((s) => s.id === scriptId);
      if (!target) return;
      setActivePineScriptId(target.id);
      setPineDraftCode(target.code);
    },
    [pineScripts]
  );

  const handleSavePineScript = useCallback(() => {
    if (!activePineScript) return;
    const compiled = executePineScript(
      activePineScript.id,
      activePineScript.name,
      pineDraftCode,
      displayCandles,
      activePineScript.visible,
      pineContext
    );
    const resolvedName = compiled.title.trim() || activePineScript.name;
    setPineScripts((prev) =>
      prev.map((item) =>
        item.id === activePineScript.id
          ? { ...item, name: resolvedName, code: pineDraftCode, updatedAt: Date.now() }
          : item
      )
    );
    showShortcutToast(`Pine Script kaydedildi: ${resolvedName}`);
    console.info(`[PINE_EDİTÖR] Komut dosyası kaydedildi: "${resolvedName}".`);
  }, [activePineScript, displayCandles, pineContext, pineDraftCode, showShortcutToast]);

  const handleApplyPineToChart = useCallback(() => {
    if (!activePineScript) return;
    const compiled = executePineScript(
      activePineScript.id,
      activePineScript.name,
      pineDraftCode,
      displayCandles,
      true,
      pineContext
    );
    const firstErr = compiled.diagnostics.find((d) => d.severity === 'error');
    if (firstErr) {
      showShortcutToast(`Derleme Hatası (Satır ${firstErr.line}): ${firstErr.message}`);
      console.warn(
        `[PINE_EDİTÖR] Derleme hatası (Satır ${firstErr.line}): ${firstErr.message}`
      );
      return;
    }

    const resolvedName = compiled.title.trim() || activePineScript.name;
    setPineScripts((prev) =>
      prev.map((item) =>
        item.id === activePineScript.id
          ? {
              ...item,
              name: resolvedName,
              code: pineDraftCode,
              enabled: true,
              visible: true,
              updatedAt: Date.now(),
            }
          : item
      )
    );
    showShortcutToast(
      `${resolvedName} grafiğe uygulandı (${compiled.overlay ? 'Üst Katman' : 'Alt Panel'})`
    );
    console.info(
      `[PINE_EDİTÖR] "${resolvedName}" başarıyla çalıştırıldı (${compiled.barCount} mum, ${compiled.executionMs} ms).`
    );
  }, [activePineScript, displayCandles, pineContext, pineDraftCode, showShortcutToast]);

  const handleRemovePineFromChart = useCallback(
    (scriptId: string) => {
      const target = pineScripts.find((s) => s.id === scriptId);
      setPineScripts((prev) =>
        prev.map((item) => (item.id === scriptId ? { ...item, enabled: false } : item))
      );
      if (target) {
        showShortcutToast(`${target.name} grafikten kaldırıldı`);
      }
    },
    [pineScripts, showShortcutToast]
  );

  const handleTogglePineVisibility = useCallback((scriptId: string) => {
    setPineScripts((prev) =>
      prev.map((item) => (item.id === scriptId ? { ...item, visible: !item.visible } : item))
    );
  }, []);

  const handleCreatePineFromTemplate = useCallback(
    (template: PineTemplateSpec) => {
      const newItem: PineScriptItem = {
        id: `pine_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: template.name,
        code: template.code,
        enabled: false,
        visible: true,
        updatedAt: Date.now(),
      };
      setPineScripts((prev) => [newItem, ...prev]);
      setActivePineScriptId(newItem.id);
      setPineDraftCode(newItem.code);
      setPineEditorOpen(true);
      showShortcutToast(`Şablon yüklendi: ${template.name}`);
    },
    [showShortcutToast]
  );

  const handleDeletePineScript = useCallback(
    (scriptId: string) => {
      setPineScripts((prev) => {
        if (prev.length <= 1) return prev;
        const remaining = prev.filter((item) => item.id !== scriptId);
        if (scriptId === activePineScriptId && remaining[0]) {
          setActivePineScriptId(remaining[0].id);
          setPineDraftCode(remaining[0].code);
        }
        return remaining;
      });
      showShortcutToast('Komut dosyası silindi');
    },
    [activePineScriptId, showShortcutToast]
  );

  const handleOpenPineScriptInEditor = useCallback(
    (scriptId: string) => {
      const target = pineScripts.find((s) => s.id === scriptId);
      if (target) {
        setActivePineScriptId(target.id);
        setPineDraftCode(target.code);
      }
      setPineEditorOpen(true);
    },
    [pineScripts]
  );

  const handleOpenIndicatorInPineEditor = useCallback(
    (indicatorId: IndicatorId) => {
      const targetMeta =
        indicatorId === IndicatorId.GOLD_CANDLE
          ? { scriptId: GOLD_MUM_PINE_SCRIPT_ID, templateId: GOLD_MUM_TEMPLATE_ID }
          : indicatorId === IndicatorId.GOLD_CANDLE_BEAR
            ? { scriptId: GOLD_MUM_BEAR_PINE_SCRIPT_ID, templateId: GOLD_MUM_BEAR_TEMPLATE_ID }
            : null;
      if (!targetMeta) return;

      setIndicatorsModalOpen(false);
      const existing = pineScripts.find((s) => s.id === targetMeta.scriptId);
      if (existing) {
        setActivePineScriptId(existing.id);
        setPineDraftCode(existing.code);
        setPineEditorOpen(true);
        showShortcutToast(`${existing.name} editörde açıldı`);
        return;
      }
      const tpl = PINE_SCRIPT_TEMPLATES.find((t) => t.id === targetMeta.templateId);
      if (tpl) {
        const created: PineScriptItem = {
          id: targetMeta.scriptId,
          name: tpl.name,
          code: tpl.code,
          enabled: false,
          visible: true,
          updatedAt: Date.now(),
        };
        setPineScripts((prev) => [created, ...prev]);
        setActivePineScriptId(created.id);
        setPineDraftCode(created.code);
        setPineEditorOpen(true);
        showShortcutToast(`${tpl.name} oluşturuldu ve açıldı`);
      }
    },
    [pineScripts, showShortcutToast]
  );

  // --- 6. Dışarı Tıklayınca Açık Menüleri Kapat ---
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (stockMenuOpen && stockDropdownRef.current && !stockDropdownRef.current.contains(target)) {
        setStockMenuOpen(false);
      }
      if (
        chartStyleMenuOpen &&
        chartStyleDropdownRef.current &&
        !chartStyleDropdownRef.current.contains(target)
      ) {
        setChartStyleMenuOpen(false);
      }
      if (saveMenuOpen && saveDropdownRef.current && !saveDropdownRef.current.contains(target)) {
        setSaveMenuOpen(false);
      }
      if (
        clearConfirmOpen &&
        clearPopoverRef.current &&
        !clearPopoverRef.current.contains(target)
      ) {
        setClearConfirmOpen(false);
      }
      if (contextMenu && contextMenuRef.current && !contextMenuRef.current.contains(target)) {
        setContextMenu(null);
      }
    };

    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, [stockMenuOpen, chartStyleMenuOpen, saveMenuOpen, clearConfirmOpen, contextMenu]);

  useEffect(() => {
    if (stockMenuOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 20);
    }
  }, [stockMenuOpen]);

  useEffect(() => {
    if (textEditor) {
      window.requestAnimationFrame(() => textInputRef.current?.focus());
    }
  }, [textEditor]);

  useEffect(() => {
    if (quickTextEditor) {
      window.requestAnimationFrame(() => {
        const el = quickTextInputRef.current;
        if (!el) return;
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
      });
    }
  }, [quickTextEditor?.drawingId]);

  // --- Yardımcı: Çizim tamamlanınca araç seçimi (Stay in Drawing Mode desteği) ---
  const finishDrawingPlacement = useCallback(() => {
    if (!stayInDrawingMode) {
      setActiveTool(DrawingToolType.SELECT);
    }
  }, [stayInDrawingMode]);

  // --- Hisse & Kategorili İzleme Listesi İşleyicileri ---
  const handleSelectStock = useCallback(
    (rawTicker: string, matchedMeta?: StockMeta) => {
      if (matchedMeta) {
        registerDynamicStockMeta(matchedMeta);
      }
      const clean = matchedMeta ? matchedMeta.symbol : sanitizeBistSymbol(rawTicker);
      setSymbol(clean);
      setStockQuery('');
      setRemoteStockResults([]);
      setStockMenuOpen(false);
    },
    [setSymbol]
  );

  // --- Çoklu Grafik Düzeni İşleyicileri ---
  const handleSelectLayoutPreset = useCallback(
    (nextPreset: ChartLayoutPreset) => {
      const meta = CHART_LAYOUT_PRESETS.find((p) => p.id === nextPreset) ?? CHART_LAYOUT_PRESETS[0];
      setIsPaneMaximized(false);
      setExternalHoverTimestamp(null);
      setMultiChart((prev) => ({
        ...prev,
        preset: nextPreset,
        activePaneIndex: prev.activePaneIndex < meta.paneCount ? prev.activePaneIndex : 0,
      }));
      showShortcutToast(`Grafik Düzeni: ${meta.label}`);
      console.info(`[ÇOKLU_DÜZEN] Düzen değiştirildi: ${meta.label} (${meta.paneCount} panel).`);
    },
    [showShortcutToast]
  );

  const handleActivatePane = useCallback((paneIndex: number) => {
    setExternalHoverTimestamp(null);
    setMultiChart((prev) =>
      prev.activePaneIndex === paneIndex ? prev : { ...prev, activePaneIndex: paneIndex }
    );
    window.requestAnimationFrame(() => canvasRef.current?.focus({ preventScroll: true }));
  }, []);

  const handleSecondarySymbolChange = useCallback((paneIndex: number, nextSymbol: string) => {
    const clean = sanitizeBistSymbol(nextSymbol);
    if (!clean) return;
    setMultiChart((prev) => ({
      ...prev,
      panes: prev.panes.map((pane, idx) =>
        prev.syncSymbol || idx === paneIndex ? { ...pane, symbol: clean } : pane
      ),
    }));
  }, []);

  const handleSecondaryTimeframeChange = useCallback(
    (paneIndex: number, nextTf: TimeframeKey) => {
      setMultiChart((prev) => ({
        ...prev,
        panes: prev.panes.map((pane, idx) =>
          prev.syncTimeframe || idx === paneIndex ? { ...pane, timeframe: nextTf } : pane
        ),
      }));
    },
    []
  );

  const handleSwapPaneWithActive = useCallback(
    (paneIndex: number) => {
      setExternalHoverTimestamp(null);
      setMultiChart((prev) => {
        const activeIdx = prev.activePaneIndex;
        if (
          paneIndex === activeIdx ||
          paneIndex < 0 ||
          paneIndex >= prev.panes.length ||
          activeIdx < 0 ||
          activeIdx >= prev.panes.length
        ) {
          return prev;
        }
        const nextPanes = [...prev.panes];
        const temp = nextPanes[activeIdx];
        nextPanes[activeIdx] = nextPanes[paneIndex];
        nextPanes[paneIndex] = temp;
        showShortcutToast(`Panel ${activeIdx + 1} ↔ Panel ${paneIndex + 1} yer değiştirdi`);
        console.info(
          `[ÇOKLU_DÜZEN] Panel ${activeIdx + 1} ile Panel ${paneIndex + 1} yer değiştirildi.`
        );
        return {
          ...prev,
          panes: nextPanes,
        };
      });
    },
    [showShortcutToast]
  );

  const handleApplyMultiChartTemplate = useCallback(
    (templateId: MultiChartTemplateId) => {
      setIsPaneMaximized(false);
      setExternalHoverTimestamp(null);
      setMultiChart((prev) => {
        const currentSym = prev.panes[prev.activePaneIndex]?.symbol ?? prev.panes[0].symbol;
        const baseStyle = prev.panes[prev.activePaneIndex]?.chartStyle ?? ChartStyle.CANDLES;

        if (templateId === 'mtf') {
          const mtfFrames: ReadonlyArray<TimeframeKey> = [
            TimeframeKey.M15,
            TimeframeKey.H1,
            TimeframeKey.H4,
            TimeframeKey.D1,
          ];
          const nextPanes = prev.panes.map((pane, idx) =>
            idx < mtfFrames.length
              ? { ...pane, symbol: currentSym, timeframe: mtfFrames[idx], chartStyle: baseStyle }
              : pane
          );
          showShortcutToast(`Şablon: ${currentSym} Çoklu Zaman (15D · 1S · 4S · 1G)`);
          console.info(`[ÇOKLU_DÜZEN] Çoklu Zaman şablonu uygulandı (${currentSym}).`);
          return {
            ...prev,
            preset: '4',
            activePaneIndex: 0,
            syncSymbol: true,
            syncTimeframe: false,
            colSplit: MULTICHART_SPLIT_LIMITS.DEFAULT,
            rowSplit: MULTICHART_SPLIT_LIMITS.DEFAULT,
            panes: nextPanes,
          };
        }

        const symbolMatrix: Record<
          Exclude<MultiChartTemplateId, 'mtf'>,
          { preset: ChartLayoutPreset; label: string; symbols: ReadonlyArray<string> }
        > = {
          macro: {
            preset: '4',
            label: 'Küresel Makro (XU100 · USDTRY · XAUUSD · BTCUSDT)',
            symbols: ['XU100', 'USDTRY', 'XAUUSD', 'BTCUSDT'],
          },
          crypto: {
            preset: '4',
            label: 'Kripto Majörler (BTCUSDT · ETHUSDT · SOLUSDT · XRPUSDT)',
            symbols: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT'],
          },
          forex_cmd: {
            preset: '4',
            label: 'Forex & Emtia (EURUSD · USDTRY · XAUUSD · USOIL)',
            symbols: ['EURUSD', 'USDTRY', 'XAUUSD', 'USOIL'],
          },
          banks: {
            preset: '4',
            label: 'BIST Bankacılık (AKBNK · GARAN · YKBNK · ISCTR)',
            symbols: ['AKBNK', 'GARAN', 'YKBNK', 'ISCTR'],
          },
          scanner6: {
            preset: '6',
            label: '6’lı Çoklu Piyasa Tarama (THYAO · BTCUSDT · XAUUSD · EURUSD · NVDA · SPX)',
            symbols: ['THYAO', 'BTCUSDT', 'XAUUSD', 'EURUSD', 'NVDA', 'SPX'],
          },
        };

        const tpl = symbolMatrix[templateId];
        const nextPanes = prev.panes.map((pane, idx) =>
          idx < tpl.symbols.length
            ? { ...pane, symbol: tpl.symbols[idx], timeframe: TimeframeKey.D1, chartStyle: baseStyle }
            : pane
        );
        showShortcutToast(`Şablon: ${tpl.label}`);
        console.info(`[ÇOKLU_DÜZEN] Çalışma şablonu uygulandı: ${tpl.label}`);
        return {
          ...prev,
          preset: tpl.preset,
          activePaneIndex: 0,
          syncSymbol: false,
          syncTimeframe: true,
          colSplit: MULTICHART_SPLIT_LIMITS.DEFAULT,
          rowSplit: MULTICHART_SPLIT_LIMITS.DEFAULT,
          panes: nextPanes,
        };
      });
    },
    [showShortcutToast]
  );

  const handleResetSplits = useCallback(() => {
    setMultiChart((prev) => ({
      ...prev,
      colSplit: MULTICHART_SPLIT_LIMITS.DEFAULT,
      rowSplit: MULTICHART_SPLIT_LIMITS.DEFAULT,
    }));
    showShortcutToast('Panel boyutları %50 / %50 eşitlendi');
  }, [showShortcutToast]);

  const handleMaximizePane = useCallback(
    (paneIndex: number) => {
      setExternalHoverTimestamp(null);
      setMultiChart((prev) => ({ ...prev, activePaneIndex: paneIndex }));
      setIsPaneMaximized(true);
      showShortcutToast(`Panel büyütüldü (${isMacPlatform ? '⌥Enter' : 'Alt+Enter'} ile geri dön)`);
    },
    [isMacPlatform, showShortcutToast]
  );

  const handleToggleSyncSymbol = useCallback(() => {
    setMultiChart((prev) => {
      const nextSync = !prev.syncSymbol;
      const activeSym = prev.panes[prev.activePaneIndex]?.symbol ?? prev.panes[0].symbol;
      showShortcutToast(`Sembol Eşitleme: ${nextSync ? 'Açık' : 'Kapalı'}`);
      return {
        ...prev,
        syncSymbol: nextSync,
        panes: nextSync ? prev.panes.map((p) => ({ ...p, symbol: activeSym })) : prev.panes,
      };
    });
  }, [showShortcutToast]);

  const handleToggleSyncTimeframe = useCallback(() => {
    setMultiChart((prev) => {
      const nextSync = !prev.syncTimeframe;
      const activeTf = prev.panes[prev.activePaneIndex]?.timeframe ?? prev.panes[0].timeframe;
      showShortcutToast(`Zaman Dilimi Eşitleme: ${nextSync ? 'Açık' : 'Kapalı'}`);
      return {
        ...prev,
        syncTimeframe: nextSync,
        panes: nextSync ? prev.panes.map((p) => ({ ...p, timeframe: activeTf })) : prev.panes,
      };
    });
  }, [showShortcutToast]);

  const handleToggleSyncCrosshair = useCallback(() => {
    setMultiChart((prev) => {
      const nextSync = !prev.syncCrosshair;
      if (!nextSync) setExternalHoverTimestamp(null);
      showShortcutToast(`Artı İşareti Eşitleme: ${nextSync ? 'Açık' : 'Kapalı'}`);
      return { ...prev, syncCrosshair: nextSync };
    });
  }, [showShortcutToast]);

  const handleToggleSyncTimeRange = useCallback(() => {
    setMultiChart((prev) => {
      const nextSync = !prev.syncTimeRange;
      if (!nextSync) setSyncedTimeRange(null);
      showShortcutToast(`Tarih Aralığı Eşitleme: ${nextSync ? 'Açık' : 'Kapalı'}`);
      return { ...prev, syncTimeRange: nextSync };
    });
  }, [showShortcutToast]);

  const handlePublishSecondaryTimeRange = useCallback(
    (paneIndex: number, rightTimestamp: number, visibleSpanSec: number) => {
      if (!multiChart.syncTimeRange) return;
      syncTimeRangeNonceRef.current += 1;
      setSyncedTimeRange({
        sourcePaneIndex: paneIndex,
        rightTimestamp,
        visibleSpanSec,
        nonce: syncTimeRangeNonceRef.current,
      });
    },
    [multiChart.syncTimeRange]
  );

  /** Sürüklenebilir çoklu panel bölücü çizgisi (Yatay / Dikey / 4 Yönlü Merkez) */
  const handleStartSplitterDrag = useCallback(
    (axis: 'col' | 'row' | 'both', e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const gridEl = multiGridRef.current;
      if (!gridEl) return;

      setActiveSplitterAxis(axis);
      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.cursor =
        axis === 'col' ? 'col-resize' : axis === 'row' ? 'row-resize' : 'move';
      document.body.style.userSelect = 'none';

      const handleMouseMove = (moveEvent: MouseEvent) => {
        const rect = gridEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const nextCol =
          axis === 'col' || axis === 'both'
            ? Math.max(
                MULTICHART_SPLIT_LIMITS.MIN,
                Math.min(
                  MULTICHART_SPLIT_LIMITS.MAX,
                  (moveEvent.clientX - rect.left) / rect.width
                )
              )
            : null;

        const nextRow =
          axis === 'row' || axis === 'both'
            ? Math.max(
                MULTICHART_SPLIT_LIMITS.MIN,
                Math.min(
                  MULTICHART_SPLIT_LIMITS.MAX,
                  (moveEvent.clientY - rect.top) / rect.height
                )
              )
            : null;

        setMultiChart((prev) => ({
          ...prev,
          colSplit: nextCol ?? prev.colSplit,
          rowSplit: nextRow ?? prev.rowSplit,
        }));
      };

      const handleMouseUp = () => {
        setActiveSplitterAxis(null);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };

      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    },
    []
  );

  // --- Alt Gösterge Panelleri (RSI, MACD, Hacim, Pine...) Sürükleme, Daraltma, Büyütme & Sıralama ---
  const handleChangeSubPaneRatios = useCallback(
    (updater: (prev: Readonly<Record<string, number>>) => Readonly<Record<string, number>>) => {
      setWorkspaceLayout((prev) => ({
        ...prev,
        subPaneRatios: updater(prev.subPaneRatios),
      }));
    },
    []
  );

  const handleResetSubPaneRatios = useCallback(() => {
    setWorkspaceLayout((prev) => ({ ...prev, subPaneRatios: {} }));
    setCollapsedSubPanes(new Set());
    setMaximizedSubPaneKey(null);
    setMainPaneMaximized(false);
    showShortcutToast('Alt panel yükseklikleri varsayılana sıfırlandı');
  }, [showShortcutToast]);

  const handleToggleCollapseSubPane = useCallback((paneKey: string) => {
    setMaximizedSubPaneKey((prev) => (prev === paneKey ? null : prev));
    setMainPaneMaximized(false);
    setCollapsedSubPanes((prev) => {
      const next = new Set(prev);
      if (next.has(paneKey)) {
        next.delete(paneKey);
      } else {
        next.add(paneKey);
      }
      return next;
    });
  }, []);

  const handleToggleMaximizeSubPane = useCallback((paneKey: string) => {
    setMainPaneMaximized(false);
    setMaximizedSubPaneKey((prev) => (prev === paneKey ? null : paneKey));
    setCollapsedSubPanes((prev) => {
      if (!prev.has(paneKey)) return prev;
      const next = new Set(prev);
      next.delete(paneKey);
      return next;
    });
  }, []);

  const handleMoveSubIndicator = useCallback((id: IndicatorId, direction: 'up' | 'down') => {
    setActiveIndicators((prev) => {
      const subIndices: number[] = [];
      prev.forEach((ind, idx) => {
        if (INDICATOR_MAP[ind.id]?.placement === 'subpane') {
          subIndices.push(idx);
        }
      });
      const pos = subIndices.findIndex((i) => prev[i].id === id);
      if (pos < 0) return prev;
      const targetPos = direction === 'up' ? pos - 1 : pos + 1;
      if (targetPos < 0 || targetPos >= subIndices.length) return prev;

      const idxA = subIndices[pos];
      const idxB = subIndices[targetPos];
      const next = [...prev];
      const tmp = next[idxA];
      next[idxA] = next[idxB];
      next[idxB] = tmp;
      return next;
    });
  }, []);

  /**
   * TradingView alt panel yatay ayırıcı sürükleme motoru.
   * Mimar Notu: İlk alt panelin üst sınırı sürüklendiğinde ana fiyat grafiği ile
   * doğrudan yükseklik takası yapar (RSI yukarı sürüklenince %84'e kadar büyüyebilir);
   * iki alt panel arasındaki sınır sürüklendiğinde ise yalnızca komşu iki panel yeniden boyutlanır.
   */
  const handleStartSubPaneResize = useCallback(
    (orderedIdx: number, e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const totalPlotH = Math.max(90, layout.height - layout.timeAxisHeight);
      const targetEntry = orderedSubPaneEntries[orderedIdx];
      if (!targetEntry) return;

      const startY = e.clientY;
      const startHeights = orderedSubPaneEntries.map((item) => item.rect.height);
      const startKeys = orderedSubPaneEntries.map((item) => item.key);
      const startCollapsedFlags = orderedSubPaneEntries.map((item) => item.collapsed);
      const minSubH = WORKSPACE_RESIZE_LIMITS.SUBPANE_MIN_HEIGHT;
      const minMainH = Math.min(
        Math.floor(totalPlotH * 0.42),
        Math.max(WORKSPACE_RESIZE_LIMITS.MAIN_PANE_MIN_HEIGHT, Math.floor(totalPlotH * 0.14))
      );

      let expandedTarget = !targetEntry.collapsed;
      let expandedUpper = orderedIdx > 0 ? !startCollapsedFlags[orderedIdx - 1] : true;

      setActiveSubPaneSplitterIdx(orderedIdx);
      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = 'row-resize';
      document.body.style.userSelect = 'none';

      const onMove = (ev: MouseEvent) => {
        const deltaY = ev.clientY - startY;

        // Daraltılmış panelin sınırı yukarı çekilirse otomatik genişlet
        if (!expandedTarget && deltaY < -10) {
          expandedTarget = true;
          setCollapsedSubPanes((prev) => {
            if (!prev.has(targetEntry.key)) return prev;
            const next = new Set(prev);
            next.delete(targetEntry.key);
            return next;
          });
        }
        if (orderedIdx > 0 && !expandedUpper && deltaY > 10) {
          expandedUpper = true;
          const upperKey = startKeys[orderedIdx - 1];
          setCollapsedSubPanes((prev) => {
            if (!prev.has(upperKey)) return prev;
            const next = new Set(prev);
            next.delete(upperKey);
            return next;
          });
        }

        const nextHeights = [...startHeights];

        if (orderedIdx === 0) {
          if (!expandedTarget) return;
          const otherSum = startHeights.slice(1).reduce((a, b) => a + b, 0);
          const maxForFirst = Math.max(minSubH, totalPlotH - minMainH - otherSum);
          nextHeights[0] = Math.max(minSubH, Math.min(maxForFirst, startHeights[0] - deltaY));
        } else {
          if (!expandedTarget && !expandedUpper) return;
          const upperIdx = orderedIdx - 1;
          const upperMin = expandedUpper ? minSubH : WORKSPACE_RESIZE_LIMITS.SUBPANE_COLLAPSED_HEIGHT;
          const lowerMin = expandedTarget ? minSubH : WORKSPACE_RESIZE_LIMITS.SUBPANE_COLLAPSED_HEIGHT;
          const pairSum = startHeights[upperIdx] + startHeights[orderedIdx];
          if (pairSum < upperMin + lowerMin) return;

          const nextUpper = Math.max(
            upperMin,
            Math.min(pairSum - lowerMin, startHeights[upperIdx] + deltaY)
          );
          nextHeights[upperIdx] = nextUpper;
          nextHeights[orderedIdx] = Math.max(lowerMin, pairSum - nextUpper);
        }

        setWorkspaceLayout((prev) => {
          const nextRatios: Record<string, number> = { ...prev.subPaneRatios };
          for (let i = 0; i < startKeys.length; i++) {
            const isItemCollapsed =
              i === orderedIdx
                ? !expandedTarget
                : i === orderedIdx - 1
                  ? !expandedUpper
                  : startCollapsedFlags[i];
            if (!isItemCollapsed) {
              nextRatios[startKeys[i]] = Math.max(
                WORKSPACE_RESIZE_LIMITS.SUBPANE_MIN_RATIO,
                Math.min(WORKSPACE_RESIZE_LIMITS.SUBPANE_MAX_RATIO, nextHeights[i] / totalPlotH)
              );
            }
          }
          return { ...prev, subPaneRatios: nextRatios };
        });
      };

      const onUp = () => {
        setActiveSubPaneSplitterIdx(null);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [layout.height, layout.timeAxisHeight, orderedSubPaneEntries]
  );

  const handleToggleCollapseCategory = useCallback((categoryId: string) => {
    setWatchlistCategories((prev) =>
      prev.map((cat) => (cat.id === categoryId ? { ...cat, collapsed: !cat.collapsed } : cat))
    );
  }, []);

  const handleCreateCategory = useCallback(
    (name: string, color: string) => {
      const id = `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const created: WatchlistCategory = {
        id,
        name: name.trim(),
        color,
        collapsed: false,
        symbols: [],
      };
      setWatchlistCategories((prev) => [...prev, created]);
      setActiveCategoryId(id);
      showShortcutToast(`"${created.name}" kategorisi oluşturuldu`);
    },
    [showShortcutToast]
  );

  const handleRenameCategory = useCallback((categoryId: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setWatchlistCategories((prev) =>
      prev.map((cat) => (cat.id === categoryId ? { ...cat, name: trimmed } : cat))
    );
  }, []);

  const handleDeleteCategory = useCallback(
    (categoryId: string) => {
      setWatchlistCategories((prev) => {
        if (prev.length <= 1) return prev;
        const next = prev.filter((cat) => cat.id !== categoryId);
        if (activeCategoryId === categoryId && next[0]) {
          setActiveCategoryId(next[0].id);
        }
        return next;
      });
    },
    [activeCategoryId]
  );

  const handleAddSymbolToCategory = useCallback(
    (rawTicker: string, categoryId: string) => {
      const clean = sanitizeBistSymbol(rawTicker);
      setWatchlistCategories((prev) =>
        prev.map((cat) => {
          if (cat.id !== categoryId) return cat;
          if (cat.symbols.includes(clean)) return { ...cat, collapsed: false };
          return { ...cat, collapsed: false, symbols: [...cat.symbols, clean] };
        })
      );
      setActiveCategoryId(categoryId);
      setSymbol(clean);
    },
    []
  );

  const handleRemoveSymbolFromCategory = useCallback((ticker: string, categoryId: string) => {
    setWatchlistCategories((prev) =>
      prev.map((cat) =>
        cat.id === categoryId
          ? { ...cat, symbols: cat.symbols.filter((s) => s !== ticker) }
          : cat
      )
    );
  }, []);

  const handleMoveSymbolCategory = useCallback(
    (ticker: string, fromCategoryId: string, toCategoryId: string) => {
      if (fromCategoryId === toCategoryId) return;
      setWatchlistCategories((prev) =>
        prev.map((cat) => {
          if (cat.id === fromCategoryId) {
            return { ...cat, symbols: cat.symbols.filter((s) => s !== ticker) };
          }
          if (cat.id === toCategoryId) {
            const exists = cat.symbols.includes(ticker);
            return {
              ...cat,
              collapsed: false,
              symbols: exists ? cat.symbols : [...cat.symbols, ticker],
            };
          }
          return cat;
        })
      );
      const targetName =
        watchlistCategories.find((c) => c.id === toCategoryId)?.name ?? 'Kategori';
      showShortcutToast(`${ticker} → "${targetName}" kategorisine taşındı`);
    },
    [showShortcutToast, watchlistCategories]
  );

  // Alt+W / ⌥W hızlı izleme listesi ekleme akışı
  const handleAltWQuickWatchlist = useCallback(() => {
    setWatchlistOpen(true);
    const targetCat =
      watchlistCategories.find((c) => c.id === activeCategoryId) ?? watchlistCategories[0];
    if (!targetCat) return;

    if (!targetCat.symbols.includes(symbol)) {
      setWatchlistCategories((prev) =>
        prev.map((cat) =>
          cat.id === targetCat.id
            ? { ...cat, collapsed: false, symbols: [...cat.symbols, symbol] }
            : cat
        )
      );
      showShortcutToast(`${symbol} → "${targetCat.name}" listesine eklendi`);
    } else {
      setWatchlistAddTrigger((n) => n + 1);
      showShortcutToast(`"${targetCat.name}" listesine hisse ekle`);
    }
  }, [activeCategoryId, showShortcutToast, symbol, watchlistCategories]);

  // --- Alt Tarih Aralığı Hızlı Atlama (1G, 5G, 1A, 3A, 6A, 1Y, Tümü) ---
  const handleApplyRangePreset = useCallback(
    (preset: RangePreset) => {
      if (preset.preferredTimeframe && preset.preferredTimeframe !== timeframe) {
        setTimeframe(preset.preferredTimeframe);
      }
      const usableWidth = Math.max(200, layout.mainPane.width - 60);
      const targetBars = Math.min(Math.max(15, preset.bars), Math.max(30, displayCandles.length));
      const nextSpacing = Math.max(
        CHART_LIMITS.MIN_CANDLE_SPACING,
        Math.min(CHART_LIMITS.MAX_CANDLE_SPACING, usableWidth / targetBars)
      );
      setViewport((prev) => ({
        ...prev,
        candleSpacing: nextSpacing,
        rightOffset: CHART_LIMITS.DEFAULT_RIGHT_OFFSET,
        autoScale: true,
      }));
    },
    [displayCandles.length, layout.mainPane.width, timeframe]
  );

  // --- TradingView Tarihe Git (⌥G / Alt+G) ---
  const handleGoToTimestamp = useCallback(
    (targetUnixSec: number, autoSwitchTimeframe: boolean) => {
      if (displayCandles.length === 0) return;

      // Seçili tarih mevcut gün içi zaman diliminin yüklenen aralığından eskiyse otomatik 1G/1H'ye geç
      const firstLoaded = displayCandles[0].time;
      if (autoSwitchTimeframe && !isReplaySliced && targetUnixSec < firstLoaded - 86400) {
        const fiveYearsAgo = Math.floor(Date.now() / 1000) - 5 * 365 * 86400;
        const targetTf = targetUnixSec < fiveYearsAgo ? TimeframeKey.W1 : TimeframeKey.D1;
        if (timeframe !== targetTf) {
          pendingGoToTimestampRef.current = targetUnixSec;
          setTimeframe(targetTf);
          showShortcutToast(`Hedef tarih için ${TIMEFRAME_SPECS[targetTf].label} grafiğine geçiliyor...`);
          return;
        }
      }

      const rawIdx = timestampToIndex(targetUnixSec, displayCandles, stepSeconds);
      const targetIdx = Math.max(0, Math.min(displayCandles.length - 1, Math.round(rawIdx)));
      const lastIdx = displayCandles.length - 1;
      const plotW = layout.mainPane.width;

      setViewport((prev) => {
        const desiredOffset = (plotW * 0.5) / prev.candleSpacing - (lastIdx - targetIdx);
        const clamped = clampRightOffset(desiredOffset, displayCandles.length, plotW, prev.candleSpacing);
        return {
          ...prev,
          rightOffset: clamped,
          autoScale: true,
        };
      });

      flashHighlightedCandle(targetIdx);
      const formatted = formatCandleTimestamp(displayCandles[targetIdx].time, timeframe, true);
      showShortcutToast(`${formatted} tarihine gidildi`);
      console.info(`[TARİHE_GİT] ${symbol} (${timeframe}) grafik odağı ${formatted} mumuna taşındı (#${targetIdx}).`);
    },
    [
      displayCandles,
      flashHighlightedCandle,
      isReplaySliced,
      layout.mainPane.width,
      showShortcutToast,
      stepSeconds,
      symbol,
      timeframe,
    ]
  );

  const handleGoToRange = useCallback(
    (startUnixSec: number, endUnixSec: number) => {
      if (displayCandles.length === 0) return;

      const startIdx = Math.max(
        0,
        Math.min(displayCandles.length - 1, Math.floor(timestampToIndex(startUnixSec, displayCandles, stepSeconds)))
      );
      const endIdx = Math.max(
        startIdx,
        Math.min(displayCandles.length - 1, Math.ceil(timestampToIndex(endUnixSec, displayCandles, stepSeconds)))
      );

      const plotW = Math.max(200, layout.mainPane.width);
      const spanBars = Math.max(8, endIdx - startIdx + 4);
      const nextSpacing = Math.max(
        CHART_LIMITS.MIN_CANDLE_SPACING,
        Math.min(CHART_LIMITS.MAX_CANDLE_SPACING, (plotW * 0.92) / spanBars)
      );
      const midIdx = (startIdx + endIdx) / 2;
      const lastIdx = displayCandles.length - 1;
      const desiredOffset = (plotW * 0.5) / nextSpacing - (lastIdx - midIdx);
      const clampedOffset = clampRightOffset(desiredOffset, displayCandles.length, plotW, nextSpacing);

      setViewport((prev) => ({
        ...prev,
        candleSpacing: nextSpacing,
        rightOffset: clampedOffset,
        autoScale: true,
      }));

      const fromLabel = formatCandleTimestamp(displayCandles[startIdx].time, timeframe, true);
      const toLabel = formatCandleTimestamp(displayCandles[endIdx].time, timeframe, true);
      showShortcutToast(`${fromLabel} – ${toLabel} aralığı görüntülendi`);
    },
    [displayCandles, layout.mainPane.width, showShortcutToast, stepSeconds, timeframe]
  );

  // --- Çubuk Tekrarı (Bar Replay) Motoru & İşleyicileri ---
  const exitReplayMode = useCallback(
    (silent = false) => {
      setReplayPhase('off');
      setReplayHoverIndex(null);
      replayTargetTimeRef.current = null;
      setViewport((prev) => ({
        ...prev,
        rightOffset: CHART_LIMITS.DEFAULT_RIGHT_OFFSET,
        autoScale: true,
      }));
      if (!silent) {
        showShortcutToast('Çubuk Tekrarı kapatıldı · Canlı grafiğe dönüldü');
        console.info(`[TEKRAR_MODU] ${symbol} (${timeframe}) Çubuk Tekrarı sonlandırıldı.`);
      }
    },
    [showShortcutToast, symbol, timeframe]
  );

  const handleCommitReplayCut = useCallback(
    (rawIdx: number) => {
      if (candles.length === 0) return;
      const minIdx = Math.min(REPLAY_MIN_VISIBLE_BARS, Math.max(0, candles.length - 1));
      const maxIdx =
        candles.length > minIdx + 1 ? candles.length - 2 : Math.max(0, candles.length - 1);
      const safeIdx = Math.max(minIdx, Math.min(maxIdx, Math.round(rawIdx)));

      setReplayIndex(safeIdx);
      replayTargetTimeRef.current = candles[safeIdx].time;
      setReplayPhase('ready');
      setReplayHoverIndex(null);
      setCursorStyle('crosshair');
      setViewport((prev) => ({
        ...prev,
        rightOffset: CHART_LIMITS.DEFAULT_RIGHT_OFFSET + 6,
        autoScale: true,
      }));

      const cutDate = formatCandleTimestamp(candles[safeIdx].time, timeframe, true);
      showShortcutToast(`Çubuk Tekrarı: ${cutDate} başlangıç seçildi`);
      console.info(
        `[TEKRAR_MODU] ${symbol} (${timeframe}) kesim noktası belirlendi: ${cutDate} (#${safeIdx + 1}/${candles.length}).`
      );
    },
    [candles, showShortcutToast, symbol, timeframe]
  );

  const handleStartReplaySelecting = useCallback(() => {
    if (candles.length <= REPLAY_MIN_VISIBLE_BARS + 1) {
      showShortcutToast('Çubuk Tekrarı için yeterli geçmiş mum bulunamadı');
      return;
    }
    interactionRef.current = { kind: 'idle' };
    setDraftDrawing(null);
    setMeasureOverlay(null);
    setActiveTool(DrawingToolType.SELECT);
    setReplayPhase('selecting');
    setReplayHoverIndex(null);

    // Önceki kesim tarihine yakın konuma odaklanarak kullanıcıya görsel süreklilik sağla
    if (replayTargetTimeRef.current !== null) {
      const targetIdx = Math.max(
        0,
        Math.min(
          candles.length - 1,
          Math.round(timestampToIndex(replayTargetTimeRef.current, candles, stepSeconds))
        )
      );
      const lastIdx = candles.length - 1;
      const plotW = layout.mainPane.width;
      setViewport((prev) => {
        const desiredOffset = (plotW * 0.5) / prev.candleSpacing - (lastIdx - targetIdx);
        return {
          ...prev,
          rightOffset: clampRightOffset(desiredOffset, candles.length, plotW, prev.candleSpacing),
          autoScale: true,
        };
      });
    }
    showShortcutToast('Çubuk Tekrarı: Grafikte başlangıç mumuna tıklayın');
  }, [candles, layout.mainPane.width, showShortcutToast, stepSeconds]);

  const handleToggleReplayMode = useCallback(() => {
    if (replayPhase === 'off') {
      handleStartReplaySelecting();
    } else {
      exitReplayMode();
    }
  }, [exitReplayMode, handleStartReplaySelecting, replayPhase]);

  const handleReplayStepForward = useCallback(() => {
    if (candles.length === 0) return;
    const maxIdx = candles.length - 1;
    setReplayIndex((prev) => {
      if (prev >= maxIdx) {
        setReplayPhase('ready');
        showShortcutToast('Çubuk Tekrarı son muma ulaştı');
        return maxIdx;
      }
      const next = prev + 1;
      replayTargetTimeRef.current = candles[next].time;
      if (next >= maxIdx) {
        setReplayPhase('ready');
        showShortcutToast('Çubuk Tekrarı son muma ulaştı');
      }
      return next;
    });
  }, [candles, showShortcutToast]);

  const handleReplayStepBack = useCallback(() => {
    if (candles.length === 0) return;
    const minIdx = Math.min(REPLAY_MIN_VISIBLE_BARS, Math.max(0, candles.length - 1));
    setReplayPhase('ready');
    setReplayIndex((prev) => {
      const next = Math.max(minIdx, prev - 1);
      replayTargetTimeRef.current = candles[next]?.time ?? null;
      return next;
    });
  }, [candles]);

  const handleReplayTogglePlay = useCallback(() => {
    if (candles.length === 0) return;
    if (replayPhase === 'playing') {
      setReplayPhase('ready');
      return;
    }
    if (replayIndex >= candles.length - 1) {
      showShortcutToast('Son mumdasınız — yeni başlangıç mumu seçin');
      return;
    }
    setReplayPhase('playing');
  }, [candles.length, replayIndex, replayPhase, showShortcutToast]);

  const handleReplayScrub = useCallback(
    (targetIdx: number) => {
      if (candles.length === 0) return;
      const minIdx = Math.min(REPLAY_MIN_VISIBLE_BARS, Math.max(0, candles.length - 1));
      const maxIdx = candles.length - 1;
      const safeIdx = Math.max(minIdx, Math.min(maxIdx, Math.round(targetIdx)));
      setReplayIndex(safeIdx);
      replayTargetTimeRef.current = candles[safeIdx].time;
      if (safeIdx >= maxIdx && replayPhase === 'playing') {
        setReplayPhase('ready');
      }
    },
    [candles, replayPhase]
  );

  const handleReplayRandom = useCallback(() => {
    if (candles.length <= REPLAY_MIN_VISIBLE_BARS + 2) return;
    const low = Math.max(REPLAY_MIN_VISIBLE_BARS, Math.floor(candles.length * 0.15));
    const high = Math.max(low + 1, Math.floor(candles.length * 0.75));
    const randomIdx = low + Math.floor(Math.random() * (high - low + 1));
    handleCommitReplayCut(randomIdx);
  }, [candles.length, handleCommitReplayCut]);

  // Çubuk Tekrarı otomatik oynatma zamanlayıcısı
  useEffect(() => {
    if (replayPhase !== 'playing' || candles.length === 0) return;
    const speedOpt =
      REPLAY_SPEED_OPTIONS.find((opt) => opt.multiplier === replaySpeed) ?? REPLAY_SPEED_OPTIONS[1];
    const maxIdx = candles.length - 1;

    const timerId = window.setInterval(() => {
      setReplayIndex((prev) => {
        if (prev >= maxIdx) {
          setReplayPhase('ready');
          return maxIdx;
        }
        const next = prev + 1;
        replayTargetTimeRef.current = candles[next]?.time ?? null;
        if (next >= maxIdx) {
          setReplayPhase('ready');
          showShortcutToast('Çubuk Tekrarı son muma ulaştı');
        }
        return next;
      });
    }, speedOpt.intervalMs);

    return () => window.clearInterval(timerId);
  }, [candles, replayPhase, replaySpeed, showShortcutToast]);

  // --- Seçili Çizim İşlemleri ---
  const updateSelectedDrawing = useCallback(
    (patch: Partial<Pick<DrawingObject, 'color' | 'lineWidth' | 'lineStyle'>>) => {
      if (!selectedDrawingId) return;
      commitDrawings((prev) =>
        prev.map((d) => (d.id === selectedDrawingId ? ({ ...d, ...patch } as DrawingObject) : d))
      );
    },
    [commitDrawings, selectedDrawingId]
  );

  const handleUpdateFibonacciStyle = useCallback(
    (
      drawingId: string,
      patch: FibonacciStyleOptions,
      applyAsDefault: boolean = true
    ) => {
      commitDrawings((prev) =>
        prev.map((d) => {
          if (d.id !== drawingId || d.type !== DrawingToolType.FIBONACCI) return d;
          return {
            ...d,
            ...patch,
            enabledLevels: patch.enabledLevels ? [...patch.enabledLevels] : d.enabledLevels,
          };
        })
      );

      if (applyAsDefault) {
        setFibDefaults((prev) => {
          const next: Required<FibonacciStyleOptions> = {
            ...prev,
            ...patch,
            enabledLevels:
              patch.enabledLevels && patch.enabledLevels.length > 0
                ? [...patch.enabledLevels]
                : prev.enabledLevels,
          };
          saveFibonacciDefaults(next);
          return next;
        });
      }
    },
    [commitDrawings]
  );

  /**
   * [İŞ MANTIĞI: R:R POZİSYON AYARLARI]
   * Amaç: Alış/Satış Pozisyonu (R:R) çiziminin Giriş, TP, SL, yön, bakiye ve risk %
   * değerlerini doğrulanmış ve değişmez (immutable) biçimde günceller.
   */
  const handleUpdatePositionSettings = useCallback(
    (drawingId: string, payload: PositionSettingsPayload) => {
      if (
        !Number.isFinite(payload.entryPrice) ||
        !Number.isFinite(payload.targetPrice) ||
        !Number.isFinite(payload.stopPrice) ||
        payload.entryPrice <= 0
      ) {
        console.warn('[UYARI] Geçersiz R:R pozisyon fiyatı tespit edildi; güncelleme iptal edildi.');
        return;
      }

      commitDrawings((prev) =>
        prev.map((d) => {
          if (
            d.id !== drawingId ||
            (d.type !== DrawingToolType.LONG_POSITION &&
              d.type !== DrawingToolType.SHORT_POSITION)
          ) {
            return d;
          }
          return {
            ...d,
            type: payload.type,
            entryPrice: payload.entryPrice,
            targetPrice: payload.targetPrice,
            stopPrice: payload.stopPrice,
            accountSize: Math.max(100, payload.accountSize),
            riskPercent: Math.min(100, Math.max(0.05, payload.riskPercent)),
            showStats: payload.showStats,
            color: DEFAULT_TOOL_COLOR[payload.type],
          };
        })
      );
      showShortcutToast(
        `${payload.type === DrawingToolType.LONG_POSITION ? 'Long' : 'Short'} R:R ayarları güncellendi`
      );
    },
    [commitDrawings, showShortcutToast]
  );

  /** Mevcut giriş ve stop mesafesini koruyarak hedefi (TP) seçilen 1:X R:R oranına ayarlar */
  const handleApplyPositionRatio = useCallback(
    (drawingId: string, ratio: number) => {
      if (!Number.isFinite(ratio) || ratio <= 0) return;

      commitDrawings((prev) =>
        prev.map((d) => {
          if (
            d.id !== drawingId ||
            (d.type !== DrawingToolType.LONG_POSITION &&
              d.type !== DrawingToolType.SHORT_POSITION)
          ) {
            return d;
          }
          const isLong = d.type === DrawingToolType.LONG_POSITION;
          const risk = Math.abs(d.entryPrice - d.stopPrice);
          const safeRisk = risk > 0.0001 ? risk : Math.max(0.01, d.entryPrice * 0.015);
          const nextStop = isLong
            ? Math.max(0.0001, d.entryPrice - safeRisk)
            : d.entryPrice + safeRisk;
          const nextTarget = isLong
            ? d.entryPrice + safeRisk * ratio
            : Math.max(0.0001, d.entryPrice - safeRisk * ratio);
          return {
            ...d,
            stopPrice: nextStop,
            targetPrice: nextTarget,
          };
        })
      );
      showShortcutToast(`R:R hedefi 1:${ratio} oranına ayarlandı`);
    },
    [commitDrawings, showShortcutToast]
  );

  /** Pozisyonu giriş fiyatı etrafında simetrik olarak Long ↔ Short yönüne çevirir */
  const handleFlipPositionDirection = useCallback(
    (drawingId: string) => {
      let nextLabel = '';
      commitDrawings((prev) =>
        prev.map((d) => {
          if (
            d.id !== drawingId ||
            (d.type !== DrawingToolType.LONG_POSITION &&
              d.type !== DrawingToolType.SHORT_POSITION)
          ) {
            return d;
          }
          const nextType =
            d.type === DrawingToolType.LONG_POSITION
              ? DrawingToolType.SHORT_POSITION
              : DrawingToolType.LONG_POSITION;
          const isNextLong = nextType === DrawingToolType.LONG_POSITION;
          const riskDist = Math.max(0.0001, Math.abs(d.entryPrice - d.stopPrice));
          const rewardDist = Math.max(0.0001, Math.abs(d.targetPrice - d.entryPrice));
          nextLabel = isNextLong ? 'Alış (Long R:R)' : 'Satış (Short R:R)';
          return {
            ...d,
            type: nextType,
            targetPrice: isNextLong
              ? d.entryPrice + rewardDist
              : Math.max(0.0001, d.entryPrice - rewardDist),
            stopPrice: isNextLong
              ? Math.max(0.0001, d.entryPrice - riskDist)
              : d.entryPrice + riskDist,
            color: DEFAULT_TOOL_COLOR[nextType],
          };
        })
      );
      if (nextLabel) {
        showShortcutToast(`Pozisyon yönü çevrildi: ${nextLabel}`);
      }
    },
    [commitDrawings, showShortcutToast]
  );

  const cloneDrawingById = useCallback(
    (targetId: string) => {
      const found = projectedDrawings.find((d) => d.id === targetId);
      if (!found) return;
      const { minPrice, maxPrice } = computeVisiblePriceRange(
        displayCandles,
        viewport,
        layout.mainPane.width
      );
      const priceNudge = (maxPrice - minPrice) * 0.03;
      const moved = stampDrawingTimestamps(
        translateDrawing(found, 4, priceNudge),
        displayCandles,
        stepSeconds
      );
      const cloned: DrawingObject = { ...moved, id: createUniqueId() };
      commitDrawings((prev) => [...prev, cloned]);
      setSelectedDrawingId(cloned.id);
    },
    [commitDrawings, displayCandles, layout.mainPane.width, projectedDrawings, stepSeconds, viewport]
  );

  const deleteDrawingById = useCallback(
    (targetId: string) => {
      commitDrawings((prev) => prev.filter((d) => d.id !== targetId));
      if (selectedDrawingId === targetId) setSelectedDrawingId(null);
    },
    [commitDrawings, selectedDrawingId]
  );

  const reorderDrawing = useCallback(
    (targetId: string, direction: 'front' | 'back') => {
      commitDrawings((prev) => {
        const target = prev.find((d) => d.id === targetId);
        if (!target) return prev;
        const rest = prev.filter((d) => d.id !== targetId);
        return direction === 'front' ? [...rest, target] : [target, ...rest];
      });
    },
    [commitDrawings]
  );

  const handleClearAllDrawings = useCallback(() => {
    commitDrawings(() => []);
    setSelectedDrawingId(null);
    setDraftDrawing(null);
    setClearConfirmOpen(false);
    console.info(`[ÇİZİM] ${symbol} hissesindeki tüm çizimler temizlendi.`);
  }, [commitDrawings, symbol]);

  // --- 7. GERÇEK TRADINGVIEW & macOS UYUMLU KLAVYE KISAYOLLARI ---
  // Mimar Notu:
  // 1) Fare hareketinde (60fps) dinleyicinin sökülüp takılmaması için sık değişen durumlar ref'te tutulur.
  // 2) macOS'ta Option (⌥) + harf tuşları Türkçe Q/F ve US klavyelerde farklı Unicode karakterler (†, ₺, ˙, √, ƒ, ç, ®, ¬)
  //    üretebilir veya işletim sistemi/tarayıcı tarafından yakalanabilir. Bu nedenle hem fiziksel e.code, hem yerelleştirilmiş
  //    e.key + macOS Option çıktıları, hem de sıfır çakışmalı tek tuş (1–9 / 0) ve Shift+Harf kısayolları birlikte desteklenir.

  const textModalDrawing = useMemo(
    () => (textModalDrawingId ? drawings.find((d) => d.id === textModalDrawingId) ?? null : null),
    [drawings, textModalDrawingId]
  );

  const openQuickTextForDrawing = useCallback(
    (drawing: DrawingObject, initialTypedChar?: string) => {
      if (displayCandles.length === 0) return;
      const { minPrice, maxPrice } = computeVisiblePriceRange(
        displayCandles,
        viewport,
        layout.mainPane.width
      );
      const pos = getDrawingLabelAnchorScreenPos(
        drawing,
        displayCandles.length,
        viewport,
        layout,
        minPrice,
        maxPrice
      );
      const existingText =
        drawing.type === DrawingToolType.TEXT ? drawing.text : drawing.label?.text ?? '';
      setSelectedDrawingId(drawing.id);
      setQuickTextEditor({
        drawingId: drawing.id,
        value:
          initialTypedChar !== undefined
            ? existingText
              ? `${existingText}${initialTypedChar}`
              : initialTypedChar
            : existingText,
        screenX: pos.x,
        screenY: pos.y,
      });
    },
    [displayCandles, layout, viewport]
  );

  const handleSaveDrawingLabel = useCallback(
    (drawingId: string, label: DrawingLabel | undefined) => {
      commitDrawings((prev) =>
        prev.map((d) => {
          if (d.id !== drawingId) return d;
          if (label === undefined) {
            const { label: _removed, ...rest } = d;
            return rest as DrawingObject;
          }
          return { ...d, label } as DrawingObject;
        })
      );
    },
    [commitDrawings]
  );

  const handleSaveTextDrawing = useCallback(
    (
      drawingId: string,
      payload: {
        readonly text: string;
        readonly color: string;
        readonly fontSize: number;
        readonly bold: boolean;
        readonly italic: boolean;
      }
    ) => {
      commitDrawings((prev) =>
        prev.map((d) =>
          d.id === drawingId && d.type === DrawingToolType.TEXT
            ? {
                ...d,
                text: payload.text,
                color: payload.color,
                fontSize: payload.fontSize,
                bold: payload.bold,
                italic: payload.italic,
              }
            : d
        )
      );
    },
    [commitDrawings]
  );

  const commitQuickTextEditor = useCallback(() => {
    if (!quickTextEditor) return;
    const target = drawings.find((d) => d.id === quickTextEditor.drawingId);
    if (!target) {
      setQuickTextEditor(null);
      return;
    }
    const trimmed = quickTextEditor.value.trim();
    if (target.type === DrawingToolType.TEXT) {
      if (trimmed) {
        commitDrawings((prev) =>
          prev.map((d) =>
            d.id === target.id && d.type === DrawingToolType.TEXT ? { ...d, text: trimmed } : d
          )
        );
      }
    } else if (!trimmed) {
      handleSaveDrawingLabel(target.id, undefined);
    } else {
      const prevLabel = target.label;
      handleSaveDrawingLabel(target.id, {
        text: trimmed,
        color: prevLabel?.color ?? '#f0f3fa',
        fontSize: prevLabel?.fontSize ?? 14,
        bold: prevLabel?.bold ?? false,
        italic: prevLabel?.italic ?? false,
        vAlign:
          prevLabel?.vAlign ??
          (target.type === DrawingToolType.RECTANGLE ? 'middle' : 'top'),
        hAlign: prevLabel?.hAlign ?? 'center',
      });
    }
    setQuickTextEditor(null);
    canvasRef.current?.focus({ preventScroll: true });
  }, [commitDrawings, drawings, handleSaveDrawingLabel, quickTextEditor]);

  const shortcutStateRef = useRef({
    candles: displayCandles,
    clipboardDrawing,
    crosshair,
    drawingsLocked,
    layoutWidth: layout.mainPane.width,
    openQuickTextForDrawing,
    replayPhase,
    selectedDrawing,
    selectedDrawingId,
    stepSeconds,
    viewport,
  });
  shortcutStateRef.current = {
    candles: displayCandles,
    clipboardDrawing,
    crosshair,
    drawingsLocked,
    layoutWidth: layout.mainPane.width,
    openQuickTextForDrawing,
    replayPhase,
    selectedDrawing,
    selectedDrawingId,
    stepSeconds,
    viewport,
  };

  useEffect(() => {
    const matchesShortcutKey = (
      e: KeyboardEvent,
      code: string,
      latinChar: string,
      macOptionChars: ReadonlyArray<string>
    ): boolean => {
      const lower = e.key.toLowerCase();
      return e.code === code || lower === latinChar || macOptionChars.includes(e.key);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (isTyping) {
        if (e.key === 'Escape') {
          setStockMenuOpen(false);
          setTextEditor(null);
          setQuickTextEditor(null);
          setTextModalDrawingId(null);
          canvasRef.current?.focus({ preventScroll: true });
        }
        return;
      }

      const st = shortcutStateRef.current;
      const code = e.code;
      const lowerKey = e.key.toLowerCase();
      const isAltGraph = typeof e.getModifierState === 'function' && e.getModifierState('AltGraph');
      const isCtrlOrCmd = (e.ctrlKey || e.metaKey) && !isAltGraph;
      const isAltOrShiftShortcut =
        (e.altKey && !e.metaKey && (!e.ctrlKey || isAltGraph)) ||
        (e.shiftKey && !isCtrlOrCmd && !e.altKey);

      const activateTool = (tool: DrawingToolType, label: string) => {
        interactionRef.current = { kind: 'idle' };
        setDraftDrawing(null);
        setActiveTool(tool);
        showShortcutToast(label);
      };

      const placeOrSelectHorizontal = (hint: string) => {
        if (st.crosshair.visible && st.crosshair.hoveredPrice !== null) {
          const price = Math.max(0.0001, st.crosshair.hoveredPrice);
          const hLine: DrawingObject = {
            id: createUniqueId(),
            type: DrawingToolType.HORIZONTAL,
            price,
            color: DEFAULT_TOOL_COLOR[DrawingToolType.HORIZONTAL],
            lineWidth: 2,
            lineStyle: LineStyle.SOLID,
          };
          commitDrawings((prev) => [...prev, hLine]);
          setSelectedDrawingId(hLine.id);
          const meta = resolveStockMeta(symbol);
          showShortcutToast(
            `Yatay Çizgi Eklendi · ${meta.currencySymbol}${formatAssetPrice(price, meta.decimals)} (${hint})`
          );
        } else {
          activateTool(DrawingToolType.HORIZONTAL, `Yatay Çizgi Aracı (${hint})`);
        }
      };

      const placeOrSelectVertical = (hint: string) => {
        if (st.crosshair.visible && st.crosshair.hoveredIndex !== null) {
          const vLine: DrawingObject = stampDrawingTimestamps(
            {
              id: createUniqueId(),
              type: DrawingToolType.VERTICAL,
              index: st.crosshair.hoveredIndex,
              color: DEFAULT_TOOL_COLOR[DrawingToolType.VERTICAL],
              lineWidth: 1,
              lineStyle: LineStyle.DASHED,
            },
            st.candles,
            st.stepSeconds
          );
          commitDrawings((prev) => [...prev, vLine]);
          setSelectedDrawingId(vLine.id);
          showShortcutToast(`Dikey Çizgi Eklendi (${hint})`);
        } else {
          activateTool(DrawingToolType.VERTICAL, `Dikey Çizgi Aracı (${hint})`);
        }
      };

      // 0) Kaydet (⌘S / Ctrl+S)
      if (isCtrlOrCmd && !e.altKey && !e.shiftKey && (code === 'KeyS' || lowerKey === 's')) {
        e.preventDefault();
        e.stopPropagation();
        handleManualSave();
        return;
      }

      // 1) Undo / Redo (⌘Z / Ctrl+Z / ⌘⇧Z / Ctrl+Y)
      if (isCtrlOrCmd && !e.altKey && (code === 'KeyZ' || lowerKey === 'z') && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        handleUndo();
        showShortcutToast(`Geri Alındı (${cmdLabel}Z)`);
        return;
      }
      if (
        isCtrlOrCmd &&
        !e.altKey &&
        (code === 'KeyY' || lowerKey === 'y' || ((code === 'KeyZ' || lowerKey === 'z') && e.shiftKey))
      ) {
        e.preventDefault();
        e.stopPropagation();
        handleRedo();
        showShortcutToast(`İleri Alındı (${isMacPlatform ? '⌘⇧Z' : 'Ctrl+Y'})`);
        return;
      }

      // 2) Kopyala / Yapıştır (⌘C / ⌘V / Ctrl+C / Ctrl+V)
      if (isCtrlOrCmd && !e.altKey && (code === 'KeyC' || lowerKey === 'c') && st.selectedDrawing) {
        e.preventDefault();
        e.stopPropagation();
        setClipboardDrawing(st.selectedDrawing);
        showShortcutToast(`Çizim Kopyalandı (${cmdLabel}C)`);
        return;
      }
      if (isCtrlOrCmd && !e.altKey && (code === 'KeyV' || lowerKey === 'v') && st.clipboardDrawing) {
        e.preventDefault();
        e.stopPropagation();
        const { minPrice, maxPrice } = computeVisiblePriceRange(
          st.candles,
          st.viewport,
          st.layoutWidth
        );
        const moved = stampDrawingTimestamps(
          translateDrawing(st.clipboardDrawing, 4, (maxPrice - minPrice) * 0.025),
          st.candles,
          st.stepSeconds
        );
        const pasted: DrawingObject = { ...moved, id: createUniqueId() };
        commitDrawings((prev) => [...prev, pasted]);
        setSelectedDrawingId(pasted.id);
        showShortcutToast(`Çizim Yapıştırıldı (${cmdLabel}V)`);
        return;
      }

      // 3) Sıfır Çakışmalı Tek Tuş Çizim Araçları (1–9 ve 0 — macOS / Türkçe Q & F tam uyumlu)
      if (!isCtrlOrCmd && !e.altKey && !e.shiftKey) {
        if (e.key === '1' || code === 'Digit1') {
          e.preventDefault();
          activateTool(DrawingToolType.SELECT, 'İmleç / Seçim Modu (1)');
          return;
        }
        if (e.key === '2' || code === 'Digit2') {
          e.preventDefault();
          activateTool(DrawingToolType.TRENDLINE, 'Trend Çizgisi (2)');
          return;
        }
        if (e.key === '3' || code === 'Digit3') {
          e.preventDefault();
          activateTool(DrawingToolType.RAY, 'Trend Işını (3)');
          return;
        }
        if (e.key === '4' || code === 'Digit4') {
          e.preventDefault();
          placeOrSelectHorizontal('4');
          return;
        }
        if (e.key === '5' || code === 'Digit5') {
          e.preventDefault();
          placeOrSelectVertical('5');
          return;
        }
        if (e.key === '6' || code === 'Digit6') {
          e.preventDefault();
          activateTool(DrawingToolType.CHANNEL, 'Paralel Kanal (6)');
          return;
        }
        if (e.key === '7' || code === 'Digit7') {
          e.preventDefault();
          activateTool(DrawingToolType.FIBONACCI, 'Fibonacci Düzeltmesi (7)');
          return;
        }
        if (e.key === '8' || code === 'Digit8') {
          e.preventDefault();
          activateTool(DrawingToolType.RECTANGLE, 'Dikdörtgen / Arz-Talep (8)');
          return;
        }
        if (e.key === '9' || code === 'Digit9') {
          e.preventDefault();
          activateTool(DrawingToolType.BRUSH, 'Fırça / Serbest Çizim (9)');
          return;
        }
        if (e.key === '0' || code === 'Digit0') {
          e.preventDefault();
          activateTool(DrawingToolType.MEASURE, 'Ölçüm Cetveli (0)');
          return;
        }
      }

      // 3.5) Alt + Shift + R (macOS ⌥⇧R): Dikdörtgen / Arz-Talep Kutusu (Alt+R sıfırlamasından önce yakalanır)
      if (
        e.altKey &&
        e.shiftKey &&
        !e.metaKey &&
        (!e.ctrlKey || isAltGraph) &&
        matchesShortcutKey(e, 'KeyR', 'r', ['‰', '®', 'Â', 'Ř'])
      ) {
        e.preventDefault();
        e.stopPropagation();
        activateTool(
          DrawingToolType.RECTANGLE,
          `Dikdörtgen / Arz-Talep (8 · ${isMacPlatform ? '⌥⇧R' : 'Alt+Shift+R'})`
        );
        return;
      }

      // 4) TradingView Option/Alt + Tuş ve Shift + Tuş Kısayolları (Türkçe Q, Türkçe F ve US uyumlu)
      if (isAltOrShiftShortcut) {
        if (matchesShortcutKey(e, 'KeyT', 't', ['†', '₺', 'Ť'])) {
          e.preventDefault();
          e.stopPropagation();
          activateTool(DrawingToolType.TRENDLINE, `Trend Çizgisi (${altLabel}T)`);
          return;
        }
        if (matchesShortcutKey(e, 'KeyH', 'h', ['˙', 'ĥ', 'Ó'])) {
          e.preventDefault();
          e.stopPropagation();
          placeOrSelectHorizontal(`${altLabel}H`);
          return;
        }
        if (matchesShortcutKey(e, 'KeyV', 'v', ['√', '◊'])) {
          e.preventDefault();
          e.stopPropagation();
          placeOrSelectVertical(`${altLabel}V`);
          return;
        }
        if (matchesShortcutKey(e, 'KeyF', 'f', ['ƒ', 'Ï'])) {
          e.preventDefault();
          e.stopPropagation();
          activateTool(DrawingToolType.FIBONACCI, `Fibonacci Düzeltmesi (${altLabel}F)`);
          return;
        }
        if (matchesShortcutKey(e, 'KeyC', 'c', ['ç', 'Ç'])) {
          e.preventDefault();
          e.stopPropagation();
          activateTool(DrawingToolType.SELECT, `İmleç / Seçim Modu (${altLabel}C)`);
          return;
        }
        if (matchesShortcutKey(e, 'KeyP', 'p', ['π', '∏'])) {
          e.preventDefault();
          e.stopPropagation();
          activateTool(DrawingToolType.CHANNEL, 'Paralel Kanal (Shift+P)');
          return;
        }
        if (matchesShortcutKey(e, 'KeyB', 'b', ['∫', 'ı'])) {
          e.preventDefault();
          e.stopPropagation();
          activateTool(DrawingToolType.BRUSH, 'Fırça Aracı (Shift+B)');
          return;
        }
        if (!(e.altKey && e.shiftKey) && matchesShortcutKey(e, 'KeyR', 'r', ['®', '‰'])) {
          e.preventDefault();
          e.stopPropagation();
          setViewport((prev) => ({
            ...INITIAL_VIEWPORT,
            logScale: prev.logScale,
            percentScale: prev.percentScale,
          }));
          showShortcutToast(`Grafik Görünümü Sıfırlandı (${altLabel}R)`);
          return;
        }
        if (matchesShortcutKey(e, 'KeyG', 'g', ['©', 'ğ', 'Ğ', '˝'])) {
          e.preventDefault();
          e.stopPropagation();
          setGoToDateOpen(true);
          return;
        }
        if (matchesShortcutKey(e, 'KeyW', 'w', ['∑', '„', '‚'])) {
          e.preventDefault();
          e.stopPropagation();
          handleAltWQuickWatchlist();
          return;
        }
        if (e.shiftKey && !e.altKey && matchesShortcutKey(e, 'KeyL', 'l', ['¬', 'Ò'])) {
          e.preventDefault();
          e.stopPropagation();
          activateTool(DrawingToolType.LONG_POSITION, 'Alış Pozisyonu · Long R:R (Shift+L)');
          return;
        }
        if (e.shiftKey && !e.altKey && matchesShortcutKey(e, 'KeyS', 's', ['ß', 'ş', 'Ş'])) {
          e.preventDefault();
          e.stopPropagation();
          activateTool(DrawingToolType.SHORT_POSITION, 'Satış Pozisyonu · Short R:R (Shift+S)');
          return;
        }
        if (e.altKey && matchesShortcutKey(e, 'KeyL', 'l', ['¬', 'Ò'])) {
          e.preventDefault();
          e.stopPropagation();
          setViewport((prev) => {
            const nextLog = !prev.logScale;
            showShortcutToast(`Logaritmik Ölçek: ${nextLog ? 'Açık' : 'Kapalı'} (${altLabel}L)`);
            return { ...prev, logScale: nextLog };
          });
          return;
        }
        if (e.altKey && !e.shiftKey && e.key === 'Enter' && visiblePaneCount > 1) {
          e.preventDefault();
          e.stopPropagation();
          setIsPaneMaximized((prev) => {
            const next = !prev;
            showShortcutToast(next ? 'Aktif panel büyütüldü' : 'Çoklu grafik düzenine dönüldü');
            return next;
          });
          return;
        }
        // Alt+1 .. Alt+6 (⌥1 .. ⌥6): Çoklu grafik panelleri arasında doğrudan geçiş
        if (
          e.altKey &&
          !isCtrlOrCmd &&
          !e.shiftKey &&
          visiblePaneCount > 1 &&
          /^Digit[1-6]$/.test(code)
        ) {
          const targetIdx = Number(code.replace('Digit', '')) - 1;
          if (targetIdx >= 0 && targetIdx < visiblePaneCount) {
            e.preventDefault();
            e.stopPropagation();
            setIsPaneMaximized(false);
            handleActivatePane(targetIdx);
            showShortcutToast(`Panel ${targetIdx + 1} aktif (${altLabel}${targetIdx + 1})`);
            return;
          }
        }
        // Alt+P (⌥P): Pine Script v5 Editörünü Aç / Kapat
        if (e.altKey && !isCtrlOrCmd && !e.shiftKey && matchesShortcutKey(e, 'KeyP', 'p', ['π', '∏'])) {
          e.preventDefault();
          e.stopPropagation();
          setPineEditorOpen((prev) => {
            const next = !prev;
            showShortcutToast(`Pine Editör ${next ? 'açıldı' : 'kapatıldı'} (${altLabel}P)`);
            return next;
          });
          return;
        }
      }

      // 5) Silme (Delete / Backspace)
      if ((e.key === 'Delete' || e.key === 'Backspace') && st.selectedDrawingId && !st.drawingsLocked) {
        e.preventDefault();
        e.stopPropagation();
        deleteDrawingById(st.selectedDrawingId);
        showShortcutToast('Çizim Silindi (Delete)');
        return;
      }

      // 5.5) Seçili çizim üzerinde Enter ile Hızlı Metin aç (TradingView akışı)
      if (e.key === 'Enter' && !isCtrlOrCmd && !e.altKey && st.selectedDrawing && !st.drawingsLocked) {
        e.preventDefault();
        e.stopPropagation();
        st.openQuickTextForDrawing(st.selectedDrawing);
        return;
      }

      // 5.8) Çubuk Tekrarı Kısayolları (Boşluk: Oynat/Duraklat · Shift+→ / Shift+←: 1 Mum İleri/Geri)
      if (st.replayPhase === 'ready' || st.replayPhase === 'playing') {
        if (code === 'Space' && !isCtrlOrCmd && !e.altKey && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          handleReplayTogglePlay();
          return;
        }
        if (e.shiftKey && !isCtrlOrCmd && !e.altKey && e.key === 'ArrowRight') {
          e.preventDefault();
          e.stopPropagation();
          handleReplayStepForward();
          return;
        }
        if (e.shiftKey && !isCtrlOrCmd && !e.altKey && e.key === 'ArrowLeft') {
          e.preventDefault();
          e.stopPropagation();
          handleReplayStepBack();
          return;
        }
      }

      // 6) Escape: Her şeyi iptal et / kapat
      if (e.key === 'Escape') {
        if (st.replayPhase === 'selecting') {
          exitReplayMode(true);
        } else if (st.replayPhase === 'playing') {
          setReplayPhase('ready');
        }
        interactionRef.current = { kind: 'idle' };
        setDraftDrawing(null);
        setMeasureOverlay(null);
        setSelectedDrawingId(null);
        setActiveTool(DrawingToolType.SELECT);
        setStockMenuOpen(false);
        setChartStyleMenuOpen(false);
        setIndicatorsModalOpen(false);
        setSaveMenuOpen(false);
        setClearConfirmOpen(false);
        setContextMenu(null);
        setShortcutsOpen(false);
        setGoToDateOpen(false);
        setTextEditor(null);
        setQuickTextEditor(null);
        setTextModalDrawingId(null);
        return;
      }

      // 7) Ok Tuşları ve +/- ile Hassas Kaydırma / Yakınlaştırma
      // Sol ok geçmişe doğru (rightOffset azalır), sağ ok günümüze/geleceğe doğru (rightOffset artar) kaydırır.
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setViewport((prev) => ({
          ...prev,
          rightOffset: clampRightOffset(
            prev.rightOffset - 6,
            st.candles.length,
            st.layoutWidth,
            prev.candleSpacing
          ),
        }));
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setViewport((prev) => ({
          ...prev,
          rightOffset: clampRightOffset(
            prev.rightOffset + 6,
            st.candles.length,
            st.layoutWidth,
            prev.candleSpacing
          ),
        }));
        return;
      }
      if (e.key === 'ArrowUp' || (!isCtrlOrCmd && !e.altKey && (e.key === '+' || e.key === '='))) {
        e.preventDefault();
        setViewport((prev) => ({
          ...prev,
          candleSpacing: Math.min(
            CHART_LIMITS.MAX_CANDLE_SPACING,
            prev.candleSpacing * CHART_LIMITS.KEY_ZOOM_FACTOR
          ),
        }));
        return;
      }
      if (e.key === 'ArrowDown' || (!isCtrlOrCmd && !e.altKey && e.key === '-')) {
        e.preventDefault();
        setViewport((prev) => ({
          ...prev,
          candleSpacing: Math.max(
            CHART_LIMITS.MIN_CANDLE_SPACING,
            prev.candleSpacing / CHART_LIMITS.KEY_ZOOM_FACTOR
          ),
        }));
        return;
      }

      // 8) Göstergeler (/) ve Kısayollar (?) pencereleri
      if (e.key === '/' && !isCtrlOrCmd && !e.altKey) {
        e.preventDefault();
        setIndicatorsModalOpen((prev) => !prev);
        return;
      }
      if (e.key === '?' && !isCtrlOrCmd && !e.altKey) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      // 9) Mıknatıs modu (M) — sadece seçili çizim yoksa (seçili çizimde harf yazmak Hızlı Metin açar)
      if (
        !st.selectedDrawing &&
        !isCtrlOrCmd &&
        !e.altKey &&
        !e.shiftKey &&
        (code === 'KeyM' || lowerKey === 'm')
      ) {
        e.preventDefault();
        setMagnetEnabled((prev) => {
          const next = !prev;
          showShortcutToast(`Mıknatıs Modu (OHLC): ${next ? 'Açık' : 'Kapalı'} (M)`);
          return next;
        });
        return;
      }

      // 10) TradingView Hızlı Metin (Çizim seçiliyken harf yazınca doğrudan çizim üstüne metin ekle!)
      // Çizim seçili değilse TradingView Hızlı Sembol Arama kutusunu aç.
      if (
        !isCtrlOrCmd &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.length === 1 &&
        /^[a-zA-ZçğıöşüÇĞİÖŞÜ]$/.test(e.key)
      ) {
        e.preventDefault();
        if (st.selectedDrawing && !st.drawingsLocked) {
          st.openQuickTextForDrawing(st.selectedDrawing, e.key);
        } else {
          setStockQuery(e.key.toUpperCase());
          setStockMenuOpen(true);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [
    altLabel,
    cmdLabel,
    commitDrawings,
    deleteDrawingById,
    exitReplayMode,
    handleActivatePane,
    handleAltWQuickWatchlist,
    handleManualSave,
    handleRedo,
    handleReplayStepBack,
    handleReplayStepForward,
    handleReplayTogglePlay,
    handleUndo,
    isMacPlatform,
    showShortcutToast,
    visiblePaneCount,
  ]);

  // Katalogda olmayan BIST/ABD/Kripto/Forex sembollerini (örn. AHGAZ, MIATK, PLTR) canlı ara
  useEffect(() => {
    const trimmed = stockQuery.trim();
    if (!stockMenuOpen || trimmed.length < 2) {
      setRemoteStockResults([]);
      setIsSearchingRemoteStocks(false);
      return;
    }

    const controller = new AbortController();
    setIsSearchingRemoteStocks(true);
    const timerId = window.setTimeout(() => {
      searchRemoteSymbols(trimmed, selectedMarketTab, controller.signal)
        .then((results) => {
          if (!controller.signal.aborted) {
            setRemoteStockResults(results);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsSearchingRemoteStocks(false);
          }
        });
    }, 220);

    return () => {
      window.clearTimeout(timerId);
      controller.abort();
    };
  }, [stockMenuOpen, stockQuery, selectedMarketTab]);

  const filteredStocks = useMemo(() => {
    const q = stockQuery.trim().toUpperCase();
    const localMatches = DEFAULT_BIST_STOCKS.filter((s) => {
      if (selectedMarketTab !== 'ALL' && s.market !== selectedMarketTab) return false;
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

    if (!q || remoteStockResults.length === 0) {
      return localMatches;
    }

    const seen = new Set<string>(localMatches.map((s) => `${s.symbol}::${s.market}`));
    const merged: StockMeta[] = [...localMatches];
    for (const remote of remoteStockResults) {
      if (selectedMarketTab !== 'ALL' && remote.market !== selectedMarketTab) continue;
      const key = `${remote.symbol}::${remote.market}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(remote);
    }
    return merged;
  }, [stockQuery, selectedMarketTab, remoteStockResults]);

  const handleToggleIndicator = useCallback(
    (id: IndicatorId) => {
      const def = INDICATOR_MAP[id];
      setActiveIndicators((prev) => {
        const exists = prev.some((item) => item.id === id);
        if (exists) {
          showShortcutToast(`${def.shortName} grafikten çıkarıldı`);
          return prev.filter((item) => item.id !== id);
        }
        showShortcutToast(`${def.shortName} grafiğe eklendi`);
        return [...prev, { id, visible: true }];
      });
    },
    [showShortcutToast]
  );

  const handleRemoveIndicator = useCallback(
    (id: IndicatorId) => {
      const def = INDICATOR_MAP[id];
      setActiveIndicators((prev) => prev.filter((item) => item.id !== id));
      showShortcutToast(`${def.shortName} grafikten kaldırıldı`);
    },
    [showShortcutToast]
  );

  const handleToggleIndicatorVisibility = useCallback((id: IndicatorId) => {
    setActiveIndicators((prev) =>
      prev.map((item) => (item.id === id ? { ...item, visible: !item.visible } : item))
    );
  }, []);

  const handleClearAllIndicators = useCallback(() => {
    setActiveIndicators([]);
    showShortcutToast('Tüm göstergeler grafikten kaldırıldı');
  }, [showShortcutToast]);

  const handleToggleFavoriteIndicator = useCallback((id: IndicatorId) => {
    setFavoriteIndicators((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const commitTextEditor = useCallback(() => {
    if (!textEditor) return;
    const trimmed = textEditor.value.trim();
    if (!trimmed) {
      setTextEditor(null);
      return;
    }

    if (textEditor.mode === 'edit' && textEditor.editingId) {
      commitDrawings((prev) =>
        prev.map((d) =>
          d.id === textEditor.editingId && d.type === DrawingToolType.TEXT
            ? { ...d, text: trimmed }
            : d
        )
      );
    } else {
      const newNote: DrawingObject = stampDrawingTimestamps(
        {
          id: createUniqueId(),
          type: DrawingToolType.TEXT,
          point: textEditor.point,
          text: trimmed,
          fontSize: 13,
          color: DEFAULT_TOOL_COLOR[DrawingToolType.TEXT],
          lineWidth: 1,
          lineStyle: LineStyle.SOLID,
        },
        displayCandles,
        stepSeconds
      );
      commitDrawings((prev) => [...prev, newNote]);
      setSelectedDrawingId(newNote.id);
      finishDrawingPlacement();
    }
    setTextEditor(null);
  }, [commitDrawings, displayCandles, finishDrawingPlacement, stepSeconds, textEditor]);

  const getCanvasPoint = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const buildDraftForTool = useCallback(
    (
      tool: DrawingToolType,
      p1: ChartPoint,
      p2: ChartPoint,
      priceOffset: number = 0
    ): DrawingObject | null => {
      const base = {
        id: '__draft__',
        color: DEFAULT_TOOL_COLOR[tool],
        lineWidth: 2,
        lineStyle: LineStyle.SOLID,
      };

      switch (tool) {
        case DrawingToolType.TRENDLINE:
          return { ...base, type: DrawingToolType.TRENDLINE, p1, p2 };
        case DrawingToolType.RAY:
          return { ...base, type: DrawingToolType.RAY, p1, p2 };
        case DrawingToolType.FIBONACCI:
          return {
            ...base,
            type: DrawingToolType.FIBONACCI,
            p1,
            p2,
            extendRight: fibDefaults.extendRight,
            extendLeft: fibDefaults.extendLeft,
            reverse: fibDefaults.reverse,
            showPrices: fibDefaults.showPrices,
            showBackground: fibDefaults.showBackground,
            labelPosition: fibDefaults.labelPosition,
            enabledLevels: [...fibDefaults.enabledLevels],
          };
        case DrawingToolType.RECTANGLE:
          return { ...base, type: DrawingToolType.RECTANGLE, p1, p2 };
        case DrawingToolType.CHANNEL:
          return { ...base, type: DrawingToolType.CHANNEL, p1, p2, priceOffset };
        default:
          return null;
      }
    },
    [fibDefaults]
  );

  // --- 8. macOS Trackpad & Fare Tekerleği ile Hassas Orantılı Yakınlaştırma + Yatay Kaydırma ---
  // Mimar Notu: macOS Trackpad yüksek frekanslı piksel bazlı (deltaMode=0) wheel olayları üretir.
  // Sabit çarpan yerine deltaMode normalizasyonu + sıkıştırılmış üstel ölçekleme (Math.exp) kullanılarak
  // ani sıçramalar engellenir; iki parmak yatay kaydırma ise doğal pan hareketine dönüştürülür.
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

      // A) macOS Trackpad iki parmak yatay sürükleme → Grafiği geçmişe/geleceğe pürüzsüz kaydır
      if (!e.ctrlKey && Math.abs(normX) > Math.abs(normY) * 1.15 && Math.abs(normX) > 0.5) {
        setViewport((prev) => {
          const deltaBars = normX / prev.candleSpacing;
          const nextOffset = clampRightOffset(
            prev.rightOffset + deltaBars,
            displayCandles.length,
            layout.mainPane.width,
            prev.candleSpacing
          );
          return { ...prev, rightOffset: nextOffset };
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
        const distFromRightBars = (layout.mainPane.width - mouseX) / nextSpacing;
        const rawRightOffset = anchorIndex - lastIdx + distFromRightBars;
        const clampedOffset = clampRightOffset(
          rawRightOffset,
          displayCandles.length,
          layout.mainPane.width,
          nextSpacing
        );

        return {
          ...prev,
          candleSpacing: nextSpacing,
          rightOffset: clampedOffset,
        };
      });
    };

    // macOS Safari sayfa düzeyinde pinch-zoom çakışmasını önle
    const preventSafariGesture = (e: Event) => e.preventDefault();

    canvas.addEventListener('wheel', handleWheel, { passive: false });
    canvas.addEventListener('gesturestart', preventSafariGesture, { passive: false });
    canvas.addEventListener('gesturechange', preventSafariGesture, { passive: false });
    return () => {
      canvas.removeEventListener('wheel', handleWheel);
      canvas.removeEventListener('gesturestart', preventSafariGesture);
      canvas.removeEventListener('gesturechange', preventSafariGesture);
    };
  }, [displayCandles.length, layout.mainPane.width]);

  // --- 9. Sağ Tık TradingView Bağlam Menüsü ---
  const handleCanvasContextMenu = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      if (displayCandles.length === 0) return;

      const { x, y } = getCanvasPoint(e);
      if (x >= layout.mainPane.width || y >= layout.mainPane.height) return;

      const { minPrice, maxPrice } = computeVisiblePriceRange(
        displayCandles,
        viewport,
        layout.mainPane.width
      );
      const hit = drawingsVisible
        ? hitTestDrawings(
            x,
            y,
            projectedDrawings,
            selectedDrawingId,
            displayCandles.length,
            viewport,
            layout,
            minPrice,
            maxPrice,
            isMobileViewport ? 16 : undefined
          )
        : null;

      if (hit) {
        setSelectedDrawingId(hit.drawingId);
      }

      const menuW = 220;
      const menuH = hit ? 170 : 240;
      setContextMenu({
        x: Math.min(layout.width - menuW - 8, Math.max(8, x)),
        y: Math.min(layout.height - menuH - 8, Math.max(8, y)),
        chartPoint: {
          index: xToIndex(x, displayCandles.length, viewport, layout.mainPane.width),
          price: yToPrice(y, minPrice, maxPrice, layout.mainPane, viewport.logScale),
        },
        targetDrawingId: hit ? hit.drawingId : null,
      });
    },
    [
      displayCandles,
      drawingsVisible,
      getCanvasPoint,
      isMobileViewport,
      layout,
      projectedDrawings,
      selectedDrawingId,
      viewport,
    ]
  );

  // --- 10. Fare Basma (MouseDown) ---
  const handleCanvasMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      setContextMenu(null);
      if (quickTextEditor) {
        commitQuickTextEditor();
      }
      if (displayCandles.length === 0) return;

      const { x, y } = getCanvasPoint(e);
      const { minPrice, maxPrice } = computeVisiblePriceRange(
        displayCandles,
        viewport,
        layout.mainPane.width
      );

      // A) Sağ Fiyat Ekseni Dikey Ölçeklendirme
      if (x >= layout.mainPane.width && y < layout.mainPane.height) {
        interactionRef.current = {
          kind: 'scale_price',
          startY: y,
          initialMinPrice: minPrice,
          initialMaxPrice: maxPrice,
        };
        setCursorStyle('ns-resize');
        return;
      }

      // B) Alt Zaman Ekseni Yatay Ölçeklendirme
      if (y >= layout.height - layout.timeAxisHeight && x < layout.mainPane.width) {
        interactionRef.current = {
          kind: 'scale_time',
          startX: x,
          initialSpacing: viewport.candleSpacing,
        };
        setCursorStyle('ew-resize');
        return;
      }

      // C) Orta tuş veya alt panellerde kaydırma (Pan)
      if (e.button === 1 || y > layout.mainPane.height) {
        interactionRef.current = {
          kind: 'pan',
          startX: x,
          startY: y,
          initialRightOffset: viewport.rightOffset,
          initialMinPrice: minPrice,
          initialMaxPrice: maxPrice,
        };
        setCursorStyle('grabbing');
        return;
      }

      if (e.button !== 0) return;

      // C.5) Çubuk Tekrarı Kesim Noktası Seçimi (Ana grafikte sol tıkla kes)
      if (replayPhase === 'selecting' && x < layout.mainPane.width && y < layout.mainPane.height) {
        const clickedIdx = Math.round(
          xToIndex(x, displayCandles.length, viewport, layout.mainPane.width)
        );
        handleCommitReplayCut(clickedIdx);
        return;
      }

      const snapped = resolveChartPointWithMagnet(
        x,
        y,
        displayCandles,
        viewport,
        layout,
        minPrice,
        maxPrice,
        magnetEnabled
      );

      // D) Aktif Ölçüm Cetveli (Shift + Tık veya Cetvel aracı)
      if (interactionRef.current.kind === 'measure') {
        // 2. tıkta ölçümü sabitleyip serbest bırak (sonraki tıkta kaybolur)
        interactionRef.current = { kind: 'idle' };
        if (activeTool === DrawingToolType.MEASURE) {
          finishDrawingPlacement();
        }
        return;
      }

      if (measureOverlay && activeTool !== DrawingToolType.MEASURE && !e.shiftKey) {
        setMeasureOverlay(null);
      }

      if (
        activeTool === DrawingToolType.MEASURE ||
        (activeTool === DrawingToolType.SELECT && e.shiftKey)
      ) {
        interactionRef.current = {
          kind: 'measure',
          anchor: snapped.point,
          isPointerDown: true,
          startX: x,
          startY: y,
        };
        setMeasureOverlay({ p1: snapped.point, p2: snapped.point });
        return;
      }

      // E) Çok adımlı çizim devam ediyorsa
      if (interactionRef.current.kind === 'creating') {
        const state = interactionRef.current;

        if (state.tool === DrawingToolType.CHANNEL && state.step === 1) {
          const p2 = e.shiftKey
            ? applyShiftAngleLock(
                state.anchor1,
                snapped.point,
                displayCandles.length,
                viewport,
                layout,
                minPrice,
                maxPrice
              )
            : snapped.point;
          interactionRef.current = {
            ...state,
            step: 2,
            anchor2: p2,
            isPointerDown: false,
          };
          setDraftDrawing(buildDraftForTool(DrawingToolType.CHANNEL, state.anchor1, p2, 0));
          return;
        }

        if (state.tool === DrawingToolType.CHANNEL && state.step === 2 && state.anchor2) {
          const basePriceAtX = interpolateLinePrice(
            state.anchor1,
            state.anchor2,
            snapped.point.index
          );
          const offset = snapped.point.price - basePriceAtX;
          const finalChannel: DrawingObject = stampDrawingTimestamps(
            {
              id: createUniqueId(),
              type: DrawingToolType.CHANNEL,
              p1: state.anchor1,
              p2: state.anchor2,
              priceOffset: offset,
              color: DEFAULT_TOOL_COLOR[DrawingToolType.CHANNEL],
              lineWidth: 2,
              lineStyle: LineStyle.SOLID,
            },
            displayCandles,
            stepSeconds
          );
          commitDrawings((prev) => [...prev, finalChannel]);
          setSelectedDrawingId(finalChannel.id);
          setDraftDrawing(null);
          interactionRef.current = { kind: 'idle' };
          finishDrawingPlacement();
          return;
        }

        const p2 =
          (state.tool === DrawingToolType.TRENDLINE || state.tool === DrawingToolType.RAY) &&
          e.shiftKey
            ? applyShiftAngleLock(
                state.anchor1,
                snapped.point,
                displayCandles.length,
                viewport,
                layout,
                minPrice,
                maxPrice
              )
            : snapped.point;
        const created = buildDraftForTool(state.tool, state.anchor1, p2);
        if (created) {
          const committed: DrawingObject = stampDrawingTimestamps(
            { ...created, id: createUniqueId() },
            displayCandles,
            stepSeconds
          );
          commitDrawings((prev) => [...prev, committed]);
          setSelectedDrawingId(committed.id);
        }
        setDraftDrawing(null);
        interactionRef.current = { kind: 'idle' };
        finishDrawingPlacement();
        return;
      }

      // F) Seçim Aracı: Çizim/Tutamaç Seçimi, Ctrl+Sürükle Klonlama veya Pan
      if (activeTool === DrawingToolType.SELECT) {
        if (drawingsVisible) {
          const hit = hitTestDrawings(
            x,
            y,
            projectedDrawings,
            selectedDrawingId,
            displayCandles.length,
            viewport,
            layout,
            minPrice,
            maxPrice,
            isMobileViewport ? 16 : undefined
          );
          if (hit) {
            const targetDrawing = projectedDrawings.find((d) => d.id === hit.drawingId);
            if (targetDrawing) {
              setSelectedDrawingId(hit.drawingId);

              // Çizimler kilitliyse seçilebilir ama sürüklenemez
              if (drawingsLocked) return;

              const startPoint: ChartPoint = {
                index: xToIndex(x, displayCandles.length, viewport, layout.mainPane.width),
                price: yToPrice(y, minPrice, maxPrice, layout.mainPane, viewport.logScale),
              };

              // TradingView Ctrl+Sürükle Klonlama Özelliği!
              if ((e.ctrlKey || e.metaKey) && hit.handle === null) {
                const cloned: DrawingObject = stampDrawingTimestamps(
                  { ...targetDrawing, id: createUniqueId() },
                  displayCandles,
                  stepSeconds
                );
                const snapshotBeforeDrag = drawings;
                updateActiveDrawings((prev) => [...prev, cloned]);
                setSelectedDrawingId(cloned.id);
                interactionRef.current = {
                  kind: 'drag_drawing',
                  drawingId: cloned.id,
                  handleId: null,
                  startPoint,
                  originalDrawing: cloned,
                  snapshotBeforeDrag,
                  hasMoved: true,
                };
                setCursorStyle('copy');
                return;
              }

              interactionRef.current = {
                kind: 'drag_drawing',
                drawingId: hit.drawingId,
                handleId: hit.handle,
                startPoint,
                originalDrawing: targetDrawing,
                snapshotBeforeDrag: drawings,
                hasMoved: false,
              };
              setCursorStyle(hit.handle ? 'pointer' : 'move');
              return;
            }
          }
        }

        setSelectedDrawingId(null);
        interactionRef.current = {
          kind: 'pan',
          startX: x,
          startY: y,
          initialRightOffset: viewport.rightOffset,
          initialMinPrice: minPrice,
          initialMaxPrice: maxPrice,
        };
        setCursorStyle('grabbing');
        return;
      }

      // G) Tek Tık Araçları: Yatay, Dikey, Long/Short, Metin
      if (activeTool === DrawingToolType.HORIZONTAL) {
        const hLine: DrawingObject = {
          id: createUniqueId(),
          type: DrawingToolType.HORIZONTAL,
          price: Math.max(0.01, snapped.point.price),
          color: DEFAULT_TOOL_COLOR[DrawingToolType.HORIZONTAL],
          lineWidth: 2,
          lineStyle: LineStyle.SOLID,
        };
        commitDrawings((prev) => [...prev, hLine]);
        setSelectedDrawingId(hLine.id);
        finishDrawingPlacement();
        return;
      }

      if (activeTool === DrawingToolType.VERTICAL) {
        const vLine: DrawingObject = stampDrawingTimestamps(
          {
            id: createUniqueId(),
            type: DrawingToolType.VERTICAL,
            index: Math.round(snapped.point.index),
            color: DEFAULT_TOOL_COLOR[DrawingToolType.VERTICAL],
            lineWidth: 1,
            lineStyle: LineStyle.DASHED,
          },
          displayCandles,
          stepSeconds
        );
        commitDrawings((prev) => [...prev, vLine]);
        setSelectedDrawingId(vLine.id);
        finishDrawingPlacement();
        return;
      }

      if (
        activeTool === DrawingToolType.LONG_POSITION ||
        activeTool === DrawingToolType.SHORT_POSITION
      ) {
        const isLong = activeTool === DrawingToolType.LONG_POSITION;
        const visibleRange = maxPrice - minPrice;
        const riskSpan = Math.max(visibleRange * 0.08, snapped.point.price * 0.015);
        const rewardSpan = riskSpan * 2;
        const entryPrice = Math.max(0.05, snapped.point.price);
        const targetPrice = isLong
          ? entryPrice + rewardSpan
          : Math.max(0.01, entryPrice - rewardSpan);
        const stopPrice = isLong
          ? Math.max(0.01, entryPrice - riskSpan)
          : entryPrice + riskSpan;

        const posDrawing: DrawingObject = stampDrawingTimestamps(
          {
            id: createUniqueId(),
            type: activeTool,
            startIndex: snapped.point.index,
            endIndex: snapped.point.index + 16,
            entryPrice,
            targetPrice,
            stopPrice,
            accountSize: DEFAULT_POSITION_OPTIONS.accountSize,
            riskPercent: DEFAULT_POSITION_OPTIONS.riskPercent,
            showStats: DEFAULT_POSITION_OPTIONS.showStats,
            color: DEFAULT_TOOL_COLOR[activeTool],
            lineWidth: 1,
            lineStyle: LineStyle.SOLID,
          },
          displayCandles,
          stepSeconds
        );
        commitDrawings((prev) => [...prev, posDrawing]);
        setSelectedDrawingId(posDrawing.id);
        finishDrawingPlacement();
        return;
      }

      if (activeTool === DrawingToolType.TEXT) {
        setTextEditor({
          mode: 'create',
          editingId: null,
          point: snapped.point,
          screenX: Math.min(layout.mainPane.width - 230, Math.max(12, x)),
          screenY: Math.min(layout.mainPane.height - 64, Math.max(12, y - 34)),
          value: '',
        });
        return;
      }

      // H) Fırça (Serbest El Çizimi)
      if (activeTool === DrawingToolType.BRUSH) {
        const startPt = snapped.point;
        interactionRef.current = { kind: 'brush', points: [startPt] };
        setDraftDrawing({
          id: '__draft__',
          type: DrawingToolType.BRUSH,
          points: [startPt],
          color: DEFAULT_TOOL_COLOR[DrawingToolType.BRUSH],
          lineWidth: 2,
          lineStyle: LineStyle.SOLID,
        });
        return;
      }

      // I) Çok Noktalı Araçlar (Trendline, Ray, Fibonacci, Rectangle, Channel)
      interactionRef.current = {
        kind: 'creating',
        tool: activeTool,
        step: 1,
        anchor1: snapped.point,
        anchor2: null,
        pointerDownX: x,
        pointerDownY: y,
        isPointerDown: true,
      };
      setDraftDrawing(buildDraftForTool(activeTool, snapped.point, snapped.point));
    },
    [
      activeTool,
      buildDraftForTool,
      commitDrawings,
      commitQuickTextEditor,
      displayCandles,
      drawings,
      drawingsLocked,
      drawingsVisible,
      finishDrawingPlacement,
      getCanvasPoint,
      handleCommitReplayCut,
      isMobileViewport,
      layout,
      magnetEnabled,
      measureOverlay,
      projectedDrawings,
      quickTextEditor,
      replayPhase,
      selectedDrawingId,
      stepSeconds,
      updateActiveDrawings,
      viewport,
    ]
  );

  // --- 11. Fare Hareketi (MouseMove) ---
  const handleCanvasMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (displayCandles.length === 0) return;
      const { x, y } = getCanvasPoint(e);
      const { minPrice, maxPrice } = computeVisiblePriceRange(
        displayCandles,
        viewport,
        layout.mainPane.width
      );

      const inMain =
        layout.mainPane.height > 4 &&
        x >= 0 &&
        x <= layout.mainPane.width &&
        y >= 0 &&
        y <= layout.mainPane.height;
      const hoveredSubPane =
        !inMain && x >= 0 && x <= layout.mainPane.width
          ? layout.subPanes.find(
              (p) => p.rect.height > 4 && y >= p.rect.y && y <= p.rect.y + p.rect.height
            ) ?? null
          : null;
      const hoveredPineSubPane =
        !inMain && !hoveredSubPane && x >= 0 && x <= layout.mainPane.width
          ? layout.pineSubPanes.find(
              (p) => p.rect.height > 4 && y >= p.rect.y && y <= p.rect.y + p.rect.height
            ) ?? null
          : null;

      const hoveredIdx = Math.round(
        xToIndex(x, displayCandles.length, viewport, layout.mainPane.width)
      );
      const clampedHoverIdx =
        hoveredIdx >= 0 && hoveredIdx < displayCandles.length ? hoveredIdx : null;

      setCrosshair({
        visible: x < layout.mainPane.width && y < layout.height - layout.timeAxisHeight,
        x,
        y,
        hoveredIndex: clampedHoverIdx,
        hoveredPrice: inMain
          ? yToPrice(y, minPrice, maxPrice, layout.mainPane, viewport.logScale)
          : null,
        activePane: inMain
          ? 'main'
          : hoveredSubPane
            ? hoveredSubPane.id
            : hoveredPineSubPane
              ? `pine:${hoveredPineSubPane.scriptId}`
              : null,
      });

      const interaction = interactionRef.current;

      // Çubuk Tekrarı kesim noktası seçiliyken fare altındaki mumu canlı olarak vurgula
      if (replayPhase === 'selecting' && interaction.kind === 'idle') {
        if (inMain && clampedHoverIdx !== null) {
          const minIdx = Math.min(REPLAY_MIN_VISIBLE_BARS, Math.max(0, displayCandles.length - 1));
          const maxIdx =
            displayCandles.length > minIdx + 1
              ? displayCandles.length - 2
              : Math.max(0, displayCandles.length - 1);
          setReplayHoverIndex(Math.max(minIdx, Math.min(maxIdx, clampedHoverIdx)));
          setCursorStyle('col-resize');
        } else {
          setReplayHoverIndex(null);
          if (x >= layout.mainPane.width && y < layout.mainPane.height) {
            setCursorStyle('ns-resize');
          } else if (y >= layout.height - layout.timeAxisHeight && x < layout.mainPane.width) {
            setCursorStyle('ew-resize');
          } else {
            setCursorStyle('crosshair');
          }
        }
        return;
      }

      const needsMagnet =
        magnetEnabled &&
        inMain &&
        activeTool !== DrawingToolType.BRUSH &&
        (activeTool !== DrawingToolType.SELECT ||
          (interaction.kind === 'drag_drawing' && interaction.handleId !== null) ||
          interaction.kind === 'measure');

      const snapped = needsMagnet
        ? resolveChartPointWithMagnet(
            x,
            y,
            displayCandles,
            viewport,
            layout,
            minPrice,
            maxPrice,
            true
          )
        : null;
      setMagnetSnap(snapped);

      if (interaction.kind === 'pan') {
        const dx = x - interaction.startX;
        // TradingView kaydırma yönü: Fareyi sağa sürüklemek mumları sağa taşır (geçmişi açar -> rightOffset azalır).
        const deltaBars = -dx / viewport.candleSpacing;
        const nextOffset = clampRightOffset(
          interaction.initialRightOffset + deltaBars,
          displayCandles.length,
          layout.mainPane.width,
          viewport.candleSpacing
        );

        if (!viewport.autoScale) {
          const dy = y - interaction.startY;
          const pricePerPx =
            (interaction.initialMaxPrice - interaction.initialMinPrice) /
            Math.max(1, layout.mainPane.height);
          const priceDelta = dy * pricePerPx;
          setViewport((prev) => ({
            ...prev,
            rightOffset: nextOffset,
            manualMinPrice: Math.max(0.01, interaction.initialMinPrice + priceDelta),
            manualMaxPrice: Math.max(0.05, interaction.initialMaxPrice + priceDelta),
          }));
        } else {
          setViewport((prev) => ({ ...prev, rightOffset: nextOffset }));
        }
        return;
      }

      if (interaction.kind === 'scale_price') {
        const dy = y - interaction.startY;
        const scaleFactor = Math.exp(dy * CHART_LIMITS.AXIS_DRAG_SENSITIVITY);
        const center = (interaction.initialMinPrice + interaction.initialMaxPrice) / 2;
        const halfSpan =
          ((interaction.initialMaxPrice - interaction.initialMinPrice) / 2) * scaleFactor;
        const clampedHalf = Math.max(center * 0.004, Math.min(center * 4, halfSpan));
        setViewport((prev) => ({
          ...prev,
          autoScale: false,
          manualMinPrice: Math.max(0.01, center - clampedHalf),
          manualMaxPrice: center + clampedHalf,
        }));
        return;
      }

      if (interaction.kind === 'scale_time') {
        const dx = interaction.startX - x;
        const factor = Math.exp(dx * CHART_LIMITS.AXIS_DRAG_SENSITIVITY);
        const nextSpacing = Math.max(
          CHART_LIMITS.MIN_CANDLE_SPACING,
          Math.min(CHART_LIMITS.MAX_CANDLE_SPACING, interaction.initialSpacing * factor)
        );
        setViewport((prev) => ({ ...prev, candleSpacing: nextSpacing }));
        return;
      }

      if (interaction.kind === 'measure') {
        const targetPt: ChartPoint = snapped
          ? snapped.point
          : {
              index: xToIndex(x, displayCandles.length, viewport, layout.mainPane.width),
              price: yToPrice(y, minPrice, maxPrice, layout.mainPane, viewport.logScale),
            };
        setMeasureOverlay({ p1: interaction.anchor, p2: targetPt });
        return;
      }

      if (interaction.kind === 'brush') {
        const pt: ChartPoint = {
          index: xToIndex(x, displayCandles.length, viewport, layout.mainPane.width),
          price: yToPrice(y, minPrice, maxPrice, layout.mainPane, viewport.logScale),
        };
        const lastPt = interaction.points[interaction.points.length - 1];
        const distPx = lastPt
          ? Math.hypot(
              indexToX(pt.index, displayCandles.length, viewport, layout.mainPane.width) -
                indexToX(lastPt.index, displayCandles.length, viewport, layout.mainPane.width),
              priceToY(pt.price, minPrice, maxPrice, layout.mainPane, viewport.logScale) -
                priceToY(lastPt.price, minPrice, maxPrice, layout.mainPane, viewport.logScale)
            )
          : 99;
        if (distPx >= 3) {
          interaction.points.push(pt);
          setDraftDrawing({
            id: '__draft__',
            type: DrawingToolType.BRUSH,
            points: [...interaction.points],
            color: DEFAULT_TOOL_COLOR[DrawingToolType.BRUSH],
            lineWidth: 2,
            lineStyle: LineStyle.SOLID,
          });
        }
        return;
      }

      if (interaction.kind === 'drag_drawing') {
        interactionRef.current = { ...interaction, hasMoved: true };
        const rawPoint: ChartPoint = snapped
          ? snapped.point
          : {
              index: xToIndex(x, displayCandles.length, viewport, layout.mainPane.width),
              price: yToPrice(y, minPrice, maxPrice, layout.mainPane, viewport.logScale),
            };

        if (interaction.handleId) {
          let adjustedPoint = rawPoint;
          if (
            (interaction.originalDrawing.type === DrawingToolType.TRENDLINE ||
              interaction.originalDrawing.type === DrawingToolType.RAY) &&
            e.shiftKey
          ) {
            const fixedOrigin =
              interaction.handleId === 'p1'
                ? interaction.originalDrawing.p2
                : interaction.originalDrawing.p1;
            adjustedPoint = applyShiftAngleLock(
              fixedOrigin,
              rawPoint,
              displayCandles.length,
              viewport,
              layout,
              minPrice,
              maxPrice
            );
          }

          const updated = stampDrawingTimestamps(
            updateDrawingHandle(
              interaction.originalDrawing,
              interaction.handleId,
              adjustedPoint
            ),
            displayCandles,
            stepSeconds
          );
          updateActiveDrawings((prev) =>
            prev.map((d) => (d.id === interaction.drawingId ? updated : d))
          );
        } else {
          const deltaIndex =
            xToIndex(x, displayCandles.length, viewport, layout.mainPane.width) -
            interaction.startPoint.index;
          const deltaPrice =
            yToPrice(y, minPrice, maxPrice, layout.mainPane, viewport.logScale) -
            interaction.startPoint.price;
          const moved = stampDrawingTimestamps(
            translateDrawing(interaction.originalDrawing, deltaIndex, deltaPrice),
            displayCandles,
            stepSeconds
          );
          updateActiveDrawings((prev) =>
            prev.map((d) => (d.id === interaction.drawingId ? moved : d))
          );
        }
        return;
      }

      if (interaction.kind === 'creating') {
        const currentPoint: ChartPoint = snapped
          ? snapped.point
          : {
              index: xToIndex(x, displayCandles.length, viewport, layout.mainPane.width),
              price: yToPrice(y, minPrice, maxPrice, layout.mainPane, viewport.logScale),
            };

        if (
          interaction.tool === DrawingToolType.CHANNEL &&
          interaction.step === 2 &&
          interaction.anchor2
        ) {
          const basePriceAtX = interpolateLinePrice(
            interaction.anchor1,
            interaction.anchor2,
            currentPoint.index
          );
          const offset = currentPoint.price - basePriceAtX;
          setDraftDrawing(
            buildDraftForTool(
              DrawingToolType.CHANNEL,
              interaction.anchor1,
              interaction.anchor2,
              offset
            )
          );
        } else {
          const lockedPoint =
            (interaction.tool === DrawingToolType.TRENDLINE ||
              interaction.tool === DrawingToolType.RAY ||
              interaction.tool === DrawingToolType.CHANNEL) &&
            e.shiftKey
              ? applyShiftAngleLock(
                  interaction.anchor1,
                  currentPoint,
                  displayCandles.length,
                  viewport,
                  layout,
                  minPrice,
                  maxPrice
                )
              : currentPoint;
          setDraftDrawing(buildDraftForTool(interaction.tool, interaction.anchor1, lockedPoint));
        }
        return;
      }

      if (x >= layout.mainPane.width && y < layout.mainPane.height) {
        setCursorStyle('ns-resize');
      } else if (y >= layout.height - layout.timeAxisHeight && x < layout.mainPane.width) {
        setCursorStyle('ew-resize');
      } else if (activeTool === DrawingToolType.SELECT && inMain && drawingsVisible) {
        const hoverHit = hitTestDrawings(
          x,
          y,
          projectedDrawings,
          selectedDrawingId,
          displayCandles.length,
          viewport,
          layout,
          minPrice,
          maxPrice
        );
        setCursorStyle(
          hoverHit ? (drawingsLocked ? 'default' : hoverHit.handle ? 'pointer' : 'move') : 'crosshair'
        );
      } else {
        setCursorStyle('crosshair');
      }
    },
    [
      activeTool,
      buildDraftForTool,
      displayCandles,
      drawingsLocked,
      drawingsVisible,
      getCanvasPoint,
      layout,
      magnetEnabled,
      projectedDrawings,
      replayPhase,
      selectedDrawingId,
      stepSeconds,
      updateActiveDrawings,
      viewport,
    ]
  );

  // --- 12. Fare Bırakma (MouseUp) ---
  const handleCanvasMouseUp = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const interaction = interactionRef.current;

      if (interaction.kind === 'drag_drawing') {
        if (interaction.hasMoved) {
          setUndoStack((stack) => [
            ...stack.slice(-(CHART_LIMITS.MAX_UNDO_HISTORY - 1)),
            interaction.snapshotBeforeDrag,
          ]);
          setRedoStack([]);
        }
        interactionRef.current = { kind: 'idle' };
        setCursorStyle('crosshair');
        return;
      }

      if (interaction.kind === 'brush') {
        if (interaction.points.length >= 2) {
          const brushObj: DrawingObject = stampDrawingTimestamps(
            {
              id: createUniqueId(),
              type: DrawingToolType.BRUSH,
              points: [...interaction.points],
              color: DEFAULT_TOOL_COLOR[DrawingToolType.BRUSH],
              lineWidth: 2,
              lineStyle: LineStyle.SOLID,
            },
            displayCandles,
            stepSeconds
          );
          commitDrawings((prev) => [...prev, brushObj]);
          setSelectedDrawingId(brushObj.id);
        }
        setDraftDrawing(null);
        interactionRef.current = { kind: 'idle' };
        finishDrawingPlacement();
        return;
      }

      if (interaction.kind === 'measure' && interaction.isPointerDown) {
        const { x, y } = getCanvasPoint(e);
        const dragDist = Math.hypot(x - interaction.startX, y - interaction.startY);
        if (dragDist > 10) {
          interactionRef.current = { kind: 'idle' };
          if (activeTool === DrawingToolType.MEASURE) {
            finishDrawingPlacement();
          }
        } else {
          interactionRef.current = { ...interaction, isPointerDown: false };
        }
        return;
      }

      if (interaction.kind === 'creating' && interaction.isPointerDown) {
        const { x, y } = getCanvasPoint(e);
        const dragDistance = Math.hypot(
          x - interaction.pointerDownX,
          y - interaction.pointerDownY
        );

        if (dragDistance > 10 && displayCandles.length > 0) {
          const { minPrice, maxPrice } = computeVisiblePriceRange(
            displayCandles,
            viewport,
            layout.mainPane.width
          );
          const snapped = resolveChartPointWithMagnet(
            x,
            y,
            displayCandles,
            viewport,
            layout,
            minPrice,
            maxPrice,
            magnetEnabled
          );
          const p2 =
            (interaction.tool === DrawingToolType.TRENDLINE ||
              interaction.tool === DrawingToolType.RAY ||
              interaction.tool === DrawingToolType.CHANNEL) &&
            e.shiftKey
              ? applyShiftAngleLock(
                  interaction.anchor1,
                  snapped.point,
                  displayCandles.length,
                  viewport,
                  layout,
                  minPrice,
                  maxPrice
                )
              : snapped.point;

          if (interaction.tool === DrawingToolType.CHANNEL) {
            interactionRef.current = {
              ...interaction,
              step: 2,
              anchor2: p2,
              isPointerDown: false,
            };
            setDraftDrawing(buildDraftForTool(DrawingToolType.CHANNEL, interaction.anchor1, p2, 0));
            return;
          }

          const created = buildDraftForTool(interaction.tool, interaction.anchor1, p2);
          if (created) {
            const committed: DrawingObject = stampDrawingTimestamps(
              { ...created, id: createUniqueId() },
              displayCandles,
              stepSeconds
            );
            commitDrawings((prev) => [...prev, committed]);
            setSelectedDrawingId(committed.id);
          }
          setDraftDrawing(null);
          interactionRef.current = { kind: 'idle' };
          finishDrawingPlacement();
          return;
        }

        interactionRef.current = { ...interaction, isPointerDown: false };
        return;
      }

      if (interaction.kind !== 'creating' && interaction.kind !== 'measure') {
        interactionRef.current = { kind: 'idle' };
        setCursorStyle(replayPhase === 'selecting' ? 'col-resize' : 'crosshair');
      }
    },
    [
      activeTool,
      buildDraftForTool,
      commitDrawings,
      displayCandles,
      finishDrawingPlacement,
      getCanvasPoint,
      layout,
      magnetEnabled,
      replayPhase,
      stepSeconds,
      viewport,
    ]
  );

  // --- 13. Çift Tıklama ---
  const handleCanvasDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (displayCandles.length === 0) return;
      const { x, y } = getCanvasPoint(e);

      if (x >= layout.mainPane.width) {
        setViewport((prev) => ({ ...prev, autoScale: true }));
        return;
      }

      if (drawingsVisible) {
        const { minPrice, maxPrice } = computeVisiblePriceRange(
          displayCandles,
          viewport,
          layout.mainPane.width
        );
        const hit = hitTestDrawings(
          x,
          y,
          projectedDrawings,
          selectedDrawingId,
          displayCandles.length,
          viewport,
          layout,
          minPrice,
          maxPrice,
          isMobileViewport ? 16 : undefined
        );
        if (hit) {
          const found = projectedDrawings.find((d) => d.id === hit.drawingId);
          if (found) {
            setSelectedDrawingId(found.id);
            setQuickTextEditor(null);
            setTextModalDrawingId(found.id);
          }
        }
      }
    },
    [
      displayCandles,
      drawingsVisible,
      getCanvasPoint,
      isMobileViewport,
      layout,
      projectedDrawings,
      selectedDrawingId,
      viewport,
    ]
  );

  const handleCanvasMouseLeave = useCallback(() => {
    setCrosshair(INITIAL_CROSSHAIR);
    setMagnetSnap(null);
    setReplayHoverIndex(null);
    if (
      interactionRef.current.kind !== 'creating' &&
      interactionRef.current.kind !== 'measure'
    ) {
      interactionRef.current = { kind: 'idle' };
    }
  }, []);

  // --- 14. Mobil Yerel Dokunmatik Jest Motoru (Pinch-Zoom, Pan, Uzun Basma Crosshair, Çift Dokunma, Çizim) ---
  // Mimar Notu: iOS Safari ve Android Chrome'da sayfa yakınlaştırmasını/kaydırmasını engellemek için
  // olay dinleyicileri { passive: false } ile doğrudan canvas elemanına bağlanır.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const LONG_PRESS_MS = 320;
    const LONG_PRESS_MOVE_TOLERANCE_PX = 9;
    const DOUBLE_TAP_MAX_MS = 290;
    const DOUBLE_TAP_MAX_DIST_PX = 28;

    let longPressTimer: number | null = null;
    let touchInspecting = false;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchMovedFar = false;
    let lastTapTime = 0;
    let lastTapX = 0;
    let lastTapY = 0;
    let pinchState: {
      initialDist: number;
      initialSpacing: number;
      anchorIndex: number;
    } | null = null;

    const clearLongPress = () => {
      if (longPressTimer !== null) {
        window.clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    };

    const makeSyntheticMouseEvent = (touch: Touch): React.MouseEvent<HTMLCanvasElement> =>
      ({
        clientX: touch.clientX,
        clientY: touch.clientY,
        button: 0,
        buttons: 1,
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        currentTarget: canvas,
        target: canvas,
        preventDefault: () => {},
        stopPropagation: () => {},
      }) as unknown as React.MouseEvent<HTMLCanvasElement>;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 0) return;
      e.preventDefault();
      setMobileTimeframePopoverOpen(false);
      clearLongPress();

      // A) İki Parmak Pinch-to-Zoom & Eşzamanlı Yatay Kaydırma
      if (e.touches.length === 2) {
        if (touchInspecting) {
          touchInspecting = false;
          setIsTouchInspecting(false);
        }
        interactionRef.current = { kind: 'idle' };
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const rect = canvas.getBoundingClientRect();
        const midX = Math.max(
          0,
          Math.min(layout.mainPane.width, (t1.clientX + t2.clientX) / 2 - rect.left)
        );
        const dist = Math.max(12, Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY));
        pinchState = {
          initialDist: dist,
          initialSpacing: viewport.candleSpacing,
          anchorIndex: xToIndex(midX, displayCandles.length, viewport, layout.mainPane.width),
        };
        return;
      }

      if (e.touches.length !== 1) return;
      pinchState = null;

      const touch = e.touches[0];
      touchStartX = touch.clientX;
      touchStartY = touch.clientY;
      touchMovedFar = false;

      // B) Çift Dokunma Tespiti (Çizim ayarları aç veya oto-ölçeği sıfırla)
      const now = Date.now();
      const tapDist = Math.hypot(touch.clientX - lastTapX, touch.clientY - lastTapY);
      if (now - lastTapTime <= DOUBLE_TAP_MAX_MS && tapDist <= DOUBLE_TAP_MAX_DIST_PX) {
        lastTapTime = 0;
        const synthetic = makeSyntheticMouseEvent(touch);
        handleCanvasDoubleClick(synthetic);
        // Boş grafikte çift dokunma manuel dikey ölçeği de otomatik ölçeğe döndürsün
        if (!viewport.autoScale && activeTool === DrawingToolType.SELECT) {
          setViewport((prev) => ({ ...prev, autoScale: true }));
        }
        return;
      }
      lastTapTime = now;
      lastTapX = touch.clientX;
      lastTapY = touch.clientY;

      // C) Tek Parmak Etkileşimi (Kaydırma, Ölçekleme, Çizim Aracı veya Tutamaç Sürükleme)
      const syntheticDown = makeSyntheticMouseEvent(touch);
      handleCanvasMouseDown(syntheticDown);

      // D) Uzun Basma (320ms): İmleç modunda parmak hareket etmezse TradingView Crosshair İnceleme Modunu aç
      if (activeTool === DrawingToolType.SELECT && interactionRef.current.kind === 'pan') {
        longPressTimer = window.setTimeout(() => {
          if (!touchMovedFar && interactionRef.current.kind === 'pan') {
            touchInspecting = true;
            setIsTouchInspecting(true);
            interactionRef.current = { kind: 'idle' };
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              navigator.vibrate(12);
            }
            handleCanvasMouseMove(syntheticDown);
          }
        }, LONG_PRESS_MS);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 0) return;
      e.preventDefault();

      // A) İki Parmak Pinch-to-Zoom
      if (e.touches.length === 2 && pinchState && displayCandles.length > 0) {
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const rect = canvas.getBoundingClientRect();
        const midX = Math.max(
          0,
          Math.min(layout.mainPane.width, (t1.clientX + t2.clientX) / 2 - rect.left)
        );
        const currentDist = Math.max(
          12,
          Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY)
        );
        const scale = currentDist / pinchState.initialDist;
        const nextSpacing = Math.max(
          CHART_LIMITS.MIN_CANDLE_SPACING,
          Math.min(CHART_LIMITS.MAX_CANDLE_SPACING, pinchState.initialSpacing * scale)
        );
        const anchorIdx = pinchState.anchorIndex;

        setViewport((prev) => {
          const lastIdx = Math.max(0, displayCandles.length - 1);
          const distFromRightBars = (layout.mainPane.width - midX) / nextSpacing;
          const rawRightOffset = anchorIdx - lastIdx + distFromRightBars;
          const clampedOffset = clampRightOffset(
            rawRightOffset,
            displayCandles.length,
            layout.mainPane.width,
            nextSpacing
          );
          return {
            ...prev,
            candleSpacing: nextSpacing,
            rightOffset: clampedOffset,
          };
        });
        return;
      }

      if (e.touches.length !== 1 || pinchState) return;
      const touch = e.touches[0];
      const moveDist = Math.hypot(touch.clientX - touchStartX, touch.clientY - touchStartY);
      if (moveDist > LONG_PRESS_MOVE_TOLERANCE_PX) {
        touchMovedFar = true;
        clearLongPress();
      }

      handleCanvasMouseMove(makeSyntheticMouseEvent(touch));
    };

    const onTouchEnd = (e: TouchEvent) => {
      clearLongPress();

      if (pinchState) {
        if (e.touches.length < 2) {
          pinchState = null;
        }
        return;
      }

      const changed = e.changedTouches[0];
      if (changed) {
        handleCanvasMouseUp(makeSyntheticMouseEvent(changed));
      }

      if (touchInspecting) {
        touchInspecting = false;
        setIsTouchInspecting(false);
        setCrosshair(INITIAL_CROSSHAIR);
        setMagnetSnap(null);
      } else if (activeTool === DrawingToolType.SELECT) {
        // Dokunma bitince ekranda asılı kalan imleç çizgisini temizle
        setCrosshair(INITIAL_CROSSHAIR);
      }
    };

    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd, { passive: false });
    canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });

    return () => {
      clearLongPress();
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [
    activeTool,
    displayCandles.length,
    handleCanvasDoubleClick,
    handleCanvasMouseDown,
    handleCanvasMouseMove,
    handleCanvasMouseUp,
    layout.mainPane.width,
    viewport,
  ]);

  const handleOpenInstallFlow = useCallback(async () => {
    if (pwaInstall.canNativePrompt && !pwaInstall.isIOS) {
      const outcome = await pwaInstall.installApp();
      if (outcome === 'accepted') {
        showShortcutToast('Uygulama ana ekrana eklendi');
        return;
      }
      if (outcome === 'dismissed') return;
    }
    setInstallGuideOpen(true);
  }, [pwaInstall, showShortcutToast]);

  const activeMobileTab: MobileActiveTab = useMemo(() => {
    if (mobileMenuSheetOpen) return 'menu';
    if (indicatorsModalOpen) return 'indicators';
    if (mobileDrawingSheetOpen) return 'drawing';
    if (watchlistOpen && isMobileViewport) return 'watchlist';
    return 'chart';
  }, [
    indicatorsModalOpen,
    isMobileViewport,
    mobileDrawingSheetOpen,
    mobileMenuSheetOpen,
    watchlistOpen,
  ]);

  const handleSelectMobileTab = useCallback((tab: MobileActiveTab) => {
    setMobileTimeframePopoverOpen(false);
    setStockMenuOpen(false);

    if (tab === 'chart') {
      setWatchlistOpen(false);
      setMobileDrawingSheetOpen(false);
      setIndicatorsModalOpen(false);
      setMobileMenuSheetOpen(false);
      return;
    }
    if (tab === 'watchlist') {
      setMobileDrawingSheetOpen(false);
      setIndicatorsModalOpen(false);
      setMobileMenuSheetOpen(false);
      setWatchlistOpen((prev) => !prev);
      return;
    }
    if (tab === 'drawing') {
      setWatchlistOpen(false);
      setIndicatorsModalOpen(false);
      setMobileMenuSheetOpen(false);
      setMobileDrawingSheetOpen((prev) => !prev);
      return;
    }
    if (tab === 'indicators') {
      setWatchlistOpen(false);
      setMobileDrawingSheetOpen(false);
      setMobileMenuSheetOpen(false);
      setIndicatorsModalOpen(true);
      return;
    }
    if (tab === 'menu') {
      setWatchlistOpen(false);
      setMobileDrawingSheetOpen(false);
      setIndicatorsModalOpen(false);
      setMobileMenuSheetOpen((prev) => !prev);
    }
  }, []);

  const activeStepHint = useMemo(() => {
    if (activeTool === DrawingToolType.TRENDLINE) {
      return `Trend Çizgisi (2 · ${altLabel}T): İki nokta seçin veya sürükleyin · Shift: 45° açı kilidi`;
    }
    if (activeTool === DrawingToolType.RAY) {
      return 'Trend Işını (3): Başlangıç noktası ve yönünü belirleyin · Shift: 45° açı kilidi';
    }
    if (activeTool === DrawingToolType.HORIZONTAL) {
      return `Yatay Çizgi (4 · ${altLabel}H): Destek/Direnç seviyesi eklemek için tıklayın`;
    }
    if (activeTool === DrawingToolType.VERTICAL) {
      return `Dikey Çizgi (5 · ${altLabel}V): Tarih işareti koymak için tıklayın`;
    }
    if (activeTool === DrawingToolType.CHANNEL) {
      const isStep2 =
        interactionRef.current.kind === 'creating' && interactionRef.current.step === 2;
      return isStep2
        ? 'Paralel Kanal (2/2): Kanal genişliğini belirlemek için tıklayın'
        : 'Paralel Kanal (6 · 1/2): Taban trend çizgisini çizin';
    }
    if (activeTool === DrawingToolType.FIBONACCI) {
      return `Fibonacci (7 · ${altLabel}F): Tepe ve dip arasında sürükleyin veya iki kez tıklayın`;
    }
    if (activeTool === DrawingToolType.RECTANGLE) {
      return `Arz / Talep Kutusu (8 · ${isMacPlatform ? '⌥⇧R' : 'Alt+Shift+R'}): Bölgenin köşelerini belirlemek için sürükleyin`;
    }
    if (activeTool === DrawingToolType.BRUSH) {
      return 'Fırça (9): Grafik üzerinde serbest çizim yapmak için basılı tutup sürükleyin';
    }
    if (activeTool === DrawingToolType.LONG_POSITION) {
      return 'Alış Pozisyonu · Long R:R (Shift+L): Giriş noktasına tıklayın, TP/SL sürükleyin veya çift tıklayıp R:R hesaplayın';
    }
    if (activeTool === DrawingToolType.SHORT_POSITION) {
      return 'Satış Pozisyonu · Short R:R (Shift+S): Giriş noktasına tıklayın, TP/SL sürükleyin veya çift tıklayıp R:R hesaplayın';
    }
    if (activeTool === DrawingToolType.TEXT) {
      return 'Metin Notu: Not eklemek için grafiğe tıklayın (Herhangi bir çizimi seçip doğrudan yazarak da Hızlı Metin ekleyebilirsiniz)';
    }
    if (activeTool === DrawingToolType.MEASURE) {
      return 'Ölçüm Cetveli (0 · Shift+Tık): Fiyat farkı, % değişim ve bar sayısını ölçün';
    }
    return null;
  }, [activeTool, altLabel, draftDrawing]);

  const drawingTools: ReadonlyArray<{
    readonly tool: DrawingToolType;
    readonly icon: React.ReactNode;
  }> = useMemo(
    () => [
      { tool: DrawingToolType.SELECT, icon: <MousePointer2 className="w-4 h-4" /> },
      { tool: DrawingToolType.TRENDLINE, icon: <TrendingUp className="w-4 h-4" /> },
      { tool: DrawingToolType.RAY, icon: <MoveUpRight className="w-4 h-4" /> },
      { tool: DrawingToolType.HORIZONTAL, icon: <Minus className="w-4 h-4" /> },
      { tool: DrawingToolType.VERTICAL, icon: <VerticalLineIcon className="w-4 h-4" /> },
      { tool: DrawingToolType.CHANNEL, icon: <ParallelChannelIcon className="w-4 h-4" /> },
      { tool: DrawingToolType.FIBONACCI, icon: <AlignJustify className="w-4 h-4" /> },
      { tool: DrawingToolType.RECTANGLE, icon: <Square className="w-4 h-4" /> },
      { tool: DrawingToolType.BRUSH, icon: <Brush className="w-4 h-4" /> },
      { tool: DrawingToolType.LONG_POSITION, icon: <LongRRIcon className="w-4 h-4" /> },
      { tool: DrawingToolType.SHORT_POSITION, icon: <ShortRRIcon className="w-4 h-4" /> },
      { tool: DrawingToolType.TEXT, icon: <Type className="w-4 h-4" /> },
      { tool: DrawingToolType.MEASURE, icon: <Ruler className="w-4 h-4" /> },
    ],
    []
  );

  const activeIndicatorCount = activeIndicators.length;

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      onMouseDown={() => window.focus()}
      className="flex flex-col h-[100dvh] w-full bg-[#131722] text-[#d1d4dc] overflow-hidden outline-none"
    >
      {/* ==================== TRADINGVIEW ÜST ARAÇ ÇUBUĞU ==================== */}
      <header className="shrink-0 bg-[#181c27] md:bg-[#1e222d] border-b border-[#2a2e39] pt-safe pl-safe pr-safe z-30">
        <div className="h-12 md:h-11 px-2.5 md:px-2 flex items-center justify-between gap-2 md:gap-1.5">
        {/* Sol Grup: Sembol · Zaman Dilimi · Grafik Stili · Göstergeler · Tekrar · Geri/İleri · Kaydet */}
        <div className="flex items-center gap-1.5 md:gap-1 min-w-0">
          {/* Çoklu Piyasa Sembol Arama & Seçim Kutusu (BIST · Kripto · Forex · Emtia · ABD · Endeks) */}
          <div className="relative shrink-0" ref={stockDropdownRef}>
            <button
              type="button"
              onClick={() => {
                setMobileTimeframePopoverOpen(false);
                setStockMenuOpen((prev) => !prev);
              }}
              className="flex items-center gap-2 md:gap-1.5 h-9 md:h-8 px-1.5 -ml-1 md:ml-0 md:px-2 rounded-lg md:rounded bg-transparent md:bg-[#131722] active:bg-[#2a2e39]/80 hover:bg-[#2a2e39] border border-transparent md:border-[#2a2e39] text-[#f0f3fa] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Sembol ara: BIST, Kripto, Forex, Emtia, ABD Hisse, Endeks (Klavyeden doğrudan yazabilirsiniz)"
            >
              <SymbolLogo symbol={stockMeta.symbol} meta={stockMeta} size="sm" ringColor="#181c27" />
              {/* Mobil: 2 satırlı kompakt sembol + şirket/piyasa alt başlığı */}
              <div className="flex flex-col items-start text-left md:hidden min-w-0">
                <div className="flex items-center gap-0.5 leading-none">
                  <span className="font-mono font-bold text-[13.5px] tracking-tight text-[#f0f3fa]">
                    {symbol}
                  </span>
                  <ChevronDown className="w-3 h-3 text-[#787b86] shrink-0" />
                </div>
                <span className="text-[10px] leading-tight text-[#787b86] truncate max-w-[104px] mt-0.5">
                  {stockMeta.name}
                </span>
              </div>
              {/* Masaüstü: Tek satırlı TradingView sembol rozeti */}
              <span className="hidden md:inline font-mono font-semibold text-sm tracking-tight">{symbol}</span>
              <span
                className={`px-1 py-0.2 rounded border text-[9px] font-mono hidden xl:inline ${MARKET_CLASS_META[stockMeta.market].badgeClass}`}
              >
                {stockMeta.exchange}
              </span>
              <ChevronDown className="hidden md:block w-3.5 h-3.5 text-[#787b86]" />
            </button>

            {stockMenuOpen && (
              <div className="fixed inset-0 md:inset-auto md:absolute md:left-0 md:top-10 w-full md:w-[430px] md:max-w-[92vw] h-[100dvh] md:h-auto bg-[#1e222d] md:border border-[#2a2e39] md:rounded-md shadow-2xl overflow-hidden z-50 flex flex-col pt-safe pb-safe md:pt-0 md:pb-0">
                {/* Mobil Tam Ekran Arama Başlığı */}
                <div className="md:hidden px-4 py-3 border-b border-[#2a2e39] flex items-center justify-between shrink-0 bg-[#181c27]">
                  <span className="text-[15px] font-semibold text-[#f0f3fa]">Sembol Ara</span>
                  <button
                    type="button"
                    onClick={() => setStockMenuOpen(false)}
                    aria-label="Aramayı kapat"
                    className="w-10 h-10 rounded-lg flex items-center justify-center text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const firstHit = filteredStocks[0];
                    if (stockQuery.trim()) {
                      handleSelectStock(firstHit?.symbol ?? stockQuery, firstHit);
                    }
                  }}
                  className="p-3 md:p-2 border-b border-[#2a2e39] flex items-center gap-2 bg-[#131722] shrink-0"
                >
                  <Search className="w-4 h-4 text-[#787b86] shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={stockQuery}
                    onChange={(e) => setStockQuery(e.target.value)}
                    placeholder="Ara: THYAO, BTC, ALTIN, EURUSD, NVDA..."
                    className="w-full bg-transparent text-base md:text-xs text-[#f0f3fa] placeholder-[#787b86] outline-none font-mono uppercase"
                  />
                  {stockQuery && (
                    <button
                      type="button"
                      onClick={() => setStockQuery('')}
                      className="text-[#787b86] hover:text-[#f0f3fa] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </form>

                {/* Piyasa Kategorisi Sekmeleri (TradingView Sembol Arama Standardı) */}
                <div className="flex items-center gap-1 px-2 py-1.5 border-b border-[#2a2e39] bg-[#181c27] overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setSelectedMarketTab('ALL')}
                    className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      selectedMarketTab === 'ALL'
                        ? 'bg-[#2962ff] text-white'
                        : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                    }`}
                  >
                    Tümü ({DEFAULT_BIST_STOCKS.length})
                  </button>
                  {MARKET_CLASS_ORDER.map((mKey) => {
                    const mMeta = MARKET_CLASS_META[mKey];
                    const active = selectedMarketTab === mKey;
                    return (
                      <button
                        key={mKey}
                        type="button"
                        onClick={() => setSelectedMarketTab(mKey)}
                        className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#2962ff] text-white'
                            : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                        }`}
                      >
                        {mMeta.label}
                      </button>
                    );
                  })}
                </div>

                {stockQuery.trim().length >= 2 &&
                  !filteredStocks.some(
                    (s) => s.symbol === sanitizeBistSymbol(stockQuery)
                  ) && (
                    <button
                      type="button"
                      onClick={() => handleSelectStock(stockQuery)}
                      className="w-full px-3 py-2 text-left text-xs flex items-center justify-between bg-[#2962ff]/15 hover:bg-[#2962ff]/25 text-[#f0f3fa] border-b border-[#2a2e39] cursor-pointer"
                    >
                      <span>
                        <strong className="font-mono">
                          {resolveStockMeta(stockQuery).yahooSymbol}
                        </strong>{' '}
                        enstrümanını canlı aç
                      </span>
                      <span className="text-[11px] text-[#787b86]">Enter</span>
                    </button>
                  )}

                <div className="flex-1 md:flex-none md:max-h-80 overflow-y-auto py-1">
                  {filteredStocks.length === 0 ? (
                    <div className="px-3 py-6 text-center text-xs text-[#787b86]">
                      {isSearchingRemoteStocks ? (
                        <span className="text-[#b2b5be]">
                          Canlı borsa kataloğunda aranıyor...
                        </span>
                      ) : (
                        <>
                          Eşleşen enstrüman bulunamadı. Özel Yahoo kodu (örn.{' '}
                          <span className="font-mono text-[#d1d4dc]">PEPE-USD</span>,{' '}
                          <span className="font-mono text-[#d1d4dc]">KRDMD</span>,{' '}
                          <span className="font-mono text-[#d1d4dc]">USDSEK=X</span>) yazıp Enter’a
                          basabilirsiniz.
                        </>
                      )}
                    </div>
                  ) : (
                    <>
                      {filteredStocks.map((item) => {
                        const isActive = item.symbol === symbol;
                        const mMeta = MARKET_CLASS_META[item.market];
                        return (
                          <button
                            key={`${item.symbol}::${item.market}`}
                            type="button"
                            onClick={() => handleSelectStock(item.symbol, item)}
                            className={`w-full px-4 md:px-3 py-3 md:py-2 min-h-[50px] md:min-h-0 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              isActive
                                ? 'bg-[#2962ff]/20 text-[#f0f3fa]'
                                : 'hover:bg-[#2a2e39] text-[#d1d4dc]'
                            }`}
                          >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <SymbolLogo
                              symbol={item.symbol}
                              meta={item}
                              size="md"
                              ringColor={isActive ? '#1a2744' : '#1e222d'}
                            />
                            <span className="font-mono font-semibold text-xs text-[#f0f3fa] w-16 shrink-0">
                              {item.symbol}
                            </span>
                            <span className="text-[11px] text-[#b2b5be] truncate">{item.name}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] text-[#787b86] hidden sm:inline">
                              {item.sector}
                            </span>
                            <span
                              className={`px-1.5 py-0.2 rounded border text-[9px] font-mono ${mMeta.badgeClass}`}
                            >
                              {item.exchange}
                            </span>
                          </div>
                          </button>
                        );
                      })}
                      {isSearchingRemoteStocks && (
                        <div className="px-3 py-1.5 text-center text-[11px] text-[#787b86] border-t border-[#2a2e39]/60">
                          Diğer eşleşen enstrümanlar aranıyor...
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="h-5 w-px bg-[#2a2e39] shrink-0 hidden md:block" />

          <div className="h-5 w-px bg-[#2a2e39]/75 shrink-0 md:hidden" />

          {/* Mobil Hızlı Zaman Dilimi Seçici (Kompakt Tek Dokunuşlu Açılır Kutu) */}
          <div className="relative md:hidden shrink-0">
            <button
              type="button"
              onClick={() => setMobileTimeframePopoverOpen((prev) => !prev)}
              aria-label="Zaman dilimi seç"
              className="h-7 px-2 rounded-md bg-[#2962ff]/12 active:bg-[#2962ff]/25 border border-[#2962ff]/30 font-mono text-[11px] font-semibold text-[#60a5fa] flex items-center gap-0.5 cursor-pointer"
            >
              <span>{TIMEFRAME_SPECS[timeframe].label}</span>
              {isLoadingData ? (
                <RefreshCw className="w-2.5 h-2.5 animate-spin" />
              ) : (
                <ChevronDown className="w-3 h-3 text-[#60a5fa]/75" />
              )}
            </button>

            {mobileTimeframePopoverOpen && (
              <div className="absolute left-0 top-9 p-1.5 bg-[#1e222d] border border-[#2a2e39] rounded-xl shadow-2xl flex items-center gap-1 z-50">
                {TIMEFRAME_ORDER.map((tf) => {
                  const spec = TIMEFRAME_SPECS[tf];
                  const isSelected = timeframe === tf;
                  return (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => {
                        setTimeframe(tf);
                        setMobileTimeframePopoverOpen(false);
                      }}
                      className={`min-h-[38px] min-w-[40px] px-2 rounded-lg font-mono text-xs font-semibold transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#2962ff] text-white'
                          : 'bg-[#131722] text-[#d1d4dc] active:bg-[#2a2e39]'
                      }`}
                    >
                      {spec.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Zaman Dilimi Seçici (Masaüstü) */}
          <div
            className="hidden md:flex items-center gap-0.5 shrink-0"
            role="group"
            aria-label="Zaman dilimi"
          >
            {TIMEFRAME_ORDER.map((tf) => {
              const spec = TIMEFRAME_SPECS[tf];
              const isSelected = timeframe === tf;
              const isTfLoading = isSelected && isLoadingData;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setTimeframe(tf);
                    canvasRef.current?.focus({ preventScroll: true });
                  }}
                  aria-busy={isTfLoading}
                  className={`h-7 px-2 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 ${
                    isSelected
                      ? 'bg-[#2962ff]/20 text-[#2962ff]'
                      : 'text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                  }`}
                >
                  <span>{spec.label}</span>
                  {isTfLoading && <RefreshCw className="w-2.5 h-2.5 animate-spin shrink-0" />}
                </button>
              );
            })}
          </div>

          <div className="h-5 w-px bg-[#2a2e39] shrink-0 hidden md:block" />

          {/* Grafik Stili Seçici (Mum / İçi Boş / Çizgi / Alan — Masaüstü) */}
          <div className="relative hidden md:block" ref={chartStyleDropdownRef}>
            <button
              type="button"
              onClick={() => setChartStyleMenuOpen((prev) => !prev)}
              title="Grafik stili"
              className={`flex items-center gap-1.5 h-8 px-2 rounded text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                chartStyleMenuOpen
                  ? 'bg-[#2a2e39] text-[#f0f3fa]'
                  : 'text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
              }`}
            >
              <BarChart2 className="w-3.5 h-3.5 text-[#b2b5be]" />
              <span className="hidden xl:inline">{CHART_STYLE_LABELS[chartStyle]}</span>
              <ChevronDown className="w-3 h-3 text-[#787b86]" />
            </button>

            {chartStyleMenuOpen && (
              <div className="absolute left-0 top-10 w-44 bg-[#1e222d] border border-[#2a2e39] rounded-md shadow-2xl py-1 z-50">
                {(Object.values(ChartStyle) as ChartStyle[]).map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => {
                      setChartStyle(style);
                      setChartStyleMenuOpen(false);
                    }}
                    className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                      chartStyle === style
                        ? 'bg-[#2962ff]/20 text-[#f0f3fa]'
                        : 'text-[#d1d4dc] hover:bg-[#2a2e39]'
                    }`}
                  >
                    <span>{CHART_STYLE_LABELS[style]}</span>
                    {chartStyle === style && <Check className="w-3.5 h-3.5 text-[#2962ff]" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="h-5 w-px bg-[#2a2e39] shrink-0 hidden md:block" />

          {/* Teknik Göstergeler (TradingView Katalog Penceresi · / — Masaüstü) */}
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                setIndicatorsModalOpen(true);
              }}
              title="Göstergeler, metrikler ve stratejiler (/)"
              className={`hidden md:flex items-center gap-1.5 h-8 px-2 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                indicatorsModalOpen
                  ? 'bg-[#2a2e39] text-[#f0f3fa]'
                  : 'text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
              }`}
            >
              <LineChart className="w-3.5 h-3.5 text-[#2962ff]" />
              <span className="hidden md:inline">Göstergeler</span>
              <span className="font-mono text-[11px] text-[#787b86]">
                ({activeIndicatorCount})
              </span>
            </button>

            {/* Çubuk Tekrarı (TradingView Bar Replay — Masaüstü) */}
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                handleToggleReplayMode();
              }}
              disabled={candles.length <= REPLAY_MIN_VISIBLE_BARS + 1}
              title={
                replayPhase === 'off'
                  ? 'Çubuk Tekrarı (Bar Replay · Geçmiş mumları adım adım oynat)'
                  : 'Çubuk Tekrarından çık ve canlı grafiğe dön'
              }
              className={`hidden md:flex items-center gap-1.5 h-8 px-2 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
                replayPhase !== 'off'
                  ? 'bg-[#2962ff]/20 text-[#2962ff] border border-[#2962ff]/40'
                  : 'text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
              }`}
            >
              <Rewind className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Tekrar</span>
            </button>

            <div className="h-5 w-px bg-[#2a2e39] shrink-0 hidden lg:block" />

            {/* Geri Al / İleri Al (Undo / Redo) */}
            <div className="hidden lg:flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                title="Geri Al (Ctrl+Z)"
                aria-label="Geri Al"
                className="w-7 h-7 rounded flex items-center justify-center text-[#d1d4dc] hover:bg-[#2a2e39] disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                title={`İleri Al (${isMacPlatform ? '⌘⇧Z' : 'Ctrl+Y'})`}
                aria-label="İleri Al"
                className="w-7 h-7 rounded flex items-center justify-center text-[#d1d4dc] hover:bg-[#2a2e39] disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="h-5 w-px bg-[#2a2e39] shrink-0 hidden md:block" />

            {/* Çizimleri Kaydet & Yedekle (Masaüstü) */}
            <div className="relative hidden md:flex items-center shrink-0" ref={saveDropdownRef}>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleManualSave();
                }}
                title={`Çizimleri kaydet (${cmdLabel}S) · Otomatik kayıt aktif`}
                className="flex items-center gap-1 h-7 pl-1.5 pr-1 rounded-l text-xs text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 text-[#26a69a]" />
                <span className="hidden xl:inline">Kaydet</span>
                {drawings.length > 0 && (
                  <span className="font-mono text-[10px] text-[#787b86]">({drawings.length})</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setSaveMenuOpen((prev) => !prev)}
                title="Kayıt ve JSON yedekleme seçenekleri"
                aria-label="Kayıt seçenekleri"
                className={`h-7 px-1 rounded-r flex items-center justify-center transition-colors cursor-pointer ${
                  saveMenuOpen
                    ? 'bg-[#2a2e39] text-[#f0f3fa]'
                    : 'text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                }`}
              >
                <ChevronDown className="w-3 h-3" />
              </button>

            <input
              ref={backupFileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportWorkspaceFile}
              className="hidden"
            />

            {saveMenuOpen && (
              <div className="absolute left-0 top-9 w-64 bg-[#1e222d] border border-[#2a2e39] rounded-md shadow-2xl py-1.5 z-50 text-xs">
                <div className="px-3 py-1.5 border-b border-[#2a2e39]">
                  <div className="flex items-center justify-between text-[#f0f3fa] font-medium">
                    <span>{symbol} Çizimleri</span>
                    <span className="font-mono text-[11px] text-[#26a69a]">
                      {drawings.length} adet
                    </span>
                  </div>
                  <p className="text-[11px] text-[#787b86] mt-0.5">
                    {lastSavedAt
                      ? `Son kayıt: ${lastSavedAt} · Otomatik kayıt aktif`
                      : 'Tüm çizimler hisse bazında otomatik kaydedilir'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    handleManualSave();
                    setSaveMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left flex items-center justify-between text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Save className="w-3.5 h-3.5 text-[#26a69a]" />
                    Şimdi Kaydet
                  </span>
                  <span className="font-mono text-[10px] text-[#787b86]">{cmdLabel}S</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportWorkspace}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#2962ff]" />
                  <span>Tüm Çizimleri Yedekle (JSON)</span>
                </button>

                <button
                  type="button"
                  onClick={() => backupFileInputRef.current?.click()}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[#f59e0b]" />
                  <span>Yedekten Geri Yükle (JSON)</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Sağ Grup: Mobil Canlı Fiyat · Veri Durumu · Yenile · Kısayollar · Çoklu Düzen · İzleme Listesi */}
        <div className="flex items-center gap-2 md:gap-1 shrink-0">
          {/* Mobil Sağa Hizalı Canlı Fiyat & Yüzde Değişim Bloğu */}
          {hudCandleData && (
            <div className="md:hidden flex flex-col items-end font-mono tabular-nums leading-none shrink-0">
              <span className="text-[13px] font-bold text-[#f0f3fa] tracking-tight">
                {formatAssetPrice(hudCandleData.candle.close, stockMeta.decimals)}
              </span>
              <div className="flex items-center gap-1 mt-0.5">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    dataSource === DataSourceMode.LIVE ? 'bg-[#26a69a]' : 'bg-[#f59e0b]'
                  }`}
                  title={
                    dataSource === DataSourceMode.LIVE
                      ? 'Canlı piyasa verisi'
                      : 'Simülasyon verisi'
                  }
                />
                <span
                  className={`text-[10px] font-semibold ${
                    hudCandleData.change >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'
                  }`}
                >
                  {hudCandleData.changePct >= 0 ? '+' : ''}
                  {hudCandleData.changePct.toFixed(2)}%
                </span>
              </div>
            </div>
          )}

          <div className="h-5 w-px bg-[#2a2e39]/75 shrink-0 md:hidden" />

          <div
            className="hidden sm:flex items-center gap-1 text-xs whitespace-nowrap px-1"
            title={
              dataWarning ??
              'Yahoo Finance API üzerinden gerçek piyasa verisi görüntüleniyor.'
            }
          >
            {dataSource === DataSourceMode.LIVE ? (
              <>
                <Activity className="w-3.5 h-3.5 text-[#26a69a] shrink-0" />
                <span className="font-medium text-[#26a69a] hidden xl:inline">Canlı Veri</span>
              </>
            ) : (
              <>
                <Database className="w-3.5 h-3.5 text-[#f59e0b] shrink-0" />
                <span className="font-medium text-[#f59e0b] hidden xl:inline">
                  Simülasyon
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setRefreshToken((n) => n + 1)}
            disabled={isLoadingData}
            className="flex items-center justify-center w-8 h-8 md:w-7 md:h-7 rounded-lg md:rounded bg-[#131722]/65 md:bg-transparent border border-[#2a2e39]/70 md:border-transparent text-[#b2b5be] md:text-[#d1d4dc] active:bg-[#2a2e39] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors disabled:opacity-50 cursor-pointer"
            title="Canlı piyasa verisini yeniden dene"
            aria-label="Veriyi yenile"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingData ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            className="hidden md:flex items-center gap-1 h-7 px-1.5 rounded text-xs text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Klavye Kısayolları (?)"
            aria-label="Klavye Kısayolları"
          >
            <Keyboard className="w-3.5 h-3.5 text-[#787b86]" />
            <span className="hidden 2xl:inline">Kısayollar</span>
          </button>

          {/* Profesyonel Çoklu Grafik Düzeni Seçici (Masaüstü) */}
          <div className="hidden md:block">
            <LayoutSelectorMenu
              preset={multiChart.preset}
              syncSymbol={multiChart.syncSymbol}
              syncTimeframe={multiChart.syncTimeframe}
              syncCrosshair={multiChart.syncCrosshair}
              syncTimeRange={multiChart.syncTimeRange}
              colSplit={multiChart.colSplit}
              rowSplit={multiChart.rowSplit}
              onSelectPreset={handleSelectLayoutPreset}
              onApplyTemplate={handleApplyMultiChartTemplate}
              onResetSplits={handleResetSplits}
              onToggleSyncSymbol={handleToggleSyncSymbol}
              onToggleSyncTimeframe={handleToggleSyncTimeframe}
              onToggleSyncCrosshair={handleToggleSyncCrosshair}
              onToggleSyncTimeRange={handleToggleSyncTimeRange}
            />
          </div>

          <button
            type="button"
            onClick={() => setWatchlistOpen((prev) => !prev)}
            className={`hidden md:flex items-center justify-center w-8 h-8 rounded transition-colors cursor-pointer ${
              watchlistOpen
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
            }`}
            title="İzleme Listesi Panelini Aç / Kapa"
            aria-label="İzleme Listesi"
          >
            <PanelRight className="w-4 h-4" />
          </button>
        </div>
        </div>
      </header>

      {/* ==================== ANA ÇALIŞMA ALANI ==================== */}
      <div className="flex flex-1 min-h-0 min-w-0 relative">
        {/* SOL TRADINGVIEW ÇİZİM ARAÇLARI MENÜSÜ (Masaüstü — Mobilde Alt Sayfaya Taşınır) */}
        <aside
          className="hidden md:flex w-12 shrink-0 bg-[#1e222d] border-r border-[#2a2e39] py-1.5 flex-col items-center justify-between z-20 overflow-y-auto"
          aria-label="Çizim araçları"
        >
          <div className="flex flex-col items-center gap-0.5">
            {drawingTools.map(({ tool, icon }) => {
              const isSelected = activeTool === tool;
              const badge = TOOL_SHORTCUT_BADGE[tool];
              return (
                <button
                  key={tool}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    interactionRef.current = { kind: 'idle' };
                    setDraftDrawing(null);
                    setActiveTool(tool);
                    canvasRef.current?.focus({ preventScroll: true });
                  }}
                  title={TOOL_LABELS[tool]}
                  aria-label={TOOL_LABELS[tool]}
                  className={`relative w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#2962ff] text-white'
                      : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                  }`}
                >
                  {icon}
                  {badge && (
                    <span
                      className={`absolute right-0.5 bottom-0 font-mono text-[8px] leading-none pointer-events-none ${
                        isSelected ? 'text-white/85' : 'text-[#787b86]'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}

            <div className="w-6 h-px bg-[#2a2e39] my-1" />

            {/* Mıknatıs Modu */}
            <button
              type="button"
              onClick={() => setMagnetEnabled((prev) => !prev)}
              title={`Mıknatıs Modu (M): ${magnetEnabled ? 'Açık (OHLC Yapışma)' : 'Kapalı'}`}
              aria-label="Mıknatıs Modu"
              className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer ${
                magnetEnabled
                  ? 'bg-[#2962ff]/25 text-[#2962ff]'
                  : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
              }`}
            >
              <Magnet className="w-4 h-4" />
            </button>

            {/* Çizim Modunda Kal (Stay in Drawing Mode) */}
            <button
              type="button"
              onClick={() => setStayInDrawingMode((prev) => !prev)}
              title={`Çizim Modunda Kal: ${stayInDrawingMode ? 'Açık (Peş peşe çizim)' : 'Kapalı'}`}
              aria-label="Çizim Modunda Kal"
              className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer ${
                stayInDrawingMode
                  ? 'bg-[#2962ff]/25 text-[#2962ff]'
                  : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
              }`}
            >
              <InfinityIcon className="w-4 h-4" />
            </button>

            {/* Tüm Çizimleri Kilitle */}
            <button
              type="button"
              onClick={() => setDrawingsLocked((prev) => !prev)}
              title={drawingsLocked ? 'Çizim Kilidini Aç' : 'Tüm Çizimleri Kilitle'}
              aria-label="Çizimleri Kilitle"
              className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer ${
                drawingsLocked
                  ? 'bg-[#f59e0b]/20 text-[#f59e0b]'
                  : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
              }`}
            >
              {drawingsLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
            </button>

            {/* Çizimleri Göster / Gizle */}
            <button
              type="button"
              onClick={() => setDrawingsVisible((prev) => !prev)}
              title={drawingsVisible ? 'Çizimleri Gizle' : 'Çizimleri Göster'}
              aria-label="Çizim görünürlüğü"
              className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer ${
                !drawingsVisible
                  ? 'bg-[#2a2e39] text-[#f59e0b]'
                  : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
              }`}
            >
              {drawingsVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            </button>
          </div>

          {/* Alt Kısım: Tüm Çizimleri Temizle */}
          <div className="relative pt-1" ref={clearPopoverRef}>
            <button
              type="button"
              onClick={() => {
                if (drawings.length > 0) setClearConfirmOpen((prev) => !prev);
              }}
              disabled={drawings.length === 0}
              title={`Tüm Çizimleri Temizle (${drawings.length})`}
              aria-label="Tüm çizimleri temizle"
              className="w-8 h-8 rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#ef5350]/20 hover:text-[#ef5350] disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-[#b2b5be] transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>

            {clearConfirmOpen && (
              <div className="fixed left-14 bottom-10 w-60 bg-[#1e222d] border border-[#2a2e39] rounded-md shadow-2xl p-3 z-50">
                <p className="text-xs text-[#f0f3fa] font-medium mb-1">
                  Tüm çizimler temizlensin mi?
                </p>
                <p className="text-[11px] text-[#787b86] mb-3">
                  {symbol} üzerindeki {drawings.length} adet çizim silinecek (Ctrl+Z ile geri
                  alınabilir).
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setClearConfirmOpen(false)}
                    className="px-2.5 py-1 text-xs rounded text-[#d1d4dc] hover:bg-[#2a2e39] cursor-pointer"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="button"
                    onClick={handleClearAllDrawings}
                    className="px-2.5 py-1 text-xs font-medium rounded bg-[#ef5350] text-white hover:bg-[#e53935] cursor-pointer"
                  >
                    Temizle
                  </button>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* ORTA ALAN: ÇOKLU GRAFİK IZGARASI + ALT ARALIK/ÖLÇEK ÇUBUĞU */}
        <div className="flex flex-col flex-1 min-w-0 min-h-0">
          {/* ÇOKLU GRAFİK IZGARASI (Aktif panel her zaman aynı DOM düğümünde kalır; sürüklenebilir bölücüler) */}
          <div
            ref={multiGridRef}
            style={
              visiblePaneCount === 1 || isPaneMaximized
                ? undefined
                : multiChart.preset === '2h'
                  ? {
                      gridTemplateColumns: `${(multiChart.colSplit * 100).toFixed(2)}% 1fr`,
                      gridTemplateRows: '1fr',
                    }
                  : multiChart.preset === '2v'
                    ? {
                        gridTemplateColumns: '1fr',
                        gridTemplateRows: `${(multiChart.rowSplit * 100).toFixed(2)}% 1fr`,
                      }
                    : multiChart.preset === '3h'
                      ? {
                          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                          gridTemplateRows: '1fr',
                        }
                      : multiChart.preset === '6'
                        ? {
                            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                            gridTemplateRows: `${(multiChart.rowSplit * 100).toFixed(2)}% 1fr`,
                          }
                        : {
                            gridTemplateColumns: `${(multiChart.colSplit * 100).toFixed(2)}% 1fr`,
                            gridTemplateRows: `${(multiChart.rowSplit * 100).toFixed(2)}% 1fr`,
                          }
            }
            className={
              visiblePaneCount === 1 || isPaneMaximized
                ? 'flex flex-1 min-w-0 min-h-0 relative'
                : 'flex-1 min-w-0 min-h-0 grid gap-[2px] bg-[#2a2e39] relative'
            }
          >
            {/* AKTİF GRAFİK CANVAS KONTEYNERİ */}
            <main
              ref={containerRef}
              style={
                visiblePaneCount > 1 && !isPaneMaximized
                  ? getPaneGridPlacement(multiChart.preset, safeActivePaneIndex)
                  : undefined
              }
              className={`min-w-0 min-h-0 relative bg-[#131722] overflow-hidden ${
                visiblePaneCount === 1 || isPaneMaximized
                  ? 'flex-1'
                  : 'w-full h-full ring-1 ring-inset ring-[#2962ff]'
              }`}
            >
              {/* ÇOKLU DÜZENDE AKTİF PANEL ÜST VURGU ÇİZGİSİ */}
              {visiblePaneCount > 1 && !isPaneMaximized && (
                <div className="absolute top-0 left-0 right-0 h-[2px] bg-[#2962ff] z-30 pointer-events-none" />
              )}

              {/* ÇOKLU DÜZENDE AKTİF PANELİ BÜYÜT / KÜÇÜLT BUTONU */}
              {visiblePaneCount > 1 && (
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => setIsPaneMaximized((prev) => !prev)}
                  title={
                    isPaneMaximized
                      ? `Çoklu grafik düzenine dön (${isMacPlatform ? '⌥Enter' : 'Alt+Enter'})`
                      : `Aktif grafiği tam ekran büyüt (${isMacPlatform ? '⌥Enter' : 'Alt+Enter'})`
                  }
                  aria-label={isPaneMaximized ? 'Çoklu düzene dön' : 'Aktif grafiği büyüt'}
                  className="absolute top-1.5 right-20 w-6 h-6 rounded bg-[#1e222d]/90 border border-[#2962ff]/50 text-[#60a5fa] hover:bg-[#2962ff] hover:text-white flex items-center justify-center transition-colors z-20 cursor-pointer"
                >
                  {isPaneMaximized ? (
                    <Minimize2 className="w-3 h-3" />
                  ) : (
                    <Maximize2 className="w-3 h-3" />
                  )}
                </button>
              )}

              <canvas
              ref={canvasRef}
              tabIndex={0}
              onMouseEnter={() => {
                const activeEl = document.activeElement as HTMLElement | null;
                if (
                  !activeEl ||
                  (activeEl.tagName !== 'INPUT' &&
                    activeEl.tagName !== 'TEXTAREA' &&
                    !activeEl.isContentEditable)
                ) {
                  window.focus();
                }
              }}
              onMouseDown={(e) => {
                window.focus();
                canvasRef.current?.focus({ preventScroll: true });
                handleCanvasMouseDown(e);
              }}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              onMouseLeave={handleCanvasMouseLeave}
              onDoubleClick={handleCanvasDoubleClick}
              onContextMenu={handleCanvasContextMenu}
              className="outline-none"
              style={{
                width: '100%',
                height: '100%',
                display: 'block',
                cursor: cursorStyle,
                touchAction: 'none',
              }}
            />

            {/* MOBİL UZUN BASMA İNCELEME MODU GÖSTERGESİ */}
            {isTouchInspecting && (
              <div className="md:hidden absolute top-2 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-lg bg-[#2962ff]/90 text-white text-[11px] font-medium shadow-lg pointer-events-none whitespace-nowrap">
                İnceleme Modu · Parmağınızı kaydırın
              </div>
            )}

            {/* MOBİL AKTİF ÇİZİM ARACI YÜZEN KONTROL BANDI */}
            {isMobileViewport && activeTool !== DrawingToolType.SELECT && (
              <div
                onTouchStart={(e) => e.stopPropagation()}
                className="md:hidden absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl bg-[#1e222d]/95 border border-[#2962ff]/60 shadow-2xl"
              >
                <span className="text-xs font-medium text-[#f0f3fa] whitespace-nowrap">
                  {TOOL_LABELS[activeTool].split(' (')[0]}
                </span>
                {undoStack.length > 0 && (
                  <button
                    type="button"
                    onClick={handleUndo}
                    aria-label="Geri Al"
                    className="w-8 h-8 rounded-lg bg-[#131722] text-[#d1d4dc] flex items-center justify-center cursor-pointer"
                  >
                    <Undo2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    interactionRef.current = { kind: 'idle' };
                    setDraftDrawing(null);
                    setActiveTool(DrawingToolType.SELECT);
                  }}
                  className="h-8 px-3 rounded-lg bg-[#2962ff] text-white text-xs font-semibold cursor-pointer"
                >
                  Bitir
                </button>
              </div>
            )}

            {/* SOL ÜST OHLCV VE İNDİKATÖR BİLGİ BANDI (Bir alt panel tam ekran değilse göster) */}
            {hudCandleData && layout.mainPane.height > 4 && (
              <div className="absolute top-1.5 sm:top-2 left-2 sm:left-3 right-14 sm:right-20 pointer-events-none select-none flex flex-col gap-0.5 z-10">
                <div className="flex flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-0.5 text-[10px] sm:text-xs">
                  {/* Mobilde sembol ve zaman dilimi üst çubukta olduğu için tekrar etmeyerek grafiğe alan aç */}
                  <div className={`${replayPhase !== 'off' ? 'flex' : 'hidden md:flex'} items-center gap-1.5`}>
                    {visiblePaneCount > 1 && (
                      <span
                        className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-sm bg-[#2962ff] text-white font-mono text-[10px] font-bold leading-none"
                        title={`Aktif Panel ${safeActivePaneIndex + 1} (${altLabel}${safeActivePaneIndex + 1})`}
                      >
                        {safeActivePaneIndex + 1}
                      </span>
                    )}
                    <SymbolLogo
                      symbol={stockMeta.symbol}
                      meta={stockMeta}
                      size="sm"
                      ringColor="#131722"
                    />
                    <span className="font-semibold text-[#f0f3fa]">{stockMeta.symbol}</span>
                    <span className="text-[#787b86]">·</span>
                    <span className="text-[#b2b5be] hidden sm:inline">{stockMeta.name}</span>
                    <span className="text-[#787b86] hidden sm:inline">·</span>
                    <span className="font-mono text-[#787b86]">
                      {TIMEFRAME_SPECS[timeframe].label}
                    </span>
                    {replayPhase !== 'off' && (
                      <span className="px-1.5 py-0.5 rounded-sm bg-[#2962ff]/20 border border-[#2962ff]/50 font-mono text-[10px] font-semibold tracking-wide text-[#60a5fa]">
                        {replayPhase === 'selecting' ? 'BAŞLANGIÇ SEÇ' : 'TEKRAR MODU'}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center flex-wrap gap-x-2 sm:gap-x-2.5 gap-y-0.5 font-mono tabular-nums text-[10px] sm:text-[12px] bg-[#131722]/70 md:bg-transparent px-1.5 md:px-0 py-0.5 md:py-0 rounded">
                    <span>
                      <span className="text-[#787b86] mr-0.5 sm:mr-1">A</span>
                      <span className={hudCandleData.isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
                        {formatAssetPrice(hudCandleData.candle.open, stockMeta.decimals)}
                      </span>
                    </span>
                    <span>
                      <span className="text-[#787b86] mr-0.5 sm:mr-1">Y</span>
                      <span className={hudCandleData.isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
                        {formatAssetPrice(hudCandleData.candle.high, stockMeta.decimals)}
                      </span>
                    </span>
                    <span>
                      <span className="text-[#787b86] mr-0.5 sm:mr-1">D</span>
                      <span className={hudCandleData.isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
                        {formatAssetPrice(hudCandleData.candle.low, stockMeta.decimals)}
                      </span>
                    </span>
                    <span>
                      <span className="text-[#787b86] mr-0.5 sm:mr-1">K</span>
                      <span className={hudCandleData.isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
                        {formatAssetPrice(hudCandleData.candle.close, stockMeta.decimals)}
                      </span>
                    </span>
                    <span
                      className={`hidden sm:inline font-medium ${
                        hudCandleData.change >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'
                      }`}
                    >
                      {hudCandleData.change >= 0 ? '+' : ''}
                      {formatAssetPrice(hudCandleData.change, stockMeta.decimals)} (
                      {hudCandleData.changePct >= 0 ? '+' : ''}
                      {hudCandleData.changePct.toFixed(2)}%)
                    </span>
                    <span className="text-[#787b86] hidden sm:inline">
                      Hacim{' '}
                      <span className="text-[#d1d4dc]">
                        {hudCandleData.candle.volume > 0
                          ? formatVolumeCompact(hudCandleData.candle.volume)
                          : '—'}
                      </span>
                      {(() => {
                        const hudRvol = indicatorSeries.rvol20[hudCandleData.index];
                        if (hudRvol === null || hudRvol === undefined) return null;
                        const rvolColor =
                          hudRvol >= 2.0
                            ? 'text-[#f59e0b]'
                            : hudRvol >= 1.5
                              ? 'text-[#60a5fa]'
                              : hudRvol >= 0.7
                                ? 'text-[#26a69a]'
                                : 'text-[#787b86]';
                        return (
                          <span
                            title="Göreceli Hacim (Önceki 20 mum ortalamasına oran)"
                            className={`ml-1.5 ${rvolColor}`}
                          >
                            RVOL {hudRvol.toFixed(2).replace('.', ',')}x
                          </span>
                        );
                      })()}
                    </span>
                  </div>
                </div>

                {/* Üst Katman Göstergeleri + Aktif Pine Script Üst Katmanları */}
                {(activeOverlayIndicators.length > 0 || activePineOverlayOutputs.length > 0) && (
                  <div className="flex flex-col items-start gap-0.5 mt-0.5">
                    {activeOverlayIndicators.map((ind) => (
                      <ChartIndicatorLegendRow
                        key={ind.id}
                        indicator={ind}
                        candleIndex={hudCandleData.index}
                        candles={displayCandles}
                        series={indicatorSeries}
                        onToggleVisibility={handleToggleIndicatorVisibility}
                        onRemove={handleRemoveIndicator}
                      />
                    ))}

                    {activePineOverlayOutputs.map((pine) => (
                      <div
                        key={pine.scriptId}
                        onMouseDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="pointer-events-auto group inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-[#131722]/75 hover:bg-[#1e222d]/95 border border-transparent hover:border-[#2a2e39] text-[11px] transition-colors max-w-full overflow-hidden"
                      >
                        <span className="px-1 py-0.2 rounded bg-[#2962ff]/20 text-[#60a5fa] font-mono text-[9px] font-semibold">
                          Pine
                        </span>
                        <span
                          className={
                            pine.visible ? 'text-[#d1d4dc] font-medium' : 'text-[#787b86] line-through'
                          }
                        >
                          {pine.shortTitle}
                        </span>
                        {pine.visible &&
                          pine.plots.slice(0, 3).map((pl) => {
                            const val = pl.values[hudCandleData.index];
                            const col = pl.colors?.[hudCandleData.index] ?? pl.color;
                            return (
                              <span
                                key={pl.id}
                                className="font-mono tabular-nums text-[10px]"
                                style={{ color: col }}
                              >
                                {val !== null && Number.isFinite(val)
                                  ? formatAssetPrice(val, stockMeta.decimals)
                                  : '—'}
                              </span>
                            );
                          })}
                        <div className="inline-flex items-center gap-0.5 ml-1">
                          <button
                            type="button"
                            onClick={() => handleOpenPineScriptInEditor(pine.scriptId)}
                            title="Pine Script kodunu düzenle"
                            className="p-0.5 rounded text-[#787b86] hover:text-[#60a5fa] hover:bg-[#2a2e39] cursor-pointer"
                          >
                            <Code2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTogglePineVisibility(pine.scriptId)}
                            title={pine.visible ? 'Gizle' : 'Göster'}
                            className="p-0.5 rounded text-[#787b86] hover:text-[#f0f3fa] hover:bg-[#2a2e39] cursor-pointer"
                          >
                            {pine.visible ? (
                              <Eye className="w-3 h-3" />
                            ) : (
                              <EyeOff className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemovePineFromChart(pine.scriptId)}
                            title="Grafikten kaldır"
                            className="p-0.5 rounded text-[#787b86] hover:text-[#ef5350] hover:bg-[#ef5350]/15 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ANA FİYAT GRAFİĞİ BÜYÜT / ALT PANELLERİ GERİ YÜKLE KONTROLÜ */}
            {hasAnySubPanes && layout.mainPane.height > 4 && (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                style={{
                  top: '6px',
                  right: `${layout.priceAxisWidth + (visiblePaneCount > 1 ? 34 : 8)}px`,
                }}
                className="absolute z-15 flex items-center gap-0.5 px-1 py-0.5 rounded bg-[#1e222d]/85 border border-[#2a2e39]/90 opacity-60 hover:opacity-100 transition-opacity"
              >
                <button
                  type="button"
                  onClick={() => {
                    setMaximizedSubPaneKey(null);
                    setMainPaneMaximized((prev) => !prev);
                  }}
                  title={
                    mainPaneMaximized
                      ? 'Alt gösterge panellerini geri getir'
                      : 'Ana fiyat grafiğini tam ekran büyüt'
                  }
                  aria-label={mainPaneMaximized ? 'Alt panelleri göster' : 'Ana grafiği büyüt'}
                  className={`p-0.5 rounded transition-colors cursor-pointer ${
                    mainPaneMaximized
                      ? 'text-[#60a5fa] bg-[#2962ff]/20'
                      : 'text-[#787b86] hover:text-[#f0f3fa] hover:bg-[#2a2e39]'
                  }`}
                >
                  {mainPaneMaximized ? (
                    <Minimize2 className="w-3 h-3" />
                  ) : (
                    <Maximize2 className="w-3 h-3" />
                  )}
                </button>
              </div>
            )}

            {/* ALT PANEL GÖSTERGELERİ ETKİLEŞİMLİ LEJANTLARI (Hacim, RSI, MACD, OBV... · Gizle 👁 · Çıkar ×) */}
            {hudCandleData &&
              layout.subPanes.map((pane) =>
                pane.rect.height > 4 ? (
                  <div
                    key={pane.id}
                    className="absolute left-2 z-10 pointer-events-none select-none max-w-[calc(100%-175px)]"
                    style={{ top: `${pane.rect.y + 3}px` }}
                  >
                    <ChartIndicatorLegendRow
                      indicator={{ id: pane.id, visible: pane.visible }}
                      candleIndex={hudCandleData.index}
                      candles={displayCandles}
                      series={indicatorSeries}
                      onToggleVisibility={handleToggleIndicatorVisibility}
                      onRemove={handleRemoveIndicator}
                    />
                  </div>
                ) : null
              )}

            {/* TRADINGVIEW SÜRÜKLENEBİLİR ALT PANEL YATAY AYIRICILARI + PANEL ARAÇ ÇUBUKLARI (RSI / MACD / HACİM / PINE) */}
            {orderedSubPaneEntries.map((entry, orderedIdx) => {
              if (entry.rect.height <= 4) return null;
              const isMax = maximizedSubPaneKey === entry.key;
              const canMoveUp = entry.kind === 'indicator' && orderedIdx > 0;
              const canMoveDown =
                entry.kind === 'indicator' && orderedIdx < layout.subPanes.length - 1;

              return (
                <React.Fragment key={`sub_ctrl_${entry.key}`}>
                  {/* Sürüklenebilir Yatay Ayırıcı Çizgisi (RSI / Alt Paneli Yukarı-Aşağı Büyüt & Küçült) */}
                  {!isMax && entry.rect.y > 0 && (
                    <div
                      role="separator"
                      aria-orientation="horizontal"
                      aria-label="Alt gösterge paneli yüksekliğini ayarla"
                      onMouseDown={(e) => handleStartSubPaneResize(orderedIdx, e)}
                      onDoubleClick={handleResetSubPaneRatios}
                      title="Gösterge panelini yukarı/aşağı sürükleyerek boyutlandır (Çift tık: varsayılana sıfırla)"
                      style={{ top: `${entry.rect.y}px` }}
                      className="group/subsplit absolute left-0 right-0 -translate-y-1/2 h-3 cursor-row-resize z-20 flex items-center"
                    >
                      <div
                        className={`w-full h-[2px] transition-colors ${
                          activeSubPaneSplitterIdx === orderedIdx
                            ? 'bg-[#2962ff]'
                            : 'bg-transparent group-hover/subsplit:bg-[#2962ff]/90'
                        }`}
                      />
                    </div>
                  )}

                  {/* TradingView Sağ Üst Alt Panel Kontrolleri (Yukarı/Aşağı · Daralt · Büyüt · Kapat) */}
                  <div
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    style={{
                      top: `${entry.rect.y + 3}px`,
                      right: `${layout.priceAxisWidth + 8}px`,
                    }}
                    className="absolute z-15 flex items-center gap-0.5 px-1 py-0.5 rounded bg-[#1e222d]/90 border border-[#2a2e39] shadow-sm opacity-75 hover:opacity-100 transition-opacity"
                  >
                    {entry.kind === 'pine' && entry.scriptId && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenPineScriptInEditor(entry.scriptId!)}
                          title="Pine Script kodunu düzenle"
                          className="p-0.5 rounded text-[#787b86] hover:text-[#60a5fa] hover:bg-[#2a2e39] cursor-pointer"
                        >
                          <Code2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTogglePineVisibility(entry.scriptId!)}
                          title={entry.visible ? 'Gizle' : 'Göster'}
                          className="p-0.5 rounded text-[#787b86] hover:text-[#f0f3fa] hover:bg-[#2a2e39] cursor-pointer"
                        >
                          {entry.visible ? (
                            <Eye className="w-3 h-3" />
                          ) : (
                            <EyeOff className="w-3 h-3" />
                          )}
                        </button>
                      </>
                    )}

                    {canMoveUp && entry.indicatorId && !isMax && (
                      <button
                        type="button"
                        onClick={() => handleMoveSubIndicator(entry.indicatorId!, 'up')}
                        title="Paneli yukarı taşı"
                        aria-label="Paneli yukarı taşı"
                        className="p-0.5 rounded text-[#787b86] hover:text-[#f0f3fa] hover:bg-[#2a2e39] cursor-pointer"
                      >
                        <ChevronUp className="w-3 h-3" />
                      </button>
                    )}

                    {canMoveDown && entry.indicatorId && !isMax && (
                      <button
                        type="button"
                        onClick={() => handleMoveSubIndicator(entry.indicatorId!, 'down')}
                        title="Paneli aşağı taşı"
                        aria-label="Paneli aşağı taşı"
                        className="p-0.5 rounded text-[#787b86] hover:text-[#f0f3fa] hover:bg-[#2a2e39] cursor-pointer"
                      >
                        <ChevronDown className="w-3 h-3" />
                      </button>
                    )}

                    {!isMax && (
                      <button
                        type="button"
                        onClick={() => handleToggleCollapseSubPane(entry.key)}
                        title={entry.collapsed ? 'Paneli genişlet' : 'Paneli daralt'}
                        aria-label={entry.collapsed ? 'Paneli genişlet' : 'Paneli daralt'}
                        className={`p-0.5 rounded transition-colors cursor-pointer ${
                          entry.collapsed
                            ? 'text-[#60a5fa] bg-[#2962ff]/20'
                            : 'text-[#787b86] hover:text-[#f0f3fa] hover:bg-[#2a2e39]'
                        }`}
                      >
                        {entry.collapsed ? (
                          <ChevronsUpDown className="w-3 h-3" />
                        ) : (
                          <ChevronsDownUp className="w-3 h-3" />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleToggleMaximizeSubPane(entry.key)}
                      title={isMax ? 'Paneli eski boyutuna döndür' : 'Paneli tam ekran büyüt'}
                      aria-label={isMax ? 'Paneli geri yükle' : 'Paneli büyüt'}
                      className={`p-0.5 rounded transition-colors cursor-pointer ${
                        isMax
                          ? 'text-[#60a5fa] bg-[#2962ff]/25'
                          : 'text-[#787b86] hover:text-[#f0f3fa] hover:bg-[#2a2e39]'
                      }`}
                    >
                      {isMax ? (
                        <Minimize2 className="w-3 h-3" />
                      ) : (
                        <Maximize2 className="w-3 h-3" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (entry.kind === 'indicator' && entry.indicatorId) {
                          handleRemoveIndicator(entry.indicatorId);
                        } else if (entry.kind === 'pine' && entry.scriptId) {
                          handleRemovePineFromChart(entry.scriptId);
                        }
                      }}
                      title="Paneli kapat"
                      aria-label="Paneli kapat"
                      className="p-0.5 rounded text-[#787b86] hover:text-[#ef5350] hover:bg-[#ef5350]/15 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </React.Fragment>
              );
            })}

            {/* SEÇİLİ ÇİZİM YÜZER (FLOATING) ÖZELLEŞTİRME ARAÇ ÇUBUĞU */}
            {/* Mimar Notu: Metin düzenleyici açıkken çakışmayı önlemek için gizlenir; mobilde
                ekran dışına taşmayı engellemek için alt kenara sabitlenir ve sil/ayarlar sağda kilitli kalır. */}
            {selectedDrawing && !quickTextEditor && !textEditor && (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className="absolute bottom-2 left-2 right-2 md:bottom-auto md:top-12 md:left-1/2 md:right-auto md:-translate-x-1/2 md:max-w-[calc(100%-24px)] bg-[#1e222d]/95 backdrop-blur-sm border border-[#2a2e39] rounded-xl md:rounded-md shadow-2xl px-2 py-1.5 flex items-center gap-1.5 md:gap-2 z-20"
                role="toolbar"
                aria-label="Çizim özelleştirme"
              >
                {/* Yatay Kaydırılabilir Stil, R:R ve Metin Araçları Şeridi */}
                <div className="flex-1 min-w-0 flex items-center gap-1.5 md:gap-2 overflow-x-auto no-scrollbar pr-1">
                  <div className="flex items-center gap-1.5 md:gap-1 shrink-0">
                    {DRAWING_COLORS.map((colorHex) => {
                      const isCurrent = selectedDrawing.color === colorHex;
                      return (
                        <button
                          key={colorHex}
                          type="button"
                          onClick={() => updateSelectedDrawing({ color: colorHex })}
                          aria-label={`Renk ${colorHex}`}
                          className={`w-5 h-5 md:w-4 md:h-4 rounded-sm transition-transform cursor-pointer shrink-0 ${
                            isCurrent ? 'ring-2 ring-white scale-110' : 'hover:scale-110'
                          }`}
                          style={{ backgroundColor: colorHex }}
                        />
                      );
                    })}
                  </div>

                  <div className="h-4 w-px bg-[#2a2e39] shrink-0" />

                  {/* Hızlı Metin (T) */}
                  <button
                    type="button"
                    onClick={() => openQuickTextForDrawing(selectedDrawing)}
                    title="Hızlı metin ekle / düzenle (Enter veya doğrudan yazın)"
                    aria-label="Hızlı metin ekle"
                    className={`w-8 h-8 md:w-6 md:h-6 rounded-lg md:rounded flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                      selectedDrawing.type === DrawingToolType.TEXT || selectedDrawing.label?.text
                        ? 'bg-[#2962ff]/20 text-[#f0f3fa] border-b-2 border-[#2962ff]'
                        : 'text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                    }`}
                  >
                    <Type className="w-4 h-4 md:w-3.5 md:h-3.5" />
                  </button>

                  {selectedDrawing.type === DrawingToolType.FIBONACCI && (
                    <>
                      <div className="h-4 w-px bg-[#2a2e39] shrink-0" />
                      <button
                        type="button"
                        onClick={() => {
                          const nextVal = !selectedDrawing.extendRight;
                          handleUpdateFibonacciStyle(
                            selectedDrawing.id,
                            { extendRight: nextVal },
                            true
                          );
                          showShortcutToast(
                            nextVal
                              ? 'Fibonacci çizgileri sağa uzatıldı'
                              : 'Fibonacci sağa uzatma kapatıldı'
                          );
                        }}
                        title="Fibonacci çizgilerini sağa doğru uzat (yeni çizimler için de hatırlanır)"
                        aria-label="Çizgileri sağa uzat"
                        aria-pressed={Boolean(selectedDrawing.extendRight)}
                        className={`h-8 md:h-6 px-2.5 md:px-2 rounded-lg md:rounded text-[11px] flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                          selectedDrawing.extendRight
                            ? 'bg-[#2962ff] text-white'
                            : 'text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                        }`}
                      >
                        <ArrowRightToLine className="w-3.5 h-3.5" />
                        <span>Sağa Uzat</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const nextVal = !selectedDrawing.extendLeft;
                          handleUpdateFibonacciStyle(
                            selectedDrawing.id,
                            { extendLeft: nextVal },
                            true
                          );
                          showShortcutToast(
                            nextVal
                              ? 'Fibonacci çizgileri sola uzatıldı'
                              : 'Fibonacci sola uzatma kapatıldı'
                          );
                        }}
                        title="Fibonacci çizgilerini sola doğru uzat"
                        aria-label="Çizgileri sola uzat"
                        aria-pressed={Boolean(selectedDrawing.extendLeft)}
                        className={`w-8 h-8 md:w-6 md:h-6 rounded-lg md:rounded flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                          selectedDrawing.extendLeft
                            ? 'bg-[#2962ff] text-white'
                            : 'text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                        }`}
                      >
                        <ArrowLeftToLine className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}

                  {(selectedDrawing.type === DrawingToolType.LONG_POSITION ||
                    selectedDrawing.type === DrawingToolType.SHORT_POSITION) && (
                    <>
                      <div className="h-4 w-px bg-[#2a2e39] shrink-0" />
                      <div className="flex items-center gap-0.5 shrink-0">
                        {RR_RATIO_PRESETS.filter((r) => r !== 1.5).map((ratio) => {
                          const risk = Math.abs(
                            selectedDrawing.entryPrice - selectedDrawing.stopPrice
                          );
                          const reward = Math.abs(
                            selectedDrawing.targetPrice - selectedDrawing.entryPrice
                          );
                          const currentRR = risk > 0.0001 ? reward / risk : 0;
                          const isActiveRatio = Math.abs(currentRR - ratio) < 0.04;
                          return (
                            <button
                              key={ratio}
                              type="button"
                              onClick={() => handleApplyPositionRatio(selectedDrawing.id, ratio)}
                              title={`Hedefi 1:${ratio} Risk/Ödül oranına ayarla`}
                              className={`h-8 md:h-6 px-2 md:px-1.5 rounded-lg md:rounded text-[11px] font-mono transition-colors whitespace-nowrap cursor-pointer ${
                                isActiveRatio
                                  ? 'bg-[#2962ff] text-white font-semibold'
                                  : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                              }`}
                            >
                              1:{ratio}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleFlipPositionDirection(selectedDrawing.id)}
                        title="Pozisyon yönünü ters çevir (Long ↔ Short)"
                        aria-label="Long ve Short yönünü ters çevir"
                        className="h-8 md:h-6 px-2 md:px-1.5 rounded-lg md:rounded text-[11px] flex items-center gap-1 text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors whitespace-nowrap cursor-pointer shrink-0"
                      >
                        <ArrowUpDown className="w-3.5 h-3.5 md:w-3 md:h-3" />
                        <span>
                          {selectedDrawing.type === DrawingToolType.LONG_POSITION
                            ? 'Short Yap'
                            : 'Long Yap'}
                        </span>
                      </button>
                    </>
                  )}

                  <div className="h-4 w-px bg-[#2a2e39] shrink-0" />

                  <div className="flex items-center gap-0.5 shrink-0">
                    {STROKE_WIDTHS.map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => updateSelectedDrawing({ lineWidth: w })}
                        title={`Kalınlık ${w}px`}
                        className={`w-7 h-8 md:w-6 md:h-6 rounded-lg md:rounded text-[11px] font-mono flex items-center justify-center transition-colors cursor-pointer ${
                          selectedDrawing.lineWidth === w
                            ? 'bg-[#2962ff] text-white'
                            : 'text-[#b2b5be] hover:bg-[#2a2e39]'
                        }`}
                      >
                        {w}
                      </button>
                    ))}
                  </div>

                  <div className="h-4 w-px bg-[#2a2e39] shrink-0" />

                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedDrawing({
                        lineStyle:
                          selectedDrawing.lineStyle === LineStyle.SOLID
                            ? LineStyle.DASHED
                            : LineStyle.SOLID,
                      })
                    }
                    title="Çizgi stili (Düz / Kesikli)"
                    className="h-8 md:h-6 px-2 rounded-lg md:rounded text-[11px] text-[#d1d4dc] hover:bg-[#2a2e39] transition-colors whitespace-nowrap cursor-pointer shrink-0"
                  >
                    {selectedDrawing.lineStyle === LineStyle.SOLID ? 'Düz' : 'Kesikli'}
                  </button>

                  <button
                    type="button"
                    onClick={() => cloneDrawingById(selectedDrawing.id)}
                    title="Çizimi klonla (veya Ctrl+Sürükle)"
                    aria-label="Çizimi klonla"
                    className="w-8 h-8 md:w-6 md:h-6 rounded-lg md:rounded flex items-center justify-center text-[#d1d4dc] hover:bg-[#2a2e39] cursor-pointer shrink-0"
                  >
                    <Copy className="w-4 h-4 md:w-3.5 md:h-3.5" />
                  </button>
                </div>

                {/* Sabit Sağ Aksiyonlar: Ayarlar · Sil · Seçimi Kaldır (Her Ekran Genişliğinde Erişilebilir) */}
                <div className="flex items-center gap-1 pl-1.5 border-l border-[#2a2e39] shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setQuickTextEditor(null);
                      setTextModalDrawingId(selectedDrawing.id);
                    }}
                    title={
                      selectedDrawing.type === DrawingToolType.FIBONACCI
                        ? 'Fibonacci uzatma, seviye ve metin ayarları (Çift tık)'
                        : selectedDrawing.type === DrawingToolType.LONG_POSITION ||
                            selectedDrawing.type === DrawingToolType.SHORT_POSITION
                          ? 'R:R, Giriş/TP/SL ve Pozisyon Büyüklüğü hesaplayıcısı (Çift tık)'
                          : 'Metin ayarları, hizalama, boyut ve kalın/italik (Çift tık)'
                    }
                    aria-label={
                      selectedDrawing.type === DrawingToolType.FIBONACCI
                        ? 'Fibonacci ayarları'
                        : selectedDrawing.type === DrawingToolType.LONG_POSITION ||
                            selectedDrawing.type === DrawingToolType.SHORT_POSITION
                          ? 'R:R ve Pozisyon ayarları'
                          : 'Metin ayarları'
                    }
                    className="w-8 h-8 md:w-6 md:h-6 rounded-lg md:rounded flex items-center justify-center text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors cursor-pointer"
                  >
                    <Settings2 className="w-4 h-4 md:w-3.5 md:h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteDrawingById(selectedDrawing.id)}
                    title="Çizimi sil (Delete)"
                    aria-label="Çizimi sil"
                    className="w-8 h-8 md:w-6 md:h-6 rounded-lg md:rounded flex items-center justify-center text-[#ef5350] hover:bg-[#ef5350]/20 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4 md:w-3.5 md:h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDrawingId(null)}
                    title="Seçimi kaldır"
                    aria-label="Seçimi kaldır"
                    className="md:hidden w-8 h-8 rounded-lg flex items-center justify-center text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* SAĞ TIK TRADINGVIEW BAĞLAM MENÜSÜ */}
            {contextMenu && (
              <div
                ref={contextMenuRef}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className="absolute w-56 max-w-[calc(100%-16px)] bg-[#1e222d] border border-[#2a2e39] rounded-md shadow-2xl py-1 text-xs z-40"
                style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
              >
                {contextMenu.targetDrawingId ? (
                  <>
                    {(() => {
                      const ctxDrawing = projectedDrawings.find(
                        (d) => d.id === contextMenu.targetDrawingId
                      );
                      if (ctxDrawing?.type === DrawingToolType.FIBONACCI) {
                        return (
                          <>
                            <ContextMenuItem
                              label="Çizgileri Sağa Uzat"
                              shortcut={ctxDrawing.extendRight ? '✓ Açık' : 'Kapalı'}
                              onClick={() => {
                                const nextVal = !ctxDrawing.extendRight;
                                handleUpdateFibonacciStyle(
                                  ctxDrawing.id,
                                  { extendRight: nextVal },
                                  true
                                );
                                showShortcutToast(
                                  nextVal
                                    ? 'Fibonacci çizgileri sağa uzatıldı'
                                    : 'Fibonacci sağa uzatma kapatıldı'
                                );
                                setContextMenu(null);
                              }}
                            />
                            <ContextMenuItem
                              label="Çizgileri Sola Uzat"
                              shortcut={ctxDrawing.extendLeft ? '✓ Açık' : 'Kapalı'}
                              onClick={() => {
                                const nextVal = !ctxDrawing.extendLeft;
                                handleUpdateFibonacciStyle(
                                  ctxDrawing.id,
                                  { extendLeft: nextVal },
                                  true
                                );
                                showShortcutToast(
                                  nextVal
                                    ? 'Fibonacci çizgileri sola uzatıldı'
                                    : 'Fibonacci sola uzatma kapatıldı'
                                );
                                setContextMenu(null);
                              }}
                            />
                            <div className="my-1 border-t border-[#2a2e39]" />
                          </>
                        );
                      }
                      if (
                        ctxDrawing?.type === DrawingToolType.LONG_POSITION ||
                        ctxDrawing?.type === DrawingToolType.SHORT_POSITION
                      ) {
                        return (
                          <>
                            <ContextMenuItem
                              label="R:R & Pozisyon Hesaplayıcı..."
                              shortcut="Çift Tık"
                              onClick={() => {
                                setTextModalDrawingId(ctxDrawing.id);
                                setContextMenu(null);
                              }}
                            />
                            <ContextMenuItem
                              label="1:2 R:R Hedefi Uygula"
                              shortcut="1:2"
                              onClick={() => {
                                handleApplyPositionRatio(ctxDrawing.id, 2);
                                setContextMenu(null);
                              }}
                            />
                            <ContextMenuItem
                              label="1:3 R:R Hedefi Uygula"
                              shortcut="1:3"
                              onClick={() => {
                                handleApplyPositionRatio(ctxDrawing.id, 3);
                                setContextMenu(null);
                              }}
                            />
                            <ContextMenuItem
                              label={
                                ctxDrawing.type === DrawingToolType.LONG_POSITION
                                  ? 'Satış Pozisyonuna Çevir (Short)'
                                  : 'Alış Pozisyonuna Çevir (Long)'
                              }
                              shortcut="Ters"
                              onClick={() => {
                                handleFlipPositionDirection(ctxDrawing.id);
                                setContextMenu(null);
                              }}
                            />
                            <div className="my-1 border-t border-[#2a2e39]" />
                          </>
                        );
                      }
                      return null;
                    })()}
                    <ContextMenuItem
                      label="Hızlı Metin Ekle / Düzenle"
                      shortcut="Enter"
                      onClick={() => {
                        const found = projectedDrawings.find(
                          (d) => d.id === contextMenu.targetDrawingId
                        );
                        if (found) openQuickTextForDrawing(found);
                        setContextMenu(null);
                      }}
                    />
                    <ContextMenuItem
                      label="Ayarlar (Stil & Metin)..."
                      shortcut="Çift Tık"
                      onClick={() => {
                        setTextModalDrawingId(contextMenu.targetDrawingId!);
                        setContextMenu(null);
                      }}
                    />
                    <div className="my-1 border-t border-[#2a2e39]" />
                    <ContextMenuItem
                      label="Klonla"
                      shortcut="Ctrl+Sürükle"
                      onClick={() => {
                        cloneDrawingById(contextMenu.targetDrawingId!);
                        setContextMenu(null);
                      }}
                    />
                    <ContextMenuItem
                      label="Öne Getir"
                      onClick={() => {
                        reorderDrawing(contextMenu.targetDrawingId!, 'front');
                        setContextMenu(null);
                      }}
                    />
                    <ContextMenuItem
                      label="Arkaya Gönder"
                      onClick={() => {
                        reorderDrawing(contextMenu.targetDrawingId!, 'back');
                        setContextMenu(null);
                      }}
                    />
                    <div className="my-1 border-t border-[#2a2e39]" />
                    <ContextMenuItem
                      label="Sil"
                      shortcut="Delete"
                      danger
                      onClick={() => {
                        deleteDrawingById(contextMenu.targetDrawingId!);
                        setContextMenu(null);
                      }}
                    />
                  </>
                ) : (
                  <>
                    <ContextMenuItem
                      label={`Yatay Çizgi (${stockMeta.currencySymbol}${formatAssetPrice(contextMenu.chartPoint.price, stockMeta.decimals)})`}
                      shortcut="Alt+H"
                      onClick={() => {
                        const hLine: DrawingObject = {
                          id: createUniqueId(),
                          type: DrawingToolType.HORIZONTAL,
                          price: Math.max(0.0001, contextMenu.chartPoint.price),
                          color: DEFAULT_TOOL_COLOR[DrawingToolType.HORIZONTAL],
                          lineWidth: 2,
                          lineStyle: LineStyle.SOLID,
                        };
                        commitDrawings((prev) => [...prev, hLine]);
                        setSelectedDrawingId(hLine.id);
                        setContextMenu(null);
                      }}
                    />
                    <ContextMenuItem
                      label="Dikey Çizgi Ekle"
                      shortcut="Alt+V"
                      onClick={() => {
                        const vLine: DrawingObject = stampDrawingTimestamps(
                          {
                            id: createUniqueId(),
                            type: DrawingToolType.VERTICAL,
                            index: Math.round(contextMenu.chartPoint.index),
                            color: DEFAULT_TOOL_COLOR[DrawingToolType.VERTICAL],
                            lineWidth: 1,
                            lineStyle: LineStyle.DASHED,
                          },
                          displayCandles,
                          stepSeconds
                        );
                        commitDrawings((prev) => [...prev, vLine]);
                        setSelectedDrawingId(vLine.id);
                        setContextMenu(null);
                      }}
                    />
                    <div className="my-1 border-t border-[#2a2e39]" />
                    <ContextMenuItem
                      label="Buradan Çubuk Tekrarı Başlat"
                      onClick={() => {
                        const targetIdx = Math.round(contextMenu.chartPoint.index);
                        handleCommitReplayCut(targetIdx);
                        setContextMenu(null);
                      }}
                    />
                    <ContextMenuItem
                      label="Tarihe Git..."
                      shortcut={isMacPlatform ? '⌥G' : 'Alt+G'}
                      onClick={() => {
                        setGoToDateOpen(true);
                        setContextMenu(null);
                      }}
                    />
                    <ContextMenuItem
                      label="Görünümü Sıfırla"
                      shortcut="Alt+R"
                      onClick={() => {
                        setViewport((prev) => ({
                          ...INITIAL_VIEWPORT,
                          logScale: prev.logScale,
                          percentScale: prev.percentScale,
                        }));
                        setContextMenu(null);
                      }}
                    />
                    <ContextMenuItem
                      label={viewport.logScale ? 'Lineer Ölçeğe Geç' : 'Logaritmik Ölçek'}
                      shortcut="Alt+L"
                      onClick={() => {
                        setViewport((prev) => ({ ...prev, logScale: !prev.logScale }));
                        setContextMenu(null);
                      }}
                    />
                    <ContextMenuItem
                      label={drawingsVisible ? 'Tüm Çizimleri Gizle' : 'Tüm Çizimleri Göster'}
                      onClick={() => {
                        setDrawingsVisible((prev) => !prev);
                        setContextMenu(null);
                      }}
                    />
                  </>
                )}
              </div>
            )}

            {/* ÇİZİM ÜZERİNDE HIZLI METİN SATIR İÇİ DÜZENLEYİCİ (TradingView "|Metin ekle") */}
            {quickTextEditor && (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className="absolute bg-[#1e222d] border border-[#2962ff] rounded-xl md:rounded-md shadow-2xl p-2 md:p-1.5 flex items-center gap-1.5 z-30"
                style={
                  isMobileViewport
                    ? { left: '8px', right: '8px', top: '8px' }
                    : {
                        left: `${Math.max(8, Math.min(Math.max(8, layout.mainPane.width - 310), quickTextEditor.screenX))}px`,
                        top: `${Math.max(8, quickTextEditor.screenY)}px`,
                      }
                }
              >
                <input
                  ref={quickTextInputRef}
                  type="text"
                  value={quickTextEditor.value}
                  onChange={(e) =>
                    setQuickTextEditor((prev) => (prev ? { ...prev, value: e.target.value } : null))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitQuickTextEditor();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setQuickTextEditor(null);
                      canvasRef.current?.focus({ preventScroll: true });
                    }
                  }}
                  placeholder="Metin ekle..."
                  className="flex-1 min-w-0 md:w-44 md:flex-none bg-[#131722] border border-[#2a2e39] rounded-lg md:rounded px-2.5 md:px-2 py-1.5 md:py-1 text-base md:text-xs text-[#f0f3fa] placeholder-[#787b86] outline-none focus:border-[#2962ff]"
                />
                <button
                  type="button"
                  onClick={commitQuickTextEditor}
                  className="h-9 md:h-auto px-3 md:px-2 py-1 rounded-lg md:rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white text-xs font-medium cursor-pointer shrink-0"
                >
                  Tamam
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = quickTextEditor.drawingId;
                    commitQuickTextEditor();
                    setTextModalDrawingId(id);
                  }}
                  title="Detaylı metin ve hizalama ayarları"
                  aria-label="Detaylı ayarlar"
                  className="w-9 h-9 md:w-auto md:h-auto p-1 rounded-lg md:rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer shrink-0"
                >
                  <Settings2 className="w-4 h-4 md:w-3.5 md:h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickTextEditor(null);
                    canvasRef.current?.focus({ preventScroll: true });
                  }}
                  className="w-9 h-9 md:w-auto md:h-auto p-1 rounded-lg md:rounded flex items-center justify-center text-[#787b86] hover:text-[#f0f3fa] cursor-pointer shrink-0"
                  aria-label="İptal"
                >
                  <X className="w-4 h-4 md:w-3.5 md:h-3.5" />
                </button>
              </div>
            )}

            {/* METİN NOTU SATIR İÇİ DÜZENLEYİCİ */}
            {textEditor && (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className="absolute bg-[#1e222d] border border-[#2962ff] rounded-xl md:rounded-md shadow-2xl p-2 flex items-center gap-1.5 z-30"
                style={
                  isMobileViewport
                    ? { left: '8px', right: '8px', top: '8px' }
                    : {
                        left: `${Math.max(8, Math.min(Math.max(8, layout.mainPane.width - 290), textEditor.screenX))}px`,
                        top: `${Math.max(8, textEditor.screenY)}px`,
                      }
                }
              >
                <input
                  ref={textInputRef}
                  type="text"
                  value={textEditor.value}
                  onChange={(e) =>
                    setTextEditor((prev) => (prev ? { ...prev, value: e.target.value } : null))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitTextEditor();
                    } else if (e.key === 'Escape') {
                      setTextEditor(null);
                      canvasRef.current?.focus({ preventScroll: true });
                    }
                  }}
                  placeholder="Grafik notu yazın..."
                  className="flex-1 min-w-0 md:w-44 md:flex-none bg-[#131722] border border-[#2a2e39] rounded-lg md:rounded px-2.5 md:px-2 py-1.5 md:py-1 text-base md:text-xs text-[#f0f3fa] placeholder-[#787b86] outline-none focus:border-[#2962ff]"
                />
                <button
                  type="button"
                  onClick={commitTextEditor}
                  className="h-9 md:h-auto px-3 md:px-2 py-1 rounded-lg md:rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white text-xs font-medium cursor-pointer shrink-0"
                >
                  Kaydet
                </button>
                <button
                  type="button"
                  onClick={() => setTextEditor(null)}
                  className="w-9 h-9 md:w-auto md:h-auto p-1 rounded-lg md:rounded flex items-center justify-center text-[#787b86] hover:text-[#f0f3fa] cursor-pointer shrink-0"
                  aria-label="İptal"
                >
                  <X className="w-4 h-4 md:w-3.5 md:h-3.5" />
                </button>
              </div>
            )}

            {/* ÇUBUK TEKRARI (BAR REPLAY) YÜZEN KONTROL PANELİ */}
            {replayPhase !== 'off' && (
              <ReplayControlBar
                phase={replayPhase}
                currentIndex={replayIndex}
                totalCount={candles.length}
                currentTimestamp={candles[replayIndex]?.time ?? null}
                timeframe={timeframe}
                speed={replaySpeed}
                onStartSelecting={handleStartReplaySelecting}
                onStepBack={handleReplayStepBack}
                onTogglePlay={handleReplayTogglePlay}
                onStepForward={handleReplayStepForward}
                onChangeSpeed={setReplaySpeed}
                onScrubToIndex={handleReplayScrub}
                onRandomPoint={handleReplayRandom}
                onJumpToLive={() => exitReplayMode()}
                onClose={() => exitReplayMode()}
              />
            )}

            {/* ÇİZİM ARACI AKTİFKEN ALT REHBER BİLGİSİ (Sadece Masaüstü; Mobilde Bitir Şeridi Kullanılır) */}
            {activeStepHint && (
              <div className="hidden md:block absolute bottom-9 left-3 bg-[#1e222d]/95 border border-[#2a2e39] rounded px-2.5 py-1 text-[11px] text-[#d1d4dc] pointer-events-none z-10">
                {activeStepHint}
              </div>
            )}

            {/* PINE SCRIPT V6 BİLGİ TABLOLARI (table.new / table.cell / table.merge_cells) */}
            {visiblePineTables.length > 0 && <PineTableOverlay tables={visiblePineTables} />}

            {/* PINE SCRIPT V6 ETİKET ÜZERİNE GELİNCE AYRINTI İPUCU (label.new tooltip) */}
            {hoveredPineLabelTooltip && (
              <div
                style={{
                  left: `${hoveredPineLabelTooltip.screenX}px`,
                  top: `${Math.max(12, hoveredPineLabelTooltip.screenY - 10)}px`,
                }}
                className="absolute -translate-y-full z-25 max-w-[260px] px-2.5 py-1.5 rounded-md bg-[#1e222d]/95 border border-[#363a45] shadow-2xl text-[11px] leading-snug text-[#f0f3fa] whitespace-pre-line pointer-events-none"
              >
                {hoveredPineLabelTooltip.label.tooltip}
              </div>
            )}

            {/* ANLIK KISAYOL GERİ BİLDİRİM BİLGİSİ */}
            {shortcutToast && (
              <div className="absolute bottom-14 md:bottom-9 right-3 md:right-24 max-w-[calc(100%-24px)] bg-[#2962ff] text-white rounded-lg md:rounded px-3 py-1.5 md:py-1 text-xs font-medium shadow-lg pointer-events-none z-20 truncate">
                {shortcutToast}
              </div>
            )}

            {/* ZAMAN DİLİMİ / HİSSE YÜKLEME GÖSTERGESİ */}
            {isLoadingData && (
              <>
                <div
                  className="absolute top-0 left-0 right-0 h-[2px] bg-[#2962ff]/20 overflow-hidden pointer-events-none z-30"
                  aria-hidden="true"
                >
                  <div className="h-full bg-[#2962ff] tv-loading-bar" />
                </div>
                <div
                  role="status"
                  aria-live="polite"
                  className="absolute inset-0 bg-[#131722]/60 backdrop-blur-[1px] flex items-center justify-center z-20"
                >
                  <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-md bg-[#1e222d] border border-[#2a2e39] shadow-2xl text-xs text-[#f0f3fa]">
                    <RefreshCw className="w-4 h-4 animate-spin text-[#2962ff] shrink-0" />
                    <span className="font-mono font-semibold text-[#f0f3fa]">{symbol}</span>
                    <span className="text-[#787b86]">·</span>
                    <span className="font-mono text-[#2962ff] font-medium">
                      {TIMEFRAME_SPECS[timeframe].label}
                    </span>
                    <span className="text-[#d1d4dc]">verileri yükleniyor...</span>
                  </div>
                </div>
              </>
            )}
            </main>

            {/* YARDIMCI ÇOKLU GRAFİK PANELLERİ (8 Düzen: 1×2, 2×1, 1+2, 1/2, 1×3, 2×2, 2×3) */}
            {visiblePaneCount > 1 &&
              !isPaneMaximized &&
              Array.from({ length: visiblePaneCount }, (_, slotIdx) => {
                if (slotIdx === safeActivePaneIndex) return null;
                const paneCfg = multiChart.panes[slotIdx];
                if (!paneCfg) return null;
                const replayCutTs =
                  isReplaySliced && paneCfg.symbol === symbol
                    ? (displayCandles[displayCandles.length - 1]?.time ?? null)
                    : null;

                return (
                  <div
                    key={slotIdx}
                    style={getPaneGridPlacement(multiChart.preset, slotIdx)}
                    className="min-w-0 min-h-0 w-full h-full"
                  >
                    <SecondaryChartPane
                      paneIndex={slotIdx}
                      config={paneCfg}
                      activeIndicators={activeIndicators}
                      drawingsVisible={drawingsVisible}
                      drawingsRevision={drawingsRevision}
                      refreshToken={refreshToken}
                      syncedTimestamp={
                        multiChart.syncCrosshair
                          ? (activePaneHoverTimestamp ?? externalHoverTimestamp)
                          : null
                      }
                      syncedTimeRange={multiChart.syncTimeRange ? syncedTimeRange : null}
                      replayCutTimestamp={replayCutTs}
                      subPaneRatios={workspaceLayout.subPaneRatios}
                      onChangeSubPaneRatios={handleChangeSubPaneRatios}
                      onActivate={handleActivatePane}
                      onChangeSymbol={handleSecondarySymbolChange}
                      onChangeTimeframe={handleSecondaryTimeframeChange}
                      onSwapWithActive={handleSwapPaneWithActive}
                      onMaximizePane={handleMaximizePane}
                      onHoverTimestamp={(ts) => {
                        if (multiChart.syncCrosshair) {
                          setExternalHoverTimestamp(ts);
                        }
                      }}
                      onPublishTimeRange={handlePublishSecondaryTimeRange}
                    />
                  </div>
                );
              })}

            {/* SÜRÜKLENEBİLİR ÇOKLU PANEL BÖLÜCÜLERİ (Yatay / Dikey / 4 Yönlü Merkez) */}
            {visiblePaneCount > 1 && !isPaneMaximized && (
              <>
                {(multiChart.preset === '2h' ||
                  multiChart.preset === '3' ||
                  multiChart.preset === '3t' ||
                  multiChart.preset === '4') && (
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Sütun oranını ayarla"
                    onMouseDown={(e) => handleStartSplitterDrag('col', e)}
                    onDoubleClick={handleResetSplits}
                    title="Panel genişliğini sürükleyerek ayarla (Çift tık: %50 sıfırla)"
                    style={{
                      left: `${(multiChart.colSplit * 100).toFixed(2)}%`,
                      top:
                        multiChart.preset === '3t'
                          ? `${(multiChart.rowSplit * 100).toFixed(2)}%`
                          : '0%',
                      bottom: '0%',
                    }}
                    className="group absolute -translate-x-1/2 w-2.5 z-30 cursor-col-resize flex items-stretch justify-center"
                  >
                    <div
                      className={`w-[2px] h-full transition-colors ${
                        activeSplitterAxis === 'col' || activeSplitterAxis === 'both'
                          ? 'bg-[#2962ff]'
                          : 'bg-transparent group-hover:bg-[#2962ff]/80'
                      }`}
                    />
                  </div>
                )}

                {(multiChart.preset === '2v' ||
                  multiChart.preset === '3' ||
                  multiChart.preset === '3t' ||
                  multiChart.preset === '4' ||
                  multiChart.preset === '6') && (
                  <div
                    role="separator"
                    aria-orientation="horizontal"
                    aria-label="Satır oranını ayarla"
                    onMouseDown={(e) => handleStartSplitterDrag('row', e)}
                    onDoubleClick={handleResetSplits}
                    title="Panel yüksekliğini sürükleyerek ayarla (Çift tık: %50 sıfırla)"
                    style={{
                      top: `${(multiChart.rowSplit * 100).toFixed(2)}%`,
                      left:
                        multiChart.preset === '3'
                          ? `${(multiChart.colSplit * 100).toFixed(2)}%`
                          : '0%',
                      right: '0%',
                    }}
                    className="group absolute -translate-y-1/2 h-2.5 z-30 cursor-row-resize flex items-center justify-stretch"
                  >
                    <div
                      className={`h-[2px] w-full transition-colors ${
                        activeSplitterAxis === 'row' || activeSplitterAxis === 'both'
                          ? 'bg-[#2962ff]'
                          : 'bg-transparent group-hover:bg-[#2962ff]/80'
                      }`}
                    />
                  </div>
                )}

                {multiChart.preset === '4' && (
                  <div
                    role="separator"
                    aria-label="4 paneli birlikte boyutlandır"
                    onMouseDown={(e) => handleStartSplitterDrag('both', e)}
                    onDoubleClick={handleResetSplits}
                    title="4 paneli birlikte boyutlandır (Çift tık: %50 sıfırla)"
                    style={{
                      left: `${(multiChart.colSplit * 100).toFixed(2)}%`,
                      top: `${(multiChart.rowSplit * 100).toFixed(2)}%`,
                    }}
                    className="group absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 z-40 cursor-move flex items-center justify-center"
                  >
                    <div
                      className={`w-2 h-2 rounded-full border transition-all ${
                        activeSplitterAxis === 'both'
                          ? 'bg-[#2962ff] border-white scale-125'
                          : 'bg-[#2a2e39] border-[#787b86]/70 group-hover:bg-[#2962ff] group-hover:border-white group-hover:scale-125'
                      }`}
                    />
                  </div>
                )}
              </>
            )}
          </div>

          {/* ==================== PINE SCRIPT V5 EDİTÖR ÇEKMECESİ ==================== */}
          {pineEditorOpen && (
            <PineEditorDrawer
              scripts={pineScripts}
              activeScriptId={activePineScript?.id ?? ''}
              draftCode={pineDraftCode}
              isDirty={isPineDraftDirty}
              compiledPreview={pineEditorPreview}
              isMacPlatform={isMacPlatform}
              height={pineDrawerHeight}
              onResizeHeight={setPineDrawerHeight}
              onSelectScript={handleSelectPineScript}
              onChangeDraftCode={setPineDraftCode}
              onSaveScript={handleSavePineScript}
              onApplyToChart={handleApplyPineToChart}
              onRemoveFromChart={handleRemovePineFromChart}
              onToggleScriptVisibility={handleTogglePineVisibility}
              onCreateFromTemplate={handleCreatePineFromTemplate}
              onDeleteScript={handleDeletePineScript}
              onClose={() => setPineEditorOpen(false)}
            />
          )}

          {/* ==================== TRADINGVIEW ALT ARALIK & ÖLÇEK ÇUBUĞU (Masaüstü) ==================== */}
          <footer className="hidden md:flex h-7 shrink-0 bg-[#1e222d] border-t border-[#2a2e39] px-3 items-center justify-between gap-2 text-[11px] select-none z-20">
            {/* Sol: Hızlı Tarih Aralığı Butonları + Tarihe Git (⌥G) + Pine Editör (⌥P) */}
            <div className="flex items-center gap-1 min-w-0 overflow-x-auto">
              {BOTTOM_RANGE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handleApplyRangePreset(preset)}
                  className="px-1.5 py-0.5 rounded font-mono text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
              <div className="h-3.5 w-px bg-[#2a2e39] mx-1 shrink-0" />
              <button
                type="button"
                onClick={() => setGoToDateOpen(true)}
                title={`Tarihe git (${isMacPlatform ? '⌥G' : 'Alt+G'})`}
                aria-label="Tarihe git"
                className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5" />
              </button>
              <div className="h-3.5 w-px bg-[#2a2e39] mx-1 shrink-0" />
              <button
                type="button"
                onClick={() => setPineEditorOpen((prev) => !prev)}
                title={`Pine Script v5 Editörünü Aç / Kapat (${isMacPlatform ? '⌥P' : 'Alt+P'})`}
                aria-label="Pine Editör"
                className={`flex items-center gap-1.5 px-2 py-0.5 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  pineEditorOpen
                    ? 'bg-[#2962ff]/20 text-[#60a5fa] font-semibold'
                    : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>Pine Editör</span>
                {compiledPineOutputs.length > 0 && (
                  <span className="px-1 py-0.2 rounded-sm bg-[#26a69a]/20 text-[#26a69a] font-mono text-[9px] font-bold">
                    {compiledPineOutputs.length}
                  </span>
                )}
              </button>
            </div>

            {/* Sağ: İstanbul Saati + Yüzde + Log + Oto Ölçek */}
            <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
              <span className="text-[#787b86] hidden sm:inline">{clockText} (UTC+3)</span>
              <div className="h-3.5 w-px bg-[#2a2e39] hidden sm:block" />

              <button
                type="button"
                onClick={() =>
                  setViewport((prev) => ({ ...prev, percentScale: !prev.percentScale }))
                }
                title="Yüzde Ölçeği (%)"
                className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                  viewport.percentScale
                    ? 'bg-[#2962ff]/20 text-[#2962ff] font-semibold'
                    : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                }`}
              >
                %
              </button>

              <button
                type="button"
                onClick={() => setViewport((prev) => ({ ...prev, logScale: !prev.logScale }))}
                title="Logaritmik Fiyat Ölçeği (Alt+L)"
                className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                  viewport.logScale
                    ? 'bg-[#2962ff]/20 text-[#2962ff] font-semibold'
                    : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                }`}
              >
                log
              </button>

              <button
                type="button"
                onClick={() => setViewport((prev) => ({ ...prev, autoScale: !prev.autoScale }))}
                title="Otomatik Ölçek (Veriyi Ekrana Sığdır)"
                className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                  viewport.autoScale
                    ? 'bg-[#2962ff]/20 text-[#2962ff] font-semibold'
                    : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                }`}
              >
                oto
              </button>
            </div>
          </footer>
        </div>

        {/* SAĞ BOYUTLANDIRILABİLİR KATEGORİLİ İZLEME LİSTESİ (Masaüstünde Yan Panel, Mobilde Alt Sekme Üstü Tam Alan) */}
        {watchlistOpen && (
          <div
            className={
              isMobileViewport
                ? 'absolute inset-0 z-30 bg-[#1e222d] flex flex-col animate-sheet-up'
                : 'flex shrink-0 min-h-0'
            }
          >
            <WatchlistSidebar
              categories={watchlistCategories}
              activeCategoryId={activeCategoryId}
              activeSymbol={symbol}
              activeCandles={detailsCandles}
              activeTimeframe={timeframe}
              isReplayMode={isDetailsReplayMode}
              addPromptTrigger={watchlistAddTrigger}
              width={workspaceLayout.watchlistWidth}
              detailsHeight={workspaceLayout.watchlistDetailsHeight}
              detailsCollapsed={workspaceLayout.watchlistDetailsCollapsed}
              isMobileSheet={isMobileViewport}
              onCloseMobile={() => setWatchlistOpen(false)}
              onResizeWidth={(nextWidth) =>
                setWorkspaceLayout((prev) =>
                  prev.watchlistWidth === nextWidth ? prev : { ...prev, watchlistWidth: nextWidth }
                )
              }
              onResetWidth={() =>
                setWorkspaceLayout((prev) => ({
                  ...prev,
                  watchlistWidth: WORKSPACE_RESIZE_LIMITS.WATCHLIST_DEFAULT_WIDTH,
                }))
              }
              onResizeDetailsHeight={(nextHeight) =>
                setWorkspaceLayout((prev) =>
                  prev.watchlistDetailsHeight === nextHeight
                    ? prev
                    : { ...prev, watchlistDetailsHeight: nextHeight }
                )
              }
              onResetDetailsHeight={() =>
                setWorkspaceLayout((prev) => ({
                  ...prev,
                  watchlistDetailsHeight: WORKSPACE_RESIZE_LIMITS.WATCHLIST_DETAILS_DEFAULT_HEIGHT,
                  watchlistDetailsCollapsed: false,
                }))
              }
              onToggleDetailsCollapsed={() =>
                setWorkspaceLayout((prev) => ({
                  ...prev,
                  watchlistDetailsCollapsed: !prev.watchlistDetailsCollapsed,
                }))
              }
              onSelectCategory={setActiveCategoryId}
              onToggleCollapseCategory={handleToggleCollapseCategory}
              onCreateCategory={handleCreateCategory}
              onRenameCategory={handleRenameCategory}
              onDeleteCategory={handleDeleteCategory}
              onSelectSymbol={(sym) => {
                handleSelectStock(sym);
                if (isMobileViewport) {
                  setWatchlistOpen(false);
                }
              }}
              onAddSymbolToCategory={handleAddSymbolToCategory}
              onRemoveSymbolFromCategory={handleRemoveSymbolFromCategory}
              onMoveSymbolCategory={handleMoveSymbolCategory}
            />
          </div>
        )}
      </div>

      {/* MOBİL BAŞPARMAK ALT NAVİGASYON ÇUBUĞU (TradingView iOS Deneyimi) */}
      <MobileBottomNav
        activeTab={activeMobileTab}
        isDrawingActive={activeTool !== DrawingToolType.SELECT}
        activeIndicatorCount={activeIndicatorCount}
        onSelectTab={handleSelectMobileTab}
      />

      {/* MOBİL ÇİZİM ARAÇLARI ALT SAYFASI */}
      <MobileDrawingSheet
        open={mobileDrawingSheetOpen}
        activeTool={activeTool}
        magnetEnabled={magnetEnabled}
        stayInDrawingMode={stayInDrawingMode}
        lockAllDrawings={drawingsLocked}
        hideAllDrawings={!drawingsVisible}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        drawingCount={drawings.length}
        onSelectTool={(tool) => {
          interactionRef.current = { kind: 'idle' };
          setDraftDrawing(null);
          setActiveTool(tool);
        }}
        onToggleMagnet={() => setMagnetEnabled((prev) => !prev)}
        onToggleStayInMode={() => setStayInDrawingMode((prev) => !prev)}
        onToggleLockAll={() => setDrawingsLocked((prev) => !prev)}
        onToggleHideAll={() => setDrawingsVisible((prev) => !prev)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onClearAll={handleClearAllDrawings}
        onClose={() => setMobileDrawingSheetOpen(false)}
      />

      {/* MOBİL MENÜ & AYARLAR ALT SAYFASI */}
      <MobileMenuSheet
        open={mobileMenuSheetOpen}
        timeframe={timeframe}
        chartStyle={chartStyle}
        logScale={viewport.logScale}
        percentScale={viewport.percentScale}
        autoScale={viewport.autoScale}
        isReplayMode={replayPhase !== 'off'}
        isInstalled={pwaInstall.isInstalled}
        isIOS={pwaInstall.isIOS}
        onSelectTimeframe={setTimeframe}
        onSelectChartStyle={setChartStyle}
        onSelectDateRange={handleApplyRangePreset}
        onToggleLogScale={() => setViewport((prev) => ({ ...prev, logScale: !prev.logScale }))}
        onTogglePercentScale={() =>
          setViewport((prev) => ({ ...prev, percentScale: !prev.percentScale }))
        }
        onResetAutoScale={() => setViewport((prev) => ({ ...prev, autoScale: true }))}
        onOpenGoToDate={() => setGoToDateOpen(true)}
        onToggleReplay={handleToggleReplayMode}
        onOpenPineEditor={() => setPineEditorOpen((prev) => !prev)}
        onForceRefresh={() => setRefreshToken((n) => n + 1)}
        onSaveWorkspace={handleManualSave}
        onExportJson={handleExportWorkspace}
        onImportJson={() => backupFileInputRef.current?.click()}
        onOpenInstallGuide={handleOpenInstallFlow}
        onClose={() => setMobileMenuSheetOpen(false)}
      />

      {/* iPHONE ANA EKRANA EKLE / PWA KURULUM REHBERİ */}
      <IOSInstallGuideModal
        open={installGuideOpen}
        isIOS={pwaInstall.isIOS}
        isIOSSafari={pwaInstall.isIOSSafari}
        canNativePrompt={pwaInstall.canNativePrompt}
        onTriggerNativeInstall={() => {
          void pwaInstall.installApp();
        }}
        onClose={() => setInstallGuideOpen(false)}
      />

      {/* ÇEVRİMDIŞI DURUM BİLDİRİMİ */}
      <OfflineIndicator isOnline={isOnline} />

      {/* GÖSTERGELER, METRİKLER VE STRATEJİLER PENCERESİ */}
      <IndicatorsModal
        open={indicatorsModalOpen}
        activeIndicators={activeIndicators}
        favoriteIndicators={favoriteIndicators}
        onClose={() => setIndicatorsModalOpen(false)}
        onToggleIndicator={handleToggleIndicator}
        onToggleVisibility={handleToggleIndicatorVisibility}
        onRemoveIndicator={handleRemoveIndicator}
        onClearAllIndicators={handleClearAllIndicators}
        onToggleFavorite={handleToggleFavoriteIndicator}
        onOpenInPineEditor={handleOpenIndicatorInPineEditor}
      />

      {/* ÇİZİM STİL & METİN AYARLARI PENCERESİ (TRADINGVIEW STİLİ) */}
      <DrawingTextModal
        drawing={textModalDrawing}
        currencySymbol={stockMeta.currencySymbol}
        priceDecimals={stockMeta.decimals}
        onClose={() => setTextModalDrawingId(null)}
        onSaveLabel={handleSaveDrawingLabel}
        onSaveTextDrawing={handleSaveTextDrawing}
        onSaveFibonacciStyle={(drawingId, style, applyAsDefault) => {
          handleUpdateFibonacciStyle(drawingId, style, applyAsDefault);
          showShortcutToast('Fibonacci ayarları güncellendi');
        }}
        onSavePositionSettings={handleUpdatePositionSettings}
      />

      {/* TARİHE GİT PENCERESİ (TRADINGVIEW ⌥G / ALT+G) */}
      <GoToDateModal
        open={goToDateOpen}
        candles={displayCandles}
        timeframe={timeframe}
        isMacPlatform={isMacPlatform}
        onClose={() => {
          setGoToDateOpen(false);
          canvasRef.current?.focus({ preventScroll: true });
        }}
        onGoToTimestamp={handleGoToTimestamp}
        onGoToRange={handleGoToRange}
      />

      {/* KLAVYE KISAYOLLARI PENCERESİ */}
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}

function interpolateLinePrice(p1: ChartPoint, p2: ChartPoint, targetIndex: number): number {
  const dx = p2.index - p1.index;
  if (Math.abs(dx) < 1e-6) return p1.price;
  const t = (targetIndex - p1.index) / dx;
  return p1.price + t * (p2.price - p1.price);
}

interface LegendValueToken {
  readonly label?: string;
  readonly value: string;
  readonly color: string;
}

function getIndicatorLegendTokens(
  id: IndicatorId,
  idx: number,
  candles: ReadonlyArray<Candle>,
  series: IndicatorSeries
): ReadonlyArray<LegendValueToken> {
  const def = INDICATOR_MAP[id];
  const color = def.color;

  switch (id) {
    case IndicatorId.EMA9: {
      const v = series.ema9[idx];
      return v !== null && v !== undefined ? [{ value: formatTryPrice(v), color }] : [];
    }
    case IndicatorId.EMA20: {
      const v = series.ema20[idx];
      return v !== null && v !== undefined ? [{ value: formatTryPrice(v), color }] : [];
    }
    case IndicatorId.EMA50: {
      const v = series.ema50[idx];
      return v !== null && v !== undefined ? [{ value: formatTryPrice(v), color }] : [];
    }
    case IndicatorId.EMA100: {
      const v = series.ema100[idx];
      return v !== null && v !== undefined ? [{ value: formatTryPrice(v), color }] : [];
    }
    case IndicatorId.SMA200: {
      const v = series.sma200[idx];
      return v !== null && v !== undefined ? [{ value: formatTryPrice(v), color }] : [];
    }
    case IndicatorId.VWAP: {
      const v = series.vwap[idx];
      return v !== null && v !== undefined ? [{ value: formatTryPrice(v), color }] : [];
    }
    case IndicatorId.PSAR: {
      const v = series.psar[idx];
      return v !== null && v !== undefined ? [{ value: formatTryPrice(v), color }] : [];
    }
    case IndicatorId.BOLLINGER: {
      const pt = series.bollinger[idx];
      if (!pt || pt.upper === null || pt.middle === null || pt.lower === null) return [];
      return [
        { label: 'Ü', value: formatTryPrice(pt.upper), color: '#26c6da' },
        { label: 'O', value: formatTryPrice(pt.middle), color: '#fb8c00' },
        { label: 'A', value: formatTryPrice(pt.lower), color: '#26c6da' },
      ];
    }
    case IndicatorId.SUPERTREND: {
      const pt = series.supertrend[idx];
      if (!pt || pt.value === null) return [];
      return [
        {
          value: formatTryPrice(pt.value),
          color: pt.direction === 'up' ? '#26a69a' : '#ef5350',
        },
      ];
    }
    case IndicatorId.ICHIMOKU: {
      const pt = series.ichimoku[idx];
      if (!pt) return [];
      const out: LegendValueToken[] = [];
      if (pt.conversion !== null) out.push({ label: 'T', value: formatTryPrice(pt.conversion), color: '#2962ff' });
      if (pt.base !== null) out.push({ label: 'K', value: formatTryPrice(pt.base), color: '#ef5350' });
      if (pt.spanA !== null) out.push({ label: 'A', value: formatTryPrice(pt.spanA), color: '#26a69a' });
      if (pt.spanB !== null) out.push({ label: 'B', value: formatTryPrice(pt.spanB), color: '#ef5350' });
      return out;
    }
    case IndicatorId.DONCHIAN: {
      const pt = series.donchian[idx];
      if (!pt || pt.upper === null || pt.lower === null) return [];
      return [
        { label: 'Ü', value: formatTryPrice(pt.upper), color: '#60a5fa' },
        { label: 'A', value: formatTryPrice(pt.lower), color: '#60a5fa' },
      ];
    }
    case IndicatorId.FVG: {
      return [{ value: `${series.fvgZones.length} bölge`, color: '#34d399' }];
    }
    case IndicatorId.GOLD_CANDLE: {
      const bar = candles[idx];
      const rvol = series.rvol20[idx];
      if (!bar || rvol === null || rvol === undefined) return [];
      const isGoldBull = bar.close > bar.open && rvol >= INDICATOR_PERIODS.RVOL_EXTREME_THRESHOLD;
      return isGoldBull
        ? [
            { label: 'RVOL', value: `${rvol.toFixed(2).replace('.', ',')}x`, color: '#f5b800' },
            { value: '★ GOLD ▲', color: '#ffe57f' },
          ]
        : [{ label: 'RVOL', value: `${rvol.toFixed(2).replace('.', ',')}x`, color: '#9598a1' }];
    }
    case IndicatorId.GOLD_CANDLE_BEAR: {
      const bar = candles[idx];
      const rvol = series.rvol20[idx];
      if (!bar || rvol === null || rvol === undefined) return [];
      const isGoldBear = bar.close < bar.open && rvol >= INDICATOR_PERIODS.RVOL_EXTREME_THRESHOLD;
      return isGoldBear
        ? [
            { label: 'RVOL', value: `${rvol.toFixed(2).replace('.', ',')}x`, color: '#e040fb' },
            { value: '★ GOLD ▼', color: '#f5b3ff' },
          ]
        : [{ label: 'RVOL', value: `${rvol.toFixed(2).replace('.', ',')}x`, color: '#9598a1' }];
    }
    case IndicatorId.VOLUME: {
      const c = candles[idx];
      if (!c) return [];
      const out: LegendValueToken[] = [
        {
          value: formatVolumeCompact(c.volume),
          color: c.close >= c.open ? '#26a69a' : '#ef5350',
        },
      ];
      const ma = series.volumeMa20[idx];
      if (ma !== null && ma !== undefined) {
        out.push({ label: 'MA', value: formatVolumeCompact(ma), color: '#f59e0b' });
      }
      const rvol = series.rvol20[idx];
      if (rvol !== null && rvol !== undefined) {
        out.push({
          label: 'RVOL',
          value: `${rvol.toFixed(2).replace('.', ',')}x`,
          color: rvol >= 2.0 ? '#f59e0b' : rvol >= 1.5 ? '#60a5fa' : '#9598a1',
        });
      }
      return out;
    }
    case IndicatorId.RVOL: {
      const v = series.rvol20[idx];
      if (v === null || v === undefined) return [];
      const color =
        v >= 2.0 ? '#f59e0b' : v >= 1.5 ? '#60a5fa' : v >= 0.7 ? '#26a69a' : '#9598a1';
      const strength =
        v >= 2.0 ? 'Çok Yüksek' : v >= 1.5 ? 'Yüksek' : v >= 0.7 ? 'Normal' : 'Düşük';
      return [
        { value: `${v.toFixed(2).replace('.', ',')}x`, color },
        { value: strength, color },
      ];
    }
    case IndicatorId.RSI14: {
      const v = series.rsi14[idx];
      if (v === null || v === undefined) return [];
      return [
        {
          value: v.toFixed(2),
          color: v >= 70 ? '#ef5350' : v <= 30 ? '#26a69a' : '#a78bfa',
        },
      ];
    }
    case IndicatorId.MACD: {
      const pt = series.macd[idx];
      if (!pt) return [];
      const out: LegendValueToken[] = [];
      if (pt.macd !== null) out.push({ value: pt.macd.toFixed(2), color: '#2962ff' });
      if (pt.signal !== null) out.push({ label: 'S', value: pt.signal.toFixed(2), color: '#f59e0b' });
      if (pt.histogram !== null) {
        out.push({
          label: 'H',
          value: `${pt.histogram >= 0 ? '+' : ''}${pt.histogram.toFixed(2)}`,
          color: pt.histogram >= 0 ? '#26a69a' : '#ef5350',
        });
      }
      return out;
    }
    case IndicatorId.STOCH_RSI: {
      const pt = series.stochRsi[idx];
      if (!pt) return [];
      const out: LegendValueToken[] = [];
      if (pt.k !== null) out.push({ label: '%K', value: pt.k.toFixed(1), color: '#38bdf8' });
      if (pt.d !== null) out.push({ label: '%D', value: pt.d.toFixed(1), color: '#f59e0b' });
      return out;
    }
    case IndicatorId.OBV: {
      const v = series.obv[idx];
      if (v === null || v === undefined) return [];
      const formatted = v < 0 ? `-${formatVolumeCompact(Math.abs(v))}` : formatVolumeCompact(v);
      return [{ value: formatted, color: '#2dd4bf' }];
    }
    case IndicatorId.ATR14: {
      const v = series.atr14[idx];
      return v !== null && v !== undefined ? [{ value: v.toFixed(2), color: '#f97316' }] : [];
    }
    case IndicatorId.CCI20: {
      const v = series.cci20[idx];
      if (v === null || v === undefined) return [];
      return [
        {
          value: v.toFixed(1),
          color: v >= 100 ? '#ef5350' : v <= -100 ? '#26a69a' : '#06b6d4',
        },
      ];
    }
    case IndicatorId.MFI14: {
      const v = series.mfi14[idx];
      if (v === null || v === undefined) return [];
      return [
        {
          value: v.toFixed(1),
          color: v >= 80 ? '#ef5350' : v <= 20 ? '#26a69a' : '#10b981',
        },
      ];
    }
    case IndicatorId.ADX14: {
      const pt = series.adx14[idx];
      if (!pt) return [];
      const out: LegendValueToken[] = [];
      if (pt.adx !== null) out.push({ value: pt.adx.toFixed(1), color: '#f43f5e' });
      if (pt.pdi !== null) out.push({ label: '+DI', value: pt.pdi.toFixed(1), color: '#26a69a' });
      if (pt.mdi !== null) out.push({ label: '-DI', value: pt.mdi.toFixed(1), color: '#ef5350' });
      return out;
    }
    default:
      return [];
  }
}

interface ChartIndicatorLegendRowProps {
  readonly indicator: ActiveIndicator;
  readonly candleIndex: number;
  readonly candles: ReadonlyArray<Candle>;
  readonly series: IndicatorSeries;
  readonly onToggleVisibility: (id: IndicatorId) => void;
  readonly onRemove: (id: IndicatorId) => void;
}

/**
 * TradingView grafik üzeri etkileşimli gösterge lejantı.
 * Kullanıcı tek tıkla (👁) gizleyebilir veya (×) ile göstergeden anında çıkabilir.
 */
function ChartIndicatorLegendRow({
  indicator,
  candleIndex,
  candles,
  series,
  onToggleVisibility,
  onRemove,
}: ChartIndicatorLegendRowProps) {
  const def = INDICATOR_MAP[indicator.id];
  if (!def) return null;

  const tokens = indicator.visible
    ? getIndicatorLegendTokens(indicator.id, candleIndex, candles, series)
    : [];

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className={`pointer-events-auto inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-[#131722]/75 hover:bg-[#1e222d]/95 border border-transparent hover:border-[#2a2e39] text-[11px] leading-tight transition-colors max-w-full overflow-hidden ${
        indicator.visible ? '' : 'opacity-55'
      }`}
    >
      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: def.color }} />
      <span
        className={`font-medium text-[#d1d4dc] whitespace-nowrap ${
          indicator.visible ? '' : 'line-through'
        }`}
      >
        {def.shortName}
      </span>
      <span className="font-mono text-[10px] text-[#787b86] whitespace-nowrap">
        {def.paramsLabel}
      </span>

      {tokens.length > 0 && (
        <span className="flex items-center gap-1.5 font-mono tabular-nums">
          {tokens.map((tok, i) => (
            <span key={i} className="whitespace-nowrap" style={{ color: tok.color }}>
              {tok.label ? `${tok.label} ` : ''}
              {tok.value}
            </span>
          ))}
        </span>
      )}

      <span className="inline-flex items-center gap-0.5 ml-0.5 pl-1 border-l border-[#2a2e39]/80">
        <button
          type="button"
          onClick={() => onToggleVisibility(indicator.id)}
          title={indicator.visible ? `${def.shortName} gizle` : `${def.shortName} göster`}
          aria-label={indicator.visible ? `${def.shortName} gizle` : `${def.shortName} göster`}
          className="w-4 h-4 rounded flex items-center justify-center text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
        >
          {indicator.visible ? (
            <Eye className="w-3 h-3" />
          ) : (
            <EyeOff className="w-3 h-3 text-[#f59e0b]" />
          )}
        </button>
        <button
          type="button"
          onClick={() => onRemove(indicator.id)}
          title={`${def.shortName} kaldır`}
          aria-label={`${def.shortName} kaldır`}
          className="w-4 h-4 rounded flex items-center justify-center text-[#787b86] hover:bg-[#ef5350]/25 hover:text-[#ef5350] cursor-pointer"
        >
          <X className="w-3 h-3" />
        </button>
      </span>
    </div>
  );
}

interface ContextMenuItemProps {
  readonly label: string;
  readonly shortcut?: string;
  readonly danger?: boolean;
  readonly onClick: () => void;
}

function ContextMenuItem({ label, shortcut, danger, onClick }: ContextMenuItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full px-3 py-1.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
        danger
          ? 'text-[#ef5350] hover:bg-[#ef5350]/15'
          : 'text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
      }`}
    >
      <span className="truncate">{label}</span>
      {shortcut && (
        <span className="font-mono text-[10px] text-[#787b86] shrink-0">{shortcut}</span>
      )}
    </button>
  );
}
