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
  DRAWING_COLORS,
  FIBONACCI_LEVELS,
  TEXT_FONT_SIZES,
} from '../constants/market';
import {
  DrawingLabel,
  DrawingObject,
  DrawingToolType,
  FibonacciLabelPosition,
  FibonacciStyleOptions,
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
  [DrawingToolType.LONG_POSITION]: 'Alış pozisyonu',
  [DrawingToolType.SHORT_POSITION]: 'Satış pozisyonu',
  [DrawingToolType.TEXT]: 'Metin notu',
  [DrawingToolType.MEASURE]: 'Ölçüm',
};

export interface DrawingTextModalProps {
  readonly drawing: DrawingObject | null;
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
}

type ModalTab = 'style' | 'text';

export function DrawingTextModal({
  drawing,
  onClose,
  onSaveLabel,
  onSaveTextDrawing,
  onSaveFibonacciStyle,
}: DrawingTextModalProps) {
  const isStandaloneText = drawing?.type === DrawingToolType.TEXT;
  const isFibonacci = drawing?.type === DrawingToolType.FIBONACCI;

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

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!drawing) return;
    setColorPickerOpen(false);
    setActiveTab(drawing.type === DrawingToolType.FIBONACCI ? 'style' : 'text');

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
    } else {
      window.setTimeout(() => {
        textareaRef.current?.focus();
        const len = textareaRef.current?.value.length ?? 0;
        textareaRef.current?.setSelectionRange(len, len);
      }, 20);
    }
  }, [drawing]);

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
      className="fixed inset-0 bg-black/55 flex items-center justify-center p-4 z-50"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Çizim ayarları"
    >
      <div
        className="w-full max-w-[430px] bg-[#1e222d] border border-[#2a2e39] rounded-lg shadow-2xl overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()}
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

        {/* Sekme Çizgisi (TradingView "Stil" / "Metin" sekmeleri) */}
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
        {isFibonacci && activeTab === 'style' ? (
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
              className="w-full rounded-md bg-[#131722] border border-[#2962ff] px-3 py-2 text-sm text-[#f0f3fa] placeholder-[#787b86] outline-none resize-none leading-relaxed"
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
                    className="h-8 px-2.5 rounded bg-[#131722] border border-[#434651] text-xs text-[#f0f3fa] outline-none focus:border-[#2962ff] cursor-pointer"
                  >
                    <option value="top">Üst</option>
                    <option value="middle">Orta</option>
                    <option value="bottom">Alt</option>
                  </select>
                  <select
                    value={hAlign}
                    onChange={(e) => setHAlign(e.target.value as TextHorizontalAlign)}
                    aria-label="Yatay hizalama"
                    className="h-8 px-2.5 rounded bg-[#131722] border border-[#434651] text-xs text-[#f0f3fa] outline-none focus:border-[#2962ff] cursor-pointer"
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
              {activeTab === 'style'
                ? 'Ayarlar anında grafiğe uygulanır'
                : '⌘/Ctrl + Enter ile kaydet'}
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3.5 rounded border border-[#434651] text-xs text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
            >
              İptal
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="h-8 px-4 rounded bg-[#f0f3fa] hover:bg-white text-[#131722] text-xs font-semibold cursor-pointer"
            >
              Tamam
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
