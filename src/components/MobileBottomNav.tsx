/**
 * [MODÜL: MOBİL ALT NAVİGASYON ÇUBUĞU (TRADINGVIEW iOS DENEYİMİ)]
 * Amaç: Mobil ekranlarda (< 768px) başparmak erişim bölgesinde (thumb-zone)
 * Grafik, İzleme, Çizim, Göstergeler ve Menü geçişlerini 44px+ dokunma hedefleri
 * ve iOS Home Indicator safe-area desteğiyle sunar.
 */

import React from 'react';
import {
  Activity,
  CandlestickChart,
  List,
  PencilRuler,
  SlidersHorizontal,
} from 'lucide-react';

export type MobileActiveTab = 'chart' | 'watchlist' | 'drawing' | 'indicators' | 'menu';

interface MobileBottomNavProps {
  readonly activeTab: MobileActiveTab;
  readonly isDrawingActive: boolean;
  readonly activeIndicatorCount: number;
  readonly onSelectTab: (tab: MobileActiveTab) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  isDrawingActive,
  activeIndicatorCount,
  onSelectTab,
}) => {
  const tabs: ReadonlyArray<{
    readonly id: MobileActiveTab;
    readonly label: string;
    readonly icon: React.ReactNode;
    readonly badge?: string | number;
    readonly highlight?: boolean;
  }> = [
    {
      id: 'chart',
      label: 'Grafik',
      icon: <CandlestickChart className="w-5 h-5" />,
    },
    {
      id: 'watchlist',
      label: 'İzleme',
      icon: <List className="w-5 h-5" />,
    },
    {
      id: 'drawing',
      label: 'Çizim',
      icon: <PencilRuler className="w-5 h-5" />,
      highlight: isDrawingActive,
    },
    {
      id: 'indicators',
      label: 'Gösterge',
      icon: <Activity className="w-5 h-5" />,
      badge: activeIndicatorCount > 0 ? activeIndicatorCount : undefined,
    },
    {
      id: 'menu',
      label: 'Menü',
      icon: <SlidersHorizontal className="w-5 h-5" />,
    },
  ];

  return (
    <nav
      aria-label="Mobil alt gezinme"
      className="md:hidden shrink-0 bg-[#181c27]/95 backdrop-blur-md border-t border-[#2a2e39] pb-safe pl-safe pr-safe z-30"
    >
      <div className="grid grid-cols-5 h-14">
        {tabs.map((tab) => {
          const isCurrent = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              aria-current={isCurrent ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors active:scale-95 cursor-pointer ${
                isCurrent
                  ? 'text-[#2962ff]'
                  : tab.highlight
                    ? 'text-[#60a5fa]'
                    : 'text-[#8c909c] active:text-[#f0f3fa]'
              }`}
            >
              {/* Üst aktif çizgi vurgusu */}
              {isCurrent && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] rounded-b bg-[#2962ff]" />
              )}

              <span className="relative flex items-center justify-center">
                {tab.icon}
                {tab.badge !== undefined && (
                  <span className="absolute -top-1 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#2962ff] text-[9px] font-mono font-bold text-white flex items-center justify-center">
                    {tab.badge}
                  </span>
                )}
              </span>
              <span className="text-[10px] font-medium leading-none tracking-tight">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
