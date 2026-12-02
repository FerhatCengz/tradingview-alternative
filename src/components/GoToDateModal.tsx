/**
 * [MODÜL: TARİHE GİT PENCERESİ (TRADINGVIEW ⌥G / ALT+G)]
 * Amaç: Kullanıcının belirli bir tarih/saate veya özel tarih aralığına tek tıkla
 * atlamasını sağlayan TradingView "Tarihe git" penceresi.
 * Mimar Notu: Yerli Türkçe takvim ızgarası, gün içi saat seçimi ve özel aralık
 * sekmesini dış kütüphane bağımlılığı olmadan saf Date aritmetiğiyle sunar.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import { Candle, TimeframeKey } from '../types/chart';
import { getIstanbulDateParts } from '../utils/chartGeometry';

export interface GoToDateModalProps {
  readonly open: boolean;
  readonly candles: ReadonlyArray<Candle>;
  readonly timeframe: TimeframeKey;
  readonly isMacPlatform: boolean;
  readonly onClose: () => void;
  readonly onGoToTimestamp: (unixSeconds: number, autoSwitchTimeframe: boolean) => void;
  readonly onGoToRange: (startUnixSeconds: number, endUnixSeconds: number) => void;
}

type ModalTab = 'date' | 'range';

const MONTH_NAMES_TR = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
] as const;

const WEEKDAY_SHORT_TR = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toLocalDateStr(unixSeconds: number): string {
  const p = getIstanbulDateParts(unixSeconds);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

function toLocalTimeStr(unixSeconds: number): string {
  const p = getIstanbulDateParts(unixSeconds);
  return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

function formatReadableDateTr(unixSeconds: number): string {
  const p = getIstanbulDateParts(unixSeconds);
  return `${pad2(p.day)} ${MONTH_NAMES_TR[Math.max(0, Math.min(11, p.month - 1))].slice(0, 3)} ${p.year}`;
}

function parseDateAndTimeToUnix(dateStr: string, timeStr: string): number | null {
  const dateParts = dateStr.split('-').map(Number);
  if (dateParts.length !== 3 || dateParts.some((v) => !Number.isFinite(v))) return null;
  const [year, month, day] = dateParts;
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;

  const timeParts = timeStr.split(':').map(Number);
  const hours = Number.isFinite(timeParts[0]) ? Math.max(0, Math.min(23, timeParts[0])) : 10;
  const mins = Number.isFinite(timeParts[1]) ? Math.max(0, Math.min(59, timeParts[1])) : 0;

  // Europe/Istanbul (UTC+3) tarih/saatini Unix saniyesine çevir
  const utcMs = Date.UTC(year, month - 1, day, hours, mins, 0, 0) - 3 * 3600 * 1000;
  if (Number.isNaN(utcMs)) return null;
  return Math.floor(utcMs / 1000);
}

export const GoToDateModal: React.FC<GoToDateModalProps> = ({
  open,
  candles,
  timeframe,
  isMacPlatform,
  onClose,
  onGoToTimestamp,
  onGoToRange,
}) => {
  const isIntraday =
    timeframe === TimeframeKey.M15 ||
    timeframe === TimeframeKey.H1 ||
    timeframe === TimeframeKey.H4;

  const firstTime = candles.length > 0 ? candles[0].time : Math.floor(Date.now() / 1000) - 86400 * 30;
  const lastTime = candles.length > 0 ? candles[candles.length - 1].time : Math.floor(Date.now() / 1000);

  const [activeTab, setActiveTab] = useState<ModalTab>('date');
  const [dateValue, setDateValue] = useState<string>(() => toLocalDateStr(lastTime));
  const [timeValue, setTimeValue] = useState<string>(() => toLocalTimeStr(lastTime));
  const [rangeStart, setRangeStart] = useState<string>(() =>
    toLocalDateStr(Math.max(firstTime, lastTime - 86400 * 30))
  );
  const [rangeEnd, setRangeEnd] = useState<string>(() => toLocalDateStr(lastTime));
  const [viewYear, setViewYear] = useState<number>(() => new Date(lastTime * 1000).getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => new Date(lastTime * 1000).getMonth());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const dateInputRef = useRef<HTMLInputElement | null>(null);

  // Modal her açıldığında güncel grafik aralığına göre sıfırla ve tarih girişine odaklan
  useEffect(() => {
    if (!open) return;
    const latestStr = toLocalDateStr(lastTime);
    const latestTime = toLocalTimeStr(lastTime);
    const monthAgoSec = Math.max(firstTime, lastTime - 86400 * 30);
    setDateValue(latestStr);
    setTimeValue(latestTime);
    setRangeStart(toLocalDateStr(monthAgoSec));
    setRangeEnd(latestStr);
    const d = new Date(lastTime * 1000);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setErrorMsg(null);
    window.setTimeout(() => {
      dateInputRef.current?.focus();
      dateInputRef.current?.select();
    }, 20);
  }, [open, firstTime, lastTime]);

  // Mevcut takvim ayının gün ızgarası (Pazartesi başlangıçlı 42 hücre)
  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const jsDay = firstOfMonth.getDay(); // 0=Paz, 1=Pzt...
    const mondayOffset = jsDay === 0 ? 6 : jsDay - 1;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const cells: Array<{
      readonly dateStr: string;
      readonly day: number;
      readonly inCurrentMonth: boolean;
      readonly inDataRange: boolean;
    }> = [];

    const firstDayStart = new Date(firstTime * 1000);
    firstDayStart.setHours(0, 0, 0, 0);
    const minDayMs = firstDayStart.getTime();
    const lastDayEnd = new Date(lastTime * 1000);
    lastDayEnd.setHours(23, 59, 59, 999);
    const maxDayMs = lastDayEnd.getTime();

    const pushCell = (y: number, m: number, d: number, inCurrentMonth: boolean) => {
      const cellDate = new Date(y, m, d, 12, 0, 0);
      const cellMs = cellDate.getTime();
      cells.push({
        dateStr: `${cellDate.getFullYear()}-${pad2(cellDate.getMonth() + 1)}-${pad2(cellDate.getDate())}`,
        day: cellDate.getDate(),
        inCurrentMonth,
        inDataRange: cellMs >= minDayMs && cellMs <= maxDayMs,
      });
    };

    for (let i = mondayOffset - 1; i >= 0; i--) {
      pushCell(viewYear, viewMonth - 1, prevMonthDays - i, false);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      pushCell(viewYear, viewMonth, d, true);
    }
    let nextDay = 1;
    while (cells.length < 42) {
      pushCell(viewYear, viewMonth + 1, nextDay++, false);
    }
    return cells;
  }, [firstTime, lastTime, viewMonth, viewYear]);

  // Seçili tarih mevcut zaman diliminin yüklenen aralığından daha eskiyse kullanıcıyı bilgilendir
  const isDateBeforeLoadedRange = useMemo(() => {
    const ts = parseDateAndTimeToUnix(dateValue, isIntraday ? timeValue : '12:00');
    if (ts === null) return false;
    return ts < firstTime - 86400;
  }, [dateValue, firstTime, isIntraday, timeValue]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleApplyQuickOffset = (daysBack: number) => {
    const targetSec = Math.max(1_000_000_000, lastTime - daysBack * 86400);
    const str = toLocalDateStr(targetSec);
    setDateValue(str);
    const d = new Date(targetSec * 1000);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setErrorMsg(null);
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);

    if (activeTab === 'date') {
      const ts = parseDateAndTimeToUnix(dateValue, isIntraday ? timeValue : '12:00');
      if (ts === null) {
        setErrorMsg('Geçerli bir tarih girin (YYYY-AA-GG).');
        return;
      }
      onGoToTimestamp(ts, true);
      onClose();
      return;
    }

    const startTs = parseDateAndTimeToUnix(rangeStart, '00:00');
    const endTs = parseDateAndTimeToUnix(rangeEnd, '23:59');
    if (startTs === null || endTs === null) {
      setErrorMsg('Başlangıç ve bitiş tarihleri geçerli olmalıdır.');
      return;
    }
    if (endTs <= startTs) {
      setErrorMsg('Bitiş tarihi başlangıç tarihinden sonra olmalıdır.');
      return;
    }
    onGoToRange(startTs, endTs);
    onClose();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[1px] p-0 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          }
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Tarihe git"
        className="w-full sm:max-w-[380px] max-h-[90dvh] overflow-y-auto bg-[#1e222d] border-t sm:border border-[#2a2e39] rounded-t-2xl sm:rounded-lg shadow-2xl text-[#d1d4dc] pb-safe sm:pb-0 animate-sheet-up sm:animate-none"
      >
        {/* Başlık */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#2a2e39]">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#2962ff]" />
            <h2 className="text-[15px] font-semibold text-[#f0f3fa]">Tarihe git</h2>
            <span className="ml-1 px-1.5 py-0.5 rounded bg-[#131722] border border-[#2a2e39] font-mono text-[10px] text-[#787b86]">
              {isMacPlatform ? '⌥G' : 'Alt+G'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1 rounded text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sekmeler (TradingView: Tarih | Özel aralık) */}
        <div className="flex items-center gap-5 px-5 pt-2 border-b border-[#2a2e39] text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setActiveTab('date');
              setErrorMsg(null);
            }}
            className={`pb-2.5 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'date'
                ? 'border-[#2962ff] text-[#f0f3fa]'
                : 'border-transparent text-[#787b86] hover:text-[#d1d4dc]'
            }`}
          >
            Tarih
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('range');
              setErrorMsg(null);
            }}
            className={`pb-2.5 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'range'
                ? 'border-[#2962ff] text-[#f0f3fa]'
                : 'border-transparent text-[#787b86] hover:text-[#d1d4dc]'
            }`}
          >
            Özel aralık
          </button>
        </div>

        {/* Gövde */}
        <div className="p-5 space-y-4">
          {activeTab === 'date' ? (
            <>
              {/* Tarih ve Saat Giriş Kutuları */}
              <div className="grid grid-cols-12 gap-2.5">
                <div className={isIntraday ? 'col-span-7' : 'col-span-12'}>
                  <label className="block text-[11px] text-[#787b86] mb-1">Tarih</label>
                  <div className="relative">
                    <input
                      ref={dateInputRef}
                      type="date"
                      value={dateValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDateValue(val);
                        const parts = val.split('-').map(Number);
                        if (parts.length === 3 && parts[0] >= 1990 && parts[1] >= 1 && parts[1] <= 12) {
                          setViewYear(parts[0]);
                          setViewMonth(parts[1] - 1);
                        }
                        setErrorMsg(null);
                      }}
                      className="w-full h-10 sm:h-9 px-2.5 rounded bg-[#131722] border border-[#2a2e39] focus:border-[#2962ff] outline-none font-mono text-base sm:text-xs text-[#f0f3fa] [color-scheme:dark]"
                    />
                  </div>
                </div>

                {isIntraday && (
                  <div className="col-span-5">
                    <label className="flex items-center gap-1 text-[11px] text-[#787b86] mb-1">
                      <Clock className="w-3 h-3" />
                      <span>Saat</span>
                    </label>
                    <input
                      type="time"
                      value={timeValue}
                      onChange={(e) => {
                        setTimeValue(e.target.value);
                        setErrorMsg(null);
                      }}
                      className="w-full h-10 sm:h-9 px-2.5 rounded bg-[#131722] border border-[#2a2e39] focus:border-[#2962ff] outline-none font-mono text-base sm:text-xs text-[#f0f3fa] [color-scheme:dark]"
                    />
                  </div>
                )}
              </div>

              {/* Hızlı Tarih Kısayolları */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { label: 'Son Mum', days: 0 },
                  { label: '1H Önce', days: 7 },
                  { label: '1A Önce', days: 30 },
                  { label: '3A Önce', days: 90 },
                  { label: '1Y Önce', days: 365 },
                ].map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => handleApplyQuickOffset(q.days)}
                    className="px-2 py-1 rounded bg-[#131722] hover:bg-[#2a2e39] border border-[#2a2e39] text-[11px] text-[#b2b5be] hover:text-[#f0f3fa] transition-colors cursor-pointer"
                  >
                    {q.label}
                  </button>
                ))}
              </div>

              {/* İnteraktif Türkçe Takvim */}
              <div className="bg-[#131722] border border-[#2a2e39] rounded-md p-3">
                <div className="flex items-center justify-between mb-2.5">
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    aria-label="Önceki ay"
                    className="w-7 h-7 rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-semibold text-[#f0f3fa]">
                    {MONTH_NAMES_TR[viewMonth]} {viewYear}
                  </span>
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    aria-label="Sonraki ay"
                    className="w-7 h-7 rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-7 gap-0.5 text-center mb-1">
                  {WEEKDAY_SHORT_TR.map((wd) => (
                    <div key={wd} className="text-[10px] font-medium text-[#787b86] py-1">
                      {wd}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-0.5 text-center">
                  {calendarDays.map((cell) => {
                    const isSelected = cell.dateStr === dateValue;
                    return (
                      <button
                        key={cell.dateStr}
                        type="button"
                        onClick={() => {
                          setDateValue(cell.dateStr);
                          setErrorMsg(null);
                        }}
                        className={`h-7 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#2962ff] text-white font-semibold'
                            : cell.inCurrentMonth
                              ? cell.inDataRange
                                ? 'text-[#f0f3fa] hover:bg-[#2a2e39]'
                                : 'text-[#787b86] hover:bg-[#2a2e39]/60'
                              : 'text-[#434651] hover:bg-[#2a2e39]/40'
                        }`}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Veri Aralığı Bilgisi */}
              <div className="text-[11px] text-[#787b86] flex items-center justify-between">
                <span>Yüklü aralık ({timeframe}):</span>
                <span className="font-mono text-[#b2b5be]">
                  {formatReadableDateTr(firstTime)} – {formatReadableDateTr(lastTime)}
                </span>
              </div>

              {isDateBeforeLoadedRange && isIntraday && (
                <div className="text-[11px] text-[#f59e0b] bg-[#f59e0b]/10 border border-[#f59e0b]/25 rounded px-2.5 py-1.5">
                  Bu tarih {timeframe} geçmişinden daha eski; Git dendiğinde otomatik olarak 1G grafiğine geçilip tarihe odaklanılacak.
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3.5 py-1">
              <div>
                <label className="block text-[11px] text-[#787b86] mb-1">Başlangıç Tarihi</label>
                <input
                  type="date"
                  value={rangeStart}
                  onChange={(e) => {
                    setRangeStart(e.target.value);
                    setErrorMsg(null);
                  }}
                  className="w-full h-10 sm:h-9 px-2.5 rounded bg-[#131722] border border-[#2a2e39] focus:border-[#2962ff] outline-none font-mono text-base sm:text-xs text-[#f0f3fa] [color-scheme:dark]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#787b86] mb-1">Bitiş Tarihi</label>
                <input
                  type="date"
                  value={rangeEnd}
                  onChange={(e) => {
                    setRangeEnd(e.target.value);
                    setErrorMsg(null);
                  }}
                  className="w-full h-10 sm:h-9 px-2.5 rounded bg-[#131722] border border-[#2a2e39] focus:border-[#2962ff] outline-none font-mono text-base sm:text-xs text-[#f0f3fa] [color-scheme:dark]"
                />
              </div>
              <div className="text-[11px] text-[#787b86]">
                Seçilen tarih aralığı grafiğe tam sığacak şekilde yakınlaştırılır ve dikey ölçek otomatik ayarlanır.
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="text-xs text-[#ef5350] bg-[#ef5350]/10 border border-[#ef5350]/30 rounded px-2.5 py-1.5">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Alt Butonlar */}
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-[#2a2e39] bg-[#191d28]">
          <button
            type="button"
            onClick={onClose}
            className="h-10 sm:h-8 px-4 rounded border border-[#2a2e39] text-xs font-medium text-[#d1d4dc] hover:bg-[#2a2e39] transition-colors cursor-pointer"
          >
            İptal
          </button>
          <button
            type="submit"
            className="h-10 sm:h-8 px-5 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white text-xs font-medium transition-colors cursor-pointer"
          >
            Git
          </button>
        </div>
      </form>
    </div>
  );
};
