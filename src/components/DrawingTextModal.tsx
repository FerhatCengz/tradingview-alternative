/**
 * [MODÜL: TRADINGVIEW ÇİZİM METİN VE HİZALAMA PENCERESİ]
 * Amaç: Herhangi bir çizim nesnesine (Trend çizgisi, Dikdörtgen, Yatay/Dikey çizgi,
 * Kanal, Fibonacci, Metin Notu vb.) TradingView tarzında renk, boyut, kalın/italik
 * stil ve dikey/yatay hizalama destekli çok satırlı metin ekleme ve düzenleme imkânı sunar.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Bold,
  Italic,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_FIBONACCI_ENABLED_LEVELS,
  DEFAULT_FIBONACCI_STYLE_OPTIONS,
  DEFAULT_POSITION_OPTIONS,
  DRAWING_COLORS,
  FIBONACCI_LEVELS,
  RISK_PERCENT_PRESETS,
  RR_RATIO_PRESETS,
  TEXT_FONT_SIZES,
} from '../constants/market';
import {
  DrawingLabel,
  DrawingObject,
  DrawingToolType,
  FibonacciLabelPosition,
  FibonacciStyleOptions,
  PositionStyleOptions,
  TextHorizontalAlign,
  TextVerticalAlign,
} from '../types/chart';

const MODAL_TEXT_COLORS: ReadonlyArray<string> = ['#f0f3fa', ...DRAWING_COLORS];

const DRAWING_TYPE_TITLES: Record<DrawingToolType, string> = {
  [DrawingToolType.SELECT]: 'Çizim',
  [DrawingToolType.TRENDLINE]: 'Trend çizgisi',
  [DrawingToolType.RAY]: 'Trend ışını',
  [DrawingToolType.HORIZONTAL]: 'Yatay çizgi',
  [DrawingToolType.VERTICAL]: 'Dikey çizgi',
  [DrawingToolType.CHANNEL]: 'Paralel kanal',
  [DrawingToolType.FIBONACCI]: 'Fibonacci düzeltmesi',
  [DrawingToolType.RECTANGLE]: 'Dikdörtgen',
  [DrawingToolType.BRUSH]: 'Fırça çizimi',
  [DrawingToolType.LONG_POSITION]: 'Alış pozisyonu (Long R:R)',
  [DrawingToolType.SHORT_POSITION]: 'Satış pozisyonu (Short R:R)',
  [DrawingToolType.TEXT]: 'Metin notu',
  [DrawingToolType.MEASURE]: 'Ölçüm',
};

export interface PositionSettingsPayload extends Required<PositionStyleOptions> {
  readonly type: DrawingToolType.LONG_POSITION | DrawingToolType.SHORT_POSITION;
  readonly entryPrice: number;
  readonly targetPrice: number;
  readonly stopPrice: number;
}

export interface DrawingTextModalProps {
  readonly drawing: DrawingObject | null;
  readonly currencySymbol?: string;
  readonly priceDecimals?: number;
  readonly onClose: () => void;
  readonly onSaveLabel: (drawingId: string, label: DrawingLabel | undefined) => void;
  readonly onSaveTextDrawing: (
    drawingId: string,
    payload: {
      readonly text: string;
      readonly color: string;
      readonly fontSize: number;
      readonly bold: boolean;
      readonly italic: boolean;
    }
  ) => void;
  readonly onSaveFibonacciStyle?: (
    drawingId: string,
    style: Required<FibonacciStyleOptions>,
    applyAsDefault: boolean
  ) => void;
  readonly onSavePositionSettings?: (
    drawingId: string,
    payload: PositionSettingsPayload
  ) => void;
}

type ModalTab = 'style' | 'position' | 'text';

export function DrawingTextModal({
  drawing,
  currencySymbol = '₺',
  priceDecimals = 2,
  onClose,
  onSaveLabel,
  onSaveTextDrawing,
  onSaveFibonacciStyle,
  onSavePositionSettings,
}: DrawingTextModalProps) {
  const isStandaloneText = drawing?.type === DrawingToolType.TEXT;
  const isFibonacci = drawing?.type === DrawingToolType.FIBONACCI;
  const isPosition =
    drawing?.type === DrawingToolType.LONG_POSITION ||
    drawing?.type === DrawingToolType.SHORT_POSITION;

  const [activeTab, setActiveTab] = useState<ModalTab>('text');

  // Metin sekmesi durumları
  const [text, setText] = useState<string>('');
  const [color, setColor] = useState<string>('#f0f3fa');
  const [fontSize, setFontSize] = useState<number>(14);
  const [bold, setBold] = useState<boolean>(false);
  const [italic, setItalic] = useState<boolean>(false);
  const [vAlign, setVAlign] = useState<TextVerticalAlign>('top');
  const [hAlign, setHAlign] = useState<TextHorizontalAlign>('center');
  const [colorPickerOpen, setColorPickerOpen] = useState<boolean>(false);

  // Fibonacci Stil sekmesi durumları
  const [fibExtendRight, setFibExtendRight] = useState<boolean>(false);
  const [fibExtendLeft, setFibExtendLeft] = useState<boolean>(false);
  const [fibReverse, setFibReverse] = useState<boolean>(false);
  const [fibShowPrices, setFibShowPrices] = useState<boolean>(true);
  const [fibShowBackground, setFibShowBackground] = useState<boolean>(true);
  const [fibLabelPosition, setFibLabelPosition] = useState<FibonacciLabelPosition>('left');
  const [fibEnabledLevels, setFibEnabledLevels] = useState<ReadonlyArray<number>>(
    DEFAULT_FIBONACCI_ENABLED_LEVELS
  );
  const [applyFibAsDefault, setApplyFibAsDefault] = useState<boolean>(true);

  // R:R / Pozisyon sekmesi durumları
  const [posDirection, setPosDirection] = useState<
    DrawingToolType.LONG_POSITION | DrawingToolType.SHORT_POSITION
  >(DrawingToolType.LONG_POSITION);
  const [posEntry, setPosEntry] = useState<string>('');
  const [posTarget, setPosTarget] = useState<string>('');
  const [posStop, setPosStop] = useState<string>('');
  const [posAccountSize, setPosAccountSize] = useState<string>(
    String(DEFAULT_POSITION_OPTIONS.accountSize)
  );
  const [posRiskPercent, setPosRiskPercent] = useState<string>(
    String(DEFAULT_POSITION_OPTIONS.riskPercent)
  );
  const [posShowStats, setPosShowStats] = useState<boolean>(DEFAULT_POSITION_OPTIONS.showStats);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!drawing) return;
    setColorPickerOpen(false);
    setActiveTab(
      drawing.type === DrawingToolType.FIBONACCI
        ? 'style'
        : drawing.type === DrawingToolType.LONG_POSITION ||
            drawing.type === DrawingToolType.SHORT_POSITION
          ? 'position'
          : 'text'
    );

    if (drawing.type === DrawingToolType.TEXT) {
      setText(drawing.text);
      setColor(drawing.color || '#f0f3fa');
      setFontSize(drawing.fontSize || 14);
      setBold(Boolean(drawing.bold));
      setItalic(Boolean(drawing.italic));
      setVAlign('top');
      setHAlign('left');
    } else {
      const existing = drawing.label;
      setText(existing?.text ?? '');
      setColor(existing?.color ?? '#f0f3fa');
      setFontSize(existing?.fontSize ?? 14);
      setBold(existing?.bold ?? false);
      setItalic(existing?.italic ?? false);
      setVAlign(
        existing?.vAlign ??
          (drawing.type === DrawingToolType.RECTANGLE ? 'middle' : 'top')
      );
      setHAlign(existing?.hAlign ?? 'center');
    }

    if (drawing.type === DrawingToolType.FIBONACCI) {
      setFibExtendRight(Boolean(drawing.extendRight));
      setFibExtendLeft(Boolean(drawing.extendLeft));
      setFibReverse(Boolean(drawing.reverse));
      setFibShowPrices(drawing.showPrices !== false);
      setFibShowBackground(drawing.showBackground !== false);
      setFibLabelPosition(drawing.labelPosition === 'right' ? 'right' : 'left');
      setFibEnabledLevels(
        Array.isArray(drawing.enabledLevels) && drawing.enabledLevels.length > 0
          ? [...drawing.enabledLevels]
          : [...DEFAULT_FIBONACCI_ENABLED_LEVELS]
      );
      setApplyFibAsDefault(true);
    } else if (
      drawing.type === DrawingToolType.LONG_POSITION ||
      drawing.type === DrawingToolType.SHORT_POSITION
    ) {
      const dec = Math.max(2, Math.min(6, priceDecimals));
      setPosDirection(drawing.type);
      setPosEntry(drawing.entryPrice.toFixed(dec));
      setPosTarget(drawing.targetPrice.toFixed(dec));
      setPosStop(drawing.stopPrice.toFixed(dec));
      setPosAccountSize(
        String(
          typeof drawing.accountSize === 'number' && drawing.accountSize > 0
            ? drawing.accountSize
            : DEFAULT_POSITION_OPTIONS.accountSize
        )
      );
      setPosRiskPercent(
        String(
          typeof drawing.riskPercent === 'number' && drawing.riskPercent > 0
            ? drawing.riskPercent
            : DEFAULT_POSITION_OPTIONS.riskPercent
        )
      );
      setPosShowStats(drawing.showStats !== false);
    } else {
      window.setTimeout(() => {
        textareaRef.current?.focus();
        const len = textareaRef.current?.value.length ?? 0;
        textareaRef.current?.setSelectionRange(len, len);
      }, 20);
    }
  }, [drawing, priceDecimals]);

  useEffect(() => {
    if (!drawing || activeTab !== 'text') return;
    window.setTimeout(() => {
      textareaRef.current?.focus();
      const len = textareaRef.current?.value.length ?? 0;
      textareaRef.current?.setSelectionRange(len, len);
    }, 20);
  }, [activeTab, drawing]);

  if (!drawing) return null;

  const toggleFibLevel = (ratio: number) => {
    setFibEnabledLevels((prev) => {
      const exists = prev.includes(ratio);
      if (exists) {
        // En az 2 seviye açık kalsın ki Fibonacci çizimi kaybolmasın
        if (prev.length <= 2) return prev;
        return prev.filter((r) => r !== ratio);
      }
      return [...prev, ratio];
    });
  };

  const resetFibDefaults = () => {
    setFibExtendRight(DEFAULT_FIBONACCI_STYLE_OPTIONS.extendRight);
    setFibExtendLeft(DEFAULT_FIBONACCI_STYLE_OPTIONS.extendLeft);
    setFibReverse(DEFAULT_FIBONACCI_STYLE_OPTIONS.reverse);
    setFibShowPrices(DEFAULT_FIBONACCI_STYLE_OPTIONS.showPrices);
    setFibShowBackground(DEFAULT_FIBONACCI_STYLE_OPTIONS.showBackground);
    setFibLabelPosition(DEFAULT_FIBONACCI_STYLE_OPTIONS.labelPosition);
    setFibEnabledLevels([...DEFAULT_FIBONACCI_ENABLED_LEVELS]);
  };

  const parseNum = (raw: string, fallback: number): number => {
    const normalized = raw.replace(',', '.').trim();
    const parsed = Number(normalized);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  };

  const applyPosRatioPreset = (ratio: number) => {
    if (!isPosition) return;
    const dec = Math.max(2, Math.min(6, priceDecimals));
    const entryVal = parseNum(posEntry, drawing.entryPrice);
    const stopVal = parseNum(posStop, drawing.stopPrice);
    const riskSpan = Math.max(0.0001, Math.abs(entryVal - stopVal));
    const nextTarget =
      posDirection === DrawingToolType.LONG_POSITION
        ? entryVal + riskSpan * ratio
        : Math.max(0.0001, entryVal - riskSpan * ratio);
    setPosTarget(nextTarget.toFixed(dec));
  };

  const handleFlipPosDirection = (
    nextDir: DrawingToolType.LONG_POSITION | DrawingToolType.SHORT_POSITION
  ) => {
    if (!isPosition || nextDir === posDirection) return;
    const dec = Math.max(2, Math.min(6, priceDecimals));
    const entryVal = parseNum(posEntry, drawing.entryPrice);
    const targetVal = parseNum(posTarget, drawing.targetPrice);
    const stopVal = parseNum(posStop, drawing.stopPrice);
    const rewardSpan = Math.abs(targetVal - entryVal);
    const riskSpan = Math.abs(entryVal - stopVal);
    setPosDirection(nextDir);
    if (nextDir === DrawingToolType.LONG_POSITION) {
      setPosTarget((entryVal + rewardSpan).toFixed(dec));
      setPosStop(Math.max(0.0001, entryVal - riskSpan).toFixed(dec));
    } else {
      setPosTarget(Math.max(0.0001, entryVal - rewardSpan).toFixed(dec));
      setPosStop((entryVal + riskSpan).toFixed(dec));
    }
  };

  const handleSubmit = () => {
    const trimmed = text.trim();

    if (isFibonacci && onSaveFibonacciStyle) {
      onSaveFibonacciStyle(
        drawing.id,
        {
          extendRight: fibExtendRight,
          extendLeft: fibExtendLeft,
          reverse: fibReverse,
          showPrices: fibShowPrices,
          showBackground: fibShowBackground,
          labelPosition: fibLabelPosition,
          enabledLevels:
            fibEnabledLevels.length > 0
              ? [...fibEnabledLevels]
              : [...DEFAULT_FIBONACCI_ENABLED_LEVELS],
        },
        applyFibAsDefault
      );
    }

    if (isPosition && onSavePositionSettings) {
      const entryPrice = parseNum(posEntry, drawing.entryPrice);
      const rawTarget = parseNum(posTarget, drawing.targetPrice);
      const rawStop = parseNum(posStop, drawing.stopPrice);
      const isLong = posDirection === DrawingToolType.LONG_POSITION;
      const targetPrice = isLong
        ? Math.max(entryPrice + 0.0001, rawTarget)
        : Math.max(0.0001, Math.min(entryPrice - 0.0001, rawTarget));
      const stopPrice = isLong
        ? Math.max(0.0001, Math.min(entryPrice - 0.0001, rawStop))
        : Math.max(entryPrice + 0.0001, rawStop);

      onSavePositionSettings(drawing.id, {
        type: posDirection,
        entryPrice,
        targetPrice,
        stopPrice,
        accountSize: parseNum(posAccountSize, DEFAULT_POSITION_OPTIONS.accountSize),
        riskPercent: Math.min(100, Math.max(0.05, parseNum(posRiskPercent, DEFAULT_POSITION_OPTIONS.riskPercent))),
        showStats: posShowStats,
      });
    }

    if (isStandaloneText) {
      if (!trimmed) {
        onClose();
        return;
      }
      onSaveTextDrawing(drawing.id, {
        text: trimmed,
        color,
        fontSize,
        bold,
        italic,
      });
    } else if (trimmed || drawing.label?.text) {
      if (!trimmed) {
        onSaveLabel(drawing.id, undefined);
      } else {
        onSaveLabel(drawing.id, {
          text: trimmed,
          color,
          fontSize,
          bold,
          italic,
          vAlign,
          hAlign,
        });
      }
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4 z-50"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Çizim ayarları"
    >
      <div
        className="w-full sm:max-w-[430px] max-h-[90dvh] flex flex-col bg-[#1e222d] border-t sm:border border-[#2a2e39] rounded-t-2xl sm:rounded-lg shadow-2xl overflow-hidden pb-safe sm:pb-0 animate-sheet-up sm:animate-none"
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        {/* Başlık */}
        <div className="px-5 pt-4 pb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#f0f3fa]">
            <h2 className="text-base font-semibold tracking-tight">
              {DRAWING_TYPE_TITLES[drawing.type]}
            </h2>
            <Pencil className="w-3.5 h-3.5 text-[#787b86]" />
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

        {/* Sekme Çizgisi (TradingView "Stil" / "R:R / Pozisyon" / "Metin" sekmeleri) */}
        <div className="px-5 border-b border-[#2a2e39] flex items-center gap-5 text-xs">
          {isFibonacci && (
            <button
              type="button"
              onClick={() => setActiveTab('style')}
              className={`pb-2.5 font-semibold transition-colors cursor-pointer ${
                activeTab === 'style'
                  ? 'text-[#f0f3fa] border-b-2 border-[#f0f3fa]'
                  : 'text-[#787b86] hover:text-[#d1d4dc]'
              }`}
            >
              Stil
            </button>
          )}
          {isPosition && (
            <button
              type="button"
              onClick={() => setActiveTab('position')}
              className={`pb-2.5 font-semibold transition-colors cursor-pointer ${
                activeTab === 'position'
                  ? 'text-[#f0f3fa] border-b-2 border-[#f0f3fa]'
                  : 'text-[#787b86] hover:text-[#d1d4dc]'
              }`}
            >
              R:R / Pozisyon
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('text')}
            className={`pb-2.5 font-semibold transition-colors cursor-pointer ${
              activeTab === 'text'
                ? 'text-[#f0f3fa] border-b-2 border-[#f0f3fa]'
                : 'text-[#787b86] hover:text-[#d1d4dc]'
            }`}
          >
            Metin
          </button>
        </div>

        {/* Gövde */}
        {isPosition && activeTab === 'position' ? (
          (() => {
            const entryN = parseNum(posEntry, drawing.entryPrice);
            const targetN = parseNum(posTarget, drawing.targetPrice);
            const stopN = parseNum(posStop, drawing.stopPrice);
            const accN = parseNum(posAccountSize, DEFAULT_POSITION_OPTIONS.accountSize);
            const riskPctN = Math.min(100, Math.max(0.05, parseNum(posRiskPercent, DEFAULT_POSITION_OPTIONS.riskPercent)));
            const riskDiff = Math.max(0.00001, Math.abs(entryN - stopN));
            const rewardDiff = Math.abs(targetN - entryN);
            const rr = rewardDiff / riskDiff;
            const riskMoney = (accN * riskPctN) / 100;
            const qty = riskMoney / riskDiff;
            const rewardMoney = qty * rewardDiff;
            const breakevenPct = rr > 0 ? (1 / (1 + rr)) * 100 : 100;

            return (
              <div className="p-5 space-y-4 max-h-[68vh] overflow-y-auto">
                {/* Pozisyon Yönü: Alış (Long) / Satış (Short) */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleFlipPosDirection(DrawingToolType.LONG_POSITION)}
                    className={`h-8 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                      posDirection === DrawingToolType.LONG_POSITION
                        ? 'bg-[#26a69a]/20 border-[#26a69a] text-[#26a69a]'
                        : 'bg-[#131722] border-[#2a2e39] text-[#b2b5be] hover:text-[#f0f3fa]'
                    }`}
                  >
                    Alış Pozisyonu (Long)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFlipPosDirection(DrawingToolType.SHORT_POSITION)}
                    className={`h-8 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                      posDirection === DrawingToolType.SHORT_POSITION
                        ? 'bg-[#ef5350]/20 border-[#ef5350] text-[#ef5350]'
                        : 'bg-[#131722] border-[#2a2e39] text-[#b2b5be] hover:text-[#f0f3fa]'
                    }`}
                  >
                    Satış Pozisyonu (Short)
                  </button>
                </div>

                {/* Giriş / Hedef (TP) / Stop (SL) Fiyatları */}
                <div className="grid grid-cols-3 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#b2b5be]">Giriş Fiyatı</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={posEntry}
                      onChange={(e) => setPosEntry(e.target.value)}
                      className="h-10 sm:h-8 px-2.5 rounded bg-[#131722] border border-[#434651] font-mono text-base sm:text-xs text-[#f0f3fa] outline-none focus:border-[#2962ff]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#26a69a]">Hedef (TP)</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={posTarget}
                      onChange={(e) => setPosTarget(e.target.value)}
                      className="h-10 sm:h-8 px-2.5 rounded bg-[#131722] border border-[#26a69a]/50 font-mono text-base sm:text-xs text-[#f0f3fa] outline-none focus:border-[#26a69a]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#ef5350]">Stop (SL)</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={posStop}
                      onChange={(e) => setPosStop(e.target.value)}
                      className="h-10 sm:h-8 px-2.5 rounded bg-[#131722] border border-[#ef5350]/50 font-mono text-base sm:text-xs text-[#f0f3fa] outline-none focus:border-[#ef5350]"
                    />
                  </label>
                </div>

                {/* Hızlı R:R Oranı Kısayolları */}
                <div className="space-y-1.5">
                  <span className="text-[11px] text-[#787b86]">Hızlı Risk / Ödül Oranı (TP Ayarla)</span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {RR_RATIO_PRESETS.map((ratio) => {
                      const isNear = Math.abs(rr - ratio) < 0.06;
                      return (
                        <button
                          key={ratio}
                          type="button"
                          onClick={() => applyPosRatioPreset(ratio)}
                          className={`h-9 sm:h-7 rounded font-mono text-[11px] font-semibold border transition-colors cursor-pointer ${
                            isNear
                              ? 'bg-[#2962ff] border-[#2962ff] text-white'
                              : 'bg-[#131722] border-[#2a2e39] text-[#d1d4dc] hover:border-[#434651] hover:text-white'
                          }`}
                        >
                          1:{ratio}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Hesap Büyüklüğü & Risk % */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#b2b5be]">
                      Hesap Büyüklüğü ({currencySymbol})
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={posAccountSize}
                      onChange={(e) => setPosAccountSize(e.target.value)}
                      className="h-10 sm:h-8 px-2.5 rounded bg-[#131722] border border-[#434651] font-mono text-base sm:text-xs text-[#f0f3fa] outline-none focus:border-[#2962ff]"
                    />
                  </label>
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#b2b5be]">İşlem Başı Risk (%)</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={posRiskPercent}
                        onChange={(e) => setPosRiskPercent(e.target.value)}
                        className="w-20 sm:w-16 h-10 sm:h-8 px-2 rounded bg-[#131722] border border-[#434651] font-mono text-base sm:text-xs text-[#f0f3fa] outline-none focus:border-[#2962ff]"
                      />
                      <div className="flex items-center gap-1 flex-1">
                        {RISK_PERCENT_PRESETS.map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setPosRiskPercent(String(pct))}
                            className={`flex-1 h-10 sm:h-8 rounded font-mono text-[10px] border transition-colors cursor-pointer ${
                              Math.abs(riskPctN - pct) < 0.01
                                ? 'bg-[#2962ff]/25 border-[#2962ff] text-[#60a5fa]'
                                : 'bg-[#131722] border-[#2a2e39] text-[#9598a1] hover:text-[#f0f3fa]'
                            }`}
                          >
                            %{pct}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Canlı Pozisyon Hesaplama Özeti */}
                <div className="rounded-md bg-[#131722] border border-[#2a2e39] p-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#787b86]">R:R Oranı</span>
                    <span
                      className={`font-mono font-semibold ${
                        rr >= 2 ? 'text-[#26a69a]' : rr >= 1 ? 'text-[#f5b800]' : 'text-[#ef5350]'
                      }`}
                    >
                      1 : {rr.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#787b86]">Pozisyon Adedi</span>
                    <span className="font-mono font-semibold text-[#f0f3fa]">
                      {qty >= 100
                        ? Math.round(qty).toLocaleString('tr-TR')
                        : qty.toLocaleString('tr-TR', { maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#787b86]">Hedef Kâr</span>
                    <span className="font-mono font-medium text-[#26a69a]">
                      +{currencySymbol}
                      {Math.round(rewardMoney).toLocaleString('tr-TR')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#787b86]">Maks. Risk</span>
                    <span className="font-mono font-medium text-[#ef5350]">
                      -{currencySymbol}
                      {Math.round(riskMoney).toLocaleString('tr-TR')}
                    </span>
                  </div>
                  <div className="col-span-2 pt-1.5 border-t border-[#2a2e39] flex items-center justify-between text-[11px]">
                    <span className="text-[#787b86]">Başabaş Gereken Kazanma Oranı</span>
                    <span className="font-mono text-[#d1d4dc]">%{breakevenPct.toFixed(1)}</span>
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-xs text-[#d1d4dc] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={posShowStats}
                    onChange={(e) => setPosShowStats(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#2962ff] rounded cursor-pointer"
                  />
                  <span>Grafik üzerinde detaylı Hedef / Stop / Adet bantlarını göster</span>
                </label>
              </div>
            );
          })()
        ) : isFibonacci && activeTab === 'style' ? (
          <div className="p-5 space-y-4 max-h-[68vh] overflow-y-auto">
            {/* Uzatma Seçenekleri */}
            <div className="space-y-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#787b86]">
                Çizgi Uzatma
              </span>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center gap-2.5 px-3 py-2 rounded-md bg-[#131722] border border-[#2a2e39] hover:border-[#434651] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={fibExtendRight}
                    onChange={(e) => setFibExtendRight(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#2962ff] rounded cursor-pointer"
                  />
                  <ArrowRightToLine className="w-3.5 h-3.5 text-[#2962ff] shrink-0" />
                  <span className="text-xs text-[#f0f3fa]">Sağa uzat</span>
                </label>

                <label className="flex items-center gap-2.5 px-3 py-2 rounded-md bg-[#131722] border border-[#2a2e39] hover:border-[#434651] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={fibExtendLeft}
                    onChange={(e) => setFibExtendLeft(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#2962ff] rounded cursor-pointer"
                  />
                  <ArrowLeftToLine className="w-3.5 h-3.5 text-[#787b86] shrink-0" />
                  <span className="text-xs text-[#f0f3fa]">Sola uzat</span>
                </label>
              </div>
            </div>

            {/* Görünüm ve Etiket Seçenekleri */}
            <div className="space-y-2.5 border-t border-[#2a2e39] pt-3.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#787b86]">
                Görünüm & Etiketler
              </span>

              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                <label className="flex items-center gap-2 text-xs text-[#d1d4dc] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={fibReverse}
                    onChange={(e) => setFibReverse(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#2962ff] cursor-pointer"
                  />
                  <span>Ters çevir (0 ↔ 1)</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-[#d1d4dc] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={fibShowPrices}
                    onChange={(e) => setFibShowPrices(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#2962ff] cursor-pointer"
                  />
                  <span>Fiyatları göster</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-[#d1d4dc] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={fibShowBackground}
                    onChange={(e) => setFibShowBackground(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#2962ff] cursor-pointer"
                  />
                  <span>Arka plan dolgusu</span>
                </label>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[#b2b5be]">Etiket konumu</span>
                <div className="inline-flex rounded bg-[#131722] border border-[#2a2e39] p-0.5">
                  <button
                    type="button"
                    onClick={() => setFibLabelPosition('left')}
                    className={`px-3 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                      fibLabelPosition === 'left'
                        ? 'bg-[#2962ff] text-white'
                        : 'text-[#9598a1] hover:text-[#f0f3fa]'
                    }`}
                  >
                    Sol
                  </button>
                  <button
                    type="button"
                    onClick={() => setFibLabelPosition('right')}
                    className={`px-3 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                      fibLabelPosition === 'right'
                        ? 'bg-[#2962ff] text-white'
                        : 'text-[#9598a1] hover:text-[#f0f3fa]'
                    }`}
                  >
                    Sağ
                  </button>
                </div>
              </div>
            </div>

            {/* Seviye Seçimi */}
            <div className="space-y-2 border-t border-[#2a2e39] pt-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#787b86]">
                  Seviyeler
                </span>
                <button
                  type="button"
                  onClick={resetFibDefaults}
                  className="text-[11px] text-[#787b86] hover:text-[#f0f3fa] flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Varsayılanlar</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {FIBONACCI_LEVELS.map((lvl) => {
                  const checked = fibEnabledLevels.includes(lvl.ratio);
                  return (
                    <label
                      key={lvl.ratio}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded border text-xs cursor-pointer select-none transition-colors ${
                        checked
                          ? 'bg-[#131722] border-[#363a45] text-[#f0f3fa]'
                          : 'bg-[#131722]/40 border-[#2a2e39]/60 text-[#787b86]'
                      }`}
                    >
                      <span className="flex items-center gap-2 font-mono">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleFibLevel(lvl.ratio)}
                          className="w-3.5 h-3.5 accent-[#2962ff] cursor-pointer"
                        />
                        <span>{lvl.label}</span>
                      </span>
                      <span
                        className="w-4 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: lvl.color, opacity: checked ? 1 : 0.35 }}
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Varsayılan Tercih Kaydı */}
            <label className="flex items-center gap-2 pt-1 border-t border-[#2a2e39] text-xs text-[#9598a1] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={applyFibAsDefault}
                onChange={(e) => setApplyFibAsDefault(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#2962ff] cursor-pointer"
              />
              <span>Bu ayarları yeni Fibonacci çizimleri için varsayılan yap</span>
            </label>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            {/* Stil Kontrolleri: Renk · Boyut · Kalın · İtalik */}
            <div className="flex items-center gap-2 relative">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setColorPickerOpen((prev) => !prev)}
                  title="Metin rengi"
                  aria-label="Metin rengi"
                  className="w-8 h-8 rounded border border-[#434651] bg-[#131722] flex items-center justify-center hover:border-[#787b86] cursor-pointer"
                >
                  <span
                    className="w-4 h-4 rounded-sm border border-white/20"
                    style={{ backgroundColor: color }}
                  />
                </button>

                {colorPickerOpen && (
                  <div className="absolute left-0 top-10 p-2 bg-[#131722] border border-[#2a2e39] rounded-md shadow-2xl grid grid-cols-5 gap-1.5 z-20 w-36">
                    {MODAL_TEXT_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => {
                          setColor(hex);
                          setColorPickerOpen(false);
                        }}
                        className={`w-5 h-5 rounded-sm cursor-pointer transition-transform ${
                          color === hex ? 'ring-2 ring-white scale-110' : 'hover:scale-110'
                        }`}
                        style={{ backgroundColor: hex }}
                        aria-label={`Renk ${hex}`}
                      />
                    ))}
                  </div>
                )}
              </div>

              <select
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                aria-label="Yazı boyutu"
                className="h-8 px-2.5 rounded bg-[#131722] border border-[#434651] text-xs font-mono text-[#f0f3fa] outline-none focus:border-[#2962ff] cursor-pointer"
              >
                {TEXT_FONT_SIZES.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setBold((prev) => !prev)}
                title="Kalın (Bold)"
                aria-label="Kalın"
                className={`w-8 h-8 rounded border flex items-center justify-center transition-colors cursor-pointer ${
                  bold
                    ? 'bg-[#2962ff] border-[#2962ff] text-white'
                    : 'bg-[#131722] border-[#434651] text-[#d1d4dc] hover:border-[#787b86]'
                }`}
              >
                <Bold className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setItalic((prev) => !prev)}
                title="İtalik (Italic)"
                aria-label="İtalik"
                className={`w-8 h-8 rounded border flex items-center justify-center transition-colors cursor-pointer ${
                  italic
                    ? 'bg-[#2962ff] border-[#2962ff] text-white'
                    : 'bg-[#131722] border-[#434651] text-[#d1d4dc] hover:border-[#787b86]'
                }`}
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Çok Satırlı Metin Kutusu */}
            <textarea
              ref={textareaRef}
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  onClose();
                } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="Metin ekle"
              className="w-full rounded-md bg-[#131722] border border-[#2962ff] px-3 py-2 text-base sm:text-sm text-[#f0f3fa] placeholder-[#787b86] outline-none resize-none leading-relaxed"
              style={{
                color,
                fontWeight: bold ? 700 : 400,
                fontStyle: italic ? 'italic' : 'normal',
              }}
            />

            {/* Metin Hizalama (Çizim etiketleri için) */}
            {!isStandaloneText && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-[#b2b5be] shrink-0">Metin hizalama</span>
                <div className="flex items-center gap-2">
                  <select
                    value={vAlign}
                    onChange={(e) => setVAlign(e.target.value as TextVerticalAlign)}
                    aria-label="Dikey hizalama"
                    className="h-9 sm:h-8 px-2.5 rounded bg-[#131722] border border-[#434651] text-base sm:text-xs text-[#f0f3fa] outline-none focus:border-[#2962ff] cursor-pointer"
                  >
                    <option value="top">Üst</option>
                    <option value="middle">Orta</option>
                    <option value="bottom">Alt</option>
                  </select>
                  <select
                    value={hAlign}
                    onChange={(e) => setHAlign(e.target.value as TextHorizontalAlign)}
                    aria-label="Yatay hizalama"
                    className="h-9 sm:h-8 px-2.5 rounded bg-[#131722] border border-[#434651] text-base sm:text-xs text-[#f0f3fa] outline-none focus:border-[#2962ff] cursor-pointer"
                  >
                    <option value="left">Sol</option>
                    <option value="center">Orta</option>
                    <option value="right">Sağ</option>
                  </select>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Alt Aksiyonlar */}
        <div className="px-5 py-3 border-t border-[#2a2e39] flex items-center justify-between gap-2 bg-[#181c27]">
          {activeTab === 'text' && !isStandaloneText && drawing.label?.text ? (
            <button
              type="button"
              onClick={() => {
                onSaveLabel(drawing.id, undefined);
                onClose();
              }}
              className="h-8 px-2.5 rounded text-xs text-[#ef5350] hover:bg-[#ef5350]/15 flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Metni Sil</span>
            </button>
          ) : (
            <span className="text-[11px] text-[#787b86]">
              {activeTab === 'style' || activeTab === 'position'
                ? 'Ayarlar anında grafiğe uygulanır'
                : '⌘/Ctrl + Enter ile kaydet'}
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 sm:h-8 px-4 sm:px-3.5 rounded-lg sm:rounded border border-[#434651] text-xs text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
            >
              İptal
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="h-10 sm:h-8 px-5 sm:px-4 rounded-lg sm:rounded bg-[#f0f3fa] hover:bg-white text-[#131722] text-xs font-semibold cursor-pointer"
            >
              Tamam
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
