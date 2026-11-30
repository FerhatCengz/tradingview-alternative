/**
 * [MODÜL: KATEGORİLİ İZLEME LİSTESİ YAN PANELİ]
 * Amaç: TradingView sağ izleme listesi (Watchlist) deneyimini kategorize edilebilir
 * bölümler (Sections) ile sunar; kullanıcı yeni kategori oluşturabilir, yeniden
 * adlandırabilir, silebilir, hisseleri kategorilere ekleyip taşıyabilir ve Alt+W ile
 * anlık sembol ekleyebilir.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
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
} from '../constants/market';
import {
  generateSimulatedBistData,
  resolveStockMeta,
  sanitizeBistSymbol,
} from '../services/marketDataService';
import { Candle, TimeframeKey, WatchlistCategory, WatchlistEntry } from '../types/chart';
import { formatAssetPrice, formatVolumeCompact } from '../utils/chartGeometry';
import { SymbolLogo } from './SymbolLogo';

interface WatchlistSidebarProps {
  readonly categories: ReadonlyArray<WatchlistCategory>;
  readonly activeCategoryId: string;
  readonly activeSymbol: string;
  readonly activeCandles: ReadonlyArray<Candle>;
  readonly addPromptTrigger: number;
  readonly onSelectCategory: (categoryId: string) => void;
  readonly onToggleCollapseCategory: (categoryId: string) => void;
  readonly onCreateCategory: (name: string, color: string) => void;
  readonly onRenameCategory: (categoryId: string, name: string) => void;
  readonly onDeleteCategory: (categoryId: string) => void;
  readonly onSelectSymbol: (symbol: string) => void;
  readonly onAddSymbolToCategory: (symbol: string, categoryId: string) => void;
  readonly onRemoveSymbolFromCategory: (symbol: string, categoryId: string) => void;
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
  addPromptTrigger,
  onSelectCategory,
  onToggleCollapseCategory,
  onCreateCategory,
  onRenameCategory,
  onDeleteCategory,
  onSelectSymbol,
  onAddSymbolToCategory,
  onRemoveSymbolFromCategory,
  onMoveSymbolCategory,
}: WatchlistSidebarProps) {
  const [addingSymbolOpen, setAddingSymbolOpen] = useState(false);
  const [newTicker, setNewTicker] = useState('');
  const [targetCategoryId, setTargetCategoryId] = useState<string>(activeCategoryId);

  const [addingCategoryOpen, setAddingCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState<string>(CATEGORY_COLORS[0]);

  const [renamingCategoryId, setRenamingCategoryId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const [movingKey, setMovingKey] = useState<string | null>(null);

  const tickerInputRef = useRef<HTMLInputElement | null>(null);
  const categoryInputRef = useRef<HTMLInputElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);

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

  const activeLatest = activeCandles.length > 0 ? activeCandles[activeCandles.length - 1] : null;
  const activePrev =
    activeCandles.length > 1 ? activeCandles[activeCandles.length - 2] : activeLatest;
  const activeChange = activeLatest && activePrev ? activeLatest.close - activePrev.close : 0;
  const activeChangePct =
    activePrev && activePrev.close > 0 ? (activeChange / activePrev.close) * 100 : 0;

  const tickerSuggestions = useMemo(() => {
    const q = newTicker.trim().toUpperCase();
    if (!q) return [];
    return DEFAULT_BIST_STOCKS.filter(
      (s) =>
        s.symbol.includes(q) ||
        s.name.toUpperCase().includes(q) ||
        s.exchange.toUpperCase().includes(q) ||
        (s.aliases?.some((a) => a.toUpperCase().includes(q)) ?? false)
    ).slice(0, 6);
  }, [newTicker]);

  const addSymbolAndClose = (rawSym: string) => {
    const cleaned = sanitizeBistSymbol(rawSym);
    if (cleaned.length >= 2) {
      const destId = categories.some((c) => c.id === targetCategoryId)
        ? targetCategoryId
        : categories[0]?.id;
      if (destId) {
        onAddSymbolToCategory(cleaned, destId);
      }
      setNewTicker('');
      setAddingSymbolOpen(false);
    }
  };

  const handleAddSymbolSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const firstMatch = tickerSuggestions[0]?.symbol;
    addSymbolAndClose(firstMatch ?? newTicker);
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
      className="w-64 shrink-0 bg-[#1e222d] border-l border-[#2a2e39] flex flex-col min-h-0 select-none z-20"
      aria-label="Kategorili BIST İzleme Listesi"
    >
      {/* Panel Başlığı */}
      <div className="h-9 px-3 border-b border-[#2a2e39] flex items-center justify-between shrink-0">
        <span className="text-xs font-semibold text-[#f0f3fa]">İzleme Listesi</span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              setAddingSymbolOpen(false);
              setAddingCategoryOpen((prev) => !prev);
            }}
            title="Yeni kategori (bölüm) oluştur"
            aria-label="Yeni kategori oluştur"
            className={`w-6 h-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
              addingCategoryOpen
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
            }`}
          >
            <FolderPlus className="w-3.5 h-3.5" />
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
            className={`w-6 h-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
              addingSymbolOpen
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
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
              className="flex-1 min-w-0 bg-[#1e222d] border border-[#2a2e39] focus:border-[#2962ff] rounded px-2 py-1 text-xs text-[#f0f3fa] placeholder-[#787b86] outline-none"
            />
            <button
              type="submit"
              className="px-2 py-1 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-[11px] font-medium text-white cursor-pointer shrink-0"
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
              className="flex-1 min-w-0 bg-[#1e222d] border border-[#2a2e39] focus:border-[#2962ff] rounded px-2 py-1 text-xs font-mono uppercase text-[#f0f3fa] placeholder-[#787b86] outline-none"
            />
            <button
              type="submit"
              className="px-2 py-1 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-[11px] font-medium text-white cursor-pointer shrink-0"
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
                    key={item.symbol}
                    type="button"
                    onClick={() => addSymbolAndClose(item.symbol)}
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
                className={`group flex items-center justify-between gap-1 px-2 h-7 text-[11px] cursor-pointer transition-colors ${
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
                      className="flex-1 min-w-0 bg-[#131722] border border-[#2962ff] rounded px-1 py-0 text-[11px] text-[#f0f3fa] outline-none"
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

                {/* Kategori Hızlı İşlem İkonları */}
                {!isRenaming && (
                  <div
                    className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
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
                      className="w-5 h-5 rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#363a45] hover:text-[#f0f3fa] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingCategoryId(cat.id);
                        setRenameDraft(cat.name);
                      }}
                      title="Kategoriyi yeniden adlandır"
                      className="w-5 h-5 rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#363a45] hover:text-[#f0f3fa] cursor-pointer"
                    >
                      <Pencil className="w-2.5 h-2.5" />
                    </button>
                    {categories.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteCategory(cat.id)}
                        title="Kategoriyi sil"
                        className="w-5 h-5 rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#ef5350]/20 hover:text-[#ef5350] cursor-pointer"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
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
                            className={`group grid grid-cols-[1fr_auto_auto] items-center gap-1.5 px-3 h-8 text-xs transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#2962ff]/15 text-[#f0f3fa]'
                                : 'hover:bg-[#2a2e39]/70 text-[#d1d4dc]'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <SymbolLogo
                                symbol={entry.symbol}
                                size="sm"
                                ringColor={isSelected ? '#1a2744' : '#1e222d'}
                              />
                              <span className="font-mono font-semibold text-[#f0f3fa] truncate">
                                {entry.symbol}
                              </span>
                              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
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

      {/* Seçili Enstrüman Özet Kartı (TradingView Alt Bilgi Bölümü) */}
      {activeLatest && (
        <div className="border-t border-[#2a2e39] p-3 bg-[#181c27] shrink-0">
          <div className="flex items-center gap-2.5">
            <SymbolLogo
              symbol={activeMeta.symbol}
              meta={activeMeta}
              size="lg"
              ringColor="#181c27"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono font-bold text-sm text-[#f0f3fa] truncate">
                    {activeMeta.symbol}
                  </span>
                  <span
                    className={`px-1 py-0.2 rounded border text-[9px] font-mono shrink-0 ${MARKET_CLASS_META[activeMeta.market].badgeClass}`}
                  >
                    {activeMeta.exchange}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-[#b2b5be] truncate mt-0.5">
                {activeMeta.name} · <span className="text-[#787b86]">{activeMeta.sector}</span>
              </p>
            </div>
          </div>

          <div className="flex items-baseline gap-2 mt-2 font-mono tabular-nums">
            <span className="text-lg font-semibold text-[#f0f3fa]">
              {formatAssetPrice(activeLatest.close, activeMeta.decimals)}
            </span>
            <span className="text-[11px] text-[#787b86]">{activeMeta.currency}</span>
          </div>
          <div
            className={`text-xs font-mono tabular-nums font-medium mt-0.5 ${
              activeChange >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'
            }`}
          >
            {activeChange >= 0 ? '+' : ''}
            {formatAssetPrice(activeChange, activeMeta.decimals)} ({activeChangePct >= 0 ? '+' : ''}
            {activeChangePct.toFixed(2)}%)
          </div>

          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-3 pt-2.5 border-t border-[#2a2e39] text-[11px]">
            <div>
              <div className="text-[#787b86]">Yüksek</div>
              <div className="font-mono tabular-nums text-[#d1d4dc]">
                {formatAssetPrice(activeLatest.high, activeMeta.decimals)}
              </div>
            </div>
            <div>
              <div className="text-[#787b86]">Düşük</div>
              <div className="font-mono tabular-nums text-[#d1d4dc]">
                {formatAssetPrice(activeLatest.low, activeMeta.decimals)}
              </div>
            </div>
            <div>
              <div className="text-[#787b86]">Açılış</div>
              <div className="font-mono tabular-nums text-[#d1d4dc]">
                {formatAssetPrice(activeLatest.open, activeMeta.decimals)}
              </div>
            </div>
            <div>
              <div className="text-[#787b86]">Hacim</div>
              <div className="font-mono tabular-nums text-[#d1d4dc]">
                {activeLatest.volume > 0 ? formatVolumeCompact(activeLatest.volume) : '—'}
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
