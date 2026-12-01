/**
 * [MODÜL: MOBİL ÇİZİM ARAÇLARI ALT SAYFASI (BOTTOM SHEET)]
 * Amaç: Mobil ekranlarda sol dikey araç çubuğunun yerini alarak tüm TradingView çizim
 * araçlarını (Trend, Kanal, Fibonacci, Long/Short R:R, Kutu, Fırça, Metin, Cetvel)
 * 44px+ dokunma hedefli bir ızgara ve hızlı yardımcı kontrollerle sunar.
 */

import React from 'react';
import {
  ArrowUpRight,
  Columns2,
  Eye,
  EyeOff,
  GitCommitVertical,
  Infinity as InfinityIcon,
  Layers,
  Lock,
  Magnet,
  Minus,
  MousePointer2,
  PenTool,
  Redo2,
  Ruler,
  Square,
  Trash2,
  TrendingUp,
  Type,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import { DrawingToolType } from '../types/chart';

interface MobileDrawingSheetProps {
  readonly open: boolean;
  readonly activeTool: DrawingToolType;
  readonly magnetEnabled: boolean;
  readonly stayInDrawingMode: boolean;
  readonly lockAllDrawings: boolean;
  readonly hideAllDrawings: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly drawingCount: number;
  readonly onSelectTool: (tool: DrawingToolType) => void;
  readonly onToggleMagnet: () => void;
  readonly onToggleStayInMode: () => void;
  readonly onToggleLockAll: () => void;
  readonly onToggleHideAll: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onClearAll: () => void;
  readonly onClose: () => void;
}

const PositionToolIcon: React.FC<{ readonly variant: 'long' | 'short' }> = ({ variant }) => {
  const isLong = variant === 'long';
  return (
    <span className="flex flex-col w-5 h-5 rounded overflow-hidden border border-white/15 shrink-0">
      <span
        className={`flex-1 ${
          isLong ? 'bg-[#26a69a]/65 border-b border-[#d1d4dc]' : 'bg-[#ef5350]/65 border-b border-[#d1d4dc]'
        }`}
      />
      <span className={`flex-1 ${isLong ? 'bg-[#ef5350]/65' : 'bg-[#26a69a]/65'}`} />
    </span>
  );
};

export const MobileDrawingSheet: React.FC<MobileDrawingSheetProps> = ({
  open,
  activeTool,
  magnetEnabled,
  stayInDrawingMode,
  lockAllDrawings,
  hideAllDrawings,
  canUndo,
  canRedo,
  drawingCount,
  onSelectTool,
  onToggleMagnet,
  onToggleStayInMode,
  onToggleLockAll,
  onToggleHideAll,
  onUndo,
  onRedo,
  onClearAll,
  onClose,
}) => {
  if (!open) return null;

  const tools: ReadonlyArray<{
    readonly id: DrawingToolType;
    readonly label: string;
    readonly icon: React.ReactNode;
  }> = [
    { id: DrawingToolType.SELECT, label: 'İmleç / Seç', icon: <MousePointer2 className="w-5 h-5" /> },
    { id: DrawingToolType.TRENDLINE, label: 'Trend Çizgisi', icon: <TrendingUp className="w-5 h-5" /> },
    { id: DrawingToolType.RAY, label: 'Trend Işını', icon: <ArrowUpRight className="w-5 h-5" /> },
    { id: DrawingToolType.HORIZONTAL, label: 'Yatay Çizgi', icon: <Minus className="w-5 h-5" /> },
    { id: DrawingToolType.VERTICAL, label: 'Dikey Çizgi', icon: <GitCommitVertical className="w-5 h-5" /> },
    { id: DrawingToolType.CHANNEL, label: 'Paralel Kanal', icon: <Columns2 className="w-5 h-5" /> },
    { id: DrawingToolType.FIBONACCI, label: 'Fibonacci', icon: <Layers className="w-5 h-5" /> },
    { id: DrawingToolType.RECTANGLE, label: 'Dikdörtgen', icon: <Square className="w-5 h-5" /> },
    { id: DrawingToolType.BRUSH, label: 'Fırça', icon: <PenTool className="w-5 h-5" /> },
    { id: DrawingToolType.LONG_POSITION, label: 'Alış (Long R:R)', icon: <PositionToolIcon variant="long" /> },
    { id: DrawingToolType.SHORT_POSITION, label: 'Satış (Short R:R)', icon: <PositionToolIcon variant="short" /> },
    { id: DrawingToolType.TEXT, label: 'Metin Notu', icon: <Type className="w-5 h-5" /> },
    { id: DrawingToolType.MEASURE, label: 'Cetvel / Ölç', icon: <Ruler className="w-5 h-5" /> },
  ];

  return (
    <div
      className="md:hidden fixed inset-0 z-40 flex items-end bg-black/65 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Çizim Araçları"
    >
      <div
        className="w-full max-h-[82dvh] bg-[#1e222d] border-t border-[#2a2e39] rounded-t-2xl shadow-2xl flex flex-col overflow-hidden pb-safe animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sürükleme Çubuğu */}
        <div className="pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#434651]" />
        </div>

        {/* Başlık */}
        <div className="px-4 pb-3 pt-1 border-b border-[#2a2e39] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-semibold text-[#f0f3fa]">Çizim Araçları</h2>
            {drawingCount > 0 && (
              <span className="font-mono text-[11px] text-[#787b86]">({drawingCount})</span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Kaydırılabilir İçerik */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Çizim Araçları Izgarası */}
          <div className="grid grid-cols-3 gap-2">
            {tools.map((tool) => {
              const isSelected = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => {
                    onSelectTool(tool.id);
                    onClose();
                  }}
                  className={`min-h-[68px] px-2 py-2.5 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition-colors active:scale-95 cursor-pointer ${
                    isSelected
                      ? 'bg-[#2962ff]/20 border-[#2962ff] text-[#f0f3fa]'
                      : 'bg-[#131722] border-[#2a2e39] text-[#b2b5be] active:bg-[#2a2e39]'
                  }`}
                >
                  <span className={isSelected ? 'text-[#60a5fa]' : 'text-[#b2b5be]'}>
                    {tool.icon}
                  </span>
                  <span className="text-[11px] font-medium text-center leading-tight">
                    {tool.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Yardımcı Modlar */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#787b86]">
              Çizim Seçenekleri
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onToggleMagnet}
                className={`min-h-[44px] px-3 rounded-xl border flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
                  magnetEnabled
                    ? 'bg-[#2962ff]/20 border-[#2962ff] text-[#60a5fa]'
                    : 'bg-[#131722] border-[#2a2e39] text-[#b2b5be]'
                }`}
              >
                <Magnet className="w-4 h-4 shrink-0" />
                <span>Mıknatıs (OHLC)</span>
              </button>

              <button
                type="button"
                onClick={onToggleStayInMode}
                className={`min-h-[44px] px-3 rounded-xl border flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
                  stayInDrawingMode
                    ? 'bg-[#2962ff]/20 border-[#2962ff] text-[#60a5fa]'
                    : 'bg-[#131722] border-[#2a2e39] text-[#b2b5be]'
                }`}
              >
                <InfinityIcon className="w-4 h-4 shrink-0" />
                <span>Peş Peşe Çiz</span>
              </button>

              <button
                type="button"
                onClick={onToggleLockAll}
                className={`min-h-[44px] px-3 rounded-xl border flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
                  lockAllDrawings
                    ? 'bg-[#f59e0b]/15 border-[#f59e0b]/60 text-[#fcd34d]'
                    : 'bg-[#131722] border-[#2a2e39] text-[#b2b5be]'
                }`}
              >
                {lockAllDrawings ? (
                  <Lock className="w-4 h-4 shrink-0" />
                ) : (
                  <Unlock className="w-4 h-4 shrink-0" />
                )}
                <span>{lockAllDrawings ? 'Kilitli' : 'Çizimleri Kilitle'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleHideAll}
                className={`min-h-[44px] px-3 rounded-xl border flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
                  hideAllDrawings
                    ? 'bg-[#f59e0b]/15 border-[#f59e0b]/60 text-[#fcd34d]'
                    : 'bg-[#131722] border-[#2a2e39] text-[#b2b5be]'
                }`}
              >
                {hideAllDrawings ? (
                  <EyeOff className="w-4 h-4 shrink-0" />
                ) : (
                  <Eye className="w-4 h-4 shrink-0" />
                )}
                <span>{hideAllDrawings ? 'Gizli' : 'Çizimleri Gizle'}</span>
              </button>
            </div>
          </div>

          {/* Geri Al / İleri Al / Temizle */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              className="min-h-[44px] rounded-xl bg-[#131722] border border-[#2a2e39] text-xs font-medium text-[#d1d4dc] disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
              <span>Geri Al</span>
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              className="min-h-[44px] rounded-xl bg-[#131722] border border-[#2a2e39] text-xs font-medium text-[#d1d4dc] disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
              <span>İleri Al</span>
            </button>
            <button
              type="button"
              disabled={drawingCount === 0}
              onClick={() => {
                onClearAll();
                onClose();
              }}
              className="min-h-[44px] rounded-xl bg-[#ef5350]/12 border border-[#ef5350]/35 text-xs font-medium text-[#ef5350] disabled:opacity-35 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Temizle</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
