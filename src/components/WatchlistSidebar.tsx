/**
 * [MODÜL: KATEGORİLİ İZLEME LİSTESİ YAN PANELİ]
 * Amaç: TradingView sağ izleme listesi (Watchlist) deneyimini kategorize edilebilir
 * bölümler (Sections) ile sunar; kullanıcı yeni kategori oluşturabilir, yeniden
 * adlandırabilir, silebilir, hisseleri kategorilere ekleyip taşıyabilir ve Alt+W ile
 * anlık sembol ekleyebilir.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  CATEGORY_COLORS,
  DEFAULT_BIST_STOCKS,
  MARKET_CLASS_META,
  WORKSPACE_RESIZE_LIMITS,
} from '../constants/market';
import {
  generateSimulatedBistData,
  registerDynamicStockMeta,
  resolveStockMeta,
  sanitizeBistSymbol,
  searchRemoteSymbols,
} from '../services/marketDataService';
import { Candle, StockMeta, TimeframeKey, WatchlistCategory, WatchlistEntry } from '../types/chart';
import { formatAssetPrice } from '../utils/chartGeometry';
import { SymbolDetailsPanel } from './SymbolDetailsPanel';
import { SymbolLogo } from './SymbolLogo';

interface WatchlistSidebarProps {
  readonly categories: ReadonlyArray<WatchlistCategory>;
  readonly activeCategoryId: string;
  readonly activeSymbol: string;
  readonly activeCandles: ReadonlyArray<Candle>;
  readonly activeTimeframe?: TimeframeKey;
  readonly isReplayMode?: boolean;
  readonly addPromptTrigger: number;
  readonly width: number;
  readonly detailsHeight: number;
  readonly detailsCollapsed: boolean;
  readonly onResizeWidth: (nextWidth: number) => void;
  readonly onResetWidth: () => void;
  readonly onResizeDetailsHeight: (nextHeight: number) => void;
  readonly onResetDetailsHeight: () => void;
  readonly onToggleDetailsCollapsed: () => void;
  readonly onSelectCategory: (categoryId: string) => void;
  readonly onToggleCollapseCategory: (categoryId: string) => void;
  readonly onCreateCategory: (name: string, color: string) => void;
  readonly onRenameCategory: (categoryId: string, name: string) => void;
  readonly onDeleteCategory: (categoryId: string) => void;
  readonly onSelectSymbol: (symbol: string) => void;
  readonly onAddSymbolToCategory: (symbol: string, categoryId: string) => void;
  readonly onRemoveSymbolFromCategory: (symbol: string, categoryId: string) => void;
  readonly isMobileSheet?: boolean;
  readonly onCloseMobile?: () => void;
  readonly onMoveSymbolCategory: (
    symbol: string,
    fromCategoryId: string,
    toCategoryId: string
  ) => void;
}

export function WatchlistSidebar({
  categories,
  activeCategoryId,
  activeSymbol,
  activeCandles,
  activeTimeframe = TimeframeKey.D1,
  isReplayMode = false,
  addPromptTrigger,
  width,
  detailsHeight,
  detailsCollapsed,
  onResizeWidth,
  onResetWidth,
  onResizeDetailsHeight,
  onResetDetailsHeight,
  onToggleDetailsCollapsed,
  onSelectCategory,
  onToggleCollapseCategory,
  onCreateCategory,
  onRenameCategory,
  onDeleteCategory,
  onSelectSymbol,
  onAddSymbolToCategory,
  onRemoveSymbolFromCategory,
  isMobileSheet = false,
  onCloseMobile,
  onMoveSymbolCategory,
}: WatchlistSidebarProps) {
  const [addingSymbolOpen, setAddingSymbolOpen] = useState(false);
  const [newTicker, setNewTicker] = useState('');
  const [remoteTickerHits, setRemoteTickerHits] = useState<ReadonlyArray<StockMeta>>([]);
  const [targetCategoryId, setTargetCategoryId] = useState<string>(activeCategoryId);

  const [addingCategoryOpen, setAddingCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState<string>(CATEGORY_COLORS[0]);

  const [renamingCategoryId, setRenamingCategoryId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const [movingKey, setMovingKey] = useState<string | null>(null);
  const [isResizingWidth, setIsResizingWidth] = useState(false);
  const [isResizingDetails, setIsResizingDetails] = useState(false);

  const asideRef = useRef<HTMLElement | null>(null);
  const tickerInputRef = useRef<HTMLInputElement | null>(null);
  const categoryInputRef = useRef<HTMLInputElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  // Sol kenardan sürükleyerek İzleme Listesi genişliğini ayarla (TradingView yan panel deneyimi)
  const handleStartWidthResize = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsResizingWidth(true);
      const startX = e.clientX;
      const startWidth = width;
      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const onMove = (ev: MouseEvent) => {
        const delta = startX - ev.clientX;
        const maxViewportAllowed = Math.max(
          WORKSPACE_RESIZE_LIMITS.WATCHLIST_MIN_WIDTH,
          window.innerWidth - WORKSPACE_RESIZE_LIMITS.CHART_MIN_CENTER_WIDTH - 48
        );
        const maxW = Math.min(WORKSPACE_RESIZE_LIMITS.WATCHLIST_MAX_WIDTH, maxViewportAllowed);
        const nextW = Math.round(
          Math.max(WORKSPACE_RESIZE_LIMITS.WATCHLIST_MIN_WIDTH, Math.min(maxW, startWidth + delta))
        );
        onResizeWidth(nextW);
      };

      const onUp = () => {
        setIsResizingWidth(false);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [onResizeWidth, width]
  );

  // Liste ile alt enstrüman detay kartı arasındaki yatay ayırıcıyı sürükle
  const handleStartDetailsResize = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsResizingDetails(true);
      const startY = e.clientY;
      const startH = detailsCollapsed
        ? WORKSPACE_RESIZE_LIMITS.WATCHLIST_DETAILS_MIN_HEIGHT
        : detailsHeight;
      let expandedDuringDrag = !detailsCollapsed;
      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = 'row-resize';
      document.body.style.userSelect = 'none';

      const onMove = (ev: MouseEvent) => {
        const delta = startY - ev.clientY;
        if (!expandedDuringDrag && delta > 14) {
          expandedDuringDrag = true;
          onToggleDetailsCollapsed();
        }
        if (!expandedDuringDrag) return;
        const asideH = asideRef.current?.getBoundingClientRect().height ?? 600;
        const maxH = Math.min(
          WORKSPACE_RESIZE_LIMITS.WATCHLIST_DETAILS_MAX_HEIGHT,
          Math.max(WORKSPACE_RESIZE_LIMITS.WATCHLIST_DETAILS_MIN_HEIGHT, Math.floor(asideH * 0.62))
        );
        const nextH = Math.round(
          Math.max(WORKSPACE_RESIZE_LIMITS.WATCHLIST_DETAILS_MIN_HEIGHT, Math.min(maxH, startH + delta))
        );
        onResizeDetailsHeight(nextH);
      };

      const onUp = () => {
        setIsResizingDetails(false);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [detailsCollapsed, detailsHeight, onResizeDetailsHeight, onToggleDetailsCollapsed]
  );

  useEffect(() => {
    setTargetCategoryId(activeCategoryId);
  }, [activeCategoryId]);

  // Alt+W / ⌥W tetiklendiğinde sembol ekleme kutusunu aç ve odakla
  useEffect(() => {
    if (addPromptTrigger === 0) return;
    setAddingCategoryOpen(false);
    setAddingSymbolOpen(true);
    setTargetCategoryId(activeCategoryId);
    window.setTimeout(() => tickerInputRef.current?.focus(), 20);
  }, [addPromptTrigger, activeCategoryId]);

  useEffect(() => {
    if (addingSymbolOpen) {
      window.setTimeout(() => tickerInputRef.current?.focus(), 20);
    }
  }, [addingSymbolOpen]);

  useEffect(() => {
    if (addingCategoryOpen) {
      window.setTimeout(() => categoryInputRef.current?.focus(), 20);
    }
  }, [addingCategoryOpen]);

  useEffect(() => {
    if (renamingCategoryId) {
      window.setTimeout(() => renameInputRef.current?.focus(), 20);
    }
  }, [renamingCategoryId]);

  const activeMeta = useMemo(() => resolveStockMeta(activeSymbol), [activeSymbol]);

  // Tüm benzersiz semboller için fiyat/değişim verisini tek seferde önbellekle (DRY & performans)
  const entryMap = useMemo(() => {
    const map = new Map<string, WatchlistEntry>();
    const uniqueSymbols = new Set<string>();
    for (const cat of categories) {
      for (const sym of cat.symbols) {
        uniqueSymbols.add(sym);
      }
    }

    uniqueSymbols.forEach((sym) => {
      const meta = resolveStockMeta(sym);
      if (sym === activeSymbol && activeCandles.length >= 2) {
        const last = activeCandles[activeCandles.length - 1];
        const prev = activeCandles[activeCandles.length - 2];
        const changePct = prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : 0;
        map.set(sym, { symbol: sym, name: meta.name, price: last.close, changePct });
        return;
      }

      const sim = generateSimulatedBistData(sym, TimeframeKey.D1);
      const last = sim[sim.length - 1];
      const prev = sim[sim.length - 2];
      const changePct = prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : 0;
      map.set(sym, { symbol: sym, name: meta.name, price: last.close, changePct });
    });

    return map;
  }, [categories, activeSymbol, activeCandles]);

  useEffect(() => {
    const trimmed = newTicker.trim();
    if (!addingSymbolOpen || trimmed.length < 2) {
      setRemoteTickerHits([]);
      return;
    }

    const controller = new AbortController();
    const timerId = window.setTimeout(() => {
      searchRemoteSymbols(trimmed, 'ALL', controller.signal).then((hits) => {
        if (!controller.signal.aborted) {
          setRemoteTickerHits(hits);
        }
      });
    }, 220);

    return () => {
      window.clearTimeout(timerId);
      controller.abort();
    };
  }, [addingSymbolOpen, newTicker]);

  const tickerSuggestions = useMemo(() => {
    const q = newTicker.trim().toUpperCase();
    if (!q) return [];
    const localHits = DEFAULT_BIST_STOCKS.filter(
      (s) =>
        s.symbol.includes(q) ||
        s.name.toUpperCase().includes(q) ||
        s.exchange.toUpperCase().includes(q) ||
        (s.aliases?.some((a) => a.toUpperCase().includes(q)) ?? false)
    );
    const seen = new Set<string>(localHits.map((s) => `${s.symbol}::${s.market}`));
    const merged: StockMeta[] = [...localHits];
    for (const remote of remoteTickerHits) {
      const key = `${remote.symbol}::${remote.market}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(remote);
    }
    return merged.slice(0, 8);
  }, [newTicker, remoteTickerHits]);

  const addSymbolAndClose = (rawSym: string, matchedMeta?: StockMeta) => {
    if (matchedMeta) {
      registerDynamicStockMeta(matchedMeta);
    }
    const cleaned = matchedMeta ? matchedMeta.symbol : sanitizeBistSymbol(rawSym);
    if (cleaned.length >= 2) {
      const destId = categories.some((c) => c.id === targetCategoryId)
        ? targetCategoryId
        : categories[0]?.id;
      if (destId) {
        onAddSymbolToCategory(cleaned, destId);
      }
      setNewTicker('');
      setRemoteTickerHits([]);
      setAddingSymbolOpen(false);
    }
  };

  const handleAddSymbolSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const firstMatch = tickerSuggestions[0];
    addSymbolAndClose(firstMatch?.symbol ?? newTicker, firstMatch);
  };

  const handleCreateCategorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (trimmed.length >= 1) {
      onCreateCategory(trimmed, newCategoryColor);
      setNewCategoryName('');
      setAddingCategoryOpen(false);
    }
  };

  const commitCategoryRename = () => {
    if (!renamingCategoryId) return;
    const trimmed = renameDraft.trim();
    if (trimmed.length >= 1) {
      onRenameCategory(renamingCategoryId, trimmed);
    }
    setRenamingCategoryId(null);
  };

  return (
    <aside
      ref={asideRef}
      style={isMobileSheet ? undefined : { width: `${width}px` }}
      className={`relative shrink-0 bg-[#1e222d] flex flex-col min-h-0 select-none z-20 ${
        isMobileSheet
          ? 'w-full h-full border-l-0'
          : 'border-l border-[#2a2e39]'
      }`}
      aria-label="Kategorili İzleme Listesi"
    >
      {/* SOL KENAR YATAY GENİŞLİK BOYUTLANDIRMA TUTAMACI (TradingView Splitter - Sadece Masaüstü) */}
      {!isMobileSheet && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="İzleme listesi genişliğini ayarla"
          onMouseDown={handleStartWidthResize}
          onDoubleClick={onResetWidth}
          title="İzleme listesi genişliğini sürükleyerek ayarla (Çift tık: varsayılana sıfırla)"
          className="group absolute top-0 bottom-0 -left-1.5 w-3 cursor-col-resize z-30 flex items-stretch justify-center"
        >
          <div
            className={`w-[2px] h-full transition-colors ${
              isResizingWidth ? 'bg-[#2962ff]' : 'bg-transparent group-hover:bg-[#2962ff]/85'
            }`}
          />
        </div>
      )}

      {/* Panel Başlığı */}
      <div
        className={`border-b border-[#2a2e39] flex items-center justify-between shrink-0 ${
          isMobileSheet ? 'h-12 px-4' : 'h-9 px-3'
        }`}
      >
        <span className={`font-semibold text-[#f0f3fa] ${isMobileSheet ? 'text-[15px]' : 'text-xs'}`}>
          İzleme Listesi
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setAddingSymbolOpen(false);
              setAddingCategoryOpen((prev) => !prev);
            }}
            title="Yeni kategori (bölüm) oluştur"
            aria-label="Yeni kategori oluştur"
            className={`rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              isMobileSheet ? 'w-10 h-10' : 'w-6 h-6 rounded'
            } ${
              addingCategoryOpen
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
            }`}
          >
            <FolderPlus className={isMobileSheet ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
          </button>
          <button
            type="button"
            onClick={() => {
              setAddingCategoryOpen(false);
              setTargetCategoryId(activeCategoryId);
              setAddingSymbolOpen((prev) => !prev);
            }}
            title="İzleme listesine sembol ekle (Alt+W / ⌥W)"
            aria-label="Sembol ekle"
            className={`rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              isMobileSheet ? 'w-10 h-10' : 'w-6 h-6 rounded'
            } ${
              addingSymbolOpen
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
            }`}
          >
            <Plus className={isMobileSheet ? 'w-5 h-5' : 'w-3.5 h-3.5'} />
          </button>
          {isMobileSheet && onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="İzleme listesini kapat"
              className="w-10 h-10 rounded-lg flex items-center justify-center text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Yeni Kategori Oluşturma Formu */}
      {addingCategoryOpen && (
        <form
          onSubmit={handleCreateCategorySubmit}
          className="px-2.5 py-2 border-b border-[#2a2e39] bg-[#131722] space-y-2 shrink-0"
        >
          <div className="flex items-center gap-1.5">
            <input
              ref={categoryInputRef}
              type="text"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setAddingCategoryOpen(false);
              }}
              placeholder="Kategori adı (örn. Enerji)"
              maxLength={28}
              className={`flex-1 min-w-0 bg-[#1e222d] border border-[#2a2e39] focus:border-[#2962ff] rounded text-[#f0f3fa] placeholder-[#787b86] outline-none ${
                isMobileSheet ? 'px-3 py-2 text-base' : 'px-2 py-1 text-xs'
              }`}
            />
            <button
              type="submit"
              className={`rounded bg-[#2962ff] hover:bg-[#1e53e5] font-medium text-white cursor-pointer shrink-0 ${
                isMobileSheet ? 'px-3.5 py-2 text-xs' : 'px-2 py-1 text-[11px]'
              }`}
            >
              Ekle
            </button>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              {CATEGORY_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setNewCategoryColor(hex)}
                  aria-label={`Kategori rengi ${hex}`}
                  className={`w-3.5 h-3.5 rounded-full transition-transform cursor-pointer ${
                    newCategoryColor === hex ? 'ring-2 ring-white scale-110' : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => setAddingCategoryOpen(false)}
              className="text-[11px] text-[#787b86] hover:text-[#d1d4dc] cursor-pointer"
            >
              Vazgeç
            </button>
          </div>
        </form>
      )}

      {/* Yeni Sembol Ekleme Formu (Kategori Seçimli) */}
      {addingSymbolOpen && (
        <form
          onSubmit={handleAddSymbolSubmit}
          className="px-2.5 py-2 border-b border-[#2a2e39] bg-[#131722] space-y-1.5 shrink-0"
        >
          <div className="flex items-center gap-1.5">
            <input
              ref={tickerInputRef}
              type="text"
              value={newTicker}
              onChange={(e) => setNewTicker(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setAddingSymbolOpen(false);
              }}
              placeholder="Sembol ara (BTC, XAUUSD, EURUSD, THYAO)"
              className={`flex-1 min-w-0 bg-[#1e222d] border border-[#2a2e39] focus:border-[#2962ff] rounded font-mono uppercase text-[#f0f3fa] placeholder-[#787b86] outline-none ${
                isMobileSheet ? 'px-3 py-2 text-base' : 'px-2 py-1 text-xs'
              }`}
            />
            <button
              type="submit"
              className={`rounded bg-[#2962ff] hover:bg-[#1e53e5] font-medium text-white cursor-pointer shrink-0 ${
                isMobileSheet ? 'px-3.5 py-2 text-xs' : 'px-2 py-1 text-[11px]'
              }`}
            >
              Ekle
            </button>
          </div>
          {tickerSuggestions.length > 0 && (
            <div className="bg-[#1e222d] border border-[#2a2e39] rounded overflow-hidden divide-y divide-[#2a2e39]/60">
              {tickerSuggestions.map((item) => {
                const mMeta = MARKET_CLASS_META[item.market];
                return (
                  <button
                    key={`${item.symbol}::${item.market}`}
                    type="button"
                    onClick={() => addSymbolAndClose(item.symbol, item)}
                    className="w-full px-2 py-1 text-left flex items-center justify-between gap-1.5 hover:bg-[#2a2e39] text-[11px] cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <SymbolLogo symbol={item.symbol} meta={item} size="xs" ringColor="#1e222d" />
                      <span className="font-mono font-semibold text-[#f0f3fa]">{item.symbol}</span>
                      <span className="text-[10px] text-[#787b86] truncate">{item.name}</span>
                    </div>
                    <span
                      className={`px-1 py-0.2 rounded border text-[9px] font-mono shrink-0 ${mMeta.badgeClass}`}
                    >
                      {mMeta.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex items-center justify-between gap-1.5">
            <select
              value={targetCategoryId}
              onChange={(e) => {
                setTargetCategoryId(e.target.value);
                onSelectCategory(e.target.value);
              }}
              aria-label="Hedef kategori"
              className="flex-1 min-w-0 bg-[#1e222d] border border-[#2a2e39] rounded px-1.5 py-0.5 text-[11px] text-[#d1d4dc] outline-none cursor-pointer"
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setAddingSymbolOpen(false)}
              className="text-[11px] text-[#787b86] hover:text-[#d1d4dc] cursor-pointer shrink-0"
            >
              Kapat
            </button>
          </div>
        </form>
      )}

      {/* Sütun Başlıkları */}
      <div className="grid grid-cols-[1fr_auto_auto] gap-2 px-3 py-1.5 text-[11px] text-[#787b86] border-b border-[#2a2e39] shrink-0">
        <span>Sembol</span>
        <span className="text-right">Son</span>
        <span className="text-right w-14">Değ%</span>
      </div>

      {/* Kategorize Edilmiş Hisse Bölümleri */}
      <div className="flex-1 overflow-y-auto">
        {categories.map((cat) => {
          const isTargetCategory = cat.id === activeCategoryId;
          const isRenaming = renamingCategoryId === cat.id;

          return (
            <div key={cat.id} className="border-b border-[#2a2e39]/60 last:border-b-0">
              {/* Kategori Başlık Satırı */}
              <div
                onClick={() => {
                  onSelectCategory(cat.id);
                  if (!isRenaming) onToggleCollapseCategory(cat.id);
                }}
                className={`group flex items-center justify-between gap-1 cursor-pointer transition-colors ${
                  isMobileSheet ? 'px-3 h-10 text-xs' : 'px-2 h-7 text-[11px]'
                } ${
                  isTargetCategory
                    ? 'bg-[#2a2e39]/70 text-[#f0f3fa]'
                    : 'bg-[#181c27] hover:bg-[#2a2e39]/50 text-[#b2b5be]'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  {cat.collapsed ? (
                    <ChevronRight className="w-3 h-3 text-[#787b86] shrink-0" />
                  ) : (
                    <ChevronDown className="w-3 h-3 text-[#787b86] shrink-0" />
                  )}
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: cat.color }}
                  />

                  {isRenaming ? (
                    <input
                      ref={renameInputRef}
                      type="text"
                      value={renameDraft}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={commitCategoryRename}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitCategoryRename();
                        } else if (e.key === 'Escape') {
                          setRenamingCategoryId(null);
                        }
                      }}
                      maxLength={28}
                      className={`flex-1 min-w-0 bg-[#131722] border border-[#2962ff] rounded px-1.5 text-[#f0f3fa] outline-none ${
                        isMobileSheet ? 'py-1 text-base' : 'py-0 text-[11px]'
                      }`}
                    />
                  ) : (
                    <span className="font-semibold tracking-wide truncate uppercase text-[10px]">
                      {cat.name}
                    </span>
                  )}

                  {!isRenaming && (
                    <span className="font-mono text-[10px] text-[#787b86] shrink-0">
                      {cat.symbols.length}
                    </span>
                  )}
                </div>

                {/* Kategori Hızlı İşlem İkonları (Mobilde her zaman dokunulabilir) */}
                {!isRenaming && (
                  <div
                    className={`flex items-center gap-0.5 transition-opacity shrink-0 ${
                      isMobileSheet ? 'opacity-90' : 'opacity-0 group-hover:opacity-100'
                    }`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCategory(cat.id);
                        setTargetCategoryId(cat.id);
                        setAddingCategoryOpen(false);
                        setAddingSymbolOpen(true);
                      }}
                      title={`"${cat.name}" kategorisine hisse ekle`}
                      className={`rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#363a45] hover:text-[#f0f3fa] cursor-pointer ${
                        isMobileSheet ? 'w-8 h-8' : 'w-5 h-5'
                      }`}
                    >
                      <Plus className={isMobileSheet ? 'w-3.5 h-3.5' : 'w-3 h-3'} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingCategoryId(cat.id);
                        setRenameDraft(cat.name);
                      }}
                      title="Kategoriyi yeniden adlandır"
                      className={`rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#363a45] hover:text-[#f0f3fa] cursor-pointer ${
                        isMobileSheet ? 'w-8 h-8' : 'w-5 h-5'
                      }`}
                    >
                      <Pencil className={isMobileSheet ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5'} />
                    </button>
                    {categories.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteCategory(cat.id)}
                        title="Kategoriyi sil"
                        className={`rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#ef5350]/20 hover:text-[#ef5350] cursor-pointer ${
                          isMobileSheet ? 'w-8 h-8' : 'w-5 h-5'
                        }`}
                      >
                        <Trash2 className={isMobileSheet ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5'} />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Kategori İçi Hisse Satırları */}
              {!cat.collapsed && (
                <div className="divide-y divide-[#2a2e39]/30">
                  {cat.symbols.length === 0 ? (
                    <div className="px-3 py-2 text-[11px] text-[#787b86] italic">
                      Kategori boş · Alt+W ile hisse ekleyin
                    </div>
                  ) : (
                    cat.symbols.map((sym) => {
                      const entry = entryMap.get(sym);
                      if (!entry) return null;
                      const isSelected = entry.symbol === activeSymbol;
                      const isUp = entry.changePct >= 0;
                      const rowMoveKey = `${cat.id}::${sym}`;
                      const isMoveMenuOpen = movingKey === rowMoveKey;

                      return (
                        <div key={rowMoveKey} className="relative">
                          <div
                            onClick={() => {
                              setMovingKey(null);
                              onSelectCategory(cat.id);
                              onSelectSymbol(entry.symbol);
                            }}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                onSelectCategory(cat.id);
                                onSelectSymbol(entry.symbol);
                              }
                            }}
                            className={`group grid grid-cols-[1fr_auto_auto] items-center gap-2 transition-colors cursor-pointer ${
                              isMobileSheet ? 'px-4 min-h-[52px] text-sm' : 'px-3 h-8 text-xs'
                            } ${
                              isSelected
                                ? 'bg-[#2962ff]/15 text-[#f0f3fa]'
                                : 'hover:bg-[#2a2e39]/70 text-[#d1d4dc]'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <SymbolLogo
                                symbol={entry.symbol}
                                size={isMobileSheet ? 'md' : 'sm'}
                                ringColor={isSelected ? '#1a2744' : '#1e222d'}
                              />
                              <div className="min-w-0 flex-1">
                                <span className="font-mono font-semibold text-[#f0f3fa] truncate block">
                                  {entry.symbol}
                                </span>
                                {isMobileSheet && (
                                  <span className="text-[11px] text-[#787b86] truncate block">
                                    {entry.name}
                                  </span>
                                )}
                              </div>
                              <div
                                className={`flex items-center gap-0.5 transition-opacity shrink-0 ${
                                  isMobileSheet
                                    ? 'opacity-80'
                                    : 'opacity-0 group-hover:opacity-100'
                                }`}
                              >
                                {categories.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setMovingKey(isMoveMenuOpen ? null : rowMoveKey);
                                    }}
                                    title="Başka kategoriye taşı"
                                    className="text-[#787b86] hover:text-[#2962ff] cursor-pointer p-0.5"
                                  >
                                    <ArrowRightLeft className="w-2.5 h-2.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setMovingKey(null);
                                    onRemoveSymbolFromCategory(entry.symbol, cat.id);
                                  }}
                                  title="Kategoriden çıkar"
                                  className="text-[#787b86] hover:text-[#ef5350] cursor-pointer p-0.5"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            <span className="font-mono tabular-nums text-right text-[#d1d4dc]">
                              {formatAssetPrice(entry.price, resolveStockMeta(entry.symbol).decimals)}
                            </span>

                            <span
                              className={`font-mono tabular-nums text-right w-14 font-medium ${
                                isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'
                              }`}
                            >
                              {isUp ? '+' : ''}
                              {entry.changePct.toFixed(2)}%
                            </span>
                          </div>

                          {/* Hızlı Kategoriye Taşıma Alt Menüsü */}
                          {isMoveMenuOpen && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="px-3 py-1.5 bg-[#131722] border-y border-[#2a2e39] space-y-1"
                            >
                              <div className="flex items-center justify-between text-[10px] text-[#787b86]">
                                <span>{sym} taşı:</span>
                                <button
                                  type="button"
                                  onClick={() => setMovingKey(null)}
                                  className="hover:text-[#f0f3fa] cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {categories
                                  .filter((targetCat) => targetCat.id !== cat.id)
                                  .map((targetCat) => (
                                    <button
                                      key={targetCat.id}
                                      type="button"
                                      onClick={() => {
                                        onMoveSymbolCategory(sym, cat.id, targetCat.id);
                                        setMovingKey(null);
                                      }}
                                      className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1e222d] hover:bg-[#2962ff]/25 border border-[#2a2e39] text-[10px] text-[#d1d4dc] hover:text-[#f0f3fa] cursor-pointer"
                                    >
                                      <span
                                        className="w-1.5 h-1.5 rounded-full"
                                        style={{ backgroundColor: targetCat.color }}
                                      />
                                      <span className="truncate max-w-[96px]">
                                        {targetCat.name}
                                      </span>
                                      <Check className="w-2.5 h-2.5 text-[#2962ff]" />
                                    </button>
                                  ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Seçili Enstrüman TradingView Detay Kartı (Canlı veya Çubuk Tekrarı Anına Senkronize) */}
      <SymbolDetailsPanel
        meta={activeMeta}
        candles={activeCandles}
        timeframe={activeTimeframe}
        isReplayMode={isReplayMode}
        height={detailsHeight}
        collapsed={detailsCollapsed}
        isResizing={isResizingDetails}
        isMobileSheet={isMobileSheet}
        onStartResize={handleStartDetailsResize}
        onResetHeight={onResetDetailsHeight}
        onToggleCollapsed={onToggleDetailsCollapsed}
      />
    </aside>
  );
}
