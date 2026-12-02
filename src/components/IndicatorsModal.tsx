/**
 * [MODÜL: TRADINGVIEW GÖSTERGELER, METRİKLER VE STRATEJİLER PENCERESİ]
 * Amaç: TradingView'ın arama, kategori filtreleme, favori yıldızlama ve tek tıkla
 * ekleme/çıkarma özellikli profesyonel indikatör kataloğunu sunar.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Check,
  Code2,
  Eye,
  EyeOff,
  Layers,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { INDICATOR_CATALOG, INDICATOR_CATEGORY_LABELS } from '../constants/market';
import {
  ActiveIndicator,
  IndicatorCategory,
  IndicatorDefinition,
  IndicatorId,
  IndicatorPlacement,
} from '../types/chart';

type SidebarSection = 'favorites' | 'all' | 'active' | IndicatorCategory;
type PlacementFilter = 'all' | IndicatorPlacement;

interface IndicatorsModalProps {
  readonly open: boolean;
  readonly activeIndicators: ReadonlyArray<ActiveIndicator>;
  readonly favoriteIndicators: ReadonlyArray<IndicatorId>;
  readonly onClose: () => void;
  readonly onToggleIndicator: (id: IndicatorId) => void;
  readonly onToggleVisibility: (id: IndicatorId) => void;
  readonly onRemoveIndicator: (id: IndicatorId) => void;
  readonly onClearAllIndicators: () => void;
  readonly onToggleFavorite: (id: IndicatorId) => void;
  readonly onOpenInPineEditor?: (id: IndicatorId) => void;
}

export function IndicatorsModal({
  open,
  activeIndicators,
  favoriteIndicators,
  onClose,
  onToggleIndicator,
  onToggleVisibility,
  onRemoveIndicator,
  onClearAllIndicators,
  onToggleFavorite,
  onOpenInPineEditor,
}: IndicatorsModalProps) {
  const [section, setSection] = useState<SidebarSection>('all');
  const [placementFilter, setPlacementFilter] = useState<PlacementFilter>('all');
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => searchRef.current?.focus(), 20);
    }
  }, [open]);

  const activeMap = useMemo(() => {
    const map = new Map<IndicatorId, ActiveIndicator>();
    for (const ind of activeIndicators) {
      map.set(ind.id, ind);
    }
    return map;
  }, [activeIndicators]);

  const favoriteSet = useMemo(() => new Set<IndicatorId>(favoriteIndicators), [favoriteIndicators]);

  const filteredItems: ReadonlyArray<IndicatorDefinition> = useMemo(() => {
    const q = query.trim().toLowerCase();
    return INDICATOR_CATALOG.filter((item) => {
      if (placementFilter !== 'all' && item.placement !== placementFilter) {
        return false;
      }

      if (!q) {
        if (section === 'favorites' && !favoriteSet.has(item.id)) return false;
        if (section === 'active' && !activeMap.has(item.id)) return false;
        if (
          section !== 'all' &&
          section !== 'favorites' &&
          section !== 'active' &&
          item.category !== section
        ) {
          return false;
        }
        return true;
      }

      // Arama yapılırken tüm katalog içinde ara (TradingView davranışı)
      return (
        item.name.toLowerCase().includes(q) ||
        item.shortName.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.some((kw) => kw.toLowerCase().includes(q))
      );
    });
  }, [activeMap, favoriteSet, placementFilter, query, section]);

  if (!open) return null;

  const sidebarItems: ReadonlyArray<{
    readonly id: SidebarSection;
    readonly label: string;
    readonly count?: number;
    readonly icon: React.ReactNode;
  }> = [
    {
      id: 'favorites',
      label: 'Favoriler',
      count: favoriteIndicators.length,
      icon: <Star className="w-3.5 h-3.5" />,
    },
    {
      id: 'active',
      label: 'Grafiktekiler',
      count: activeIndicators.length,
      icon: <Layers className="w-3.5 h-3.5" />,
    },
    {
      id: 'all',
      label: 'Tüm Teknikler',
      count: INDICATOR_CATALOG.length,
      icon: <Activity className="w-3.5 h-3.5" />,
    },
    {
      id: IndicatorCategory.MOVING_AVERAGE,
      label: INDICATOR_CATEGORY_LABELS[IndicatorCategory.MOVING_AVERAGE],
      icon: <TrendingUp className="w-3.5 h-3.5" />,
    },
    {
      id: IndicatorCategory.OSCILLATOR,
      label: INDICATOR_CATEGORY_LABELS[IndicatorCategory.OSCILLATOR],
      icon: <Activity className="w-3.5 h-3.5" />,
    },
    {
      id: IndicatorCategory.VOLUME,
      label: INDICATOR_CATEGORY_LABELS[IndicatorCategory.VOLUME],
      icon: <BarChart3 className="w-3.5 h-3.5" />,
    },
    {
      id: IndicatorCategory.VOLATILITY,
      label: INDICATOR_CATEGORY_LABELS[IndicatorCategory.VOLATILITY],
      icon: <Layers className="w-3.5 h-3.5" />,
    },
    {
      id: IndicatorCategory.PRICE_ACTION,
      label: INDICATOR_CATEGORY_LABELS[IndicatorCategory.PRICE_ACTION],
      icon: <Sparkles className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <div
      className="fixed inset-0 bg-black/65 flex items-end md:items-center justify-center p-0 md:p-4 z-50"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Göstergeler, metrikler ve stratejiler"
    >
      <div
        className="w-full md:max-w-3xl h-[90dvh] md:h-[560px] md:max-h-[84vh] bg-[#1e222d] border-t md:border border-[#2a2e39] rounded-t-2xl md:rounded-lg shadow-2xl flex flex-col overflow-hidden pb-safe md:pb-0 animate-sheet-up md:animate-none"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Mobil Sürükleme Çubuğu */}
        <div className="pt-2.5 pb-1 flex justify-center md:hidden shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#434651]" />
        </div>

        {/* Başlık */}
        <div className="px-4 md:px-5 py-3 md:py-3.5 border-b border-[#2a2e39] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-[15px] md:text-base font-semibold text-[#f0f3fa] truncate">
              Göstergeler ve Stratejiler
            </h2>
            <span className="font-mono text-[11px] text-[#787b86] shrink-0">
              ({activeIndicators.length})
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-10 h-10 md:w-7 md:h-7 rounded-lg md:rounded flex items-center justify-center text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
          >
            <X className="w-5 h-5 md:w-4 md:h-4" />
          </button>
        </div>

        {/* Arama Satırı */}
        <div className="px-4 md:px-5 py-2.5 border-b border-[#2a2e39] bg-[#181c27] flex items-center gap-2.5 shrink-0">
          <Search className="w-4 h-4 text-[#787b86] shrink-0" />
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
            }}
            placeholder="Gösterge ara (Gold Mum, Squeeze, RSI, MACD...)"
            className="flex-1 bg-transparent text-base md:text-sm text-[#f0f3fa] placeholder-[#787b86] outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="w-8 h-8 flex items-center justify-center text-[#787b86] hover:text-[#f0f3fa] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Mobil Yatay Kategori Şeridi */}
        <div className="md:hidden flex items-center gap-1.5 px-3 py-2 border-b border-[#2a2e39] bg-[#181c27]/70 overflow-x-auto no-scrollbar shrink-0">
          {sidebarItems.map((item) => {
            const isSelected = section === item.id && !query;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setQuery('');
                }}
                className={`min-h-[36px] px-3 rounded-lg text-xs whitespace-nowrap flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#2962ff] text-white font-semibold'
                    : 'bg-[#131722] border border-[#2a2e39] text-[#b2b5be]'
                }`}
              >
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span className={`font-mono text-[10px] ${isSelected ? 'text-white/80' : 'text-[#787b86]'}`}>
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Gövde: Sol Kategori Menüsü + Sağ Gösterge Listesi */}
        <div className="flex flex-1 min-h-0">
          {/* Sol Kategori Kenar Çubuğu (Masaüstü) */}
          <nav
            className="hidden md:flex w-52 shrink-0 border-r border-[#2a2e39] p-2.5 flex-col justify-between overflow-y-auto bg-[#181c27]/60"
            aria-label="Gösterge kategorileri"
          >
            <div className="space-y-0.5">
              {sidebarItems.map((item) => {
                const isSelected = section === item.id && !query;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setQuery('');
                    }}
                    className={`w-full px-2.5 py-2 rounded text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#2a2e39] text-[#f0f3fa] font-medium'
                        : 'text-[#b2b5be] hover:bg-[#2a2e39]/60 hover:text-[#f0f3fa]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className={isSelected ? 'text-[#2962ff]' : 'text-[#787b86]'}>
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.count !== undefined && (
                      <span className="font-mono text-[10px] text-[#787b86] shrink-0">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {activeIndicators.length > 0 && (
              <button
                type="button"
                onClick={onClearAllIndicators}
                className="mt-3 w-full px-2.5 py-1.5 rounded text-xs text-[#ef5350] hover:bg-[#ef5350]/15 flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-[#ef5350]/25"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Tümünü Kaldır</span>
              </button>
            )}
          </nav>

          {/* Sağ Liste Alanı */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            {/* Yerleşim Filtreleri + Mobil Tümünü Kaldır */}
            <div className="px-3 md:px-4 py-2 border-b border-[#2a2e39] flex items-center justify-between gap-2 shrink-0 overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1 shrink-0">
                {(
                  [
                    { id: 'all', label: 'Tümü' },
                    { id: 'overlay', label: 'Üst Katman' },
                    { id: 'subpane', label: 'Alt Panel' },
                  ] as const
                ).map((tab) => {
                  const active = placementFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPlacementFilter(tab.id)}
                      className={`px-2.5 py-1.5 md:py-1 rounded text-xs whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#f0f3fa] text-[#131722] font-semibold'
                          : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {activeIndicators.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearAllIndicators}
                    className="md:hidden px-2 py-1 rounded text-[11px] text-[#ef5350] bg-[#ef5350]/10 border border-[#ef5350]/25 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Temizle</span>
                  </button>
                )}
                <span className="text-[11px] text-[#787b86] font-mono hidden sm:inline">
                  {filteredItems.length} gösterge
                </span>
              </div>
            </div>

            {/* Gösterge Satırları */}
            <div className="flex-1 overflow-y-auto divide-y divide-[#2a2e39]/40">
              {filteredItems.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-xs text-[#787b86] gap-1.5 p-6">
                  <span>Aramanızla eşleşen gösterge bulunamadı.</span>
                </div>
              ) : (
                filteredItems.map((def) => {
                  const activeEntry = activeMap.get(def.id);
                  const isActive = Boolean(activeEntry);
                  const isFavorite = favoriteSet.has(def.id);

                  return (
                    <div
                      key={def.id}
                      onClick={() => onToggleIndicator(def.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onToggleIndicator(def.id);
                        }
                      }}
                      className={`group px-4 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isActive ? 'bg-[#2962ff]/10 hover:bg-[#2962ff]/15' : 'hover:bg-[#2a2e39]/70'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        {/* Favori Yıldızı */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite(def.id);
                          }}
                          title={isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                          className={`mt-0.5 p-0.5 rounded transition-colors cursor-pointer shrink-0 ${
                            isFavorite
                              ? 'text-[#f59e0b]'
                              : 'text-[#434651] group-hover:text-[#787b86] hover:text-[#f59e0b]'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${isFavorite ? 'fill-[#f59e0b]' : ''}`} />
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: def.color }}
                            />
                            <span className="text-xs font-medium text-[#f0f3fa] truncate">
                              {def.name}
                            </span>
                            <span className="hidden min-[400px]:inline font-mono text-[10px] text-[#787b86] shrink-0">
                              {def.paramsLabel}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#787b86] truncate mt-0.5">
                            {def.description}
                          </p>
                        </div>
                      </div>

                      {/* Sağ Kontroller: Tür Etiketi + Gizle + Ekle/Çıkar */}
                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {(def.id === IndicatorId.GOLD_CANDLE ||
                          def.id === IndicatorId.GOLD_CANDLE_BEAR) &&
                          onOpenInPineEditor && (
                            <button
                              type="button"
                              onClick={() => onOpenInPineEditor(def.id)}
                              title={`${def.name} kodunu Pine Editörde aç ve derle`}
                              className={`h-8 sm:h-7 px-2 rounded text-[11px] font-medium flex items-center gap-1 border transition-colors cursor-pointer ${
                                def.id === IndicatorId.GOLD_CANDLE
                                  ? 'bg-[#f5b800]/15 text-[#ffd54f] hover:bg-[#f5b800]/25 border-[#f5b800]/30'
                                  : 'bg-[#e040fb]/15 text-[#f5b3ff] hover:bg-[#e040fb]/25 border-[#e040fb]/30'
                              }`}
                            >
                              <Code2 className="w-3.5 h-3.5" />
                              <span className="hidden min-[380px]:inline">Pine</span>
                            </button>
                          )}

                        <span className="hidden sm:inline text-[10px] text-[#787b86] px-1.5 py-0.5 rounded bg-[#131722] border border-[#2a2e39]">
                          {def.placement === 'overlay' ? 'Üst Katman' : 'Alt Panel'}
                        </span>

                        {isActive && activeEntry && (
                          <button
                            type="button"
                            onClick={() => onToggleVisibility(def.id)}
                            title={activeEntry.visible ? 'Grafikte gizle' : 'Grafikte göster'}
                            className="w-8 h-8 sm:w-7 sm:h-7 rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
                          >
                            {activeEntry.visible ? (
                              <Eye className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5 text-[#f59e0b]" />
                            )}
                          </button>
                        )}

                        {isActive ? (
                          <button
                            type="button"
                            onClick={() => onRemoveIndicator(def.id)}
                            title="Grafikten kaldır"
                            className="h-8 sm:h-7 px-2.5 rounded text-xs font-medium flex items-center gap-1 bg-[#ef5350]/15 text-[#ef5350] hover:bg-[#ef5350] hover:text-white transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Çıkar</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onToggleIndicator(def.id)}
                            title="Grafiğe ekle"
                            className="h-8 sm:h-7 px-2.5 rounded text-xs font-medium flex items-center gap-1 bg-[#2962ff]/15 text-[#2962ff] hover:bg-[#2962ff] hover:text-white transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Ekle</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Alt Bilgi */}
            <div className="px-4 py-2 border-t border-[#2a2e39] bg-[#131722] flex items-center justify-between text-[11px] text-[#787b86] shrink-0">
              <span>
                İpucu: Grafik üzerindeki her göstergenin yanındaki{' '}
                <strong className="text-[#d1d4dc]">👁</strong> ve{' '}
                <strong className="text-[#d1d4dc]">×</strong> butonlarıyla anında gizleyip
                çıkarabilirsiniz.
              </span>
              <span className="font-mono hidden sm:inline flex items-center gap-1 text-[#26a69a]">
                <Check className="w-3 h-3 inline mr-1" />
                Otomatik Kayıt
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
