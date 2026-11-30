/**
 * [MODÜL: PROFESYONEL ÇOKLU GRAFİK DÜZENİ SEÇİCİ MENÜSÜ]
 * Amaç: TradingView Pro çoklu ekran seçicisi — 8 ızgara şeması (1, 1×2, 2×1, 1+2, 1/2,
 * 1×3, 2×2, 2×3), 4 tek tık BIST çalışma şablonu (MTF, Bankacılık, Sanayi, 6'lı Tarama),
 * 4 yönlü senkronizasyon (Sembol, Zaman Dilimi, Tarih Aralığı, Artı İşareti) ve
 * bölücü oran sıfırlama kontrolü sunar.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, RotateCcw, Sparkles } from 'lucide-react';
import {
  CHART_LAYOUT_PRESETS,
  MULTICHART_SPLIT_LIMITS,
  MULTICHART_WORKFLOW_TEMPLATES,
  MultiChartTemplateId,
} from '../constants/market';
import { ChartLayoutPreset } from '../types/chart';

export interface LayoutSelectorMenuProps {
  readonly preset: ChartLayoutPreset;
  readonly syncSymbol: boolean;
  readonly syncTimeframe: boolean;
  readonly syncCrosshair: boolean;
  readonly syncTimeRange: boolean;
  readonly colSplit: number;
  readonly rowSplit: number;
  readonly onSelectPreset: (preset: ChartLayoutPreset) => void;
  readonly onApplyTemplate: (templateId: MultiChartTemplateId) => void;
  readonly onResetSplits: () => void;
  readonly onToggleSyncSymbol: () => void;
  readonly onToggleSyncTimeframe: () => void;
  readonly onToggleSyncCrosshair: () => void;
  readonly onToggleSyncTimeRange: () => void;
}

/** 8 farklı çoklu grafik düzeni için keskin TradingView SVG ikonları */
function LayoutPresetIcon({
  preset,
  className = 'w-4 h-4',
}: {
  readonly preset: ChartLayoutPreset;
  readonly className?: string;
}) {
  switch (preset) {
    case '1':
      return (
        <svg viewBox="0 0 20 18" className={className} fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="2" y="2" width="16" height="14" rx="1.5" />
        </svg>
      );
    case '2h':
      return (
        <svg viewBox="0 0 20 18" className={className} fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="2" y="2" width="16" height="14" rx="1.5" />
          <line x1="10" y1="2" x2="10" y2="16" />
        </svg>
      );
    case '2v':
      return (
        <svg viewBox="0 0 20 18" className={className} fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="2" y="2" width="16" height="14" rx="1.5" />
          <line x1="2" y1="9" x2="18" y2="9" />
        </svg>
      );
    case '3':
      return (
        <svg viewBox="0 0 20 18" className={className} fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="2" y="2" width="16" height="14" rx="1.5" />
          <line x1="10" y1="2" x2="10" y2="16" />
          <line x1="10" y1="9" x2="18" y2="9" />
        </svg>
      );
    case '3t':
      return (
        <svg viewBox="0 0 20 18" className={className} fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="2" y="2" width="16" height="14" rx="1.5" />
          <line x1="2" y1="9" x2="18" y2="9" />
          <line x1="10" y1="9" x2="10" y2="16" />
        </svg>
      );
    case '3h':
      return (
        <svg viewBox="0 0 20 18" className={className} fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="2" y="2" width="16" height="14" rx="1.5" />
          <line x1="7.3" y1="2" x2="7.3" y2="16" />
          <line x1="12.7" y1="2" x2="12.7" y2="16" />
        </svg>
      );
    case '4':
      return (
        <svg viewBox="0 0 20 18" className={className} fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="2" y="2" width="16" height="14" rx="1.5" />
          <line x1="10" y1="2" x2="10" y2="16" />
          <line x1="2" y1="9" x2="18" y2="9" />
        </svg>
      );
    case '6':
      return (
        <svg viewBox="0 0 20 18" className={className} fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="2" y="2" width="16" height="14" rx="1.5" />
          <line x1="7.3" y1="2" x2="7.3" y2="16" />
          <line x1="12.7" y1="2" x2="12.7" y2="16" />
          <line x1="2" y1="9" x2="18" y2="9" />
        </svg>
      );
  }
}

export function LayoutSelectorMenu({
  preset,
  syncSymbol,
  syncTimeframe,
  syncCrosshair,
  syncTimeRange,
  colSplit,
  rowSplit,
  onSelectPreset,
  onApplyTemplate,
  onResetSplits,
  onToggleSyncSymbol,
  onToggleSyncTimeframe,
  onToggleSyncCrosshair,
  onToggleSyncTimeRange,
}: LayoutSelectorMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const activeMeta = CHART_LAYOUT_PRESETS.find((p) => p.id === preset) ?? CHART_LAYOUT_PRESETS[0];
  const isMulti = preset !== '1';
  const hasCustomSplit =
    Math.abs(colSplit - MULTICHART_SPLIT_LIMITS.DEFAULT) > 0.015 ||
    Math.abs(rowSplit - MULTICHART_SPLIT_LIMITS.DEFAULT) > 0.015;

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur();
          setOpen((prev) => !prev);
        }}
        title="Çoklu Grafik Düzeni (1 / 2 / 3 / 4 / 6 Panel · Şablonlar & Senkronizasyon)"
        aria-label="Çoklu Grafik Düzeni"
        className={`flex items-center gap-1.5 h-8 px-2 rounded text-xs transition-colors cursor-pointer ${
          open || isMulti
            ? 'bg-[#2962ff]/20 text-[#60a5fa] border border-[#2962ff]/40'
            : 'text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
        }`}
      >
        <LayoutPresetIcon preset={preset} className="w-4 h-4" />
        {isMulti && (
          <span className="font-mono text-[10px] font-semibold leading-none hidden sm:inline">
            {activeMeta.badgeLabel}
          </span>
        )}
        <ChevronDown className="w-3 h-3 opacity-80" />
      </button>

      {open && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute right-0 top-9 w-80 max-h-[82vh] overflow-y-auto bg-[#1e222d] border border-[#2a2e39] rounded-md shadow-2xl py-2.5 z-50 text-xs"
        >
          {/* 1. Izgara Şemaları (8 Profesyonel Düzen) */}
          <div className="px-3 pb-2.5 border-b border-[#2a2e39]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-semibold tracking-wider uppercase text-[#787b86]">
                Grafik Düzeni Seç
              </span>
              {isMulti && hasCustomSplit && (
                <button
                  type="button"
                  onClick={onResetSplits}
                  title="Sürüklenmiş panel oranlarını %50 / %50 eşitle"
                  className="flex items-center gap-1 text-[10px] text-[#60a5fa] hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Oranları Eşitle</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {CHART_LAYOUT_PRESETS.map((item) => {
                const active = preset === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectPreset(item.id);
                      setOpen(false);
                    }}
                    title={`${item.label} — ${item.description}`}
                    className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#2962ff]/20 border-[#2962ff] text-[#60a5fa]'
                        : 'bg-[#131722] border-[#2a2e39] text-[#b2b5be] hover:border-[#434651] hover:text-[#f0f3fa]'
                    }`}
                  >
                    <LayoutPresetIcon preset={item.id} className="w-5 h-5" />
                    <span className="font-mono text-[10px] leading-none">{item.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-2 flex items-center justify-between text-[11px] text-[#b2b5be]">
              <span className="font-medium text-[#f0f3fa]">{activeMeta.label}</span>
              <span className="text-[10px] text-[#787b86]">{activeMeta.description}</span>
            </div>
          </div>

          {/* 2. Tek Tık BIST Çalışma Şablonları */}
          <div className="px-3 py-2.5 border-b border-[#2a2e39]">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider uppercase text-[#787b86] mb-1.5">
              <Sparkles className="w-3 h-3 text-[#2962ff]" />
              <span>Hızlı BIST Çalışma Şablonları</span>
            </div>
            <div className="flex flex-col gap-1">
              {MULTICHART_WORKFLOW_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    onApplyTemplate(tpl.id);
                    setOpen(false);
                  }}
                  className="w-full px-2 py-1.5 rounded bg-[#131722]/70 hover:bg-[#2a2e39] border border-[#2a2e39]/80 hover:border-[#434651] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[#f0f3fa] font-medium text-[11px] leading-tight">
                      {tpl.label}
                    </div>
                    <div className="text-[10px] text-[#787b86] font-mono leading-tight mt-0.5 truncate">
                      {tpl.subtitle}
                    </div>
                  </div>
                  <LayoutPresetIcon preset={tpl.preset} className="w-4 h-4 text-[#60a5fa] shrink-0" />
                </button>
              ))}
            </div>
          </div>

          {/* 3. TradingView "Düzen İçinde Eşitle" (4 Yönlü Senkronizasyon) */}
          <div className="px-3 pt-2">
            <div className="text-[10px] font-semibold tracking-wider uppercase text-[#787b86] mb-1.5">
              Düzen İçinde Eşitle
            </div>

            <SyncToggleRow
              label="Sembol"
              hint="Aynı hisse · Çoklu zaman dilimi analizi"
              checked={syncSymbol}
              onToggle={onToggleSyncSymbol}
            />
            <SyncToggleRow
              label="Zaman Dilimi"
              hint="Tüm panellerde aynı periyot"
              checked={syncTimeframe}
              onToggle={onToggleSyncTimeframe}
            />
            <SyncToggleRow
              label="Tarih Aralığı"
              hint="Kaydırma ve yakınlaştırmayı tüm panellerde eşitle"
              checked={syncTimeRange}
              onToggle={onToggleSyncTimeRange}
            />
            <SyncToggleRow
              label="Artı İşareti"
              hint="İmleç tarihini tüm panellerde anlık yansıt"
              checked={syncCrosshair}
              onToggle={onToggleSyncCrosshair}
            />
          </div>
        </div>
      )}
    </div>
  );
}

interface SyncToggleRowProps {
  readonly label: string;
  readonly hint: string;
  readonly checked: boolean;
  readonly onToggle: () => void;
}

function SyncToggleRow({ label, hint, checked, onToggle }: SyncToggleRowProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="w-full py-1.5 px-1.5 -mx-1.5 rounded flex items-center justify-between gap-2 text-left hover:bg-[#2a2e39] transition-colors cursor-pointer"
    >
      <div className="min-w-0">
        <div className="text-[#d1d4dc] font-medium leading-tight">{label}</div>
        <div className="text-[10px] text-[#787b86] leading-tight mt-0.5 truncate">{hint}</div>
      </div>
      <span
        className={`w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 transition-colors ${
          checked
            ? 'bg-[#2962ff] border-[#2962ff] text-white'
            : 'bg-[#131722] border-[#434651] text-transparent'
        }`}
      >
        <Check className="w-3 h-3" />
      </span>
    </button>
  );
}
