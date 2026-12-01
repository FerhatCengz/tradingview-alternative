/**
 * [MODÜL: MOBİL MENÜ & GRAFİK AYARLARI ALT SAYFASI]
 * Amaç: Masaüstündeki üst/alt çubuk araçlarını (Zaman dilimi, tarih aralığı, grafik stili,
 * ölçek ayarları, Çubuk Tekrarı, Pine Editör, Tarihe Git, JSON yedekleme ve iPhone Ana Ekrana
 * Ekle) mobil başparmak erişimine uygun tek bir temiz alt sayfada toplar.
 */

import React from 'react';
import {
  Calendar,
  Code2,
  Download,
  RefreshCw,
  Rewind,
  Save,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import {
  BOTTOM_RANGE_PRESETS,
  CHART_STYLE_LABELS,
  RangePreset,
  TIMEFRAME_ORDER,
  TIMEFRAME_SPECS,
} from '../constants/market';
import { ChartStyle, TimeframeKey } from '../types/chart';

interface MobileMenuSheetProps {
  readonly open: boolean;
  readonly timeframe: TimeframeKey;
  readonly chartStyle: ChartStyle;
  readonly logScale: boolean;
  readonly percentScale: boolean;
  readonly autoScale: boolean;
  readonly isReplayMode: boolean;
  readonly isInstalled: boolean;
  readonly isIOS: boolean;
  readonly onSelectTimeframe: (tf: TimeframeKey) => void;
  readonly onSelectChartStyle: (style: ChartStyle) => void;
  readonly onSelectDateRange: (preset: RangePreset) => void;
  readonly onToggleLogScale: () => void;
  readonly onTogglePercentScale: () => void;
  readonly onResetAutoScale: () => void;
  readonly onOpenGoToDate: () => void;
  readonly onToggleReplay: () => void;
  readonly onOpenPineEditor: () => void;
  readonly onForceRefresh: () => void;
  readonly onSaveWorkspace: () => void;
  readonly onExportJson: () => void;
  readonly onImportJson: () => void;
  readonly onOpenInstallGuide: () => void;
  readonly onClose: () => void;
}

export const MobileMenuSheet: React.FC<MobileMenuSheetProps> = ({
  open,
  timeframe,
  chartStyle,
  logScale,
  percentScale,
  autoScale,
  isReplayMode,
  isInstalled,
  isIOS,
  onSelectTimeframe,
  onSelectChartStyle,
  onSelectDateRange,
  onToggleLogScale,
  onTogglePercentScale,
  onResetAutoScale,
  onOpenGoToDate,
  onToggleReplay,
  onOpenPineEditor,
  onForceRefresh,
  onSaveWorkspace,
  onExportJson,
  onImportJson,
  onOpenInstallGuide,
  onClose,
}) => {
  if (!open) return null;

  const chartStyles = Object.values(ChartStyle) as ChartStyle[];

  return (
    <div
      className="md:hidden fixed inset-0 z-40 flex items-end bg-black/65 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Grafik Ayarları ve Araçlar"
    >
      <div
        className="w-full max-h-[85dvh] bg-[#1e222d] border-t border-[#2a2e39] rounded-t-2xl shadow-2xl flex flex-col overflow-hidden pb-safe animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sürükleme Çubuğu */}
        <div className="pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#434651]" />
        </div>

        {/* Başlık */}
        <div className="px-4 pb-3 pt-1 border-b border-[#2a2e39] flex items-center justify-between shrink-0">
          <h2 className="text-[15px] font-semibold text-[#f0f3fa]">Grafik & Araçlar</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* iPhone / Android Ana Ekrana Ekle Çağrısı (Kurulu değilse göster) */}
          {!isInstalled && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenInstallGuide();
              }}
              className="w-full p-3.5 rounded-xl bg-[#2962ff]/15 border border-[#2962ff]/50 flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-[#2962ff] text-white flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#f0f3fa]">
                    {isIOS ? "iPhone Ana Ekranına Ekle" : "Uygulamayı Ana Ekrana Yükle"}
                  </div>
                  <div className="text-[11px] text-[#9ec5ff] truncate">
                    Tam ekran, tarayıcı çubuğu olmadan kullanın
                  </div>
                </div>
              </div>
              <span className="text-xs font-semibold text-[#60a5fa] shrink-0">Kur →</span>
            </button>
          )}

          {/* Zaman Dilimi */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#787b86]">
              Zaman Dilimi
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {TIMEFRAME_ORDER.map((tf) => {
                const spec = TIMEFRAME_SPECS[tf];
                const active = timeframe === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => {
                      onSelectTimeframe(tf);
                      onClose();
                    }}
                    className={`min-h-[44px] rounded-xl font-mono text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#2962ff] border-[#2962ff] text-white'
                        : 'bg-[#131722] border-[#2a2e39] text-[#d1d4dc]'
                    }`}
                  >
                    {spec.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tarih Aralığı */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#787b86]">
              Tarih Aralığı
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {BOTTOM_RANGE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    onSelectDateRange(preset);
                    onClose();
                  }}
                  className="min-h-[42px] rounded-xl font-mono text-xs font-medium border bg-[#131722] border-[#2a2e39] text-[#b2b5be] active:bg-[#2962ff]/20 active:border-[#2962ff] active:text-[#60a5fa] transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Grafik Stili */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#787b86]">
              Grafik Stili
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {chartStyles.map((style) => {
                const active = chartStyle === style;
                return (
                  <button
                    key={style}
                    type="button"
                    onClick={() => {
                      onSelectChartStyle(style);
                      onClose();
                    }}
                    className={`min-h-[42px] px-3 rounded-xl text-xs font-medium border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#2962ff]/20 border-[#2962ff] text-[#f0f3fa]'
                        : 'bg-[#131722] border-[#2a2e39] text-[#b2b5be]'
                    }`}
                  >
                    {CHART_STYLE_LABELS[style]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ölçek Ayarları */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#787b86]">
              Fiyat Ölçeği
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onToggleLogScale}
                className={`min-h-[44px] rounded-xl font-mono text-xs font-semibold border transition-colors cursor-pointer ${
                  logScale
                    ? 'bg-[#2962ff]/20 border-[#2962ff] text-[#60a5fa]'
                    : 'bg-[#131722] border-[#2a2e39] text-[#b2b5be]'
                }`}
              >
                Logaritmik
              </button>
              <button
                type="button"
                onClick={onTogglePercentScale}
                className={`min-h-[44px] rounded-xl font-mono text-xs font-semibold border transition-colors cursor-pointer ${
                  percentScale
                    ? 'bg-[#2962ff]/20 border-[#2962ff] text-[#60a5fa]'
                    : 'bg-[#131722] border-[#2a2e39] text-[#b2b5be]'
                }`}
              >
                Yüzde (%)
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetAutoScale();
                  onClose();
                }}
                className={`min-h-[44px] rounded-xl font-mono text-xs font-semibold border transition-colors cursor-pointer ${
                  autoScale
                    ? 'bg-[#2962ff]/20 border-[#2962ff] text-[#60a5fa]'
                    : 'bg-[#131722] border-[#2a2e39] text-[#b2b5be]'
                }`}
              >
                Oto Ölçek
              </button>
            </div>
          </div>

          {/* Gelişmiş Araçlar */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#787b86]">
              Araçlar & Yedekleme
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenGoToDate();
                }}
                className="min-h-[46px] px-3 rounded-xl bg-[#131722] border border-[#2a2e39] text-xs font-medium text-[#d1d4dc] flex items-center gap-2 cursor-pointer"
              >
                <Calendar className="w-4 h-4 text-[#2962ff] shrink-0" />
                <span>Tarihe Git</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onToggleReplay();
                }}
                className={`min-h-[46px] px-3 rounded-xl border text-xs font-medium flex items-center gap-2 cursor-pointer ${
                  isReplayMode
                    ? 'bg-[#2962ff]/20 border-[#2962ff] text-[#60a5fa]'
                    : 'bg-[#131722] border-[#2a2e39] text-[#d1d4dc]'
                }`}
              >
                <Rewind className="w-4 h-4 text-[#2962ff] shrink-0" />
                <span>Çubuk Tekrarı</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPineEditor();
                }}
                className="min-h-[46px] px-3 rounded-xl bg-[#131722] border border-[#2a2e39] text-xs font-medium text-[#d1d4dc] flex items-center gap-2 cursor-pointer"
              >
                <Code2 className="w-4 h-4 text-[#fbbf24] shrink-0" />
                <span>Pine Editör</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onForceRefresh();
                  onClose();
                }}
                className="min-h-[46px] px-3 rounded-xl bg-[#131722] border border-[#2a2e39] text-xs font-medium text-[#d1d4dc] flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4 text-[#26a69a] shrink-0" />
                <span>Veriyi Yenile</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSaveWorkspace();
                  onClose();
                }}
                className="min-h-[46px] px-3 rounded-xl bg-[#131722] border border-[#2a2e39] text-xs font-medium text-[#d1d4dc] flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4 text-[#26a69a] shrink-0" />
                <span>Düzeni Kaydet</span>
              </button>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onExportJson();
                    onClose();
                  }}
                  className="min-h-[46px] px-2 rounded-xl bg-[#131722] border border-[#2a2e39] text-[11px] font-medium text-[#d1d4dc] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#787b86]" />
                  <span>Yedek</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onImportJson();
                    onClose();
                  }}
                  className="min-h-[46px] px-2 rounded-xl bg-[#131722] border border-[#2a2e39] text-[11px] font-medium text-[#d1d4dc] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[#787b86]" />
                  <span>Yükle</span>
                </button>
              </div>
            </div>
          </div>

          {/* Dokunmatik Kullanım İpucu */}
          <div className="p-3 rounded-xl bg-[#131722]/70 border border-[#2a2e39]/70 text-[11px] text-[#787b86] leading-relaxed">
            <strong className="text-[#b2b5be]">Dokunmatik İpucu:</strong> Grafikte iki parmakla
            yakınlaştırın, tek parmakla kaydırın, mum değerlerini incelemek için grafikte basılı
            tutun, sağ fiyat ekseninde dikey sürükleyerek ölçeği ayarlayın.
          </div>
        </div>
      </div>
    </div>
  );
};
