/**
 * [MODÜL: ÇUBUK TEKRARI (BAR REPLAY) KONTROL PANELİ]
 * Amaç: TradingView tarzı yüzen Çubuk Tekrarı kontrol çubuğu.
 * Kullanıcıların geçmişte herhangi bir kesim noktasından başlayarak grafiği mum mum
 * ilerletmesini, hız ayarlamasını, zaman çubuğunda gezinmesini ve canlıya dönmesini sağlar.
 * Mimar Notu: Tüm fare olayları stopPropagation ile izole edilir; böylece kontrol paneline
 * tıklamak arka plandaki Canvas sürükleme veya çizim akışını tetiklemez.
 */

import React, { useCallback, useRef } from 'react';
import {
  FastForward,
  Pause,
  Play,
  Scissors,
  Shuffle,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { REPLAY_MIN_VISIBLE_BARS, REPLAY_SPEED_OPTIONS } from '../constants/market';
import { TimeframeKey } from '../types/chart';
import { formatCandleTimestamp } from '../utils/chartGeometry';

export type ReplayPhase = 'off' | 'selecting' | 'ready' | 'playing';

export interface ReplayControlBarProps {
  readonly phase: Exclude<ReplayPhase, 'off'>;
  readonly currentIndex: number;
  readonly totalCount: number;
  readonly currentTimestamp: number | null;
  readonly timeframe: TimeframeKey;
  readonly speed: number;
  readonly onStartSelecting: () => void;
  readonly onStepBack: () => void;
  readonly onTogglePlay: () => void;
  readonly onStepForward: () => void;
  readonly onChangeSpeed: (nextSpeed: number) => void;
  readonly onScrubToIndex: (targetIndex: number) => void;
  readonly onRandomPoint: () => void;
  readonly onJumpToLive: () => void;
  readonly onClose: () => void;
}

export function ReplayControlBar({
  phase,
  currentIndex,
  totalCount,
  currentTimestamp,
  timeframe,
  speed,
  onStartSelecting,
  onStepBack,
  onTogglePlay,
  onStepForward,
  onChangeSpeed,
  onScrubToIndex,
  onRandomPoint,
  onJumpToLive,
  onClose,
}: ReplayControlBarProps) {
  const scrubberRef = useRef<HTMLDivElement | null>(null);

  const minSelectableIndex = Math.min(REPLAY_MIN_VISIBLE_BARS, Math.max(0, totalCount - 1));
  const maxSelectableIndex = Math.max(0, totalCount - 1);
  const canStepBack = currentIndex > minSelectableIndex;
  const canStepForward = currentIndex < maxSelectableIndex;

  const progressRatio =
    maxSelectableIndex > minSelectableIndex
      ? Math.max(
          0,
          Math.min(1, (currentIndex - minSelectableIndex) / (maxSelectableIndex - minSelectableIndex))
        )
      : 1;

  // Hız seçicisinde bir sonraki hız kademesine döngüsel geç (0.5x → 1x → 2x → 5x → 10x)
  const handleCycleSpeed = useCallback(() => {
    const idx = REPLAY_SPEED_OPTIONS.findIndex((opt) => opt.multiplier === speed);
    const nextOpt = REPLAY_SPEED_OPTIONS[(idx + 1) % REPLAY_SPEED_OPTIONS.length];
    onChangeSpeed(nextOpt.multiplier);
  }, [onChangeSpeed, speed]);

  const scrubFromClientX = useCallback(
    (clientX: number) => {
      const track = scrubberRef.current;
      if (!track || maxSelectableIndex <= minSelectableIndex) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const targetIdx = Math.round(minSelectableIndex + ratio * (maxSelectableIndex - minSelectableIndex));
      onScrubToIndex(targetIdx);
    },
    [maxSelectableIndex, minSelectableIndex, onScrubToIndex]
  );

  const handleScrubPointerDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      scrubFromClientX(e.clientX);

      const handleMove = (ev: MouseEvent) => {
        scrubFromClientX(ev.clientX);
      };
      const handleUp = () => {
        window.removeEventListener('mousemove', handleMove);
        window.removeEventListener('mouseup', handleUp);
      };
      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
    },
    [scrubFromClientX]
  );

  // Mobil dokunmatik ekranlarda zaman çubuğu (scrubber) sürükleme desteği
  const handleScrubTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (e.touches.length === 0) return;
      scrubFromClientX(e.touches[0].clientX);

      const handleTouchMove = (ev: TouchEvent) => {
        if (ev.touches.length === 0) return;
        ev.preventDefault();
        scrubFromClientX(ev.touches[0].clientX);
      };
      const handleTouchEnd = () => {
        window.removeEventListener('touchmove', handleTouchMove);
        window.removeEventListener('touchend', handleTouchEnd);
        window.removeEventListener('touchcancel', handleTouchEnd);
      };
      window.addEventListener('touchmove', handleTouchMove, { passive: false });
      window.addEventListener('touchend', handleTouchEnd);
      window.addEventListener('touchcancel', handleTouchEnd);
    },
    [scrubFromClientX]
  );

  const currentSpeedLabel =
    REPLAY_SPEED_OPTIONS.find((opt) => opt.multiplier === speed)?.label ?? `${speed}x`;

  const formattedCurrentDate =
    currentTimestamp !== null ? formatCandleTimestamp(currentTimestamp, timeframe, true) : '—';

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      role="region"
      aria-label="Çubuk Tekrarı Kontrol Paneli"
      className="absolute bottom-2 sm:bottom-9 left-1/2 -translate-x-1/2 z-30 select-none w-[calc(100%-16px)] sm:w-auto max-w-[calc(100%-16px)] sm:max-w-[calc(100%-24px)]"
    >
      <div className="bg-[#1e222d]/95 backdrop-blur-sm border border-[#2a2e39] rounded-xl sm:rounded-md shadow-2xl overflow-hidden">
        {phase === 'selecting' ? (
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 text-xs">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="flex items-center justify-center w-7 h-7 sm:w-6 sm:h-6 rounded bg-[#2962ff]/20 text-[#2962ff] shrink-0">
                <Scissors className="w-3.5 h-3.5" />
              </span>
              <div className="flex flex-col leading-tight min-w-0">
                <span className="text-[#f0f3fa] font-medium truncate">
                  Çubuk Tekrarı · Başlangıç Seç
                </span>
                <span className="text-[11px] text-[#787b86] truncate">
                  Kesmek istediğiniz muma dokunun
                </span>
              </div>
            </div>

            <div className="hidden sm:block h-5 w-px bg-[#2a2e39] mx-0.5 shrink-0" />

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onRandomPoint}
                title="Rastgele bir geçmiş tarihten başlat"
                className="flex items-center gap-1.5 h-9 sm:h-7 px-2.5 rounded-lg sm:rounded text-xs text-[#d1d4dc] bg-[#131722] sm:bg-transparent hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5 text-[#2962ff]" />
                <span>Rastgele</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                title="Çubuk Tekrarından çık (Esc)"
                aria-label="Çubuk Tekrarından çık"
                className="flex items-center justify-center gap-1 h-9 w-9 sm:w-auto sm:h-7 sm:px-2 rounded-lg sm:rounded text-xs text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="hidden sm:inline">İptal</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col">
            {/* Etkileşimli İlerleme Çubuğu (Scrubber — Fare & Dokunmatik) */}
            <div
              ref={scrubberRef}
              onMouseDown={handleScrubPointerDown}
              onTouchStart={handleScrubTouchStart}
              title="Herhangi bir tarihe atlamak için tıklayın veya sürükleyin"
              className="relative h-3.5 sm:h-2 w-full bg-[#131722] cursor-ew-resize group touch-none"
            >
              <div
                className="h-full bg-[#2962ff] transition-[width] duration-75"
                style={{ width: `${(progressRatio * 100).toFixed(2)}%` }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 sm:w-2.5 sm:h-2.5 rounded-full bg-[#f0f3fa] border border-[#2962ff] shadow sm:opacity-0 sm:group-hover:opacity-100 transition-opacity pointer-events-none"
                style={{ left: `${(progressRatio * 100).toFixed(2)}%` }}
              />
            </div>

            {/* Ana Kontroller */}
            <div className="flex items-center justify-between sm:justify-start gap-1 px-2 py-1.5 text-xs overflow-x-auto no-scrollbar">
              {/* Başlangıç Noktası Seç */}
              <button
                type="button"
                onClick={onStartSelecting}
                title="Yeni başlangıç mumu seç"
                aria-label="Yeni başlangıç mumu seç"
                className="flex items-center justify-center gap-1.5 h-9 w-9 sm:w-auto sm:h-7 sm:px-2 rounded-lg sm:rounded text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Scissors className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#2962ff]" />
                <span className="hidden md:inline">Başlangıç Seç</span>
              </button>

              <div className="h-4 w-px bg-[#2a2e39] mx-0.5 shrink-0" />

              {/* Geri Adım (Shift + ←) */}
              <button
                type="button"
                onClick={onStepBack}
                disabled={!canStepBack}
                title="1 mum geri al (Shift + ←)"
                aria-label="1 mum geri al"
                className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg sm:rounded flex items-center justify-center text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa] disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer shrink-0"
              >
                <SkipBack className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>

              {/* Oynat / Duraklat (Boşluk) */}
              <button
                type="button"
                onClick={onTogglePlay}
                disabled={!canStepForward && phase !== 'playing'}
                title={phase === 'playing' ? 'Duraklat (Boşluk)' : 'Oynat (Boşluk)'}
                aria-label={phase === 'playing' ? 'Duraklat' : 'Oynat'}
                className={`w-10 h-9 sm:w-8 sm:h-7 rounded-lg sm:rounded flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  phase === 'playing'
                    ? 'bg-[#f59e0b]/20 text-[#f59e0b] hover:bg-[#f59e0b]/30'
                    : 'bg-[#2962ff] text-white hover:bg-[#1e53e5] disabled:opacity-40'
                }`}
              >
                {phase === 'playing' ? (
                  <Pause className="w-4 h-4 sm:w-3.5 sm:h-3.5 fill-current" />
                ) : (
                  <Play className="w-4 h-4 sm:w-3.5 sm:h-3.5 fill-current ml-0.5" />
                )}
              </button>

              {/* İleri Adım (Shift + →) */}
              <button
                type="button"
                onClick={onStepForward}
                disabled={!canStepForward}
                title="1 mum ileri al (Shift + →)"
                aria-label="1 mum ileri al"
                className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg sm:rounded flex items-center justify-center text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa] disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer shrink-0"
              >
                <SkipForward className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>

              {/* Hız Seçici */}
              <button
                type="button"
                onClick={handleCycleSpeed}
                title="Oynatma hızını değiştir (0.5x – 10x)"
                className="h-9 sm:h-7 min-w-[42px] px-2 rounded-lg sm:rounded font-mono text-[11px] font-medium text-[#d1d4dc] bg-[#131722] border border-[#2a2e39] hover:border-[#2962ff] hover:text-[#f0f3fa] transition-colors cursor-pointer shrink-0"
              >
                {currentSpeedLabel}
              </button>

              {/* Rastgele Tarih */}
              <button
                type="button"
                onClick={onRandomPoint}
                title="Rastgele geçmiş tarihe atla (kör test)"
                aria-label="Rastgele tarih"
                className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg sm:rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors cursor-pointer shrink-0"
              >
                <Shuffle className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>

              <div className="h-4 w-px bg-[#2a2e39] mx-0.5 shrink-0 hidden sm:block" />

              {/* Aktif Tekrar Tarihi & Bar Sayacı */}
              <div className="hidden sm:flex items-center gap-2 px-1.5 font-mono tabular-nums text-[11px] whitespace-nowrap">
                <span className="text-[#f0f3fa] font-medium">{formattedCurrentDate}</span>
                <span className="text-[#787b86]">
                  {currentIndex + 1}/{totalCount}
                </span>
              </div>

              <div className="h-4 w-px bg-[#2a2e39] mx-0.5 shrink-0" />

              {/* Canlıya Dön */}
              <button
                type="button"
                onClick={onJumpToLive}
                title="Canlı son muma dön ve tekrarı kapat"
                aria-label="Canlıya dön"
                className="flex items-center justify-center gap-1 h-9 w-9 sm:w-auto sm:h-7 sm:px-2 rounded-lg sm:rounded text-[#26a69a] hover:bg-[#26a69a]/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FastForward className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="hidden lg:inline font-medium">Canlı</span>
              </button>

              {/* Kapat */}
              <button
                type="button"
                onClick={onClose}
                title="Çubuk Tekrarını kapat"
                aria-label="Çubuk Tekrarını kapat"
                className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg sm:rounded flex items-center justify-center text-[#787b86] hover:bg-[#ef5350]/20 hover:text-[#ef5350] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
