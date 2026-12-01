/**
 * [MODÜL: YEREL DEPOLAMA VE YEDEKLEME SERVİSİ]
 * Amaç: Hisse bazında çizim nesnelerini, aktif/favori göstergeleri, kategorize edilmiş
 * BIST izleme listesini ve son oturum durumunu localStorage üzerinde kalıcılaştırır;
 * ayrıca tüm çalışma alanını JSON olarak dışa/içe aktarma desteği sunar.
 * Mimar Notu: Bozuk JSON veya depolama kotası aşımında sistemin çökmesini engellemek
 * için tüm okuma/yazma işlemleri şema doğrulaması ve try-catch bloklarıyla korunur.
 */

import {
  ACTIVE_INDICATORS_STORAGE_KEY,
  CATEGORY_COLORS,
  DEFAULT_ACTIVE_INDICATORS,
  DEFAULT_FAVORITE_INDICATORS,
  DEFAULT_FIBONACCI_ENABLED_LEVELS,
  DEFAULT_FIBONACCI_STYLE_OPTIONS,
  DEFAULT_MULTICHART_PANES,
  DEFAULT_WATCHLIST_CATEGORIES,
  FAVORITE_INDICATORS_STORAGE_KEY,
  FIBONACCI_LEVELS,
  INDICATOR_STORAGE_KEY,
  MULTICHART_SPLIT_LIMITS,
  MULTICHART_STORAGE_KEY,
  SESSION_STORAGE_KEY,
  STORAGE_PREFIX,
  WATCHLIST_CATEGORIES_STORAGE_KEY,
  WATCHLIST_STORAGE_KEY,
  WORKSPACE_LAYOUT_STORAGE_KEY,
  WORKSPACE_RESIZE_LIMITS,
} from '../constants/market';
import {
  ActiveIndicator,
  ChartLayoutPreset,
  ChartPaneConfig,
  ChartStyle,
  DrawingObject,
  DrawingToolType,
  FibonacciLabelPosition,
  FibonacciStyleOptions,
  IndicatorId,
  LegacyIndicatorConfig,
  MultiChartConfig,
  TimeframeKey,
  WatchlistCategory,
  WorkspaceBackupPayload,
  WorkspaceLayoutDimensions,
} from '../types/chart';

import {
  GOLD_MUM_BEAR_PINE_SCRIPT_ID,
  GOLD_MUM_BEAR_TEMPLATE_ID,
  GOLD_MUM_PINE_SCRIPT_ID,
  GOLD_MUM_TEMPLATE_ID,
  PINE_SCRIPT_TEMPLATES,
} from '../constants/pineTemplates';
import { PineScriptItem } from '../types/pine';

const PINE_GOLD_SEEDED_KEY = 'bist_tv_pine_gold_rvol_seeded_v1';
const PINE_GOLD_BEAR_SEEDED_KEY = 'bist_tv_pine_gold_bear_rvol_seeded_v1';

const PINE_SCRIPTS_STORAGE_KEY = 'bist_tv_pine_scripts_v1';
const FIBONACCI_DEFAULTS_STORAGE_KEY = 'bist_tv_fib_defaults_v1';
const VALID_FIB_RATIOS = new Set<number>(FIBONACCI_LEVELS.map((lvl) => lvl.ratio));
const VALID_DRAWING_TYPES = new Set<string>(Object.values(DrawingToolType));
const VALID_TIMEFRAMES = new Set<string>(Object.values(TimeframeKey));
const VALID_INDICATOR_IDS = new Set<string>(Object.values(IndicatorId));
const VALID_CHART_STYLES = new Set<string>(Object.values(ChartStyle));
const VALID_LAYOUT_PRESETS = new Set<ChartLayoutPreset>([
  '1',
  '2h',
  '2v',
  '3',
  '3t',
  '3h',
  '4',
  '6',
]);

function isValidDrawingObject(item: unknown): item is DrawingObject {
  if (typeof item !== 'object' || item === null) return false;
  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.type === 'string' &&
    VALID_DRAWING_TYPES.has(candidate.type) &&
    typeof candidate.color === 'string' &&
    typeof candidate.lineWidth === 'number'
  );
}

function isValidWatchlistCategory(item: unknown): item is WatchlistCategory {
  if (typeof item !== 'object' || item === null) return false;
  const c = item as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    c.id.length > 0 &&
    typeof c.name === 'string' &&
    c.name.trim().length > 0 &&
    typeof c.color === 'string' &&
    typeof c.collapsed === 'boolean' &&
    Array.isArray(c.symbols)
  );
}

function isValidActiveIndicator(item: unknown): item is ActiveIndicator {
  if (typeof item !== 'object' || item === null) return false;
  const c = item as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    VALID_INDICATOR_IDS.has(c.id) &&
    typeof c.visible === 'boolean'
  );
}

export function loadDrawingsForSymbol(symbol: string): ReadonlyArray<DrawingObject> {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${symbol}`);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      console.warn(`[UYARI] ${symbol} için bozuk çizim kaydı tespit edildi, sıfırlanıyor.`);
      return [];
    }

    return parsed.filter(isValidDrawingObject);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bilinmeyen hata';
    console.warn(`[UYARI] ${symbol} çizimleri okunamadı: ${msg}`);
    return [];
  }
}

export function saveDrawingsForSymbol(
  symbol: string,
  drawings: ReadonlyArray<DrawingObject>
): boolean {
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${symbol}`, JSON.stringify(drawings));
    return true;
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bilinmeyen hata';
    console.error(`[KRİTİK_HATA] ${symbol} çizimleri kaydedilemedi (Depolama kotası?): ${msg}`);
    return false;
  }
}

/** Tüm hisseler için kayıtlı çizimleri tarar (JSON yedekleme için) */
export function loadAllSavedDrawings(): Record<string, ReadonlyArray<DrawingObject>> {
  const result: Record<string, ReadonlyArray<DrawingObject>> = {};
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(STORAGE_PREFIX)) continue;
      const sym = key.slice(STORAGE_PREFIX.length);
      if (!sym) continue;
      const items = loadDrawingsForSymbol(sym);
      if (items.length > 0) {
        result[sym] = items;
      }
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bilinmeyen hata';
    console.warn(`[UYARI] Tüm çizimler taranırken hata oluştu: ${msg}`);
  }
  return result;
}

export function buildWorkspaceBackup(
  watchlistCategories: ReadonlyArray<WatchlistCategory>,
  activeIndicators: ReadonlyArray<ActiveIndicator>,
  favoriteIndicators: ReadonlyArray<IndicatorId>
): WorkspaceBackupPayload {
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    drawingsBySymbol: loadAllSavedDrawings(),
    watchlistCategories,
    activeIndicators,
    favoriteIndicators,
  };
}

export interface ImportedWorkspaceResult {
  readonly drawingsCount: number;
  readonly symbolsCount: number;
  readonly watchlistCategories: ReadonlyArray<WatchlistCategory> | null;
  readonly activeIndicators: ReadonlyArray<ActiveIndicator> | null;
  readonly favoriteIndicators: ReadonlyArray<IndicatorId> | null;
}

export function importWorkspaceBackup(rawJson: string): ImportedWorkspaceResult {
  const parsed: unknown = JSON.parse(rawJson);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Geçersiz yedek dosyası formatı.');
  }
  const obj = parsed as Record<string, unknown>;

  let drawingsCount = 0;
  let symbolsCount = 0;

  if (typeof obj.drawingsBySymbol === 'object' && obj.drawingsBySymbol !== null) {
    const map = obj.drawingsBySymbol as Record<string, unknown>;
    for (const [sym, list] of Object.entries(map)) {
      if (!Array.isArray(list)) continue;
      const valid = list.filter(isValidDrawingObject);
      saveDrawingsForSymbol(sym.toUpperCase(), valid);
      drawingsCount += valid.length;
      if (valid.length > 0) symbolsCount += 1;
    }
  }

  let watchlistCategories: ReadonlyArray<WatchlistCategory> | null = null;
  if (Array.isArray(obj.watchlistCategories)) {
    const validCats = obj.watchlistCategories
      .filter(isValidWatchlistCategory)
      .map((cat) => ({
        ...cat,
        symbols: Array.from(
          new Set(
            cat.symbols
              .filter((s): s is string => typeof s === 'string' && s.trim().length >= 2)
              .map((s) => s.trim().toUpperCase())
          )
        ),
      }));
    if (validCats.length > 0) {
      watchlistCategories = validCats;
      saveWatchlistCategories(validCats);
    }
  }

  let activeIndicators: ReadonlyArray<ActiveIndicator> | null = null;
  if (Array.isArray(obj.activeIndicators)) {
    const seen = new Set<IndicatorId>();
    const validInds: ActiveIndicator[] = [];
    for (const item of obj.activeIndicators) {
      if (isValidActiveIndicator(item) && !seen.has(item.id)) {
        seen.add(item.id);
        validInds.push(item);
      }
    }
    activeIndicators = validInds;
    saveActiveIndicators(validInds);
  }

  let favoriteIndicators: ReadonlyArray<IndicatorId> | null = null;
  if (Array.isArray(obj.favoriteIndicators)) {
    const validFavs = Array.from(
      new Set(
        obj.favoriteIndicators.filter(
          (id): id is IndicatorId => typeof id === 'string' && VALID_INDICATOR_IDS.has(id)
        )
      )
    );
    favoriteIndicators = validFavs;
    saveFavoriteIndicators(validFavs);
  }

  console.info(
    `[YEDEK] Çalışma alanı yüklendi: ${symbolsCount} hissede ${drawingsCount} çizim geri yüklendi.`
  );

  return {
    drawingsCount,
    symbolsCount,
    watchlistCategories,
    activeIndicators,
    favoriteIndicators,
  };
}

export function loadActiveIndicators(): ReadonlyArray<ActiveIndicator> {
  try {
    const raw = window.localStorage.getItem(ACTIVE_INDICATORS_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const seen = new Set<IndicatorId>();
        const valid: ActiveIndicator[] = [];
        for (const item of parsed) {
          if (isValidActiveIndicator(item) && !seen.has(item.id)) {
            seen.add(item.id);
            valid.push(item);
          }
        }
        return valid;
      }
    }

    // Eski v1 boolean indikatör tercihlerinden sorunsuz geçiş
    const legacyRaw = window.localStorage.getItem(INDICATOR_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Partial<LegacyIndicatorConfig>;
      const migrated: ActiveIndicator[] = [];
      if (legacy.ema20) migrated.push({ id: IndicatorId.EMA20, visible: true });
      if (legacy.ema50) migrated.push({ id: IndicatorId.EMA50, visible: true });
      if (legacy.sma200) migrated.push({ id: IndicatorId.SMA200, visible: true });
      if (legacy.bollinger) migrated.push({ id: IndicatorId.BOLLINGER, visible: true });
      if (legacy.volume) migrated.push({ id: IndicatorId.VOLUME, visible: true });
      if (legacy.rsi14) migrated.push({ id: IndicatorId.RSI14, visible: true });
      return migrated;
    }

    return DEFAULT_ACTIVE_INDICATORS;
  } catch {
    return DEFAULT_ACTIVE_INDICATORS;
  }
}

export function saveActiveIndicators(indicators: ReadonlyArray<ActiveIndicator>): void {
  try {
    window.localStorage.setItem(ACTIVE_INDICATORS_STORAGE_KEY, JSON.stringify(indicators));
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bilinmeyen hata';
    console.warn(`[UYARI] Aktif göstergeler kaydedilemedi: ${msg}`);
  }
}

export function loadFavoriteIndicators(): ReadonlyArray<IndicatorId> {
  try {
    const raw = window.localStorage.getItem(FAVORITE_INDICATORS_STORAGE_KEY);
    if (!raw) return DEFAULT_FAVORITE_INDICATORS;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_FAVORITE_INDICATORS;
    return Array.from(
      new Set(
        parsed.filter(
          (id): id is IndicatorId => typeof id === 'string' && VALID_INDICATOR_IDS.has(id)
        )
      )
    );
  } catch {
    return DEFAULT_FAVORITE_INDICATORS;
  }
}

export function saveFavoriteIndicators(favorites: ReadonlyArray<IndicatorId>): void {
  try {
    window.localStorage.setItem(FAVORITE_INDICATORS_STORAGE_KEY, JSON.stringify(favorites));
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bilinmeyen hata';
    console.warn(`[UYARI] Favori göstergeler kaydedilemedi: ${msg}`);
  }
}

const WATCHLIST_MULTIMARKET_MIGRATION_KEY = 'bist_tv_watchlist_multimarket_v1';

export function loadWatchlistCategories(): ReadonlyArray<WatchlistCategory> {
  try {
    const raw = window.localStorage.getItem(WATCHLIST_CATEGORIES_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const valid = parsed
          .filter(isValidWatchlistCategory)
          .map((cat) => ({
            ...cat,
            symbols: Array.from(
              new Set(
                cat.symbols
                  .filter((s): s is string => typeof s === 'string' && s.trim().length >= 2)
                  .map((s) => s.trim().toUpperCase())
              )
            ),
          }));
        if (valid.length > 0) {
          // Mevcut BIST kullanıcılarının listesini bozmadan Kripto/Forex/Emtia/ABD bölümlerini 1 kez ekle
          const alreadyMigrated =
            window.localStorage.getItem(WATCHLIST_MULTIMARKET_MIGRATION_KEY) === '1';
          if (!alreadyMigrated) {
            const existingIds = new Set(valid.map((c) => c.id));
            const newMarketSections = DEFAULT_WATCHLIST_CATEGORIES.filter(
              (def) => def.id !== 'cat_bist_ana' && !existingIds.has(def.id)
            );
            window.localStorage.setItem(WATCHLIST_MULTIMARKET_MIGRATION_KEY, '1');
            if (newMarketSections.length > 0) {
              const merged = [...valid, ...newMarketSections];
              saveWatchlistCategories(merged);
              return merged;
            }
          }
          return valid;
        }
      }
    }

    const legacyRaw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (legacyRaw) {
      const legacyParsed: unknown = JSON.parse(legacyRaw);
      if (Array.isArray(legacyParsed)) {
        const legacySymbols = Array.from(
          new Set(
            legacyParsed
              .filter((s): s is string => typeof s === 'string' && s.trim().length >= 2)
              .map((s) => s.trim().toUpperCase())
          )
        );
        if (legacySymbols.length > 0) {
          window.localStorage.setItem(WATCHLIST_MULTIMARKET_MIGRATION_KEY, '1');
          return [
            {
              id: 'cat_bist_ana',
              name: 'BIST Takip Listem',
              color: CATEGORY_COLORS[0],
              collapsed: false,
              symbols: legacySymbols,
            },
            ...DEFAULT_WATCHLIST_CATEGORIES.slice(1),
          ];
        }
      }
    }

    window.localStorage.setItem(WATCHLIST_MULTIMARKET_MIGRATION_KEY, '1');
    return DEFAULT_WATCHLIST_CATEGORIES;
  } catch {
    return DEFAULT_WATCHLIST_CATEGORIES;
  }
}

export function saveWatchlistCategories(categories: ReadonlyArray<WatchlistCategory>): void {
  try {
    window.localStorage.setItem(WATCHLIST_CATEGORIES_STORAGE_KEY, JSON.stringify(categories));
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bilinmeyen hata';
    console.warn(`[UYARI] Kategorili izleme listesi kaydedilemedi: ${msg}`);
  }
}

export interface PersistedSession {
  readonly symbol: string;
  readonly timeframe: TimeframeKey;
}

export function loadLastSession(): PersistedSession {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return { symbol: 'THYAO', timeframe: TimeframeKey.D1 };
    const parsed = JSON.parse(raw) as Partial<PersistedSession>;
    const symbol =
      typeof parsed.symbol === 'string' && parsed.symbol.trim().length >= 2
        ? parsed.symbol.trim().toUpperCase()
        : 'THYAO';
    const timeframe =
      typeof parsed.timeframe === 'string' && VALID_TIMEFRAMES.has(parsed.timeframe)
        ? (parsed.timeframe as TimeframeKey)
        : TimeframeKey.D1;
    return { symbol, timeframe };
  } catch {
    return { symbol: 'THYAO', timeframe: TimeframeKey.D1 };
  }
}

export function saveLastSession(symbol: string, timeframe: TimeframeKey): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ symbol, timeframe }));
  } catch {
    // Sessizce geç
  }
}

export function loadMultiChartConfig(
  fallbackSymbol: string,
  fallbackTimeframe: TimeframeKey
): MultiChartConfig {
  const defaultPanes: ChartPaneConfig[] = DEFAULT_MULTICHART_PANES.map((p, idx) =>
    idx === 0
      ? { ...p, symbol: fallbackSymbol, timeframe: fallbackTimeframe }
      : idx === 1
        ? {
            ...p,
            symbol: fallbackSymbol,
            timeframe: fallbackTimeframe === TimeframeKey.H1 ? TimeframeKey.M15 : TimeframeKey.H1,
          }
        : p
  );

  const fallbackConfig: MultiChartConfig = {
    preset: '1',
    activePaneIndex: 0,
    syncSymbol: false,
    syncTimeframe: false,
    syncCrosshair: true,
    syncTimeRange: false,
    colSplit: MULTICHART_SPLIT_LIMITS.DEFAULT,
    rowSplit: MULTICHART_SPLIT_LIMITS.DEFAULT,
    panes: defaultPanes,
  };

  try {
    const raw = window.localStorage.getItem(MULTICHART_STORAGE_KEY);
    if (!raw) return fallbackConfig;
    const parsed = JSON.parse(raw) as Partial<MultiChartConfig>;
    const preset: ChartLayoutPreset =
      typeof parsed.preset === 'string' && VALID_LAYOUT_PRESETS.has(parsed.preset as ChartLayoutPreset)
        ? (parsed.preset as ChartLayoutPreset)
        : '1';

    const rawPanes = Array.isArray(parsed.panes) ? parsed.panes : [];
    const panes: ChartPaneConfig[] = defaultPanes.map((def, idx) => {
      const candidate = rawPanes[idx] as Partial<ChartPaneConfig> | undefined;
      if (!candidate || typeof candidate !== 'object') return def;
      const sym =
        typeof candidate.symbol === 'string' && candidate.symbol.trim().length >= 2
          ? candidate.symbol.trim().toUpperCase()
          : def.symbol;
      const tf =
        typeof candidate.timeframe === 'string' && VALID_TIMEFRAMES.has(candidate.timeframe)
          ? (candidate.timeframe as TimeframeKey)
          : def.timeframe;
      const style =
        typeof candidate.chartStyle === 'string' && VALID_CHART_STYLES.has(candidate.chartStyle)
          ? (candidate.chartStyle as ChartStyle)
          : def.chartStyle;
      return { id: idx, symbol: sym, timeframe: tf, chartStyle: style };
    });

    const activePaneIndex =
      typeof parsed.activePaneIndex === 'number' &&
      parsed.activePaneIndex >= 0 &&
      parsed.activePaneIndex < panes.length
        ? Math.floor(parsed.activePaneIndex)
        : 0;

    const colSplit =
      typeof parsed.colSplit === 'number' && Number.isFinite(parsed.colSplit)
        ? Math.max(MULTICHART_SPLIT_LIMITS.MIN, Math.min(MULTICHART_SPLIT_LIMITS.MAX, parsed.colSplit))
        : MULTICHART_SPLIT_LIMITS.DEFAULT;

    const rowSplit =
      typeof parsed.rowSplit === 'number' && Number.isFinite(parsed.rowSplit)
        ? Math.max(MULTICHART_SPLIT_LIMITS.MIN, Math.min(MULTICHART_SPLIT_LIMITS.MAX, parsed.rowSplit))
        : MULTICHART_SPLIT_LIMITS.DEFAULT;

    return {
      preset,
      activePaneIndex,
      syncSymbol: Boolean(parsed.syncSymbol),
      syncTimeframe: Boolean(parsed.syncTimeframe),
      syncCrosshair: parsed.syncCrosshair !== false,
      syncTimeRange: Boolean(parsed.syncTimeRange),
      colSplit,
      rowSplit,
      panes,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bilinmeyen hata';
    console.warn(`[UYARI] Çoklu grafik düzeni okunamadı, varsayılana dönülüyor: ${msg}`);
    return fallbackConfig;
  }
}

export function saveMultiChartConfig(config: MultiChartConfig): void {
  try {
    window.localStorage.setItem(MULTICHART_STORAGE_KEY, JSON.stringify(config));
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bilinmeyen hata';
    console.warn(`[UYARI] Çoklu grafik düzeni kaydedilemedi: ${msg}`);
  }
}

export function loadPineScripts(): ReadonlyArray<PineScriptItem> {
  const goldBullTpl =
    PINE_SCRIPT_TEMPLATES.find((t) => t.id === GOLD_MUM_TEMPLATE_ID) ?? PINE_SCRIPT_TEMPLATES[0];
  const goldBearTpl =
    PINE_SCRIPT_TEMPLATES.find((t) => t.id === GOLD_MUM_BEAR_TEMPLATE_ID) ??
    PINE_SCRIPT_TEMPLATES[1] ??
    PINE_SCRIPT_TEMPLATES[0];
  const fallbackTpl =
    PINE_SCRIPT_TEMPLATES.find((t) => t.id === 'likidite_pro_v6') ?? PINE_SCRIPT_TEMPLATES[0];

  const goldBullScript: PineScriptItem = {
    id: GOLD_MUM_PINE_SCRIPT_ID,
    name: goldBullTpl.name,
    code: goldBullTpl.code,
    enabled: false,
    visible: true,
    updatedAt: Date.now(),
  };

  const goldBearScript: PineScriptItem = {
    id: GOLD_MUM_BEAR_PINE_SCRIPT_ID,
    name: goldBearTpl.name,
    code: goldBearTpl.code,
    enabled: false,
    visible: true,
    updatedAt: Date.now() - 500,
  };

  const defaultScript: PineScriptItem = {
    id: 'pine_default_ema_cross',
    name: fallbackTpl.name,
    code: fallbackTpl.code,
    enabled: false,
    visible: true,
    updatedAt: Date.now() - 1000,
  };

  try {
    const raw = window.localStorage.getItem(PINE_SCRIPTS_STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(PINE_GOLD_SEEDED_KEY, '1');
      window.localStorage.setItem(PINE_GOLD_BEAR_SEEDED_KEY, '1');
      return [goldBullScript, goldBearScript, defaultScript];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [goldBullScript, goldBearScript, defaultScript];

    const valid: PineScriptItem[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as PineScriptItem).id === 'string' &&
        typeof (item as PineScriptItem).name === 'string' &&
        typeof (item as PineScriptItem).code === 'string'
      ) {
        const s = item as PineScriptItem;
        valid.push({
          id: s.id,
          name: s.name.trim() || 'Adsız Komut Dosyası',
          code: s.code,
          enabled: Boolean(s.enabled),
          visible: s.visible !== false,
          updatedAt: typeof s.updatedAt === 'number' ? s.updatedAt : Date.now(),
        });
      }
    }

    if (valid.length === 0) return [goldBullScript, goldBearScript, defaultScript];

    // Mimar Notu: Mevcut oturumlarda düzenlenmemiş eski Gold Mum dosyasını Yükselen sürümüne
    // yükseltir ve Gold Mum - Düşen komut dosyasını bir kez otomatik ekler.
    const alreadySeededBull = window.localStorage.getItem(PINE_GOLD_SEEDED_KEY) === '1';
    const alreadySeededBear = window.localStorage.getItem(PINE_GOLD_BEAR_SEEDED_KEY) === '1';

    const bullIndex = valid.findIndex((s) => s.id === GOLD_MUM_PINE_SCRIPT_ID);
    if (bullIndex === -1 && !alreadySeededBull) {
      window.localStorage.setItem(PINE_GOLD_SEEDED_KEY, '1');
      valid.unshift(goldBullScript);
    } else if (
      bullIndex !== -1 &&
      (valid[bullIndex].name === 'Gold Mum (Göreceli Hacim ≥ 2x)' ||
        valid[bullIndex].code.includes('isGoldMum  ='))
    ) {
      valid[bullIndex] = {
        ...valid[bullIndex],
        name: goldBullTpl.name,
        code: goldBullTpl.code,
        updatedAt: Date.now(),
      };
    }

    const bearIndex = valid.findIndex((s) => s.id === GOLD_MUM_BEAR_PINE_SCRIPT_ID);
    if (bearIndex === -1 && !alreadySeededBear) {
      window.localStorage.setItem(PINE_GOLD_BEAR_SEEDED_KEY, '1');
      const insertAt = valid.findIndex((s) => s.id === GOLD_MUM_PINE_SCRIPT_ID);
      if (insertAt >= 0) {
        valid.splice(insertAt + 1, 0, goldBearScript);
      } else {
        valid.unshift(goldBearScript);
      }
    }

    return valid;
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bilinmeyen hata';
    console.warn(`[UYARI] Pine Script komut dosyaları okunamadı: ${msg}`);
    return [goldBullScript, goldBearScript, defaultScript];
  }
}

export function savePineScripts(scripts: ReadonlyArray<PineScriptItem>): void {
  try {
    window.localStorage.setItem(PINE_SCRIPTS_STORAGE_KEY, JSON.stringify(scripts));
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bilinmeyen hata';
    console.warn(`[UYARI] Pine Script komut dosyaları kaydedilemedi: ${msg}`);
  }
}

function clampNumeric(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

/**
 * Kullanıcının sürükleyerek özelleştirdiği tüm panel boyutlarını güvenli sınırlar
 * içinde yerel depolamadan yükler.
 */
export function loadWorkspaceLayoutDimensions(): WorkspaceLayoutDimensions {
  const defaults: WorkspaceLayoutDimensions = {
    watchlistWidth: WORKSPACE_RESIZE_LIMITS.WATCHLIST_DEFAULT_WIDTH,
    watchlistDetailsHeight: WORKSPACE_RESIZE_LIMITS.WATCHLIST_DETAILS_DEFAULT_HEIGHT,
    watchlistDetailsCollapsed: false,
    pineDrawerHeight: WORKSPACE_RESIZE_LIMITS.PINE_DRAWER_DEFAULT_HEIGHT,
    subPaneRatios: {},
  };

  try {
    const raw = window.localStorage.getItem(WORKSPACE_LAYOUT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    const rec = parsed as Record<string, unknown>;

    const cleanRatios: Record<string, number> = {};
    if (rec.subPaneRatios && typeof rec.subPaneRatios === 'object') {
      for (const [k, v] of Object.entries(rec.subPaneRatios as Record<string, unknown>)) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          cleanRatios[k] = Math.max(
            WORKSPACE_RESIZE_LIMITS.SUBPANE_MIN_RATIO,
            Math.min(WORKSPACE_RESIZE_LIMITS.SUBPANE_MAX_RATIO, v)
          );
        }
      }
    }

    return {
      watchlistWidth: Math.round(
        clampNumeric(
          rec.watchlistWidth,
          WORKSPACE_RESIZE_LIMITS.WATCHLIST_MIN_WIDTH,
          WORKSPACE_RESIZE_LIMITS.WATCHLIST_MAX_WIDTH,
          defaults.watchlistWidth
        )
      ),
      watchlistDetailsHeight: Math.round(
        clampNumeric(
          rec.watchlistDetailsHeight,
          WORKSPACE_RESIZE_LIMITS.WATCHLIST_DETAILS_MIN_HEIGHT,
          WORKSPACE_RESIZE_LIMITS.WATCHLIST_DETAILS_MAX_HEIGHT,
          defaults.watchlistDetailsHeight
        )
      ),
      watchlistDetailsCollapsed: Boolean(rec.watchlistDetailsCollapsed),
      pineDrawerHeight: Math.round(
        clampNumeric(
          rec.pineDrawerHeight,
          WORKSPACE_RESIZE_LIMITS.PINE_DRAWER_MIN_HEIGHT,
          680,
          defaults.pineDrawerHeight
        )
      ),
      subPaneRatios: cleanRatios,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bilinmeyen hata';
    console.warn(`[UYARI] Çalışma alanı panel boyutları okunamadı, varsayılana dönülüyor: ${msg}`);
    return defaults;
  }
}

export function saveWorkspaceLayoutDimensions(dims: WorkspaceLayoutDimensions): void {
  try {
    window.localStorage.setItem(WORKSPACE_LAYOUT_STORAGE_KEY, JSON.stringify(dims));
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bilinmeyen hata';
    console.warn(`[UYARI] Çalışma alanı panel boyutları kaydedilemedi: ${msg}`);
  }
}

/**
 * Kullanıcının yeni Fibonacci çizimleri için varsayılan stil tercihlerini (sağa/sola uzatma,
 * ters çevirme, etiket konumu, aktif seviyeler) güvenli biçimde localStorage'dan okur.
 */
export function loadFibonacciDefaults(): Required<FibonacciStyleOptions> {
  const defaults: Required<FibonacciStyleOptions> = {
    ...DEFAULT_FIBONACCI_STYLE_OPTIONS,
    enabledLevels: [...DEFAULT_FIBONACCI_ENABLED_LEVELS],
  };

  try {
    const raw = window.localStorage.getItem(FIBONACCI_DEFAULTS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    const rec = parsed as Record<string, unknown>;

    const rawLevels = Array.isArray(rec.enabledLevels)
      ? rec.enabledLevels.filter(
          (item): item is number => typeof item === 'number' && VALID_FIB_RATIOS.has(item)
        )
      : [];

    const labelPosition: FibonacciLabelPosition =
      rec.labelPosition === 'right' ? 'right' : 'left';

    return {
      extendRight:
        typeof rec.extendRight === 'boolean' ? rec.extendRight : defaults.extendRight,
      extendLeft:
        typeof rec.extendLeft === 'boolean' ? rec.extendLeft : defaults.extendLeft,
      reverse: typeof rec.reverse === 'boolean' ? rec.reverse : defaults.reverse,
      showPrices:
        typeof rec.showPrices === 'boolean' ? rec.showPrices : defaults.showPrices,
      showBackground:
        typeof rec.showBackground === 'boolean'
          ? rec.showBackground
          : defaults.showBackground,
      labelPosition,
      enabledLevels:
        rawLevels.length > 0 ? Array.from(new Set(rawLevels)) : defaults.enabledLevels,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bilinmeyen hata';
    console.warn(`[UYARI] Varsayılan Fibonacci ayarları okunamadı, varsayılana dönülüyor: ${msg}`);
    return defaults;
  }
}

export function saveFibonacciDefaults(options: FibonacciStyleOptions): void {
  try {
    const current = loadFibonacciDefaults();
    const merged: Required<FibonacciStyleOptions> = {
      extendRight: options.extendRight ?? current.extendRight,
      extendLeft: options.extendLeft ?? current.extendLeft,
      reverse: options.reverse ?? current.reverse,
      showPrices: options.showPrices ?? current.showPrices,
      showBackground: options.showBackground ?? current.showBackground,
      labelPosition: options.labelPosition ?? current.labelPosition,
      enabledLevels:
        options.enabledLevels && options.enabledLevels.length > 0
          ? options.enabledLevels.filter((r) => VALID_FIB_RATIOS.has(r))
          : current.enabledLevels,
    };
    window.localStorage.setItem(FIBONACCI_DEFAULTS_STORAGE_KEY, JSON.stringify(merged));
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bilinmeyen hata';
    console.warn(`[UYARI] Varsayılan Fibonacci ayarları kaydedilemedi: ${msg}`);
  }
}



