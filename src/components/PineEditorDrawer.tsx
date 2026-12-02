/**
 * [MODÜL: TRADINGVIEW TARZI PINE SCRIPT V5 EDİTÖR ÇEKMECESİ]
 * Amaç: Grafik alanının altında boyutlandırılabilir profesyonel bir Pine Editör sunar.
 * - Güvenli JSX tabanlı canlı sözdizimi renklendirmesi (dangerouslySetInnerHTML YOK)
 * - Satır numaraları ve satır bazlı Türkçe hata işaretlemesi
 * - Hazır BIST Pine Script v5 şablon galerisi ve tek tık kod parçacığı ekleme referansı
 * - Ctrl+Enter / ⌘Enter ile anında derle & grafiğe uygula, Tab girintisi
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Eye,
  EyeOff,
  FilePlus2,
  Maximize2,
  Minimize2,
  Play,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { WORKSPACE_RESIZE_LIMITS } from '../constants/market';
import { PINE_SCRIPT_TEMPLATES, PINE_SYNTAX_REFERENCE } from '../constants/pineTemplates';
import { PineCompiledScript, PineScriptItem, PineTemplateSpec } from '../types/pine';

export interface PineEditorDrawerProps {
  readonly scripts: ReadonlyArray<PineScriptItem>;
  readonly activeScriptId: string;
  readonly draftCode: string;
  readonly isDirty: boolean;
  readonly compiledPreview: PineCompiledScript | null;
  readonly isMacPlatform: boolean;
  readonly height: number;
  readonly onResizeHeight: (nextHeight: number) => void;
  readonly onSelectScript: (scriptId: string) => void;
  readonly onChangeDraftCode: (nextCode: string) => void;
  readonly onSaveScript: () => void;
  readonly onApplyToChart: () => void;
  readonly onRemoveFromChart: (scriptId: string) => void;
  readonly onToggleScriptVisibility: (scriptId: string) => void;
  readonly onCreateFromTemplate: (template: PineTemplateSpec) => void;
  readonly onDeleteScript: (scriptId: string) => void;
  readonly onClose: () => void;
}

const MIN_DRAWER_HEIGHT = WORKSPACE_RESIZE_LIMITS.PINE_DRAWER_MIN_HEIGHT;
const EXPANDED_DRAWER_HEIGHT = WORKSPACE_RESIZE_LIMITS.PINE_DRAWER_EXPANDED_HEIGHT;
const DEFAULT_DRAWER_HEIGHT = WORKSPACE_RESIZE_LIMITS.PINE_DRAWER_DEFAULT_HEIGHT;

const PINE_KEYWORDS = new Set([
  'indicator',
  'strategy',
  'study',
  'library',
  'var',
  'varip',
  'type',
  'method',
  'export',
  'if',
  'else',
  'for',
  'to',
  'by',
  'in',
  'while',
  'switch',
  'break',
  'continue',
  'and',
  'or',
  'not',
  'true',
  'false',
  'na',
  'float',
  'int',
  'bool',
  'string',
  'color',
  'series',
  'simple',
  'const',
]);

const PINE_BUILTINS = new Set([
  'open',
  'high',
  'low',
  'close',
  'volume',
  'hl2',
  'hlc3',
  'ohlc4',
  'hlcc4',
  'time',
  'time_close',
  'bar_index',
  'last_bar_index',
  'tr',
  'vwap',
]);

const PINE_FUNCS = new Set([
  'plot',
  'hline',
  'fill',
  'plotshape',
  'plotchar',
  'bgcolor',
  'barcolor',
  'input',
  'nz',
  'fixnan',
  'alert',
  'alertcondition',
  'ta',
  'math',
  'shape',
  'location',
  'barstate',
  'syminfo',
  'line',
  'label',
  'box',
  'table',
  'array',
  'str',
  'timeframe',
  'chart',
  'request',
  'position',
  'text',
  'xloc',
  'extend',
  'size',
  'format',
  'display',
]);

/**
 * Tek satırlık Pine Script kodunu güvenli React düğümleriyle renklendirir.
 * Mimar Notu: Ham HTML enjeksiyonu (dangerouslySetInnerHTML) yerine saf React JSX
 * kullanılarak XSS riski sıfırlanır.
 */
function highlightPineLine(lineText: string, lineKey: number): React.ReactNode {
  if (!lineText) return '\u00A0';

  const nodes: React.ReactNode[] = [];
  const tokenRegex =
    /(\/\/.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(#[0-9a-fA-F]{3,8}\b)|\b(\d+(?:\.\d+)?)\b|\b([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)?)\b/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = tokenRegex.exec(lineText)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(lineText.slice(lastIndex, match.index));
    }

    const [full, comment, str, hex, num, ident] = match;
    const key = `${lineKey}_${partIdx++}`;

    if (comment) {
      const isDirective = comment.trim().startsWith('//@');
      nodes.push(
        <span key={key} className={isDirective ? 'text-[#569cd6] italic' : 'text-[#6a9955]'}>
          {comment}
        </span>
      );
    } else if (str) {
      nodes.push(
        <span key={key} className="text-[#ce9178]">
          {str}
        </span>
      );
    } else if (hex) {
      nodes.push(
        <span key={key} className="text-[#f59e0b]">
          {hex}
        </span>
      );
    } else if (num) {
      nodes.push(
        <span key={key} className="text-[#b5cea8]">
          {num}
        </span>
      );
    } else if (ident) {
      const dotIdx = ident.indexOf('.');
      const root = dotIdx >= 0 ? ident.slice(0, dotIdx) : ident;
      if (PINE_KEYWORDS.has(ident)) {
        nodes.push(
          <span key={key} className="text-[#c586c0] font-medium">
            {ident}
          </span>
        );
      } else if (
        PINE_FUNCS.has(ident) ||
        PINE_FUNCS.has(root) ||
        root === 'color' ||
        root === 'input' ||
        root === 'strategy' ||
        root === 'plot' ||
        root === 'hline'
      ) {
        nodes.push(
          <span key={key} className="text-[#4fc1ff]">
            {ident}
          </span>
        );
      } else if (PINE_BUILTINS.has(ident)) {
        nodes.push(
          <span key={key} className="text-[#dcdcaa]">
            {ident}
          </span>
        );
      } else {
        nodes.push(
          <span key={key} className="text-[#d1d4dc]">
            {ident}
          </span>
        );
      }
    } else {
      nodes.push(full);
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < lineText.length) {
    nodes.push(lineText.slice(lastIndex));
  }

  return nodes;
}

export const PineEditorDrawer: React.FC<PineEditorDrawerProps> = ({
  scripts,
  activeScriptId,
  draftCode,
  isDirty,
  compiledPreview,
  isMacPlatform,
  height,
  onResizeHeight,
  onSelectScript,
  onChangeDraftCode,
  onSaveScript,
  onApplyToChart,
  onRemoveFromChart,
  onToggleScriptVisibility,
  onCreateFromTemplate,
  onDeleteScript,
  onClose,
}) => {
  const [scriptMenuOpen, setScriptMenuOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [isResizing, setIsResizing] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightRef = useRef<HTMLDivElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const scriptMenuRef = useRef<HTMLDivElement | null>(null);
  const templatesMenuRef = useRef<HTMLDivElement | null>(null);

  const activeScript = useMemo(
    () => scripts.find((s) => s.id === activeScriptId) ?? scripts[0],
    [activeScriptId, scripts]
  );

  const lines = useMemo(() => draftCode.split('\n'), [draftCode]);

  const errorLineSet = useMemo(() => {
    const set = new Set<number>();
    if (compiledPreview) {
      for (const d of compiledPreview.diagnostics) {
        if (d.severity === 'error') set.add(d.line);
      }
    }
    return set;
  }, [compiledPreview]);

  const firstError = useMemo(
    () => compiledPreview?.diagnostics.find((d) => d.severity === 'error') ?? null,
    [compiledPreview]
  );

  // Dış tıklamalarda açılır menüleri kapat
  useEffect(() => {
    if (!scriptMenuOpen && !templatesOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (scriptMenuOpen && scriptMenuRef.current && !scriptMenuRef.current.contains(target)) {
        setScriptMenuOpen(false);
      }
      if (templatesOpen && templatesMenuRef.current && !templatesMenuRef.current.contains(target)) {
        setTemplatesOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [scriptMenuOpen, templatesOpen]);

  // Kaydırma senkronizasyonu (textarea -> sözdizimi katmanı + satır numaraları)
  const syncScroll = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = ta.scrollTop;
      highlightRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  }, []);

  // Üst kenardan sürükleyerek yükseklik ayarlama
  const handleStartResize = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsResizing(true);
      const startY = e.clientY;
      const startH = height;
      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = 'row-resize';
      document.body.style.userSelect = 'none';

      const onMove = (ev: MouseEvent) => {
        const delta = startY - ev.clientY;
        const dynamicMax = Math.max(240, window.innerHeight - 150);
        const next = Math.round(
          Math.max(MIN_DRAWER_HEIGHT, Math.min(dynamicMax, startH + delta))
        );
        onResizeHeight(next);
      };

      const onUp = () => {
        setIsResizing(false);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [height, onResizeHeight]
  );

  // Editör içi klavye kısayolları (Tab = 4 boşluk, Ctrl/⌘+Enter = Grafiğe Uygula, Ctrl/⌘+S = Kaydet)
  const handleEditorKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      const isCmd = e.ctrlKey || e.metaKey;
      if (isCmd && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        onApplyToChart();
        return;
      }
      if (isCmd && e.key.toLowerCase() === 's') {
        e.preventDefault();
        e.stopPropagation();
        onSaveScript();
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        const ta = e.currentTarget;
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const next = `${draftCode.slice(0, start)}    ${draftCode.slice(end)}`;
        onChangeDraftCode(next);
        window.requestAnimationFrame(() => {
          ta.selectionStart = ta.selectionEnd = start + 4;
        });
      }
    },
    [draftCode, onApplyToChart, onChangeDraftCode, onSaveScript]
  );

  const handleJumpToLine = useCallback(
    (lineNum: number) => {
      const ta = textareaRef.current;
      if (!ta) return;
      const split = draftCode.split('\n');
      const safeLine = Math.max(1, Math.min(split.length, lineNum));
      let offset = 0;
      for (let i = 0; i < safeLine - 1; i++) {
        offset += split[i].length + 1;
      }
      ta.focus();
      ta.setSelectionRange(offset, offset + (split[safeLine - 1]?.length ?? 0));
      ta.scrollTop = Math.max(0, (safeLine - 3) * 20);
      syncScroll();
    },
    [draftCode, syncScroll]
  );

  const handleInsertSnippet = useCallback(
    (snippet: string) => {
      const ta = textareaRef.current;
      if (!ta) {
        onChangeDraftCode(`${draftCode}\n${snippet}`);
        return;
      }
      const start = ta.selectionStart ?? draftCode.length;
      const end = ta.selectionEnd ?? draftCode.length;
      const next = `${draftCode.slice(0, start)}${snippet}${draftCode.slice(end)}`;
      onChangeDraftCode(next);
      window.requestAnimationFrame(() => {
        ta.focus();
        const pos = start + snippet.length;
        ta.setSelectionRange(pos, pos);
      });
    },
    [draftCode, onChangeDraftCode]
  );

  const cmdHint = isMacPlatform ? '⌘Enter' : 'Ctrl+Enter';
  const isExpanded = height >= EXPANDED_DRAWER_HEIGHT - 10;

  return (
    <section
      style={{ height: `${height}px` }}
      aria-label="Pine Script v5 Editörü"
      className="shrink-0 max-h-[56dvh] md:max-h-none bg-[#131722] border-t border-[#2a2e39] flex flex-col relative z-25 select-none"
    >
      {/* SÜRÜKLENEBİLİR ÜST BOYUTLANDIRMA TUTAMACI (Sadece Masaüstü) */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Pine Editör yüksekliğini ayarla"
        onMouseDown={handleStartResize}
        onDoubleClick={() =>
          onResizeHeight(isExpanded ? DEFAULT_DRAWER_HEIGHT : EXPANDED_DRAWER_HEIGHT)
        }
        title="Yüksekliği sürükleyerek ayarla (Çift tık: Genişlet / Daralt)"
        className="hidden md:flex group absolute -top-1 left-0 right-0 h-2.5 cursor-row-resize z-30 items-center"
      >
        <div
          className={`w-full h-[2px] transition-colors ${
            isResizing ? 'bg-[#2962ff]' : 'bg-transparent group-hover:bg-[#2962ff]/80'
          }`}
        />
      </div>

      {/* ÜST ARAÇ ÇUBUĞU (Mobilde taşmadan sarar, masaüstünde tek satır kalır) */}
      <div className="min-h-10 md:h-9 shrink-0 bg-[#1e222d] border-b border-[#2a2e39] px-2 md:px-2.5 py-1.5 md:py-0 flex flex-wrap md:flex-nowrap items-center justify-between gap-1.5 md:gap-2">
        {/* Sol: Pine Başlık + Komut Dosyası Seçici + Şablonlar */}
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="hidden sm:flex items-center gap-1.5 pr-1.5 border-r border-[#2a2e39] shrink-0">
            <Code2 className="w-3.5 h-3.5 text-[#2962ff]" />
            <span className="text-xs font-semibold text-[#f0f3fa] tracking-tight">
              Pine Editör
            </span>
            <span className="px-1 py-0.5 rounded bg-[#2962ff]/15 text-[#60a5fa] font-mono text-[9px] font-semibold">
              v5/v6
            </span>
          </div>

          {/* Kayıtlı Komut Dosyası Seçici */}
          <div ref={scriptMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setScriptMenuOpen((prev) => !prev);
                setTemplatesOpen(false);
              }}
              className="flex items-center gap-1.5 h-8 md:h-7 px-2 rounded bg-[#131722] border border-[#2a2e39] hover:border-[#434651] text-xs text-[#f0f3fa] max-w-[145px] sm:max-w-[220px] cursor-pointer"
              title="Kayıtlı Pine Script komut dosyaları"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  activeScript?.enabled ? 'bg-[#26a69a]' : 'bg-[#787b86]'
                }`}
              />
              <span className="truncate font-medium">
                {activeScript?.name ?? 'Komut Dosyası'}
              </span>
              {isDirty && (
                <span className="text-[#f59e0b] font-bold" title="Kaydedilmemiş değişiklikler">
                  •
                </span>
              )}
              <ChevronDown className="w-3 h-3 text-[#787b86] shrink-0" />
            </button>

            {scriptMenuOpen && (
              <div className="absolute left-0 top-9 md:top-8 w-72 max-w-[calc(100vw-24px)] bg-[#1e222d] border border-[#2a2e39] rounded-md shadow-2xl py-1 z-50">
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#787b86] border-b border-[#2a2e39]">
                  Komut Dosyalarım ({scripts.length})
                </div>
                <div className="max-h-52 overflow-y-auto py-0.5">
                  {scripts.map((item) => {
                    const isCurrent = item.id === activeScript?.id;
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-1 px-2.5 py-1.5 text-xs ${
                          isCurrent ? 'bg-[#2962ff]/15 text-[#f0f3fa]' : 'text-[#d1d4dc] hover:bg-[#2a2e39]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectScript(item.id);
                            setScriptMenuOpen(false);
                          }}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              item.enabled ? 'bg-[#26a69a]' : 'bg-[#434651]'
                            }`}
                          />
                          <span className="truncate font-medium">{item.name}</span>
                          {item.enabled && (
                            <span className="text-[9px] px-1 py-0.2 rounded bg-[#26a69a]/15 text-[#26a69a] font-mono shrink-0">
                              AKTİF
                            </span>
                          )}
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {item.enabled && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleScriptVisibility(item.id);
                              }}
                              title={item.visible ? 'Grafikte gizle' : 'Grafikte göster'}
                              className="p-1 rounded hover:bg-[#363a45] text-[#b2b5be] cursor-pointer"
                            >
                              {item.visible ? (
                                <Eye className="w-3 h-3" />
                              ) : (
                                <EyeOff className="w-3 h-3 text-[#787b86]" />
                              )}
                            </button>
                          )}
                          {scripts.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteScript(item.id);
                              }}
                              title="Komut dosyasını sil"
                              className="p-1 rounded hover:bg-[#ef5350]/20 text-[#787b86] hover:text-[#ef5350] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Yeni / Hazır Şablonlar Menüsü */}
          <div ref={templatesMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setTemplatesOpen((prev) => !prev);
                setScriptMenuOpen(false);
              }}
              className="flex items-center gap-1 h-8 md:h-7 px-2 rounded text-xs text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors cursor-pointer"
              title="Hazır Pine Script v5 şablonları"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#f59e0b]" />
              <span className="hidden min-[380px]:inline">Şablonlar</span>
              <ChevronDown className="w-3 h-3 text-[#787b86]" />
            </button>

            {templatesOpen && (
              <div className="absolute left-0 top-9 md:top-8 w-80 max-w-[calc(100vw-24px)] bg-[#1e222d] border border-[#2a2e39] rounded-md shadow-2xl py-1 z-50">
                <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#787b86] border-b border-[#2a2e39] flex items-center justify-between">
                  <span>Hazır BIST Pine v5/v6 Şablonları</span>
                  <FilePlus2 className="w-3 h-3 text-[#2962ff]" />
                </div>
                <div className="max-h-72 overflow-y-auto py-1">
                  {PINE_SCRIPT_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        onCreateFromTemplate(tpl);
                        setTemplatesOpen(false);
                      }}
                      className="w-full px-2.5 py-2 text-left hover:bg-[#2a2e39] transition-colors flex flex-col gap-0.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#f0f3fa]">{tpl.name}</span>
                        <span
                          className={`text-[9px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                            tpl.overlay
                              ? 'bg-[#2962ff]/15 text-[#60a5fa]'
                              : 'bg-[#ab47bc]/15 text-[#ce93d8]'
                          }`}
                        >
                          {tpl.overlay ? 'Üst Katman' : 'Alt Panel'}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#787b86] leading-snug">
                        {tpl.description}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sağ: Kaydet, Grafiğe Ekle/Güncelle, Referans, Büyüt, Kapat */}
        <div className="flex items-center gap-1 md:gap-1.5 shrink-0 ml-auto">
          <button
            type="button"
            onClick={onSaveScript}
            className="flex items-center gap-1 h-8 md:h-7 px-2 rounded text-xs text-[#d1d4dc] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors cursor-pointer"
            title={`Komut dosyasını kaydet (${isMacPlatform ? '⌘S' : 'Ctrl+S'})`}
            aria-label="Kaydet"
          >
            <Save className="w-3.5 h-3.5 text-[#787b86]" />
            <span className="hidden sm:inline">Kaydet</span>
          </button>

          {activeScript?.enabled && (
            <button
              type="button"
              onClick={() => onRemoveFromChart(activeScript.id)}
              className="flex items-center gap-1 h-8 md:h-7 px-2 rounded text-xs text-[#ef5350] bg-[#ef5350]/10 hover:bg-[#ef5350]/20 border border-[#ef5350]/30 transition-colors cursor-pointer"
              title="Bu Pine Script göstergesini grafikten kaldır"
            >
              <span>Kaldır</span>
            </button>
          )}

          <button
            type="button"
            onClick={onApplyToChart}
            className="flex items-center gap-1.5 h-8 md:h-7 px-2.5 md:px-3 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white text-xs font-semibold transition-colors shadow-sm cursor-pointer whitespace-nowrap"
            title={`Derle ve grafiğe uygula (${cmdHint})`}
          >
            <Play className="w-3 h-3 fill-current" />
            <span>
              <span className="sm:hidden">{activeScript?.enabled ? 'Güncelle' : 'Uygula'}</span>
              <span className="hidden sm:inline">
                {activeScript?.enabled ? 'Grafiği Güncelle' : 'Grafiğe Ekle'}
              </span>
            </span>
            <span className="hidden md:inline font-mono text-[10px] opacity-80 ml-0.5">
              {cmdHint}
            </span>
          </button>

          <div className="hidden sm:block h-4 w-px bg-[#2a2e39] mx-0.5" />

          <button
            type="button"
            onClick={() => setReferenceOpen((prev) => !prev)}
            className={`flex items-center gap-1 h-8 md:h-7 px-2 rounded text-xs transition-colors cursor-pointer ${
              referenceOpen
                ? 'bg-[#2962ff]/20 text-[#60a5fa]'
                : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa]'
            }`}
            title="Pine Script v5 hızlı fonksiyon referansı"
            aria-label="Referans"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Referans</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onResizeHeight(isExpanded ? DEFAULT_DRAWER_HEIGHT : EXPANDED_DRAWER_HEIGHT)
            }
            className="hidden md:flex w-7 h-7 rounded items-center justify-center text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors cursor-pointer"
            title={isExpanded ? 'Editörü daralt' : 'Editörü genişlet'}
            aria-label={isExpanded ? 'Editörü daralt' : 'Editörü genişlet'}
          >
            {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 md:w-7 md:h-7 rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f0f3fa] transition-colors cursor-pointer"
            title="Pine Editörü kapat"
            aria-label="Pine Editörü kapat"
          >
            <X className="w-4 h-4 md:w-3.5 md:h-3.5" />
          </button>
        </div>
      </div>

      {/* ORTA KOD EDİTÖRÜ + OPSİYONEL REFERANS PANELİ */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        {/* Satır Numaraları Sütunu */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-11 shrink-0 bg-[#131722] border-r border-[#2a2e39]/70 py-2.5 overflow-hidden font-mono text-[12px] leading-[20px] text-right select-none"
        >
          {lines.map((_, idx) => {
            const lineNum = idx + 1;
            const hasErr = errorLineSet.has(lineNum);
            return (
              <div
                key={lineNum}
                className={`pr-2.5 h-[20px] ${
                  hasErr
                    ? 'bg-[#ef5350]/25 text-[#ef5350] font-semibold'
                    : 'text-[#4c525e]'
                }`}
              >
                {lineNum}
              </div>
            );
          })}
        </div>

        {/* Sözdizimi Renklendirmeli Çift Katmanlı Kod Alanı */}
        <div className="relative flex-1 min-w-0 min-h-0 bg-[#131722] overflow-hidden select-text">
          {/* Alt katman: Renkli JSX görünümü */}
          <div
            ref={highlightRef}
            aria-hidden="true"
            className="absolute inset-0 py-2.5 px-3 font-mono text-[13px] leading-[20px] whitespace-pre overflow-hidden pointer-events-none"
          >
            {lines.map((ln, idx) => {
              const hasErr = errorLineSet.has(idx + 1);
              return (
                <div
                  key={idx}
                  className={`h-[20px] ${hasErr ? 'bg-[#ef5350]/12' : ''}`}
                >
                  {highlightPineLine(ln, idx)}
                </div>
              );
            })}
          </div>

          {/* Üst katman: Şeffaf metinli gerçek etkileşimli textarea */}
          <textarea
            ref={textareaRef}
            value={draftCode}
            onChange={(e) => onChangeDraftCode(e.target.value)}
            onScroll={syncScroll}
            onKeyDown={handleEditorKeyDown}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            aria-label="Pine Script v5 kod alanı"
            className="absolute inset-0 w-full h-full py-2.5 px-3 font-mono text-[13px] leading-[20px] whitespace-pre overflow-auto resize-none bg-transparent text-transparent caret-[#f0f3fa] outline-none selection:bg-[#2962ff]/35"
          />
        </div>

        {/* Opsiyonel Hızlı Sözdizimi Referans Yan Paneli (Mobilde üst katman olarak açılır) */}
        {referenceOpen && (
          <aside className="absolute inset-0 md:static md:w-72 shrink-0 bg-[#181c27] border-l border-[#2a2e39] overflow-y-auto p-2.5 text-xs z-20">
            <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-[#2a2e39]">
              <span className="font-semibold text-[#f0f3fa]">Pine v5/v6 Referans</span>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-[#787b86]">Tıkla → Ekle</span>
                <button
                  type="button"
                  onClick={() => setReferenceOpen(false)}
                  aria-label="Referansı kapat"
                  className="md:hidden w-7 h-7 rounded flex items-center justify-center text-[#b2b5be] hover:bg-[#2a2e39] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex flex-col gap-3">
              {PINE_SYNTAX_REFERENCE.map((section) => (
                <div key={section.group}>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#787b86] mb-1">
                    {section.group}
                  </div>
                  <div className="flex flex-col gap-1">
                    {section.items.map((item) => (
                      <button
                        key={item.signature}
                        type="button"
                        onClick={() => handleInsertSnippet(item.signature.split(' / ')[0])}
                        className="text-left px-2 py-1 rounded bg-[#131722] hover:bg-[#2a2e39] border border-[#2a2e39]/60 transition-colors cursor-pointer"
                      >
                        <div className="font-mono text-[11px] text-[#4fc1ff] truncate">
                          {item.signature}
                        </div>
                        <div className="text-[10px] text-[#787b86]">{item.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}
      </div>

      {/* ALT KONSOL / DERLEYİCİ DURUM ŞERİDİ */}
      <div className="h-7 shrink-0 bg-[#181c27] border-t border-[#2a2e39] px-3 flex items-center justify-between gap-3 text-[11px]">
        {firstError ? (
          <button
            type="button"
            onClick={() => handleJumpToLine(firstError.line)}
            className="flex items-center gap-1.5 text-[#ef5350] hover:underline truncate cursor-pointer text-left"
            title="Hatalı satıra git"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="font-mono font-semibold shrink-0">Satır {firstError.line}:</span>
            <span className="truncate">{firstError.message}</span>
          </button>
        ) : compiledPreview ? (
          <div className="flex items-center gap-2 text-[#26a69a] truncate">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span className="font-medium text-[#d1d4dc] truncate">
              {compiledPreview.title}
            </span>
            <span className="text-[#787b86]">·</span>
            <span className="font-mono text-[#b2b5be]">
              {compiledPreview.overlay ? 'Üst Katman' : 'Alt Panel'}
            </span>
            <span className="text-[#787b86]">·</span>
            <span className="font-mono text-[#787b86] truncate">
              {[
                compiledPreview.plots.filter((p) => !p.displayDataWindowOnly).length > 0
                  ? `${compiledPreview.plots.filter((p) => !p.displayDataWindowOnly).length} plot`
                  : null,
                compiledPreview.lines.length > 0 ? `${compiledPreview.lines.length} çizgi` : null,
                compiledPreview.labels.length > 0 ? `${compiledPreview.labels.length} etiket` : null,
                compiledPreview.boxes.length > 0 ? `${compiledPreview.boxes.length} kutu` : null,
                compiledPreview.tables.length > 0 ? `${compiledPreview.tables.length} tablo` : null,
                compiledPreview.shapes.length > 0 ? `${compiledPreview.shapes.length} sinyal` : null,
                (() => {
                  const coloredCount = compiledPreview.barcolors.reduce(
                    (acc, bc) => acc + bc.colors.filter((c) => c !== null).length,
                    0
                  );
                  return coloredCount > 0 ? `${coloredCount} boyalı mum` : null;
                })(),
              ]
                .filter(Boolean)
                .join(', ') || 'Çıktı hazır'}
            </span>
            <span className="text-[#787b86] hidden sm:inline">·</span>
            <span className="font-mono text-[#787b86] hidden sm:inline">
              {compiledPreview.barCount} mum ({compiledPreview.executionMs} ms)
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-[#787b86]">
            <Check className="w-3.5 h-3.5" />
            <span>Pine Script v5/v6 motoru hazır.</span>
          </div>
        )}

        <div className="text-[10px] font-mono text-[#787b86] shrink-0 hidden md:flex items-center gap-2">
          <span>Satır: {lines.length}</span>
          <span>·</span>
          <span>Sandboxed v5/v6</span>
        </div>
      </div>
    </section>
  );
};
