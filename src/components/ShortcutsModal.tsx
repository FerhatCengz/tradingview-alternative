/**
 * [MODÜL: KLAVYE KISAYOLLARI PENCERESİ]
 * Amaç: TradingView ile birebir uyumlu tüm klavye kısayollarını
 * kategorize edilmiş temiz bir modal içinde sunar.
 */

import React from 'react';
import { Keyboard, X } from 'lucide-react';
import { TRADINGVIEW_SHORTCUTS } from '../constants/market';

interface ShortcutsModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Klavye Kısayolları"
    >
      <div
        className="w-full max-w-2xl bg-[#1e222d] border border-[#2a2e39] rounded-md shadow-2xl overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[#2a2e39] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[#2962ff]" />
            <h2 className="text-sm font-semibold text-[#f0f3fa]">
              Klavye Kısayolları (TradingView Standardı)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-7 h-7 rounded flex items-center justify-center text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-5 max-h-[72vh] overflow-y-auto">
          {TRADINGVIEW_SHORTCUTS.map((group) => (
            <div key={group.title} className="space-y-2">
              <h3 className="text-xs font-semibold text-[#787b86] pb-1 border-b border-[#2a2e39]">
                {group.title}
              </h3>
              <div className="space-y-1.5">
                {group.items.map((item) => (
                  <div
                    key={item.keys}
                    className="flex items-center justify-between gap-3 text-xs py-0.5"
                  >
                    <span className="text-[#d1d4dc]">{item.description}</span>
                    <kbd className="px-2 py-0.5 rounded bg-[#131722] border border-[#2a2e39] font-mono text-[11px] text-[#f0f3fa] whitespace-nowrap shrink-0">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="px-4 py-2.5 border-t border-[#2a2e39] bg-[#131722] text-[11px] text-[#787b86]">
          İpucu: Klavye kısayollarının aktif olması için grafik alanına bir kez tıklayın. macOS&apos;ta{' '}
          <span className="text-[#d1d4dc] font-mono">⌥ (Option)</span> tuşu sistem tarafından yakalanıyorsa{' '}
          <span className="text-[#d1d4dc] font-mono">1–9 / 0</span> veya{' '}
          <span className="text-[#d1d4dc] font-mono">Shift + Harf</span> kısayollarını doğrudan kullanabilirsiniz.
        </div>
      </div>
    </div>
  );
}
