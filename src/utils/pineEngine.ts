/**
 * [MODÜL: SANDBOXED PINE SCRIPT V5 / V6 BAR-BAZLI SANAL MAKİNESİ (VM)]
 * Amaç: TradingView Pine Script v5 ve v6 komut dosyalarını tarayıcı içinde güvenli
 * biçimde (eval veya new Function KULLANMADAN) bar-bazlı yürütür; plot, hline, fill,
 * plotshape, bgcolor, line, label, box ve table çıktılarını üretir.
 * Mimar Notu:
 * - Güvenlik (OWASP): Dinamik JS değerlendirmesi kesinlikle yoktur. Tüm kaynak kod
 *   özel Lexer -> Girinti Duyarlı Blok AST Parser -> Bar-Bazlı Sanal Makine hattından geçer.
 * - Doğruluk: `var` değişkenleri bar 0'da bir kez başlatılıp sonraki barlara taşınır;
 *   `x[k]` geçmiş erişimi, `type` sınıfları, `array<T>`, `for / while / if / else if`,
 *   çok satırlı kullanıcı fonksiyonları ve `ta.pivothigh / ta.pivotlow` TradingView
 *   standartlarına uygun çalışır.
 * - Kararlılık: Sonsuz döngü ve özyineleme limitleri tarayıcı donmasını kesin olarak önler.
 */

import { Candle } from '../types/chart';
import {
  PineBarColorOutput,
  PineBgColorOutput,
  PineBoxOutput,
  PineCompiledScript,
  PineDiagnostic,
  PineExecutionContext,
  PineExtend,
  PineFillOutput,
  PineHlineOutput,
  PineHlineStyle,
  PineLabelOutput,
  PineLineOutput,
  PinePlotOutput,
  PinePlotStyle,
  PineShapeLocation,
  PineShapeOutput,
  PineShapeStyle,
  PineTableCellOutput,
  PineTableOutput,
  PineTablePosition,
  PineXloc,
} from '../types/pine';

// ============================================================================
// 1. SABİTLER & RENK / STİL EŞLEŞTİRME TABLOLARI
// ============================================================================

const MAX_LOOP_STEPS_TOTAL = 400_000;
const MAX_CALL_DEPTH = 32;
const DEFAULT_MAX_DRAWINGS = 300;
const CHART_BG_HEX = '#131722';
const CHART_FG_HEX = '#d1d4dc';

const NAMED_PINE_COLORS: Readonly<Record<string, string>> = {
  aqua: '#00bcd4',
  black: '#000000',
  blue: '#2962ff',
  fuchsia: '#e040fb',
  gray: '#787b86',
  grey: '#787b86',
  green: '#26a69a',
  lime: '#00e676',
  maroon: '#880e4f',
  navy: '#311b92',
  olive: '#808000',
  orange: '#ff9800',
  purple: '#ab47bc',
  red: '#ef5350',
  silver: '#b2b5be',
  teal: '#00897b',
  white: '#ffffff',
  yellow: '#ffeb3b',
};

const PLOT_STYLE_MAP: Readonly<Record<string, PinePlotStyle>> = {
  style_line: 'line',
  style_linebr: 'line',
  style_stepline: 'stepline',
  style_steplinebr: 'stepline',
  style_histogram: 'histogram',
  style_columns: 'columns',
  style_circles: 'circles',
  style_cross: 'cross',
  style_area: 'area',
  style_areabr: 'area',
  // Pine v1–v3 çıplak (prefix'siz) plot stil sabitleri
  line: 'line',
  linebr: 'line',
  stepline: 'stepline',
  steplinebr: 'stepline',
  histogram: 'histogram',
  columns: 'columns',
  circles: 'circles',
  cross: 'cross',
  area: 'area',
  areabr: 'area',
};

const LINE_STYLE_MAP: Readonly<Record<string, PineHlineStyle>> = {
  style_solid: 'solid',
  style_dashed: 'dashed',
  style_dotted: 'dotted',
  style_arrow_left: 'solid',
  style_arrow_right: 'solid',
  style_arrow_both: 'solid',
  solid: 'solid',
  dashed: 'dashed',
  dotted: 'dotted',
};

/** Pine v1–v4 input(..., type=bool/integer/...) ve çıplak stil sabitleri için güvenli sözlük */
const LEGACY_BARE_CONSTANTS = new Set([
  'bool',
  'integer',
  'int',
  'float',
  'string',
  'source',
  'resolution',
  'session',
  'symbol',
  'color',
  'line',
  'linebr',
  'stepline',
  'steplinebr',
  'histogram',
  'columns',
  'circles',
  'cross',
  'area',
  'areabr',
  'solid',
  'dashed',
  'dotted',
  'abovebar',
  'belowbar',
  'top',
  'bottom',
  'absolute',
  'triangleup',
  'triangledown',
  'circle',
  'xcross',
  'arrowup',
  'arrowdown',
  'labelup',
  'labeldown',
  'diamond',
  'flag',
  'square',
]);

const SHAPE_STYLE_MAP: Readonly<Record<string, PineShapeStyle>> = {
  triangleup: 'triangleup',
  triangledown: 'triangledown',
  circle: 'circle',
  cross: 'cross',
  xcross: 'xcross',
  arrowup: 'arrowup',
  arrowdown: 'arrowdown',
  labelup: 'labelup',
  labeldown: 'labeldown',
  diamond: 'diamond',
  flag: 'diamond',
  square: 'diamond',
};

const SHAPE_LOCATION_MAP: Readonly<Record<string, PineShapeLocation>> = {
  abovebar: 'abovebar',
  belowbar: 'belowbar',
  top: 'top',
  bottom: 'bottom',
  absolute: 'absolute',
};

const TABLE_POSITION_MAP: Readonly<Record<string, PineTablePosition>> = {
  top_left: 'top_left',
  top_center: 'top_center',
  top_right: 'top_right',
  middle_left: 'middle_left',
  middle_center: 'middle_center',
  middle_right: 'middle_right',
  bottom_left: 'bottom_left',
  bottom_center: 'bottom_center',
  bottom_right: 'bottom_right',
};

const BUILTIN_TYPE_NAMES = new Set([
  'int',
  'float',
  'bool',
  'string',
  'color',
  'line',
  'label',
  'box',
  'table',
  'linefill',
  'array',
  'matrix',
  'map',
]);

// ============================================================================
// 2. ÇALIŞMA ZAMANI DEĞER MODELİ (VALUE & LIVE OBJECTS)
// ============================================================================

class PineRuntimeError extends Error {
  readonly line: number;
  constructor(line: number, message: string) {
    super(message);
    this.line = line;
  }
}

class BreakSignal {}
class ContinueSignal {}

interface MutableLine {
  readonly kind: 'line';
  readonly id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  xloc: PineXloc;
  extend: PineExtend;
  color: string;
  style: PineHlineStyle;
  width: number;
  deleted: boolean;
}

interface MutableLabel {
  readonly kind: 'label';
  readonly id: string;
  x: number;
  y: number;
  text: string;
  xloc: PineXloc;
  color: string;
  textcolor: string;
  style: string;
  size: string;
  tooltip: string;
  deleted: boolean;
}

interface MutableBox {
  readonly kind: 'box';
  readonly id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  xloc: PineXloc;
  extend: PineExtend;
  borderColor: string;
  borderWidth: number;
  borderStyle: PineHlineStyle;
  bgcolor: string;
  text: string;
  textColor: string;
  textSize: string;
  textHalign: 'left' | 'center' | 'right';
  textValign: 'top' | 'center' | 'bottom';
  deleted: boolean;
}

interface MutableTableCell {
  col: number;
  row: number;
  text: string;
  textColor: string;
  bgcolor: string | null;
  textHalign: 'left' | 'center' | 'right';
  textSize: string;
  tooltip: string;
  colSpan: number;
  rowSpan: number;
  hiddenByMerge: boolean;
}

interface MutableTable {
  readonly kind: 'table';
  readonly id: string;
  position: PineTablePosition;
  columns: number;
  rows: number;
  bgcolor: string;
  frameColor: string;
  frameWidth: number;
  borderColor: string;
  borderWidth: number;
  cells: Map<string, MutableTableCell>;
  deleted: boolean;
}

interface MutableArray {
  readonly kind: 'array';
  readonly items: RuntimeVal[];
}

interface MutableStruct {
  readonly kind: 'struct';
  readonly typeName: string;
  readonly fields: Map<string, RuntimeVal>;
}

interface PlotRefVal {
  readonly kind: 'plot_ref';
  readonly plotId: string;
}

interface TupleVal {
  readonly kind: 'tuple';
  readonly items: ReadonlyArray<RuntimeVal>;
}

type RuntimeVal =
  | null // Pine `na`
  | number
  | boolean
  | string
  | MutableLine
  | MutableLabel
  | MutableBox
  | MutableTable
  | MutableArray
  | MutableStruct
  | PlotRefVal
  | TupleVal;

function isNaVal(v: RuntimeVal | undefined): boolean {
  return v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v));
}

function asNumber(v: RuntimeVal | undefined): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return null;
}

function asBool(v: RuntimeVal | undefined): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) && v !== 0;
  if (typeof v === 'string') return v.length > 0;
  if (v === null || v === undefined) return false;
  return true;
}

function asString(v: RuntimeVal | undefined, fallback = ''): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NaN';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return fallback;
}

function normalizeHexColor(hex: string): string {
  const clean = hex.trim();
  if (clean.length === 4 && clean.startsWith('#')) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  }
  if (clean.length === 9 && clean.startsWith('#')) {
    const r = parseInt(clean.slice(1, 3), 16);
    const g = parseInt(clean.slice(3, 5), 16);
    const b = parseInt(clean.slice(5, 7), 16);
    const a = parseInt(clean.slice(7, 9), 16) / 255;
    return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
  }
  return clean;
}

function applyColorTransparency(baseColor: string, transp: number): string {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(transp) ? transp : 0));
  const alpha = Number((1 - clamped / 100).toFixed(3));
  const hex = baseColor.trim();
  if (hex.startsWith('#') && hex.length === 7) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  const rgbaMatch = hex.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbaMatch) {
    return `rgba(${rgbaMatch[1]}, ${rgbaMatch[2]}, ${rgbaMatch[3]}, ${alpha})`;
  }
  return `rgba(41, 98, 255, ${alpha})`;
}

function resolveColorVal(v: RuntimeVal | undefined, fallback: string): string {
  if (typeof v === 'string' && v.length > 0) {
    const lower = v.toLowerCase();
    if (NAMED_PINE_COLORS[lower]) return NAMED_PINE_COLORS[lower];
    return v;
  }
  return fallback;
}

function resolveOptionalColorVal(v: RuntimeVal | undefined): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string' && v.length > 0) {
    const lower = v.toLowerCase();
    return NAMED_PINE_COLORS[lower] ?? v;
  }
  return null;
}

function formatPineNumber(val: number, fmt?: string): string {
  if (!Number.isFinite(val)) return 'NaN';
  if (!fmt) {
    if (Number.isInteger(val)) return String(val);
    return Number(val.toFixed(4)).toString();
  }
  if (fmt === 'mintick' || fmt === 'price') {
    return val.toFixed(2);
  }
  if (fmt === 'percent') return `${val.toFixed(2)}%`;
  if (fmt === 'volume') {
    const abs = Math.abs(val);
    if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
    return val.toFixed(0);
  }
  const hasPctSuffix = fmt.trim().endsWith('%');
  const dotIdx = fmt.indexOf('.');
  if (dotIdx >= 0) {
    const fracPart = fmt.slice(dotIdx + 1).replace(/[^0-9#]/g, '');
    const decimals = Math.min(6, fracPart.length);
    const fixed = val.toFixed(decimals);
    const cleaned =
      fracPart.length > 0 && /^#+$/.test(fracPart)
        ? fixed.replace(/\.?0+$/, '')
        : fixed;
    return hasPctSuffix ? `${cleaned}%` : cleaned;
  }
  if (fmt === '#' || fmt === '0') {
    return Math.round(val).toString();
  }
  return Number.isInteger(val) ? String(val) : Number(val.toFixed(2)).toString();
}

function formatPineTime(tsMs: number, fmt: string, tz = 'Europe/Istanbul'): string {
  if (!Number.isFinite(tsMs)) return '—';
  const date = new Date(tsMs);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('tr-TR', {
      timeZone: tz || 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(date);
  } catch {
    parts = new Intl.DateTimeFormat('tr-TR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(date);
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  const yyyy = get('year');
  const yy = yyyy.slice(-2);
  const MM = get('month');
  const dd = get('day');
  const HH = get('hour') === '24' ? '00' : get('hour');
  const mm = get('minute');
  const ss = get('second');
  return fmt
    .replace(/yyyy/g, yyyy)
    .replace(/yy/g, yy)
    .replace(/MM/g, MM)
    .replace(/dd/g, dd)
    .replace(/HH/g, HH)
    .replace(/mm/g, mm)
    .replace(/ss/g, ss);
}

function parseTimeframeToSeconds(tf: string, currentStepSeconds: number): number {
  const clean = tf.trim().toUpperCase();
  if (!clean) return currentStepSeconds;
  if (clean === 'D' || clean === '1D') return 86_400;
  if (clean === 'W' || clean === '1W') return 604_800;
  if (clean === 'M' || clean === '1M') return 2_592_000;
  const numMatch = clean.match(/^(\d+)([SMHDW]?)$/);
  if (numMatch) {
    const n = Number(numMatch[1]);
    const u = numMatch[2];
    if (u === 'S') return n;
    if (u === 'H') return n * 3600;
    if (u === 'D') return n * 86_400;
    if (u === 'W') return n * 604_800;
    if (u === 'M') return n * 2_592_000;
    return n * 60;
  }
  return currentStepSeconds;
}

// ============================================================================
// 3. LEXER (SÖZCÜK ÇÖZÜMLEYİCİ — V5/V6 TAM UYUMLU)
// ============================================================================

type TokenKind =
  | 'NUMBER'
  | 'STRING'
  | 'COLOR'
  | 'IDENT'
  | 'OP'
  | 'LPAREN'
  | 'RPAREN'
  | 'LBRACKET'
  | 'RBRACKET'
  | 'COMMA'
  | 'DOT'
  | 'QUESTION'
  | 'COLON'
  | 'ASSIGN'
  | 'REASSIGN'
  | 'COMPOUND'
  | 'ARROW'
  | 'EOF';

interface Token {
  readonly kind: TokenKind;
  readonly value: string;
  readonly line: number;
}

function tokenizeExpr(source: string, lineNumber: number): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i++;
      continue;
    }
    if (ch === '/' && source[i + 1] === '/') break;

    // String literali (kaçış dizileri destekli: \n, \t, \", \\)
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let str = '';
      while (i < len && source[i] !== quote) {
        if (source[i] === '\\' && i + 1 < len) {
          i++;
          const esc = source[i];
          if (esc === 'n') str += '\n';
          else if (esc === 't') str += '\t';
          else if (esc === 'r') str += '\r';
          else str += esc;
        } else {
          str += source[i];
        }
        i++;
      }
      if (i >= len) {
        throw new PineRuntimeError(lineNumber, 'Kapatılmamış metin (string) ifadesi.');
      }
      i++;
      tokens.push({ kind: 'STRING', value: str, line: lineNumber });
      continue;
    }

    // Hex renk literali (#RRGGBB veya #RRGGBBAA)
    if (ch === '#') {
      let end = i + 1;
      while (end < len && /[0-9a-fA-F]/.test(source[end])) end++;
      const hex = source.slice(i, end);
      if (hex.length !== 7 && hex.length !== 9 && hex.length !== 4) {
        throw new PineRuntimeError(lineNumber, `Geçersiz hex renk kodu: "${hex}".`);
      }
      tokens.push({ kind: 'COLOR', value: hex, line: lineNumber });
      i = end;
      continue;
    }

    // Sayı literali
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < len && /[0-9]/.test(source[i + 1]))) {
      let end = i;
      let hasDot = false;
      while (end < len) {
        const c = source[end];
        if (/[0-9]/.test(c)) end++;
        else if (c === '.' && !hasDot) {
          hasDot = true;
          end++;
        } else break;
      }
      tokens.push({ kind: 'NUMBER', value: source.slice(i, end), line: lineNumber });
      i = end;
      continue;
    }

    // Tanımlayıcı veya anahtar sözcük
    if (/[a-zA-Z_]/.test(ch)) {
      let end = i + 1;
      while (end < len && /[a-zA-Z0-9_]/.test(source[end])) end++;
      const word = source.slice(i, end);
      if (word === 'and' || word === 'or' || word === 'not') {
        tokens.push({ kind: 'OP', value: word, line: lineNumber });
      } else {
        tokens.push({ kind: 'IDENT', value: word, line: lineNumber });
      }
      i = end;
      continue;
    }

    const two = source.slice(i, i + 2);
    if (two === ':=') {
      tokens.push({ kind: 'REASSIGN', value: ':=', line: lineNumber });
      i += 2;
      continue;
    }
    if (two === '=>') {
      tokens.push({ kind: 'ARROW', value: '=>', line: lineNumber });
      i += 2;
      continue;
    }
    if (two === '+=' || two === '-=' || two === '*=' || two === '/=') {
      tokens.push({ kind: 'COMPOUND', value: two, line: lineNumber });
      i += 2;
      continue;
    }
    if (two === '==' || two === '!=' || two === '<=' || two === '>=') {
      tokens.push({ kind: 'OP', value: two, line: lineNumber });
      i += 2;
      continue;
    }

    switch (ch) {
      case '(':
        tokens.push({ kind: 'LPAREN', value: '(', line: lineNumber });
        break;
      case ')':
        tokens.push({ kind: 'RPAREN', value: ')', line: lineNumber });
        break;
      case '[':
        tokens.push({ kind: 'LBRACKET', value: '[', line: lineNumber });
        break;
      case ']':
        tokens.push({ kind: 'RBRACKET', value: ']', line: lineNumber });
        break;
      case ',':
        tokens.push({ kind: 'COMMA', value: ',', line: lineNumber });
        break;
      case '.':
        tokens.push({ kind: 'DOT', value: '.', line: lineNumber });
        break;
      case '?':
        tokens.push({ kind: 'QUESTION', value: '?', line: lineNumber });
        break;
      case ':':
        tokens.push({ kind: 'COLON', value: ':', line: lineNumber });
        break;
      case '=':
        tokens.push({ kind: 'ASSIGN', value: '=', line: lineNumber });
        break;
      case '+':
      case '-':
      case '*':
      case '/':
      case '%':
      case '<':
      case '>':
        tokens.push({ kind: 'OP', value: ch, line: lineNumber });
        break;
      default:
        throw new PineRuntimeError(lineNumber, `Beklenmeyen karakter: "${ch}".`);
    }
    i++;
  }

  tokens.push({ kind: 'EOF', value: '', line: lineNumber });
  return tokens;
}

// ============================================================================
// 4. AST DÜĞÜMLERİ (İFADE & BLOK DEYİMLERİ)
// ============================================================================

type ExprNode =
  | { readonly type: 'num'; readonly value: number; readonly line: number }
  | { readonly type: 'str'; readonly value: string; readonly line: number }
  | { readonly type: 'color'; readonly value: string; readonly line: number }
  | { readonly type: 'ident'; readonly name: string; readonly line: number }
  | { readonly type: 'array_lit'; readonly items: ReadonlyArray<ExprNode>; readonly line: number }
  | { readonly type: 'member'; readonly object: ExprNode; readonly prop: string; readonly line: number }
  | { readonly type: 'unary'; readonly op: string; readonly arg: ExprNode; readonly line: number }
  | { readonly type: 'binary'; readonly op: string; readonly left: ExprNode; readonly right: ExprNode; readonly line: number }
  | { readonly type: 'ternary'; readonly cond: ExprNode; readonly whenTrue: ExprNode; readonly whenFalse: ExprNode; readonly line: number }
  | { readonly type: 'index'; readonly cacheId: number; readonly target: ExprNode; readonly offset: ExprNode; readonly line: number }
  | {
      readonly type: 'call';
      readonly callId: number;
      readonly callee: ExprNode;
      readonly genericType: string | null;
      readonly args: ReadonlyArray<{ readonly name: string | null; readonly expr: ExprNode }>;
      readonly line: number;
    };

interface TypeFieldDef {
  readonly name: string;
  readonly defaultExpr: ExprNode | null;
}

interface UserTypeDef {
  readonly name: string;
  readonly fields: ReadonlyArray<TypeFieldDef>;
}

interface UserFuncDef {
  readonly name: string;
  readonly params: ReadonlyArray<{ readonly name: string; readonly defaultExpr: ExprNode | null }>;
  readonly body: ReadonlyArray<StmtNode>;
}

type StmtNode =
  | { readonly kind: 'type_decl'; readonly def: UserTypeDef; readonly line: number }
  | { readonly kind: 'func_decl'; readonly def: UserFuncDef; readonly line: number }
  | {
      readonly kind: 'var_decl';
      readonly isVar: boolean;
      readonly name: string;
      readonly expr: ExprNode;
      readonly declId: number;
      readonly line: number;
    }
  | {
      readonly kind: 'tuple_decl';
      readonly isVar: boolean;
      readonly names: ReadonlyArray<string>;
      readonly expr: ExprNode;
      readonly line: number;
    }
  | {
      readonly kind: 'assign';
      readonly target: ExprNode;
      readonly op: ':=' | '+=' | '-=' | '*=' | '/=';
      readonly expr: ExprNode;
      readonly line: number;
    }
  | {
      readonly kind: 'if';
      readonly branches: ReadonlyArray<{ readonly cond: ExprNode | null; readonly body: ReadonlyArray<StmtNode> }>;
      readonly line: number;
    }
  | {
      readonly kind: 'for_range';
      readonly iterName: string;
      readonly fromExpr: ExprNode;
      readonly toExpr: ExprNode;
      readonly stepExpr: ExprNode | null;
      readonly body: ReadonlyArray<StmtNode>;
      readonly line: number;
    }
  | {
      readonly kind: 'for_in';
      readonly indexName: string | null;
      readonly valueName: string;
      readonly iterableExpr: ExprNode;
      readonly body: ReadonlyArray<StmtNode>;
      readonly line: number;
    }
  | {
      readonly kind: 'while';
      readonly cond: ExprNode;
      readonly body: ReadonlyArray<StmtNode>;
      readonly line: number;
    }
  | { readonly kind: 'break'; readonly line: number }
  | { readonly kind: 'continue'; readonly line: number }
  | { readonly kind: 'expr'; readonly expr: ExprNode; readonly line: number };

let nextAstId = 1;

class ExprParser {
  private pos = 0;
  constructor(private readonly tokens: ReadonlyArray<Token>) {}

  peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  consume(): Token {
    const t = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos++;
    return t;
  }

  expect(kind: TokenKind, label: string): Token {
    const t = this.peek();
    if (t.kind !== kind) {
      throw new PineRuntimeError(
        t.line,
        `"${label}" bekleniyordu ancak "${t.value || 'satır sonu'}" bulundu.`
      );
    }
    return this.consume();
  }

  parseExpression(): ExprNode {
    return this.parseTernary();
  }

  private parseTernary(): ExprNode {
    const cond = this.parseOr();
    if (this.peek().kind === 'QUESTION') {
      const q = this.consume();
      const whenTrue = this.parseTernary();
      this.expect('COLON', ':');
      const whenFalse = this.parseTernary();
      return { type: 'ternary', cond, whenTrue, whenFalse, line: q.line };
    }
    return cond;
  }

  private parseOr(): ExprNode {
    let left = this.parseAnd();
    while (this.peek().kind === 'OP' && this.peek().value === 'or') {
      const op = this.consume();
      const right = this.parseAnd();
      left = { type: 'binary', op: 'or', left, right, line: op.line };
    }
    return left;
  }

  private parseAnd(): ExprNode {
    let left = this.parseEquality();
    while (this.peek().kind === 'OP' && this.peek().value === 'and') {
      const op = this.consume();
      const right = this.parseEquality();
      left = { type: 'binary', op: 'and', left, right, line: op.line };
    }
    return left;
  }

  private parseEquality(): ExprNode {
    let left = this.parseComparison();
    while (
      this.peek().kind === 'OP' &&
      (this.peek().value === '==' || this.peek().value === '!=')
    ) {
      const op = this.consume();
      const right = this.parseComparison();
      left = { type: 'binary', op: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseComparison(): ExprNode {
    let left = this.parseAdditive();
    while (
      this.peek().kind === 'OP' &&
      (this.peek().value === '<' ||
        this.peek().value === '<=' ||
        this.peek().value === '>' ||
        this.peek().value === '>=')
    ) {
      const op = this.consume();
      const right = this.parseAdditive();
      left = { type: 'binary', op: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseAdditive(): ExprNode {
    let left = this.parseMultiplicative();
    while (
      this.peek().kind === 'OP' &&
      (this.peek().value === '+' || this.peek().value === '-')
    ) {
      const op = this.consume();
      const right = this.parseMultiplicative();
      left = { type: 'binary', op: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseMultiplicative(): ExprNode {
    let left = this.parseUnary();
    while (
      this.peek().kind === 'OP' &&
      (this.peek().value === '*' || this.peek().value === '/' || this.peek().value === '%')
    ) {
      const op = this.consume();
      const right = this.parseUnary();
      left = { type: 'binary', op: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseUnary(): ExprNode {
    const t = this.peek();
    if (t.kind === 'OP' && (t.value === '-' || t.value === '+' || t.value === 'not')) {
      this.consume();
      const arg = this.parseUnary();
      return { type: 'unary', op: t.value, arg, line: t.line };
    }
    return this.parsePostfix();
  }

  private tryParseGenericType(): string | null {
    // `array.new<Liq>()` veya `map.new<string, float>()` sözdizimini güvenle tespit et
    if (this.peek().kind !== 'OP' || this.peek().value !== '<') return null;
    const savedPos = this.pos;
    this.consume(); // '<'
    let depth = 1;
    const parts: string[] = [];
    while (this.pos < this.tokens.length && depth > 0) {
      const tok = this.consume();
      if (tok.kind === 'EOF') {
        this.pos = savedPos;
        return null;
      }
      if (tok.kind === 'OP' && tok.value === '<') {
        depth++;
        parts.push('<');
      } else if (tok.kind === 'OP' && tok.value === '>') {
        depth--;
        if (depth > 0) parts.push('>');
      } else if (tok.kind === 'IDENT' || tok.kind === 'COMMA' || tok.kind === 'DOT') {
        parts.push(tok.value);
      } else {
        this.pos = savedPos;
        return null;
      }
    }
    if (this.peek().kind === 'LPAREN') {
      return parts.join('');
    }
    this.pos = savedPos;
    return null;
  }

  private parsePostfix(): ExprNode {
    let expr = this.parsePrimary();
    while (true) {
      const t = this.peek();
      if (t.kind === 'DOT') {
        this.consume();
        const prop = this.expect('IDENT', 'özellik adı');
        expr = { type: 'member', object: expr, prop: prop.value, line: prop.line };
        continue;
      }
      if (t.kind === 'LBRACKET') {
        this.consume();
        const offset = this.parseExpression();
        this.expect('RBRACKET', ']');
        expr = { type: 'index', cacheId: nextAstId++, target: expr, offset, line: t.line };
        continue;
      }
      const genericType = this.tryParseGenericType();
      if (genericType !== null || this.peek().kind === 'LPAREN') {
        const lp = this.expect('LPAREN', '(');
        const args: Array<{ readonly name: string | null; readonly expr: ExprNode }> = [];
        if (this.peek().kind !== 'RPAREN') {
          while (true) {
            if (this.peek().kind === 'IDENT' && this.peek(1).kind === 'ASSIGN') {
              const nameTok = this.consume();
              this.consume(); // '='
              args.push({ name: nameTok.value, expr: this.parseExpression() });
            } else {
              args.push({ name: null, expr: this.parseExpression() });
            }
            if (this.peek().kind === 'COMMA') {
              this.consume();
              if (this.peek().kind === 'RPAREN') break;
            } else {
              break;
            }
          }
        }
        this.expect('RPAREN', ')');
        expr = {
          type: 'call',
          callId: nextAstId++,
          callee: expr,
          genericType,
          args,
          line: lp.line,
        };
        continue;
      }
      break;
    }
    return expr;
  }

  private parsePrimary(): ExprNode {
    const t = this.peek();
    if (t.kind === 'NUMBER') {
      this.consume();
      return { type: 'num', value: Number(t.value), line: t.line };
    }
    if (t.kind === 'STRING') {
      this.consume();
      return { type: 'str', value: t.value, line: t.line };
    }
    if (t.kind === 'COLOR') {
      this.consume();
      return { type: 'color', value: normalizeHexColor(t.value), line: t.line };
    }
    if (t.kind === 'IDENT') {
      this.consume();
      return { type: 'ident', name: t.value, line: t.line };
    }
    if (t.kind === 'LBRACKET') {
      this.consume();
      const items: ExprNode[] = [];
      if (this.peek().kind !== 'RBRACKET') {
        while (true) {
          items.push(this.parseExpression());
          if (this.peek().kind === 'COMMA') {
            this.consume();
            if (this.peek().kind === 'RBRACKET') break;
          } else {
            break;
          }
        }
      }
      this.expect('RBRACKET', ']');
      return { type: 'array_lit', items, line: t.line };
    }
    if (t.kind === 'LPAREN') {
      this.consume();
      const inner = this.parseExpression();
      this.expect('RPAREN', ')');
      return inner;
    }
    throw new PineRuntimeError(
      t.line,
      `Beklenmeyen ifade belirteci: "${t.value || 'satır sonu'}".`
    );
  }

  isAtEnd(): boolean {
    return this.peek().kind === 'EOF';
  }
}

function parseSingleExpr(src: string, line: number): ExprNode {
  const tokens = tokenizeExpr(src, line);
  const parser = new ExprParser(tokens);
  const expr = parser.parseExpression();
  if (!parser.isAtEnd()) {
    const tok = parser.peek();
    throw new PineRuntimeError(tok.line, `İfade sonunda beklenmeyen belirteç: "${tok.value}".`);
  }
  return expr;
}

// ============================================================================
// 5. SATIR BİRLEŞTİRME & GİRİNTİ DUYARLI BLOK PARSER
// ============================================================================

interface LogicalLine {
  readonly line: number;
  readonly indent: number;
  readonly text: string;
}

function stripInlineComment(raw: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "'" && !inDouble && raw[i - 1] !== '\\') inSingle = !inSingle;
    else if (ch === '"' && !inSingle && raw[i - 1] !== '\\') inDouble = !inDouble;
    else if (!inSingle && !inDouble && ch === '/' && raw[i + 1] === '/') {
      return raw.slice(0, i);
    }
  }
  return raw;
}

function measureIndent(raw: string): number {
  let col = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === ' ') col += 1;
    else if (raw[i] === '\t') col += 4;
    else break;
  }
  return col;
}

function splitLogicalLines(code: string): LogicalLine[] {
  const rawLines = code.split(/\r?\n/);
  const out: LogicalLine[] = [];
  let buffer = '';
  let startLine = 1;
  let startIndent = 0;
  let parenDepth = 0;
  let bracketDepth = 0;

  const scanDelims = (text: string) => {
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === "'" && !inDouble && text[i - 1] !== '\\') inSingle = !inSingle;
      else if (ch === '"' && !inSingle && text[i - 1] !== '\\') inDouble = !inDouble;
      else if (!inSingle && !inDouble) {
        if (ch === '(') parenDepth++;
        else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
        else if (ch === '[') bracketDepth++;
        else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
      }
    }
  };

  const endsWithContinuation = (text: string): boolean => {
    const t = text.trimEnd();
    if (t.endsWith('=>')) return false;
    return /(\+|-|\*|\/|\?|:|,|\band|\bor)$/.test(t);
  };

  for (let i = 0; i < rawLines.length; i++) {
    const lineNum = i + 1;
    const cleaned = stripInlineComment(rawLines[i]);
    const trimmed = cleaned.trim();
    if (!trimmed) continue;

    const indent = measureIndent(cleaned);
    const startsWithContinuation = /^(\?|:|,|and\b|or\b)/.test(trimmed);

    if (
      buffer.length > 0 &&
      (parenDepth > 0 || bracketDepth > 0 || endsWithContinuation(buffer) || startsWithContinuation)
    ) {
      buffer = `${buffer} ${trimmed}`;
      scanDelims(trimmed);
      continue;
    }

    if (buffer.length > 0) {
      out.push({ line: startLine, indent: startIndent, text: buffer });
      buffer = '';
    }

    startLine = lineNum;
    startIndent = indent;
    buffer = trimmed;
    parenDepth = 0;
    bracketDepth = 0;
    scanDelims(trimmed);
  }

  if (buffer.length > 0) {
    out.push({ line: startLine, indent: startIndent, text: buffer });
  }
  return out;
}

/**
 * Satır başındaki opsiyonel `var` ve tip açıklamasını ayırır.
 * Örnekler:
 *   `var array<Liq> act = array.new<Liq>()` -> { isVar: true, varName: 'act', rhs: '...' }
 *   `Liq q = act.get(i)`                    -> { isVar: false, varName: 'q', rhs: '...' }
 *   `float dd = math.abs(...)`              -> { isVar: false, varName: 'dd', rhs: '...' }
 *   `atrS = ta.atr(14)`                     -> { isVar: false, varName: 'atrS', rhs: '...' }
 */
function parseVarDeclarationLine(
  text: string,
  knownTypes: ReadonlySet<string>
): { isVar: boolean; name: string; rhs: string } | null {
  // Tek `=` olmalı (`==`, `!=`, `<=`, `>=`, `:=`, `+=`, `=>` hariç)
  let eqIdx = -1;
  let inS = false;
  let inD = false;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "'" && !inD && text[i - 1] !== '\\') inS = !inS;
    else if (c === '"' && !inS && text[i - 1] !== '\\') inD = !inD;
    else if (!inS && !inD) {
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
      else if (c === '=' && depth === 0) {
        const prev = text[i - 1];
        const next = text[i + 1];
        if (
          prev !== '!' &&
          prev !== '<' &&
          prev !== '>' &&
          prev !== '=' &&
          prev !== ':' &&
          prev !== '+' &&
          prev !== '-' &&
          prev !== '*' &&
          prev !== '/' &&
          next !== '=' &&
          next !== '>'
        ) {
          eqIdx = i;
          break;
        }
      }
    }
  }
  if (eqIdx < 0) return null;

  const lhs = text.slice(0, eqIdx).trim();
  const rhs = text.slice(eqIdx + 1).trim();
  if (!lhs || !rhs || lhs.startsWith('[')) return null;

  // Sol taraftaki belirteçleri ayır (ör. `var array<Liq> act`)
  const lhsParts = lhs.replace(/<[^>]+>/g, '').trim().split(/\s+/);
  let isVar = false;
  let idx = 0;
  if (lhsParts[idx] === 'var' || lhsParts[idx] === 'varip') {
    isVar = true;
    idx++;
  }
  if (lhsParts[idx] === 'series' || lhsParts[idx] === 'simple' || lhsParts[idx] === 'const') {
    idx++;
  }
  if (
    idx < lhsParts.length - 1 &&
    (BUILTIN_TYPE_NAMES.has(lhsParts[idx]) || knownTypes.has(lhsParts[idx]))
  ) {
    idx++;
  }
  if (idx !== lhsParts.length - 1) return null;
  const name = lhsParts[idx];
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) return null;
  if (name === 'if' || name === 'for' || name === 'while' || name === 'else') return null;

  return { isVar, name, rhs };
}

function parseProgramAST(code: string): ReadonlyArray<StmtNode> {
  const lines = splitLogicalLines(code);
  const knownTypes = new Set<string>();
  let pos = 0;

  const parseBlock = (minIndent: number): StmtNode[] => {
    const stmts: StmtNode[] = [];
    while (pos < lines.length && lines[pos].indent >= minIndent) {
      const cur = lines[pos];
      const text = cur.text;

      // 1) Kullanıcı Tanımlı Tip (`type Liq`)
      const typeMatch = text.match(/^(?:export\s+)?type\s+([a-zA-Z_][a-zA-Z0-9_]*)$/);
      if (typeMatch) {
        const typeName = typeMatch[1];
        knownTypes.add(typeName);
        pos++;
        const fields: TypeFieldDef[] = [];
        while (pos < lines.length && lines[pos].indent > cur.indent) {
          const fLine = lines[pos];
          pos++;
          const eqPos = fLine.text.indexOf('=');
          const leftStr = (eqPos >= 0 ? fLine.text.slice(0, eqPos) : fLine.text).trim();
          const defaultStr = eqPos >= 0 ? fLine.text.slice(eqPos + 1).trim() : null;
          const leftTokens = leftStr.replace(/<[^>]+>/g, '').trim().split(/\s+/);
          const fieldName = leftTokens[leftTokens.length - 1];
          if (fieldName && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(fieldName)) {
            fields.push({
              name: fieldName,
              defaultExpr: defaultStr ? parseSingleExpr(defaultStr, fLine.line) : null,
            });
          }
        }
        stmts.push({ kind: 'type_decl', def: { name: typeName, fields }, line: cur.line });
        continue;
      }

      // 2) Kullanıcı Fonksiyonu (`f_px(float p) => ...` veya çok satırlı `f_clear() =>`)
      const fnMatch = text.match(
        /^(?:export\s+)?(?:method\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\)\s*=>\s*(.*)$/
      );
      if (fnMatch) {
        const fnName = fnMatch[1];
        const rawParams = fnMatch[2].trim();
        const inlineBody = fnMatch[3].trim();
        const params: Array<{ readonly name: string; readonly defaultExpr: ExprNode | null }> = [];
        if (rawParams.length > 0) {
          for (const rawP of rawParams.split(',')) {
            const pTrim = rawP.trim();
            if (!pTrim) continue;
            const pEq = pTrim.indexOf('=');
            const pLeft = (pEq >= 0 ? pTrim.slice(0, pEq) : pTrim)
              .replace(/<[^>]+>/g, '')
              .trim()
              .split(/\s+/);
            const pName = pLeft[pLeft.length - 1];
            const pDef = pEq >= 0 ? parseSingleExpr(pTrim.slice(pEq + 1).trim(), cur.line) : null;
            if (pName) params.push({ name: pName, defaultExpr: pDef });
          }
        }
        pos++;
        let body: StmtNode[];
        if (inlineBody.length > 0) {
          body = [{ kind: 'expr', expr: parseSingleExpr(inlineBody, cur.line), line: cur.line }];
        } else {
          body = pos < lines.length && lines[pos].indent > cur.indent ? parseBlock(lines[pos].indent) : [];
        }
        stmts.push({ kind: 'func_decl', def: { name: fnName, params, body }, line: cur.line });
        continue;
      }

      // 3) `if / else if / else` bloğu
      if (/^if\s+/.test(text)) {
        const branches: Array<{ readonly cond: ExprNode | null; readonly body: ReadonlyArray<StmtNode> }> = [];
        const condExpr = parseSingleExpr(text.replace(/^if\s+/, '').trim(), cur.line);
        pos++;
        const body =
          pos < lines.length && lines[pos].indent > cur.indent ? parseBlock(lines[pos].indent) : [];
        branches.push({ cond: condExpr, body });

        while (pos < lines.length && lines[pos].indent === cur.indent) {
          const nextText = lines[pos].text;
          if (/^else\s+if\s+/.test(nextText)) {
            const elifLine = lines[pos];
            const elifCond = parseSingleExpr(nextText.replace(/^else\s+if\s+/, '').trim(), elifLine.line);
            pos++;
            const elifBody =
              pos < lines.length && lines[pos].indent > cur.indent ? parseBlock(lines[pos].indent) : [];
            branches.push({ cond: elifCond, body: elifBody });
          } else if (/^else\b/.test(nextText)) {
            const elseInline = nextText.replace(/^else\b/, '').trim();
            const elseLine = lines[pos];
            pos++;
            const elseBody =
              elseInline.length > 0
                ? [{ kind: 'expr' as const, expr: parseSingleExpr(elseInline, elseLine.line), line: elseLine.line }]
                : pos < lines.length && lines[pos].indent > cur.indent
                  ? parseBlock(lines[pos].indent)
                  : [];
            branches.push({ cond: null, body: elseBody });
            break;
          } else {
            break;
          }
        }
        stmts.push({ kind: 'if', branches, line: cur.line });
        continue;
      }

      // 4) `for [idx, val] in arr` veya `for val in arr`
      const forInTuple = text.match(
        /^for\s+\[\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*,\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\]\s+in\s+(.+)$/
      );
      if (forInTuple) {
        const iterableExpr = parseSingleExpr(forInTuple[3].trim(), cur.line);
        pos++;
        const body =
          pos < lines.length && lines[pos].indent > cur.indent ? parseBlock(lines[pos].indent) : [];
        stmts.push({
          kind: 'for_in',
          indexName: forInTuple[1],
          valueName: forInTuple[2],
          iterableExpr,
          body,
          line: cur.line,
        });
        continue;
      }

      const forInSingle = text.match(/^for\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+in\s+(.+)$/);
      if (forInSingle) {
        const iterableExpr = parseSingleExpr(forInSingle[2].trim(), cur.line);
        pos++;
        const body =
          pos < lines.length && lines[pos].indent > cur.indent ? parseBlock(lines[pos].indent) : [];
        stmts.push({
          kind: 'for_in',
          indexName: null,
          valueName: forInSingle[1],
          iterableExpr,
          body,
          line: cur.line,
        });
        continue;
      }

      // 5) `for k = 0 to n - 1 [by step]`
      const forRange = text.match(
        /^for\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+?)\s+to\s+(.+?)(?:\s+by\s+(.+))?$/
      );
      if (forRange) {
        const fromExpr = parseSingleExpr(forRange[2].trim(), cur.line);
        const toExpr = parseSingleExpr(forRange[3].trim(), cur.line);
        const stepExpr = forRange[4] ? parseSingleExpr(forRange[4].trim(), cur.line) : null;
        pos++;
        const body =
          pos < lines.length && lines[pos].indent > cur.indent ? parseBlock(lines[pos].indent) : [];
        stmts.push({
          kind: 'for_range',
          iterName: forRange[1],
          fromExpr,
          toExpr,
          stepExpr,
          body,
          line: cur.line,
        });
        continue;
      }

      // 6) `while cond`
      if (/^while\s+/.test(text)) {
        const cond = parseSingleExpr(text.replace(/^while\s+/, '').trim(), cur.line);
        pos++;
        const body =
          pos < lines.length && lines[pos].indent > cur.indent ? parseBlock(lines[pos].indent) : [];
        stmts.push({ kind: 'while', cond, body, line: cur.line });
        continue;
      }

      // 7) `break` / `continue`
      if (text === 'break') {
        pos++;
        stmts.push({ kind: 'break', line: cur.line });
        continue;
      }
      if (text === 'continue') {
        pos++;
        stmts.push({ kind: 'continue', line: cur.line });
        continue;
      }

      // 8) Tuple ayrıştırma: `[var] [a, b, c] = expr`
      const tupleMatch = text.match(/^(?:(var|varip)\s+)?\[([^\]]+)\]\s*=\s*(.+)$/);
      if (tupleMatch && !tupleMatch[3].startsWith('=')) {
        const isVar = Boolean(tupleMatch[1]);
        const names = tupleMatch[2].split(',').map((s) => s.trim());
        const expr = parseSingleExpr(tupleMatch[3].trim(), cur.line);
        pos++;
        stmts.push({ kind: 'tuple_decl', isVar, names, expr, line: cur.line });
        continue;
      }

      // 9) Yeniden atama veya bileşik atama (`x := ...`, `q.state := 1`, `nLines += 1`)
      const assignOpMatch = text.match(/^(.+?)\s*(:=|\+=|-=|\*=|\/=)\s*(.+)$/);
      if (assignOpMatch) {
        // String içi operatör yanlış eşleşmesini önlemek için sol tarafın geçerli hedef olduğunu doğrula
        const lhsTrim = assignOpMatch[1].trim();
        if (/^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(lhsTrim)) {
          const target = parseSingleExpr(lhsTrim, cur.line);
          const op = assignOpMatch[2] as ':=' | '+=' | '-=' | '*=' | '/=';
          const expr = parseSingleExpr(assignOpMatch[3].trim(), cur.line);
          pos++;
          stmts.push({ kind: 'assign', target, op, expr, line: cur.line });
          continue;
        }
      }

      // 10) Değişken tanımı (`[var] [tip] isim = expr`)
      const varDecl = parseVarDeclarationLine(text, knownTypes);
      if (varDecl) {
        const expr = parseSingleExpr(varDecl.rhs, cur.line);
        pos++;
        stmts.push({
          kind: 'var_decl',
          isVar: varDecl.isVar,
          name: varDecl.name,
          expr,
          declId: nextAstId++,
          line: cur.line,
        });
        continue;
      }

      // 11) Serbest ifade (`plot(...)`, `table.cell(...)`, `f_clear()`, `act.push(...)`)
      const expr = parseSingleExpr(text, cur.line);
      pos++;
      stmts.push({ kind: 'expr', expr, line: cur.line });
    }
    return stmts;
  };

  return parseBlock(0);
}

// ============================================================================
// 6. DURUMLU TEKNİK ANALİZ HESAPLAMA DURUMLARI (O(1) / BAR)
// ============================================================================

interface TaCallState {
  srcBuf: (number | null)[];
  auxBuf1: (number | null)[];
  auxBuf2: (number | null)[];
  prevVal: number | null;
  prevVal2: number | null;
  prevVal3: number | null;
  seedSum: number;
  seedCount: number;
  seedSum2: number;
  seedCount2: number;
  cumVal: number;
  barsSince: number | null;
  valueWhenHistory: (number | null)[];
}

function createTaState(): TaCallState {
  return {
    srcBuf: [],
    auxBuf1: [],
    auxBuf2: [],
    prevVal: null,
    prevVal2: null,
    prevVal3: null,
    seedSum: 0,
    seedCount: 0,
    seedSum2: 0,
    seedCount2: 0,
    cumVal: 0,
    barsSince: null,
    valueWhenHistory: [],
  };
}

// ============================================================================
// 7. BAR-BAZLI SANAL MAKİNE (EXECUTE PINE SCRIPT)
// ============================================================================

interface ScopeFrame {
  readonly parent: ScopeFrame | null;
  readonly vars: Map<string, RuntimeVal>;
}

function getVarInScope(scope: ScopeFrame, name: string): { found: boolean; val: RuntimeVal } {
  let cur: ScopeFrame | null = scope;
  while (cur) {
    if (cur.vars.has(name)) {
      return { found: true, val: cur.vars.get(name)! };
    }
    cur = cur.parent;
  }
  return { found: false, val: null };
}

function setExistingVarInScope(scope: ScopeFrame, name: string, val: RuntimeVal): ScopeFrame | null {
  let cur: ScopeFrame | null = scope;
  while (cur) {
    if (cur.vars.has(name)) {
      cur.vars.set(name, val);
      return cur;
    }
    cur = cur.parent;
  }
  return null;
}

export function executePineScript(
  scriptId: string,
  fallbackName: string,
  code: string,
  candles: ReadonlyArray<Candle>,
  visible = true,
  context?: PineExecutionContext
): PineCompiledScript {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const n = candles.length;
  const symbolName = context?.symbol ?? 'BIST';
  const stepSeconds = context?.stepSeconds ?? 86_400;

  let title = fallbackName;
  let shortTitle = fallbackName;
  let overlay = true;
  let maxLinesCount = DEFAULT_MAX_DRAWINGS;
  let maxLabelsCount = DEFAULT_MAX_DRAWINGS;
  let maxBoxesCount = DEFAULT_MAX_DRAWINGS;

  const diagnostics: PineDiagnostic[] = [];

  if (n === 0) {
    return {
      scriptId,
      title,
      shortTitle,
      overlay,
      visible,
      plots: [],
      hlines: [],
      fills: [],
      shapes: [],
      bgcolors: [],
      barcolors: [],
      lines: [],
      labels: [],
      boxes: [],
      tables: [],
      diagnostics: [{ line: 1, severity: 'info', message: 'Piyasa verisi bekleniyor...' }],
      executionMs: 0,
      barCount: 0,
    };
  }

  let ast: ReadonlyArray<StmtNode>;
  try {
    ast = parseProgramAST(code);
  } catch (err) {
    const diag: PineDiagnostic =
      err instanceof PineRuntimeError
        ? { line: err.line, severity: 'error', message: err.message }
        : {
            line: 1,
            severity: 'error',
            message: err instanceof Error ? err.message : 'Sözdizimi ayrıştırma hatası.',
          };
    const elapsed = Number(
      Math.max(0.1, (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt).toFixed(1)
    );
    return {
      scriptId,
      title,
      shortTitle,
      overlay,
      visible,
      plots: [],
      hlines: [],
      fills: [],
      shapes: [],
      bgcolors: [],
      barcolors: [],
      lines: [],
      labels: [],
      boxes: [],
      tables: [],
      diagnostics: [diag],
      executionMs: elapsed,
      barCount: n,
    };
  }

  // Yerleşik OHLCV ve zaman serileri (ms cinsinden time — TradingView standardı)
  const openSeries = candles.map((c) => c.open);
  const highSeries = candles.map((c) => c.high);
  const lowSeries = candles.map((c) => c.low);
  const closeSeries = candles.map((c) => c.close);
  const volumeSeries = candles.map((c) => c.volume);
  const hl2Series = candles.map((c) => (c.high + c.low) / 2);
  const hlc3Series = candles.map((c) => (c.high + c.low + c.close) / 3);
  const ohlc4Series = candles.map((c) => (c.open + c.high + c.low + c.close) / 4);
  const hlcc4Series = candles.map((c) => (c.high + c.low + 2 * c.close) / 4);
  const timeSeries = candles.map((c) => c.time * 1000);
  const trSeries = candles.map((c, i) => {
    if (i === 0) return c.high - c.low;
    const pc = candles[i - 1].close;
    return Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc));
  });

  const builtinSeriesMap: Readonly<Record<string, ReadonlyArray<number>>> = {
    open: openSeries,
    high: highSeries,
    low: lowSeries,
    close: closeSeries,
    volume: volumeSeries,
    hl2: hl2Series,
    hlc3: hlc3Series,
    ohlc4: ohlc4Series,
    hlcc4: hlcc4Series,
    time: timeSeries,
    tr: trSeries,
  };

  // Kümülatif VWAP serisi
  let vwapPv = 0;
  let vwapVol = 0;
  const vwapSeries = candles.map((c) => {
    const tp = (c.high + c.low + c.close) / 3;
    vwapPv += tp * c.volume;
    vwapVol += c.volume;
    return vwapVol > 0 ? vwapPv / vwapVol : tp;
  });

  // Çıktı kayıtları (barlar boyunca biriktirilir)
  interface PlotRecord {
    readonly id: string;
    title: string;
    color: string;
    hasDynamicColor: boolean;
    linewidth: number;
    style: PinePlotStyle;
    displayDataWindowOnly: boolean;
    values: (number | null)[];
    colors: (string | null)[];
  }
  interface ShapeRecord {
    readonly id: string;
    title: string;
    style: PineShapeStyle;
    location: PineShapeLocation;
    color: string;
    text: string;
    textcolor: string;
    series: boolean[];
  }
  interface FillRecord {
    readonly id: string;
    plot1Id: string;
    plot2Id: string;
    color: string;
    hasDynamicColor: boolean;
    colors: (string | null)[];
  }
  interface BgRecord {
    colors: (string | null)[];
  }

  const plotRegistry = new Map<number, PlotRecord>();
  const hlineRegistry = new Map<number, PineHlineOutput>();
  const fillRegistry = new Map<number, FillRecord>();
  const shapeRegistry = new Map<string, ShapeRecord>();
  const bgRegistry = new Map<number, BgRecord>();
  const barColorRegistry = new Map<number, BgRecord>();

  const liveLines: MutableLine[] = [];
  const liveLabels: MutableLabel[] = [];
  const liveBoxes: MutableBox[] = [];
  const liveTables: MutableTable[] = [];

  // Durumlu TA ve ifade geçmiş önbellekleri
  const taStates = new Map<number, TaCallState>();
  const exprHistoryCache = new Map<number, RuntimeVal[]>();
  const varHistory = new Map<string, RuntimeVal[]>();
  const persistentVarStore = new Map<number, { initialized: boolean; value: RuntimeVal }>();
  const topLevelVarDeclIds = new Map<string, number>();

  const userTypes = new Map<string, UserTypeDef>();
  const userFuncs = new Map<string, UserFuncDef>();

  let currentBar = 0;
  let totalLoopSteps = 0;
  let callDepth = 0;
  let objSeq = 1;

  const getTaState = (callId: number): TaCallState => {
    let st = taStates.get(callId);
    if (!st) {
      st = createTaState();
      taStates.set(callId, st);
    }
    return st;
  };

  interface ResolvedArgs {
    readonly positional: ReadonlyArray<RuntimeVal>;
    readonly named: ReadonlyMap<string, RuntimeVal>;
  }

  const getArg = (args: ResolvedArgs, index: number, ...names: string[]): RuntimeVal | undefined => {
    for (const nm of names) {
      if (args.named.has(nm)) return args.named.get(nm);
    }
    return index >= 0 ? args.positional[index] : undefined;
  };

  const getCalleePath = (node: ExprNode): string | null => {
    if (node.type === 'ident') return node.name;
    if (node.type === 'member') {
      const l = getCalleePath(node.object);
      return l ? `${l}.${node.prop}` : null;
    }
    return null;
  };

  const evalMemberRead = (obj: RuntimeVal, prop: string, line: number): RuntimeVal => {
    if (obj && typeof obj === 'object' && 'kind' in obj) {
      if (obj.kind === 'struct') {
        if (!obj.fields.has(prop)) {
          throw new PineRuntimeError(line, `"${obj.typeName}" tipinde "${prop}" alanı bulunamadı.`);
        }
        return obj.fields.get(prop) ?? null;
      }
    }
    return null;
  };

  const evalExpr = (node: ExprNode, scope: ScopeFrame): RuntimeVal => {
    switch (node.type) {
      case 'num':
        return node.value;
      case 'str':
        return node.value;
      case 'color':
        return node.value;
      case 'array_lit':
        return { kind: 'array', items: node.items.map((it) => evalExpr(it, scope)) };
      case 'ident': {
        const nm = node.name;
        if (nm === 'na') return null;
        if (nm === 'true') return true;
        if (nm === 'false') return false;
        if (nm === 'bar_index') return currentBar;
        if (nm === 'last_bar_index') return n - 1;
        if (nm === 'vwap') return vwapSeries[currentBar];
        if (builtinSeriesMap[nm]) return builtinSeriesMap[nm][currentBar];
        const found = getVarInScope(scope, nm);
        if (found.found) return found.val;
        // Pine v1–v4 geriye dönük uyumluluk: çıplak renkler (lime, red, maroon...) ve stil/tip sabitleri (bool, histogram, cross...)
        const lowerNm = nm.toLowerCase();
        if (NAMED_PINE_COLORS[lowerNm]) return NAMED_PINE_COLORS[lowerNm];
        if (LEGACY_BARE_CONSTANTS.has(lowerNm)) return lowerNm;
        throw new PineRuntimeError(node.line, `Tanımlanmamış değişken veya seri: "${nm}".`);
      }
      case 'member': {
        const path = getCalleePath(node);
        if (path) {
          // Sabit ad alanları (color.*, plot.*, line.*, label.*, position.*, text.*, xloc.*, extend.*, etc.)
          if (path.startsWith('color.')) {
            const cName = path.slice(6).toLowerCase();
            if (NAMED_PINE_COLORS[cName]) return NAMED_PINE_COLORS[cName];
          }
          if (path === 'chart.bg_color') return CHART_BG_HEX;
          if (path === 'chart.fg_color') return CHART_FG_HEX;
          if (path === 'barstate.isfirst') return currentBar === 0;
          if (path === 'barstate.islast') return currentBar === n - 1;
          if (path === 'barstate.isconfirmed') return true;
          if (path === 'barstate.isnew') return true;
          if (path === 'barstate.isrealtime') return currentBar === n - 1;
          if (path === 'barstate.ishistory') return true;
          if (path === 'syminfo.ticker' || path === 'syminfo.tickerid') return symbolName;
          if (path === 'syminfo.timezone') return 'Europe/Istanbul';
          if (path === 'syminfo.currency') return 'TRY';
          if (path === 'syminfo.mintick') return 0.01;
          if (path === 'timeframe.period') return context?.timeframeLabel ?? '1G';
          if (path === 'timeframe.isintraday') return stepSeconds < 86_400;
          if (path === 'timeframe.isdaily') return stepSeconds === 86_400;
          if (path === 'timeframe.isweekly') return stepSeconds === 604_800;
          if (path === 'timeframe.ismonthly') return stepSeconds >= 2_419_200;
          if (path === 'timeframe.multiplier') {
            return stepSeconds < 3600 ? Math.round(stepSeconds / 60) : stepSeconds < 86_400 ? Math.round(stepSeconds / 3600) : 1;
          }
          if (path === 'ta.tr') return trSeries[currentBar];
          if (path === 'ta.vwap') return vwapSeries[currentBar];
          if (
            path.startsWith('plot.') ||
            path.startsWith('hline.') ||
            path.startsWith('line.') ||
            path.startsWith('label.') ||
            path.startsWith('box.') ||
            path.startsWith('shape.') ||
            path.startsWith('location.') ||
            path.startsWith('position.') ||
            path.startsWith('text.') ||
            path.startsWith('size.') ||
            path.startsWith('xloc.') ||
            path.startsWith('extend.') ||
            path.startsWith('yloc.') ||
            path.startsWith('format.') ||
            path.startsWith('display.') ||
            path.startsWith('alert.') ||
            path.startsWith('strategy.') ||
            path.startsWith('order.')
          ) {
            return node.prop;
          }
        }
        const targetObj = evalExpr(node.object, scope);
        if (targetObj === null) return null;
        return evalMemberRead(targetObj, node.prop, node.line);
      }
      case 'unary': {
        const val = evalExpr(node.arg, scope);
        if (node.op === 'not') return !asBool(val);
        const num = asNumber(val);
        if (num === null) return null;
        return node.op === '-' ? -num : num;
      }
      case 'index': {
        const offsetVal = asNumber(evalExpr(node.offset, scope));
        const shift = offsetVal === null ? 0 : Math.max(0, Math.round(offsetVal));

        // 1) Yerleşik seri (close[1], high[pvLen], time[pvLen])
        if (node.target.type === 'ident') {
          const nm = node.target.name;
          if (nm === 'bar_index') {
            return currentBar - shift >= 0 ? currentBar - shift : null;
          }
          if (nm === 'vwap') {
            const idx = currentBar - shift;
            return idx >= 0 ? vwapSeries[idx] : null;
          }
          if (builtinSeriesMap[nm]) {
            const idx = currentBar - shift;
            return idx >= 0 ? builtinSeriesMap[nm][idx] : null;
          }
          const hist = varHistory.get(nm);
          if (hist) {
            const idx = currentBar - shift;
            return idx >= 0 && idx < hist.length ? hist[idx] : null;
          }
        }

        // 2) Genel ifade geçmişi (ör. (high - low)[1])
        const curVal = evalExpr(node.target, scope);
        let cache = exprHistoryCache.get(node.cacheId);
        if (!cache) {
          cache = new Array<RuntimeVal>(n).fill(null);
          exprHistoryCache.set(node.cacheId, cache);
        }
        cache[currentBar] = curVal;
        const idx = currentBar - shift;
        return idx >= 0 ? cache[idx] : null;
      }
      case 'binary': {
        if (node.op === 'and') {
          const l = evalExpr(node.left, scope);
          if (!asBool(l)) return false;
          return asBool(evalExpr(node.right, scope));
        }
        if (node.op === 'or') {
          const l = evalExpr(node.left, scope);
          if (asBool(l)) return true;
          return asBool(evalExpr(node.right, scope));
        }
        const left = evalExpr(node.left, scope);
        const right = evalExpr(node.right, scope);

        if (node.op === '+' && (typeof left === 'string' || typeof right === 'string')) {
          return `${asString(left)}${asString(right)}`;
        }
        if (node.op === '==' || node.op === '!=') {
          const eq = left === right;
          return node.op === '==' ? eq : !eq;
        }
        const a = asNumber(left);
        const b = asNumber(right);
        if (node.op === '<' || node.op === '<=' || node.op === '>' || node.op === '>=') {
          if (a === null || b === null) return false;
          if (node.op === '<') return a < b;
          if (node.op === '<=') return a <= b;
          if (node.op === '>') return a > b;
          return a >= b;
        }
        if (a === null || b === null) return null;
        if (node.op === '+') return a + b;
        if (node.op === '-') return a - b;
        if (node.op === '*') return a * b;
        if (node.op === '/') return b === 0 ? null : a / b;
        return b === 0 ? null : a % b;
      }
      case 'ternary': {
        const cond = asBool(evalExpr(node.cond, scope));
        return cond ? evalExpr(node.whenTrue, scope) : evalExpr(node.whenFalse, scope);
      }
      case 'call':
        return evalCall(node, scope);
    }
  };

  const evalArgs = (
    rawArgs: ReadonlyArray<{ readonly name: string | null; readonly expr: ExprNode }>,
    scope: ScopeFrame
  ): ResolvedArgs => {
    const positional: RuntimeVal[] = [];
    const named = new Map<string, RuntimeVal>();
    for (const a of rawArgs) {
      const val = evalExpr(a.expr, scope);
      if (a.name) named.set(a.name, val);
      else positional.push(val);
    }
    return { positional, named };
  };

  const evalMethodOnObject = (
    receiver: RuntimeVal,
    method: string,
    args: ResolvedArgs,
    line: number
  ): RuntimeVal => {
    if (!receiver || typeof receiver !== 'object' || !('kind' in receiver)) {
      throw new PineRuntimeError(line, `Geçersiz nesne üzerinde ".${method}()" metodu çağrıldı.`);
    }

    if (receiver.kind === 'array') {
      const items = receiver.items;
      switch (method) {
        case 'push':
          items.push(args.positional[0] ?? null);
          return null;
        case 'pop':
          return items.length > 0 ? items.pop()! : null;
        case 'shift':
          return items.length > 0 ? items.shift()! : null;
        case 'unshift':
          items.unshift(args.positional[0] ?? null);
          return null;
        case 'size':
          return items.length;
        case 'clear':
          items.length = 0;
          return null;
        case 'get': {
          const idx = Math.trunc(asNumber(args.positional[0]) ?? 0);
          const resolved = idx < 0 ? items.length + idx : idx;
          return resolved >= 0 && resolved < items.length ? items[resolved] : null;
        }
        case 'set': {
          const idx = Math.trunc(asNumber(args.positional[0]) ?? 0);
          const resolved = idx < 0 ? items.length + idx : idx;
          if (resolved >= 0 && resolved < items.length) {
            items[resolved] = args.positional[1] ?? null;
          }
          return null;
        }
        case 'remove': {
          const idx = Math.trunc(asNumber(args.positional[0]) ?? 0);
          const resolved = idx < 0 ? items.length + idx : idx;
          if (resolved >= 0 && resolved < items.length) {
            return items.splice(resolved, 1)[0] ?? null;
          }
          return null;
        }
        case 'first':
          return items.length > 0 ? items[0] : null;
        case 'last':
          return items.length > 0 ? items[items.length - 1] : null;
        case 'includes':
          return items.includes(args.positional[0] ?? null);
        case 'indexof':
          return items.indexOf(args.positional[0] ?? null);
        case 'copy':
          return { kind: 'array', items: [...items] };
        case 'reverse':
          items.reverse();
          return null;
        case 'sort': {
          const desc = asString(args.positional[0]) === 'descending';
          items.sort((a, b) => {
            const an = asNumber(a) ?? 0;
            const bn = asNumber(b) ?? 0;
            return desc ? bn - an : an - bn;
          });
          return null;
        }
        case 'sum':
          return items.reduce<number>((s, v) => s + (asNumber(v) ?? 0), 0);
        case 'avg':
          return items.length === 0
            ? null
            : items.reduce<number>((s, v) => s + (asNumber(v) ?? 0), 0) / items.length;
        case 'max': {
          const nums = items.map(asNumber).filter((v): v is number => v !== null);
          return nums.length > 0 ? Math.max(...nums) : null;
        }
        case 'min': {
          const nums = items.map(asNumber).filter((v): v is number => v !== null);
          return nums.length > 0 ? Math.min(...nums) : null;
        }
        default:
          throw new PineRuntimeError(line, `Desteklenmeyen dizi metodu: "array.${method}()".`);
      }
    }

    if (receiver.kind === 'line') {
      switch (method) {
        case 'delete':
          receiver.deleted = true;
          return null;
        case 'set_x1':
          receiver.x1 = asNumber(args.positional[0]) ?? receiver.x1;
          return null;
        case 'set_y1':
          receiver.y1 = asNumber(args.positional[0]) ?? receiver.y1;
          return null;
        case 'set_x2':
          receiver.x2 = asNumber(args.positional[0]) ?? receiver.x2;
          return null;
        case 'set_y2':
          receiver.y2 = asNumber(args.positional[0]) ?? receiver.y2;
          return null;
        case 'set_xy1':
          receiver.x1 = asNumber(args.positional[0]) ?? receiver.x1;
          receiver.y1 = asNumber(args.positional[1]) ?? receiver.y1;
          return null;
        case 'set_xy2':
          receiver.x2 = asNumber(args.positional[0]) ?? receiver.x2;
          receiver.y2 = asNumber(args.positional[1]) ?? receiver.y2;
          return null;
        case 'set_color':
          receiver.color = resolveColorVal(args.positional[0], receiver.color);
          return null;
        case 'set_width':
          receiver.width = asNumber(args.positional[0]) ?? receiver.width;
          return null;
        case 'set_style':
          receiver.style = LINE_STYLE_MAP[asString(args.positional[0])] ?? receiver.style;
          return null;
        case 'set_extend':
          receiver.extend = (asString(args.positional[0]) as PineExtend) || receiver.extend;
          return null;
        case 'get_x1':
          return receiver.x1;
        case 'get_y1':
          return receiver.y1;
        case 'get_x2':
          return receiver.x2;
        case 'get_y2':
          return receiver.y2;
        default:
          return null;
      }
    }

    if (receiver.kind === 'label') {
      switch (method) {
        case 'delete':
          receiver.deleted = true;
          return null;
        case 'set_text':
          receiver.text = asString(args.positional[0], '');
          return null;
        case 'get_text':
          return receiver.text;
        case 'set_tooltip':
          receiver.tooltip = asString(args.positional[0], '');
          return null;
        case 'set_x':
          receiver.x = asNumber(args.positional[0]) ?? receiver.x;
          return null;
        case 'set_y':
          receiver.y = asNumber(args.positional[0]) ?? receiver.y;
          return null;
        case 'set_xy':
          receiver.x = asNumber(args.positional[0]) ?? receiver.x;
          receiver.y = asNumber(args.positional[1]) ?? receiver.y;
          return null;
        case 'set_color':
          receiver.color = resolveColorVal(args.positional[0], receiver.color);
          return null;
        case 'set_textcolor':
          receiver.textcolor = resolveColorVal(args.positional[0], receiver.textcolor);
          return null;
        case 'set_style':
          receiver.style = asString(args.positional[0], receiver.style);
          return null;
        case 'get_x':
          return receiver.x;
        case 'get_y':
          return receiver.y;
        default:
          return null;
      }
    }

    if (receiver.kind === 'box') {
      switch (method) {
        case 'delete':
          receiver.deleted = true;
          return null;
        case 'set_left':
          receiver.left = asNumber(args.positional[0]) ?? receiver.left;
          return null;
        case 'set_right':
          receiver.right = asNumber(args.positional[0]) ?? receiver.right;
          return null;
        case 'set_top':
          receiver.top = asNumber(args.positional[0]) ?? receiver.top;
          return null;
        case 'set_bottom':
          receiver.bottom = asNumber(args.positional[0]) ?? receiver.bottom;
          return null;
        case 'set_lefttop':
          receiver.left = asNumber(args.positional[0]) ?? receiver.left;
          receiver.top = asNumber(args.positional[1]) ?? receiver.top;
          return null;
        case 'set_rightbottom':
          receiver.right = asNumber(args.positional[0]) ?? receiver.right;
          receiver.bottom = asNumber(args.positional[1]) ?? receiver.bottom;
          return null;
        case 'set_bgcolor':
          receiver.bgcolor = resolveColorVal(args.positional[0], receiver.bgcolor);
          return null;
        case 'set_border_color':
          receiver.borderColor = resolveColorVal(args.positional[0], receiver.borderColor);
          return null;
        case 'set_border_style':
          receiver.borderStyle = LINE_STYLE_MAP[asString(args.positional[0])] ?? receiver.borderStyle;
          return null;
        case 'set_border_width':
          receiver.borderWidth = asNumber(args.positional[0]) ?? receiver.borderWidth;
          return null;
        case 'set_extend':
          receiver.extend = (asString(args.positional[0]) as PineExtend) || receiver.extend;
          return null;
        case 'set_text':
          receiver.text = asString(args.positional[0], '');
          return null;
        case 'set_text_color':
          receiver.textColor = resolveColorVal(args.positional[0], receiver.textColor);
          return null;
        case 'get_left':
          return receiver.left;
        case 'get_right':
          return receiver.right;
        case 'get_top':
          return receiver.top;
        case 'get_bottom':
          return receiver.bottom;
        default:
          return null;
      }
    }

    if (receiver.kind === 'table') {
      if (method === 'delete') {
        receiver.deleted = true;
        return null;
      }
      if (method === 'clear') {
        receiver.cells.clear();
        return null;
      }
    }

    return null;
  };

  const evalCall = (
    node: Extract<ExprNode, { type: 'call' }>,
    scope: ScopeFrame
  ): RuntimeVal => {
    const line = node.line;
    const callId = node.callId;
    const callee = node.callee;
    const path = getCalleePath(callee);

    // 0) `request.security(sym, tf, expr)` — ifadeyi mevcut seri üzerinde güvenle değerlendir
    if (path === 'request.security' || path === 'security') {
      const exprArg = node.args[2]?.expr ?? node.args.find((a) => a.name === 'expression')?.expr;
      return exprArg ? evalExpr(exprArg, scope) : null;
    }

    const args = evalArgs(node.args, scope);

    // 1) Kullanıcı tipi kurucusu: `Liq.new(...)`
    if (callee.type === 'member' && callee.object.type === 'ident' && callee.prop === 'new') {
      const typeDef = userTypes.get(callee.object.name);
      if (typeDef) {
        const fields = new Map<string, RuntimeVal>();
        typeDef.fields.forEach((f, idx) => {
          const passed = args.named.has(f.name)
            ? args.named.get(f.name)!
            : idx < args.positional.length
              ? args.positional[idx]
              : f.defaultExpr
                ? evalExpr(f.defaultExpr, scope)
                : null;
          fields.set(f.name, passed);
        });
        return { kind: 'struct', typeName: typeDef.name, fields };
      }
    }

    // 2) Nesne metot çağrısı (`act.push(x)`, `x.delete()`, `taken.last()`, `chosen.get(j)`)
    if (callee.type === 'member' && callee.object.type === 'ident') {
      const objLookup = getVarInScope(scope, callee.object.name);
      if (
        objLookup.found &&
        objLookup.val &&
        typeof objLookup.val === 'object' &&
        'kind' in objLookup.val
      ) {
        return evalMethodOnObject(objLookup.val, callee.prop, args, line);
      }
    }
    if (callee.type === 'member' && callee.object.type !== 'ident') {
      const staticNs = path?.split('.')[0] ?? '';
      if (
        !['ta', 'math', 'color', 'str', 'array', 'line', 'label', 'box', 'table', 'input', 'timeframe', 'strategy', 'request'].includes(
          staticNs
        )
      ) {
        const recv = evalExpr(callee.object, scope);
        if (recv && typeof recv === 'object' && 'kind' in recv) {
          return evalMethodOnObject(recv, callee.prop, args, line);
        }
      }
    }

    if (!path) {
      throw new PineRuntimeError(line, 'Geçersiz fonksiyon çağrısı.');
    }

    // 3) Kullanıcı tanımlı fonksiyon çağrısı
    if (userFuncs.has(path)) {
      if (callDepth >= MAX_CALL_DEPTH) {
        throw new PineRuntimeError(line, `Maksimum özyineleme derinliği aşıldı: "${path}".`);
      }
      const fn = userFuncs.get(path)!;
      const fnScope: ScopeFrame = { parent: scope, vars: new Map() };
      fn.params.forEach((p, idx) => {
        const val = args.named.has(p.name)
          ? args.named.get(p.name)!
          : idx < args.positional.length
            ? args.positional[idx]
            : p.defaultExpr
              ? evalExpr(p.defaultExpr, scope)
              : null;
        fnScope.vars.set(p.name, val);
      });
      callDepth++;
      try {
        return execBlock(fn.body, fnScope);
      } finally {
        callDepth--;
      }
    }

    // 4) Üst bildirimler: indicator / study / strategy
    if (path === 'indicator' || path === 'study' || path === 'strategy') {
      if (currentBar === 0) {
        const tArg = getArg(args, 0, 'title');
        const stArg = getArg(args, 1, 'shorttitle');
        const ovArg = getArg(args, -1, 'overlay');
        if (tArg !== undefined) title = asString(tArg, title);
        shortTitle = stArg !== undefined ? asString(stArg, title) : title;
        overlay = ovArg !== undefined ? asBool(ovArg) : path === 'strategy';
        const ml = asNumber(getArg(args, -1, 'max_lines_count'));
        const mlb = asNumber(getArg(args, -1, 'max_labels_count'));
        const mb = asNumber(getArg(args, -1, 'max_boxes_count'));
        if (ml !== null) maxLinesCount = Math.max(10, Math.min(500, Math.round(ml)));
        if (mlb !== null) maxLabelsCount = Math.max(10, Math.min(500, Math.round(mlb)));
        if (mb !== null) maxBoxesCount = Math.max(10, Math.min(500, Math.round(mb)));
      }
      return null;
    }

    // 5) Girdi tanımları: input.* (input.timeframe, input.session, input.price, vb. dahil!)
    if (path === 'input' || path.startsWith('input.')) {
      const defVal = getArg(args, 0, 'defval');
      return defVal !== undefined ? defVal : null;
    }

    // 6) timeframe.* fonksiyonları
    if (path === 'timeframe.in_seconds') {
      const tfArg = getArg(args, 0, 'timeframe');
      if (typeof tfArg === 'string' && tfArg.trim().length > 0) {
        return parseTimeframeToSeconds(tfArg, stepSeconds);
      }
      return stepSeconds;
    }

    // 7) str.* fonksiyonları
    if (path.startsWith('str.')) {
      const sub = path.slice(4);
      switch (sub) {
        case 'tostring': {
          const val = getArg(args, 0, 'value');
          const fmt = getArg(args, 1, 'format');
          if (isNaVal(val)) return 'NaN';
          if (typeof val === 'number') {
            return formatPineNumber(val, typeof fmt === 'string' ? fmt : undefined);
          }
          return asString(val);
        }
        case 'format': {
          let template = asString(args.positional[0], '');
          for (let k = 1; k < args.positional.length; k++) {
            const v = args.positional[k];
            const rep = typeof v === 'number' ? formatPineNumber(v) : asString(v);
            template = template.replace(new RegExp(`\\{${k - 1}(?:,[^}]*)?\\}`, 'g'), rep);
          }
          return template;
        }
        case 'format_time': {
          const ts = asNumber(getArg(args, 0, 'time')) ?? 0;
          const fmt = asString(getArg(args, 1, 'format'), 'dd.MM.yy HH:mm');
          const tz = asString(getArg(args, 2, 'timezone'), 'Europe/Istanbul');
          return formatPineTime(ts, fmt, tz);
        }
        case 'length':
          return asString(args.positional[0]).length;
        case 'contains':
          return asString(args.positional[0]).includes(asString(args.positional[1]));
        case 'upper':
          return asString(args.positional[0]).toUpperCase();
        case 'lower':
          return asString(args.positional[0]).toLowerCase();
        case 'replace':
        case 'replace_all':
          return asString(args.positional[0]).split(asString(args.positional[1])).join(asString(args.positional[2]));
        case 'tonumber': {
          const parsed = Number(asString(args.positional[0]));
          return Number.isFinite(parsed) ? parsed : null;
        }
        case 'split':
          return {
            kind: 'array',
            items: asString(args.positional[0]).split(asString(args.positional[1])),
          };
        default:
          return '';
      }
    }

    // 8) array.* namespace fonksiyonları
    if (path.startsWith('array.')) {
      const sub = path.slice(6);
      if (sub === 'new' || sub.startsWith('new_')) {
        const size = Math.max(0, Math.trunc(asNumber(getArg(args, 0, 'size')) ?? 0));
        const init = getArg(args, 1, 'initial_value') ?? null;
        return { kind: 'array', items: new Array<RuntimeVal>(size).fill(init) };
      }
      if (sub === 'from') {
        return { kind: 'array', items: [...args.positional] };
      }
      const targetArr = args.positional[0];
      if (targetArr && typeof targetArr === 'object' && 'kind' in targetArr && targetArr.kind === 'array') {
        const restArgs: ResolvedArgs = {
          positional: args.positional.slice(1),
          named: args.named,
        };
        return evalMethodOnObject(targetArr, sub, restArgs, line);
      }
      return null;
    }

    // 9) color.* fonksiyonları
    if (path === 'color.new') {
      const base = resolveOptionalColorVal(getArg(args, 0, 'color'));
      if (!base) return null;
      const transp = asNumber(getArg(args, 1, 'transp')) ?? 0;
      return applyColorTransparency(base, transp);
    }
    if (path === 'color.rgb') {
      const r = Math.max(0, Math.min(255, Math.round(asNumber(getArg(args, 0, 'red')) ?? 41)));
      const g = Math.max(0, Math.min(255, Math.round(asNumber(getArg(args, 1, 'green')) ?? 98)));
      const b = Math.max(0, Math.min(255, Math.round(asNumber(getArg(args, 2, 'blue')) ?? 255)));
      const t = asNumber(getArg(args, 3, 'transp')) ?? 0;
      const alpha = Number((1 - Math.max(0, Math.min(100, t)) / 100).toFixed(3));
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    // 10) Yardımcı na / nz / fixnan / iff (Pine v1–v4 koşullu operatör fonksiyonu)
    if (path === 'na') {
      return isNaVal(args.positional[0]);
    }
    if (path === 'nz') {
      const src = args.positional[0];
      const repl = args.positional[1] !== undefined ? args.positional[1] : 0;
      return isNaVal(src) ? repl : src;
    }
    if (path === 'iff') {
      const cond = asBool(getArg(args, 0, 'condition'));
      return cond ? (getArg(args, 1, 'then') ?? null) : (getArg(args, 2, '_else', 'else') ?? null);
    }
    if (path === 'fixnan') {
      const st = getTaState(callId);
      const cur = asNumber(args.positional[0]);
      if (cur !== null) st.prevVal = cur;
      return st.prevVal;
    }

    // 11) Matematik (math.* ve v4 kısayolları)
    const mathKey = path.startsWith('math.') ? path.slice(5) : path;
    if (
      mathKey === 'abs' ||
      mathKey === 'sqrt' ||
      mathKey === 'round' ||
      mathKey === 'floor' ||
      mathKey === 'ceil' ||
      mathKey === 'log' ||
      mathKey === 'log10' ||
      mathKey === 'exp' ||
      mathKey === 'sign'
    ) {
      const x = asNumber(args.positional[0]);
      if (x === null) return null;
      const res =
        mathKey === 'abs'
          ? Math.abs(x)
          : mathKey === 'sqrt'
            ? x < 0
              ? NaN
              : Math.sqrt(x)
            : mathKey === 'round'
              ? Math.round(x)
              : mathKey === 'floor'
                ? Math.floor(x)
                : mathKey === 'ceil'
                  ? Math.ceil(x)
                  : mathKey === 'log'
                    ? x <= 0
                      ? NaN
                      : Math.log(x)
                    : mathKey === 'log10'
                      ? x <= 0
                        ? NaN
                        : Math.log10(x)
                      : mathKey === 'exp'
                        ? Math.exp(x)
                        : Math.sign(x);
      return Number.isFinite(res) ? res : null;
    }
    if (mathKey === 'max' || mathKey === 'min' || mathKey === 'avg') {
      const nums = args.positional.map(asNumber);
      if (nums.some((v) => v === null)) {
        const valid = nums.filter((v): v is number => v !== null);
        if (valid.length === 0) return null;
        if (mathKey === 'max') return Math.max(...valid);
        if (mathKey === 'min') return Math.min(...valid);
        return valid.reduce((s, v) => s + v, 0) / valid.length;
      }
      const valid = nums as number[];
      if (valid.length === 0) return null;
      if (mathKey === 'max') return Math.max(...valid);
      if (mathKey === 'min') return Math.min(...valid);
      return valid.reduce((s, v) => s + v, 0) / valid.length;
    }
    if (mathKey === 'pow') {
      const a = asNumber(args.positional[0]);
      const b = asNumber(args.positional[1]);
      if (a === null || b === null) return null;
      const r = Math.pow(a, b);
      return Number.isFinite(r) ? r : null;
    }

    // 12) Çizim Nesneleri: line.* / label.* / box.* / table.*
    if (path.startsWith('line.')) {
      const sub = path.slice(5);
      if (sub === 'new') {
        const x1 = asNumber(getArg(args, 0, 'x1')) ?? currentBar;
        const y1 = asNumber(getArg(args, 1, 'y1')) ?? closeSeries[currentBar];
        const x2 = asNumber(getArg(args, 2, 'x2')) ?? currentBar;
        const y2 = asNumber(getArg(args, 3, 'y2')) ?? y1;
        const xlocRaw = asString(getArg(args, 4, 'xloc'), 'bar_index');
        const extendRaw = asString(getArg(args, 5, 'extend'), 'none');
        const color = resolveColorVal(getArg(args, 6, 'color'), '#2962ff');
        const styleRaw = asString(getArg(args, 7, 'style'), 'style_solid');
        const width = Math.max(1, Math.min(6, asNumber(getArg(args, 8, 'width')) ?? 1));
        const ln: MutableLine = {
          kind: 'line',
          id: `ln_${objSeq++}`,
          x1,
          y1,
          x2,
          y2,
          xloc: xlocRaw === 'bar_time' ? 'bar_time' : 'bar_index',
          extend: (['none', 'right', 'left', 'both'].includes(extendRaw) ? extendRaw : 'none') as PineExtend,
          color,
          style: LINE_STYLE_MAP[styleRaw] ?? 'solid',
          width,
          deleted: false,
        };
        liveLines.push(ln);
        if (liveLines.length > maxLinesCount * 2) {
          const alive = liveLines.filter((l) => !l.deleted);
          liveLines.length = 0;
          liveLines.push(...alive.slice(-maxLinesCount));
        }
        return ln;
      }
      const target = args.positional[0];
      if (target && typeof target === 'object' && 'kind' in target && target.kind === 'line') {
        return evalMethodOnObject(target, sub, { positional: args.positional.slice(1), named: args.named }, line);
      }
      return null;
    }

    if (path.startsWith('label.')) {
      const sub = path.slice(6);
      if (sub === 'new') {
        const x = asNumber(getArg(args, 0, 'x')) ?? currentBar;
        const y = asNumber(getArg(args, 1, 'y')) ?? closeSeries[currentBar];
        const text = asString(getArg(args, 2, 'text'), '');
        const xlocRaw = asString(getArg(args, 3, 'xloc'), 'bar_index');
        const color = resolveColorVal(getArg(args, 5, 'color'), '#2962ff');
        const style = asString(getArg(args, 6, 'style'), 'style_label_down');
        const textcolor = resolveColorVal(getArg(args, 7, 'textcolor'), '#ffffff');
        const size = asString(getArg(args, 8, 'size'), 'normal');
        const tooltip = asString(getArg(args, 10, 'tooltip'), '');
        const lb: MutableLabel = {
          kind: 'label',
          id: `lb_${objSeq++}`,
          x,
          y,
          text,
          xloc: xlocRaw === 'bar_time' ? 'bar_time' : 'bar_index',
          color,
          textcolor,
          style,
          size,
          tooltip,
          deleted: false,
        };
        liveLabels.push(lb);
        if (liveLabels.length > maxLabelsCount * 2) {
          const alive = liveLabels.filter((l) => !l.deleted);
          liveLabels.length = 0;
          liveLabels.push(...alive.slice(-maxLabelsCount));
        }
        return lb;
      }
      const target = args.positional[0];
      if (target && typeof target === 'object' && 'kind' in target && target.kind === 'label') {
        return evalMethodOnObject(target, sub, { positional: args.positional.slice(1), named: args.named }, line);
      }
      return null;
    }

    if (path.startsWith('box.')) {
      const sub = path.slice(4);
      if (sub === 'new') {
        const left = asNumber(getArg(args, 0, 'left')) ?? currentBar;
        const top = asNumber(getArg(args, 1, 'top')) ?? highSeries[currentBar];
        const right = asNumber(getArg(args, 2, 'right')) ?? currentBar;
        const bottom = asNumber(getArg(args, 3, 'bottom')) ?? lowSeries[currentBar];
        const borderColor = resolveColorVal(getArg(args, 4, 'border_color'), '#2962ff');
        const borderWidth = Math.max(0, Math.min(4, asNumber(getArg(args, 5, 'border_width')) ?? 1));
        const borderStyle = LINE_STYLE_MAP[asString(getArg(args, 6, 'border_style'), 'style_solid')] ?? 'solid';
        const extendRaw = asString(getArg(args, 7, 'extend'), 'none');
        const xlocRaw = asString(getArg(args, 8, 'xloc'), 'bar_index');
        const bgcolor = resolveColorVal(getArg(args, 9, 'bgcolor'), 'rgba(41, 98, 255, 0.16)');
        const text = asString(getArg(args, 10, 'text'), '');
        const textSize = asString(getArg(args, 11, 'text_size'), 'small');
        const textColor = resolveColorVal(getArg(args, 12, 'text_color'), '#d1d4dc');
        const hRaw = asString(getArg(args, 13, 'text_halign'), 'align_center');
        const vRaw = asString(getArg(args, 14, 'text_valign'), 'align_center');

        const bx: MutableBox = {
          kind: 'box',
          id: `bx_${objSeq++}`,
          left,
          top,
          right,
          bottom,
          xloc: xlocRaw === 'bar_time' ? 'bar_time' : 'bar_index',
          extend: (['none', 'right', 'left', 'both'].includes(extendRaw) ? extendRaw : 'none') as PineExtend,
          borderColor,
          borderWidth,
          borderStyle,
          bgcolor,
          text,
          textColor,
          textSize,
          textHalign: hRaw.includes('left') ? 'left' : hRaw.includes('right') ? 'right' : 'center',
          textValign: vRaw.includes('top') ? 'top' : vRaw.includes('bottom') ? 'bottom' : 'center',
          deleted: false,
        };
        liveBoxes.push(bx);
        if (liveBoxes.length > maxBoxesCount * 2) {
          const alive = liveBoxes.filter((b) => !b.deleted);
          liveBoxes.length = 0;
          liveBoxes.push(...alive.slice(-maxBoxesCount));
        }
        return bx;
      }
      const target = args.positional[0];
      if (target && typeof target === 'object' && 'kind' in target && target.kind === 'box') {
        return evalMethodOnObject(target, sub, { positional: args.positional.slice(1), named: args.named }, line);
      }
      return null;
    }

    if (path.startsWith('table.')) {
      const sub = path.slice(6);
      if (sub === 'new') {
        const posRaw = asString(getArg(args, 0, 'position'), 'top_right');
        const columns = Math.max(1, Math.min(20, Math.round(asNumber(getArg(args, 1, 'columns')) ?? 2)));
        const rows = Math.max(1, Math.min(30, Math.round(asNumber(getArg(args, 2, 'rows')) ?? 4)));
        const bgcolor = resolveColorVal(getArg(args, 3, 'bgcolor'), 'rgba(19, 23, 34, 0.92)');
        const frameColor = resolveColorVal(getArg(args, 4, 'frame_color'), 'rgba(209, 212, 220, 0.18)');
        const frameWidth = Math.max(0, Math.min(4, asNumber(getArg(args, 5, 'frame_width')) ?? 1));
        const borderColor = resolveColorVal(getArg(args, 6, 'border_color'), 'rgba(209, 212, 220, 0.08)');
        const borderWidth = Math.max(0, Math.min(4, asNumber(getArg(args, 7, 'border_width')) ?? 1));
        const tbl: MutableTable = {
          kind: 'table',
          id: `tbl_${objSeq++}`,
          position: TABLE_POSITION_MAP[posRaw] ?? 'top_right',
          columns,
          rows,
          bgcolor,
          frameColor,
          frameWidth,
          borderColor,
          borderWidth,
          cells: new Map(),
          deleted: false,
        };
        liveTables.push(tbl);
        return tbl;
      }

      const tbl = args.positional[0];
      if (tbl && typeof tbl === 'object' && 'kind' in tbl && tbl.kind === 'table') {
        if (sub === 'cell') {
          const col = Math.max(0, Math.trunc(asNumber(getArg(args, 1, 'column')) ?? 0));
          const row = Math.max(0, Math.trunc(asNumber(getArg(args, 2, 'row')) ?? 0));
          const text = asString(getArg(args, 3, 'text'), '');
          const textColor = resolveColorVal(getArg(args, 6, 'text_color'), CHART_FG_HEX);
          const hRaw = asString(getArg(args, 7, 'text_halign'), 'align_left');
          const textSize = asString(getArg(args, 9, 'text_size'), 'small');
          const bgcolor = resolveOptionalColorVal(getArg(args, 10, 'bgcolor'));
          const tooltip = asString(getArg(args, 11, 'tooltip'), '');
          const key = `${col}:${row}`;
          const prev = tbl.cells.get(key);
          tbl.cells.set(key, {
            col,
            row,
            text,
            textColor,
            bgcolor,
            textHalign: hRaw.includes('right') ? 'right' : hRaw.includes('center') ? 'center' : 'left',
            textSize,
            tooltip,
            colSpan: prev?.colSpan ?? 1,
            rowSpan: prev?.rowSpan ?? 1,
            hiddenByMerge: prev?.hiddenByMerge ?? false,
          });
          return null;
        }
        if (sub === 'merge_cells') {
          const c0 = Math.max(0, Math.trunc(asNumber(args.positional[1]) ?? 0));
          const r0 = Math.max(0, Math.trunc(asNumber(args.positional[2]) ?? 0));
          const c1 = Math.max(c0, Math.trunc(asNumber(args.positional[3]) ?? c0));
          const r1 = Math.max(r0, Math.trunc(asNumber(args.positional[4]) ?? r0));
          const rootKey = `${c0}:${r0}`;
          const root = tbl.cells.get(rootKey);
          if (root) {
            root.colSpan = c1 - c0 + 1;
            root.rowSpan = r1 - r0 + 1;
          }
          for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
              if (r === r0 && c === c0) continue;
              const k = `${c}:${r}`;
              const existing = tbl.cells.get(k);
              if (existing) {
                existing.hiddenByMerge = true;
              } else {
                tbl.cells.set(k, {
                  col: c,
                  row: r,
                  text: '',
                  textColor: CHART_FG_HEX,
                  bgcolor: null,
                  textHalign: 'left',
                  textSize: 'small',
                  tooltip: '',
                  colSpan: 1,
                  rowSpan: 1,
                  hiddenByMerge: true,
                });
              }
            }
          }
          return null;
        }
        if (sub === 'clear') {
          tbl.cells.clear();
          return null;
        }
        if (sub === 'delete') {
          tbl.deleted = true;
          return null;
        }
      }
      return null;
    }

    // 13) Teknik Analiz (ta.* ve v4 kısayolları — bar-bazlı O(1)/bar!)
    const taKey = path.startsWith('ta.') ? path.slice(3) : path;
    switch (taKey) {
      case 'sma': {
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'source'));
        const len = Math.max(1, Math.round(asNumber(getArg(args, 1, 'length')) ?? 14));
        st.srcBuf.push(v);
        if (st.srcBuf.length < len) return null;
        let sum = 0;
        for (let k = 0; k < len; k++) {
          const item = st.srcBuf[st.srcBuf.length - 1 - k];
          if (item === null) return null;
          sum += item;
        }
        return sum / len;
      }
      case 'ema': {
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'source'));
        const len = Math.max(1, Math.round(asNumber(getArg(args, 1, 'length')) ?? 14));
        if (v === null) return st.prevVal;
        if (st.prevVal === null) {
          st.seedSum += v;
          st.seedCount++;
          if (st.seedCount >= len) {
            st.prevVal = st.seedSum / len;
          }
        } else {
          const alpha = 2 / (len + 1);
          st.prevVal = alpha * v + (1 - alpha) * st.prevVal;
        }
        return st.prevVal;
      }
      case 'rma': {
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'source'));
        const len = Math.max(1, Math.round(asNumber(getArg(args, 1, 'length')) ?? 14));
        if (v === null) return st.prevVal;
        if (st.prevVal === null) {
          st.seedSum += v;
          st.seedCount++;
          if (st.seedCount >= len) {
            st.prevVal = st.seedSum / len;
          }
        } else {
          const alpha = 1 / len;
          st.prevVal = alpha * v + (1 - alpha) * st.prevVal;
        }
        return st.prevVal;
      }
      case 'wma': {
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'source'));
        const len = Math.max(1, Math.round(asNumber(getArg(args, 1, 'length')) ?? 14));
        st.srcBuf.push(v);
        if (st.srcBuf.length < len) return null;
        let sum = 0;
        const denom = (len * (len + 1)) / 2;
        for (let k = 0; k < len; k++) {
          const item = st.srcBuf[st.srcBuf.length - 1 - k];
          if (item === null) return null;
          sum += item * (len - k);
        }
        return sum / denom;
      }
      case 'vwma': {
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'source'));
        const len = Math.max(1, Math.round(asNumber(getArg(args, 1, 'length')) ?? 20));
        st.srcBuf.push(v);
        st.auxBuf1.push(volumeSeries[currentBar]);
        if (st.srcBuf.length < len) return null;
        let pv = 0;
        let vs = 0;
        for (let k = 0; k < len; k++) {
          const p = st.srcBuf[st.srcBuf.length - 1 - k];
          const vol = st.auxBuf1[st.auxBuf1.length - 1 - k];
          if (p === null || vol === null) return null;
          pv += p * vol;
          vs += vol;
        }
        return vs > 0 ? pv / vs : null;
      }
      case 'hma': {
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'source'));
        const len = Math.max(2, Math.round(asNumber(getArg(args, 1, 'length')) ?? 14));
        st.srcBuf.push(v);
        const half = Math.max(1, Math.floor(len / 2));
        const sqrtLen = Math.max(1, Math.round(Math.sqrt(len)));
        const wmaAt = (buf: (number | null)[], wLen: number): number | null => {
          if (buf.length < wLen) return null;
          let s = 0;
          const d = (wLen * (wLen + 1)) / 2;
          for (let k = 0; k < wLen; k++) {
            const x = buf[buf.length - 1 - k];
            if (x === null) return null;
            s += x * (wLen - k);
          }
          return s / d;
        };
        const wHalf = wmaAt(st.srcBuf, half);
        const wFull = wmaAt(st.srcBuf, len);
        st.auxBuf1.push(wHalf !== null && wFull !== null ? 2 * wHalf - wFull : null);
        return wmaAt(st.auxBuf1, sqrtLen);
      }
      case 'atr': {
        const st = getTaState(callId);
        const len = Math.max(1, Math.round(asNumber(getArg(args, 0, 'length')) ?? 14));
        const tr = trSeries[currentBar];
        if (st.prevVal === null) {
          st.seedSum += tr;
          st.seedCount++;
          if (st.seedCount >= len) st.prevVal = st.seedSum / len;
        } else {
          st.prevVal = (st.prevVal * (len - 1) + tr) / len;
        }
        return st.prevVal;
      }
      case 'tr':
        return trSeries[currentBar];
      case 'vwap':
        return vwapSeries[currentBar];
      case 'rsi': {
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'source'));
        const len = Math.max(1, Math.round(asNumber(getArg(args, 1, 'length')) ?? 14));
        const prevSrc = st.srcBuf.length > 0 ? st.srcBuf[st.srcBuf.length - 1] : null;
        st.srcBuf.push(v);
        if (v === null || prevSrc === null) return null;
        const ch = v - prevSrc;
        const gain = ch > 0 ? ch : 0;
        const loss = ch < 0 ? -ch : 0;
        if (st.prevVal === null || st.prevVal2 === null) {
          st.seedSum += gain;
          st.seedSum2 += loss;
          st.seedCount++;
          if (st.seedCount >= len) {
            st.prevVal = st.seedSum / len;
            st.prevVal2 = st.seedSum2 / len;
          }
        } else {
          st.prevVal = (st.prevVal * (len - 1) + gain) / len;
          st.prevVal2 = (st.prevVal2 * (len - 1) + loss) / len;
        }
        if (st.prevVal === null || st.prevVal2 === null) return null;
        if (st.prevVal2 === 0) return st.prevVal === 0 ? 50 : 100;
        return 100 - 100 / (1 + st.prevVal / st.prevVal2);
      }
      case 'macd': {
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'source'));
        const fast = Math.max(1, Math.round(asNumber(getArg(args, 1, 'fastlen')) ?? 12));
        const slow = Math.max(1, Math.round(asNumber(getArg(args, 2, 'slowlen')) ?? 26));
        const sig = Math.max(1, Math.round(asNumber(getArg(args, 3, 'siglen')) ?? 9));
        if (v !== null) {
          if (st.prevVal === null) {
            st.seedSum += v;
            st.seedCount++;
            if (st.seedCount >= fast) st.prevVal = st.seedSum / fast;
          } else {
            const af = 2 / (fast + 1);
            st.prevVal = af * v + (1 - af) * st.prevVal;
          }
          if (st.prevVal2 === null) {
            st.seedSum2 += v;
            st.seedCount2++;
            if (st.seedCount2 >= slow) st.prevVal2 = st.seedSum2 / slow;
          } else {
            const as = 2 / (slow + 1);
            st.prevVal2 = as * v + (1 - as) * st.prevVal2;
          }
        }
        const macdLine =
          st.prevVal !== null && st.prevVal2 !== null ? st.prevVal - st.prevVal2 : null;
        if (macdLine !== null) {
          st.auxBuf1.push(macdLine);
          if (st.prevVal3 === null) {
            if (st.auxBuf1.length >= sig) {
              const tail = st.auxBuf1.slice(-sig) as number[];
              st.prevVal3 = tail.reduce((a, b) => a + b, 0) / sig;
            }
          } else {
            const asig = 2 / (sig + 1);
            st.prevVal3 = asig * macdLine + (1 - asig) * st.prevVal3;
          }
        }
        const sigLine = st.prevVal3;
        const histLine = macdLine !== null && sigLine !== null ? macdLine - sigLine : null;
        return { kind: 'tuple', items: [macdLine, sigLine, histLine] };
      }
      case 'stdev': {
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'source'));
        const len = Math.max(1, Math.round(asNumber(getArg(args, 1, 'length')) ?? 20));
        st.srcBuf.push(v);
        if (st.srcBuf.length < len) return null;
        let sum = 0;
        for (let k = 0; k < len; k++) {
          const x = st.srcBuf[st.srcBuf.length - 1 - k];
          if (x === null) return null;
          sum += x;
        }
        const mean = sum / len;
        let sq = 0;
        for (let k = 0; k < len; k++) {
          const d = (st.srcBuf[st.srcBuf.length - 1 - k] as number) - mean;
          sq += d * d;
        }
        return Math.sqrt(sq / len);
      }
      case 'bb': {
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'series', 'source'));
        const len = Math.max(1, Math.round(asNumber(getArg(args, 1, 'length')) ?? 20));
        const mult = asNumber(getArg(args, 2, 'mult')) ?? 2;
        st.srcBuf.push(v);
        if (st.srcBuf.length < len) return { kind: 'tuple', items: [null, null, null] };
        let sum = 0;
        for (let k = 0; k < len; k++) {
          const x = st.srcBuf[st.srcBuf.length - 1 - k];
          if (x === null) return { kind: 'tuple', items: [null, null, null] };
          sum += x;
        }
        const basis = sum / len;
        let sq = 0;
        for (let k = 0; k < len; k++) {
          const d = (st.srcBuf[st.srcBuf.length - 1 - k] as number) - basis;
          sq += d * d;
        }
        const dev = Math.sqrt(sq / len) * mult;
        return { kind: 'tuple', items: [basis, basis + dev, basis - dev] };
      }
      case 'supertrend': {
        const st = getTaState(callId);
        const factor = asNumber(getArg(args, 0, 'factor')) ?? 3;
        const atrPeriod = Math.max(1, Math.round(asNumber(getArg(args, 1, 'atrPeriod')) ?? 10));
        const tr = trSeries[currentBar];
        if (st.prevVal === null) {
          st.seedSum += tr;
          st.seedCount++;
          if (st.seedCount >= atrPeriod) st.prevVal = st.seedSum / atrPeriod;
        } else {
          st.prevVal = (st.prevVal * (atrPeriod - 1) + tr) / atrPeriod;
        }
        if (st.prevVal === null) return { kind: 'tuple', items: [null, null] };
        const hl2 = hl2Series[currentBar];
        const upBand = hl2 + factor * st.prevVal;
        const dnBand = hl2 - factor * st.prevVal;
        const prevUpper = st.auxBuf1.length > 0 ? st.auxBuf1[st.auxBuf1.length - 1] : null;
        const prevLower = st.auxBuf2.length > 0 ? st.auxBuf2[st.auxBuf2.length - 1] : null;
        const prevClose = currentBar > 0 ? closeSeries[currentBar - 1] : closeSeries[currentBar];

        const finalUpper =
          prevUpper === null || upBand < prevUpper || prevClose > prevUpper ? upBand : prevUpper;
        const finalLower =
          prevLower === null || dnBand > prevLower || prevClose < prevLower ? dnBand : prevLower;
        st.auxBuf1.push(finalUpper);
        st.auxBuf2.push(finalLower);

        const prevDir = st.prevVal2;
        let curDir: number;
        if (prevDir === null) curDir = 1;
        else if (prevDir === -1) curDir = closeSeries[currentBar] < finalLower ? 1 : -1;
        else curDir = closeSeries[currentBar] > finalUpper ? -1 : 1;
        st.prevVal2 = curDir;
        return { kind: 'tuple', items: [curDir === -1 ? finalLower : finalUpper, curDir] };
      }
      case 'highest': {
        const st = getTaState(callId);
        const hasTwo = args.positional.length >= 2 || args.named.has('source');
        const v = hasTwo ? asNumber(getArg(args, 0, 'source')) : highSeries[currentBar];
        const len = Math.max(1, Math.round(asNumber(getArg(args, hasTwo ? 1 : 0, 'length')) ?? 20));
        st.srcBuf.push(v);
        if (st.srcBuf.length < len) return null;
        let mx = -Infinity;
        for (let k = 0; k < len; k++) {
          const x = st.srcBuf[st.srcBuf.length - 1 - k];
          if (x === null) return null;
          if (x > mx) mx = x;
        }
        return Number.isFinite(mx) ? mx : null;
      }
      case 'lowest': {
        const st = getTaState(callId);
        const hasTwo = args.positional.length >= 2 || args.named.has('source');
        const v = hasTwo ? asNumber(getArg(args, 0, 'source')) : lowSeries[currentBar];
        const len = Math.max(1, Math.round(asNumber(getArg(args, hasTwo ? 1 : 0, 'length')) ?? 20));
        st.srcBuf.push(v);
        if (st.srcBuf.length < len) return null;
        let mn = Infinity;
        for (let k = 0; k < len; k++) {
          const x = st.srcBuf[st.srcBuf.length - 1 - k];
          if (x === null) return null;
          if (x < mn) mn = x;
        }
        return Number.isFinite(mn) ? mn : null;
      }
      case 'pivothigh': {
        const st = getTaState(callId);
        const hasThree = args.positional.length >= 3 || args.named.has('source');
        const v = hasThree ? asNumber(getArg(args, 0, 'source')) : highSeries[currentBar];
        const leftBars = Math.max(1, Math.round(asNumber(getArg(args, hasThree ? 1 : 0, 'leftbars')) ?? 5));
        const rightBars = Math.max(1, Math.round(asNumber(getArg(args, hasThree ? 2 : 1, 'rightbars')) ?? 5));
        st.srcBuf.push(v);
        const totalNeed = leftBars + rightBars + 1;
        if (st.srcBuf.length < totalNeed) return null;
        const pivotPos = st.srcBuf.length - 1 - rightBars;
        const pivotVal = st.srcBuf[pivotPos];
        if (pivotVal === null) return null;
        for (let k = 1; k <= leftBars; k++) {
          const lv = st.srcBuf[pivotPos - k];
          if (lv === null || lv > pivotVal) return null;
        }
        for (let k = 1; k <= rightBars; k++) {
          const rv = st.srcBuf[pivotPos + k];
          if (rv === null || rv >= pivotVal) return null;
        }
        return pivotVal;
      }
      case 'pivotlow': {
        const st = getTaState(callId);
        const hasThree = args.positional.length >= 3 || args.named.has('source');
        const v = hasThree ? asNumber(getArg(args, 0, 'source')) : lowSeries[currentBar];
        const leftBars = Math.max(1, Math.round(asNumber(getArg(args, hasThree ? 1 : 0, 'leftbars')) ?? 5));
        const rightBars = Math.max(1, Math.round(asNumber(getArg(args, hasThree ? 2 : 1, 'rightbars')) ?? 5));
        st.srcBuf.push(v);
        const totalNeed = leftBars + rightBars + 1;
        if (st.srcBuf.length < totalNeed) return null;
        const pivotPos = st.srcBuf.length - 1 - rightBars;
        const pivotVal = st.srcBuf[pivotPos];
        if (pivotVal === null) return null;
        for (let k = 1; k <= leftBars; k++) {
          const lv = st.srcBuf[pivotPos - k];
          if (lv === null || lv < pivotVal) return null;
        }
        for (let k = 1; k <= rightBars; k++) {
          const rv = st.srcBuf[pivotPos + k];
          if (rv === null || rv <= pivotVal) return null;
        }
        return pivotVal;
      }
      case 'crossover':
      case 'crossunder':
      case 'cross': {
        const st = getTaState(callId);
        const a = asNumber(getArg(args, 0, 'source1'));
        const b = asNumber(getArg(args, 1, 'source2'));
        const pa = st.prevVal;
        const pb = st.prevVal2;
        st.prevVal = a;
        st.prevVal2 = b;
        if (a === null || b === null || pa === null || pb === null) return false;
        const up = a > b && pa <= pb;
        const dn = a < b && pa >= pb;
        return taKey === 'crossover' ? up : taKey === 'crossunder' ? dn : up || dn;
      }
      case 'change':
      case 'mom': {
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'source'));
        const len = Math.max(1, Math.round(asNumber(getArg(args, 1, 'length')) ?? 1));
        st.srcBuf.push(v);
        if (st.srcBuf.length <= len || v === null) return null;
        const prev = st.srcBuf[st.srcBuf.length - 1 - len];
        return prev !== null ? v - prev : null;
      }
      case 'roc': {
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'source'));
        const len = Math.max(1, Math.round(asNumber(getArg(args, 1, 'length')) ?? 9));
        st.srcBuf.push(v);
        if (st.srcBuf.length <= len || v === null) return null;
        const prev = st.srcBuf[st.srcBuf.length - 1 - len];
        return prev !== null && prev !== 0 ? ((v - prev) / prev) * 100 : null;
      }
      case 'rising':
      case 'falling': {
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'source'));
        const len = Math.max(1, Math.round(asNumber(getArg(args, 1, 'length')) ?? 3));
        st.srcBuf.push(v);
        if (st.srcBuf.length <= len) return false;
        for (let k = 0; k < len; k++) {
          const cur = st.srcBuf[st.srcBuf.length - 1 - k];
          const prev = st.srcBuf[st.srcBuf.length - 2 - k];
          if (cur === null || prev === null) return false;
          if (taKey === 'rising' ? cur <= prev : cur >= prev) return false;
        }
        return true;
      }
      case 'cum': {
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'source'));
        if (v !== null) st.cumVal += v;
        return st.cumVal;
      }
      case 'barssince': {
        const st = getTaState(callId);
        const cond = asBool(getArg(args, 0, 'condition'));
        if (cond) st.barsSince = 0;
        else if (st.barsSince !== null) st.barsSince++;
        return st.barsSince;
      }
      case 'valuewhen': {
        const st = getTaState(callId);
        const cond = asBool(getArg(args, 0, 'condition'));
        const src = asNumber(getArg(args, 1, 'source'));
        const occ = Math.max(0, Math.round(asNumber(getArg(args, 2, 'occurrence')) ?? 0));
        if (cond) st.valueWhenHistory.unshift(src);
        return st.valueWhenHistory[occ] ?? null;
      }
      case 'cci': {
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'source')) ?? hlc3Series[currentBar];
        const len = Math.max(1, Math.round(asNumber(getArg(args, 1, 'length')) ?? 20));
        st.srcBuf.push(v);
        if (st.srcBuf.length < len) return null;
        let sum = 0;
        for (let k = 0; k < len; k++) {
          const x = st.srcBuf[st.srcBuf.length - 1 - k];
          if (x === null) return null;
          sum += x;
        }
        const mean = sum / len;
        let dev = 0;
        for (let k = 0; k < len; k++) {
          dev += Math.abs((st.srcBuf[st.srcBuf.length - 1 - k] as number) - mean);
        }
        const meanDev = dev / len;
        return meanDev > 0 ? (v - mean) / (0.015 * meanDev) : 0;
      }
      case 'mfi': {
        const st = getTaState(callId);
        const lenArg = args.positional.length >= 2 ? getArg(args, 1, 'length') : getArg(args, 0, 'length');
        const len = Math.max(1, Math.round(asNumber(lenArg) ?? 14));
        const tp = hlc3Series[currentBar];
        const prevTp = currentBar > 0 ? hlc3Series[currentBar - 1] : tp;
        const mf = tp * volumeSeries[currentBar];
        st.auxBuf1.push(tp > prevTp ? mf : 0);
        st.auxBuf2.push(tp < prevTp ? mf : 0);
        if (st.auxBuf1.length < len) return null;
        let ps = 0;
        let ns = 0;
        for (let k = 0; k < len; k++) {
          ps += st.auxBuf1[st.auxBuf1.length - 1 - k] ?? 0;
          ns += st.auxBuf2[st.auxBuf2.length - 1 - k] ?? 0;
        }
        return ns === 0 ? 100 : 100 - 100 / (1 + ps / ns);
      }
      case 'stoch': {
        const st = getTaState(callId);
        const c = asNumber(getArg(args, 0, 'source')) ?? closeSeries[currentBar];
        const h = asNumber(getArg(args, 1, 'high')) ?? highSeries[currentBar];
        const l = asNumber(getArg(args, 2, 'low')) ?? lowSeries[currentBar];
        const len = Math.max(1, Math.round(asNumber(getArg(args, 3, 'length')) ?? 14));
        st.auxBuf1.push(h);
        st.auxBuf2.push(l);
        if (st.auxBuf1.length < len) return null;
        let hh = -Infinity;
        let ll = Infinity;
        for (let k = 0; k < len; k++) {
          const hv = st.auxBuf1[st.auxBuf1.length - 1 - k];
          const lv = st.auxBuf2[st.auxBuf2.length - 1 - k];
          if (hv !== null && hv > hh) hh = hv;
          if (lv !== null && lv < ll) ll = lv;
        }
        const span = hh - ll;
        return span > 0 ? ((c - ll) / span) * 100 : 50;
      }
      case 'linreg': {
        // Mimar Notu: TradingView resmi ta.linreg(source, length, offset) doğrusal regresyon eğrisi.
        // linreg = intercept + slope * (length - 1 - offset)
        const st = getTaState(callId);
        const v = asNumber(getArg(args, 0, 'source'));
        const len = Math.max(1, Math.round(asNumber(getArg(args, 1, 'length')) ?? 14));
        const offset = Math.round(asNumber(getArg(args, 2, 'offset')) ?? 0);
        st.srcBuf.push(v);
        if (st.srcBuf.length < len) return null;
        let sumY = 0;
        for (let k = 0; k < len; k++) {
          const item = st.srcBuf[st.srcBuf.length - len + k];
          if (item === null) return null;
          sumY += item;
        }
        if (len === 1) return sumY;
        const meanX = (len - 1) / 2;
        const meanY = sumY / len;
        let sumXX = 0;
        let sumXY = 0;
        for (let x = 0; x < len; x++) {
          const dx = x - meanX;
          const y = st.srcBuf[st.srcBuf.length - len + x] as number;
          sumXX += dx * dx;
          sumXY += dx * (y - meanY);
        }
        const slope = sumXX > 0 ? sumXY / sumXX : 0;
        const intercept = meanY - slope * meanX;
        return intercept + slope * (len - 1 - offset);
      }
    }

    // 14) Grafik Çizim Çağrıları: plot / hline / fill / plotshape / bgcolor / strategy.*
    if (path === 'plot') {
      const val = asNumber(getArg(args, 0, 'series'));
      const plotTitle = asString(getArg(args, 1, 'title'), `Plot ${plotRegistry.size + 1}`);
      const colorArg = getArg(args, 2, 'color');
      const barColor = resolveOptionalColorVal(colorArg);
      const lw = Math.max(1, Math.min(6, asNumber(getArg(args, 3, 'linewidth')) ?? 1.5));
      const styleRaw = asString(getArg(args, 4, 'style'), 'style_line');
      const displayRaw = asString(getArg(args, -1, 'display'), 'all');
      const isDataWindowOnly = displayRaw === 'data_window' || displayRaw === 'none';

      let rec = plotRegistry.get(callId);
      if (!rec) {
        rec = {
          id: `plot_${plotRegistry.size}`,
          title: plotTitle,
          color: barColor ?? '#2962ff',
          hasDynamicColor: false,
          linewidth: lw,
          style: PLOT_STYLE_MAP[styleRaw] ?? 'line',
          displayDataWindowOnly: isDataWindowOnly,
          values: new Array<number | null>(n).fill(null),
          colors: new Array<string | null>(n).fill(null),
        };
        plotRegistry.set(callId, rec);
      }
      rec.values[currentBar] = val;
      rec.colors[currentBar] = barColor;
      if (barColor !== rec.color) rec.hasDynamicColor = true;
      return { kind: 'plot_ref', plotId: rec.id };
    }

    if (path === 'hline') {
      let existing = hlineRegistry.get(callId);
      if (!existing) {
        const price = asNumber(getArg(args, 0, 'price')) ?? 0;
        const hTitle = asString(getArg(args, 1, 'title'), `Seviye ${price}`);
        const color = resolveColorVal(getArg(args, 2, 'color'), '#787b86');
        const styleRaw = asString(getArg(args, 3, 'linestyle'), 'style_dashed');
        const lw = Math.max(1, Math.min(4, asNumber(getArg(args, 4, 'linewidth')) ?? 1));
        existing = {
          id: `hline_${hlineRegistry.size}`,
          price,
          title: hTitle,
          color,
          linestyle: LINE_STYLE_MAP[styleRaw] ?? 'dashed',
          linewidth: lw,
        };
        hlineRegistry.set(callId, existing);
      }
      return { kind: 'plot_ref', plotId: existing.id };
    }

    if (path === 'fill') {
      const p1 = getArg(args, 0, 'plot1', 'hline1');
      const p2 = getArg(args, 1, 'plot2', 'hline2');
      if (
        p1 &&
        typeof p1 === 'object' &&
        'kind' in p1 &&
        p1.kind === 'plot_ref' &&
        p2 &&
        typeof p2 === 'object' &&
        'kind' in p2 &&
        p2.kind === 'plot_ref'
      ) {
        const barColor = resolveOptionalColorVal(getArg(args, 2, 'color'));
        let rec = fillRegistry.get(callId);
        if (!rec) {
          rec = {
            id: `fill_${fillRegistry.size}`,
            plot1Id: p1.plotId,
            plot2Id: p2.plotId,
            color: barColor ?? 'rgba(41, 98, 255, 0.14)',
            hasDynamicColor: false,
            colors: new Array<string | null>(n).fill(null),
          };
          fillRegistry.set(callId, rec);
        }
        rec.colors[currentBar] = barColor;
        if (barColor && barColor !== rec.color) rec.hasDynamicColor = true;
      }
      return null;
    }

    if (path === 'plotshape' || path === 'plotchar') {
      const active = asBool(getArg(args, 0, 'series'));
      const key = `shape_${callId}`;
      let rec = shapeRegistry.get(key);
      if (!rec) {
        rec = {
          id: key,
          title: asString(getArg(args, 1, 'title'), `Sinyal ${shapeRegistry.size + 1}`),
          style: SHAPE_STYLE_MAP[asString(getArg(args, 2, 'style'), 'triangleup')] ?? 'triangleup',
          location: SHAPE_LOCATION_MAP[asString(getArg(args, 3, 'location'), 'abovebar')] ?? 'abovebar',
          color: resolveColorVal(getArg(args, 4, 'color'), '#26a69a'),
          text: asString(getArg(args, -1, 'text', 'char'), ''),
          textcolor: resolveColorVal(getArg(args, -1, 'textcolor'), '#ffffff'),
          series: new Array<boolean>(n).fill(false),
        };
        shapeRegistry.set(key, rec);
      }
      rec.series[currentBar] = active;
      return null;
    }

    if (path === 'bgcolor') {
      const c = resolveOptionalColorVal(getArg(args, 0, 'color'));
      let rec = bgRegistry.get(callId);
      if (!rec) {
        rec = { colors: new Array<string | null>(n).fill(null) };
        bgRegistry.set(callId, rec);
      }
      rec.colors[currentBar] = c;
      return null;
    }

    if (path === 'barcolor') {
      // Mimar Notu: TradingView barcolor(color, offset, ...) çağrısını destekler.
      // offset verilmişse hedef mum indeksini sınır kontrolüyle günceller.
      const c = resolveOptionalColorVal(getArg(args, 0, 'color'));
      const offset = Math.trunc(asNumber(getArg(args, 1, 'offset')) ?? 0);
      let rec = barColorRegistry.get(callId);
      if (!rec) {
        rec = { colors: new Array<string | null>(n).fill(null) };
        barColorRegistry.set(callId, rec);
      }
      const targetIdx = currentBar + offset;
      if (targetIdx >= 0 && targetIdx < n) {
        rec.colors[targetIdx] = c;
      }
      return null;
    }

    if (path === 'strategy.entry' || path === 'strategy.order') {
      const entryId = asString(getArg(args, 0, 'id'), 'GİRİŞ');
      const dirRaw = asString(getArg(args, 1, 'direction'), 'long').toLowerCase();
      const whenArg = getArg(args, -1, 'when');
      const triggered = whenArg !== undefined ? asBool(whenArg) : true;
      if (triggered) {
        const isLong = dirRaw !== 'short';
        const key = `strat_entry_${callId}_${isLong ? 'L' : 'S'}`;
        let rec = shapeRegistry.get(key);
        if (!rec) {
          rec = {
            id: key,
            title: entryId,
            style: isLong ? 'labelup' : 'labeldown',
            location: isLong ? 'belowbar' : 'abovebar',
            color: isLong ? '#26a69a' : '#ef5350',
            text: isLong ? 'AL' : 'SAT',
            textcolor: '#ffffff',
            series: new Array<boolean>(n).fill(false),
          };
          shapeRegistry.set(key, rec);
        }
        rec.series[currentBar] = true;
      }
      return null;
    }

    if (path === 'strategy.close' || path === 'strategy.close_all') {
      const closeId = asString(getArg(args, 0, 'id'), 'ÇIKIŞ');
      const whenArg = getArg(args, -1, 'when');
      const triggered = whenArg !== undefined ? asBool(whenArg) : true;
      if (triggered) {
        const key = `strat_close_${callId}`;
        let rec = shapeRegistry.get(key);
        if (!rec) {
          rec = {
            id: key,
            title: closeId,
            style: 'labeldown',
            location: 'abovebar',
            color: '#f59e0b',
            text: 'ÇIK',
            textcolor: '#131722',
            series: new Array<boolean>(n).fill(false),
          };
          shapeRegistry.set(key, rec);
        }
        rec.series[currentBar] = true;
      }
      return null;
    }

    if (
      path === 'alert' ||
      path === 'alertcondition' ||
      path === 'log.info' ||
      path === 'log.warning' ||
      path === 'log.error'
    ) {
      return null;
    }

    throw new PineRuntimeError(line, `Desteklenmeyen fonksiyon: "${path}()".`);
  };

  const applyCompound = (
    prev: RuntimeVal,
    op: ':=' | '+=' | '-=' | '*=' | '/=',
    rhs: RuntimeVal
  ): RuntimeVal => {
    if (op === ':=') return rhs;
    if (op === '+=' && (typeof prev === 'string' || typeof rhs === 'string')) {
      return `${asString(prev)}${asString(rhs)}`;
    }
    const a = asNumber(prev);
    const b = asNumber(rhs);
    if (a === null || b === null) return null;
    if (op === '+=') return a + b;
    if (op === '-=') return a - b;
    if (op === '*=') return a * b;
    return b === 0 ? null : a / b;
  };

  const recordTopLevelHistory = (scope: ScopeFrame, name: string, val: RuntimeVal) => {
    if (scope.parent !== null) return;
    let hist = varHistory.get(name);
    if (!hist) {
      hist = new Array<RuntimeVal>(n).fill(null);
      varHistory.set(name, hist);
    }
    hist[currentBar] = val;
  };

  const execBlock = (stmts: ReadonlyArray<StmtNode>, scope: ScopeFrame): RuntimeVal => {
    let lastResult: RuntimeVal = null;
    for (const stmt of stmts) {
      switch (stmt.kind) {
        case 'type_decl':
          userTypes.set(stmt.def.name, stmt.def);
          break;
        case 'func_decl':
          userFuncs.set(stmt.def.name, stmt.def);
          break;
        case 'var_decl': {
          if (stmt.isVar) {
            let slot = persistentVarStore.get(stmt.declId);
            if (!slot) {
              slot = { initialized: true, value: evalExpr(stmt.expr, scope) };
              persistentVarStore.set(stmt.declId, slot);
            }
            if (scope.parent === null) {
              topLevelVarDeclIds.set(stmt.name, stmt.declId);
            }
            scope.vars.set(stmt.name, slot.value);
            recordTopLevelHistory(scope, stmt.name, slot.value);
            lastResult = slot.value;
          } else {
            const val = evalExpr(stmt.expr, scope);
            scope.vars.set(stmt.name, val);
            recordTopLevelHistory(scope, stmt.name, val);
            lastResult = val;
          }
          break;
        }
        case 'tuple_decl': {
          const val = evalExpr(stmt.expr, scope);
          if (!val || typeof val !== 'object' || !('kind' in val) || val.kind !== 'tuple') {
            throw new PineRuntimeError(
              stmt.line,
              'Çoklu değişken ayrıştırması ([a, b] = ...) için çoklu değer döndüren bir fonksiyon (ta.macd, ta.bb, ta.supertrend vb.) gerekir.'
            );
          }
          stmt.names.forEach((nm, idx) => {
            if (nm && nm !== '_') {
              const itemVal = val.items[idx] ?? null;
              scope.vars.set(nm, itemVal);
              recordTopLevelHistory(scope, nm, itemVal);
            }
          });
          lastResult = val;
          break;
        }
        case 'assign': {
          const rhsVal = evalExpr(stmt.expr, scope);
          if (stmt.target.type === 'ident') {
            const nm = stmt.target.name;
            const prev = getVarInScope(scope, nm);
            const nextVal = applyCompound(prev.val, stmt.op, rhsVal);
            const updatedFrame = setExistingVarInScope(scope, nm, nextVal);
            const targetFrame = updatedFrame ?? scope;
            if (!updatedFrame) {
              scope.vars.set(nm, nextVal);
            }
            // Mimar Notu: İç bloktan (`if`, `for`) üst seviye bir `var` değişkeni güncellendiğinde
            // sonraki mumda eski değerin geri dönmemesi için kalıcı depo senkronize edilir.
            if (targetFrame.parent === null) {
              const varDeclId = topLevelVarDeclIds.get(nm);
              if (varDeclId !== undefined) {
                const slot = persistentVarStore.get(varDeclId);
                if (slot) slot.value = nextVal;
              }
              recordTopLevelHistory(targetFrame, nm, nextVal);
            }
            lastResult = nextVal;
          } else if (stmt.target.type === 'member') {
            const obj = evalExpr(stmt.target.object, scope);
            if (obj && typeof obj === 'object' && 'kind' in obj && obj.kind === 'struct') {
              const prevVal = obj.fields.get(stmt.target.prop) ?? null;
              const nextVal = applyCompound(prevVal, stmt.op, rhsVal);
              obj.fields.set(stmt.target.prop, nextVal);
              lastResult = nextVal;
            }
          }
          break;
        }
        case 'if': {
          for (const br of stmt.branches) {
            if (br.cond === null || asBool(evalExpr(br.cond, scope))) {
              const childScope: ScopeFrame = { parent: scope, vars: new Map() };
              lastResult = execBlock(br.body, childScope);
              break;
            }
          }
          break;
        }
        case 'for_range': {
          const fromN = asNumber(evalExpr(stmt.fromExpr, scope));
          const toN = asNumber(evalExpr(stmt.toExpr, scope));
          if (fromN === null || toN === null) break;
          const stepRaw = stmt.stepExpr ? asNumber(evalExpr(stmt.stepExpr, scope)) : null;
          const step = stepRaw !== null && stepRaw !== 0 ? stepRaw : fromN <= toN ? 1 : -1;
          const loopScope: ScopeFrame = { parent: scope, vars: new Map() };
          for (
            let iter = fromN;
            step > 0 ? iter <= toN : iter >= toN;
            iter += step
          ) {
            if (++totalLoopSteps > MAX_LOOP_STEPS_TOTAL) {
              throw new PineRuntimeError(
                stmt.line,
                'Maksimum döngü iterasyon sınırına ulaşıldı (sonsuz döngü koruması).'
              );
            }
            loopScope.vars.clear();
            loopScope.vars.set(stmt.iterName, iter);
            try {
              lastResult = execBlock(stmt.body, loopScope);
            } catch (sig) {
              if (sig instanceof BreakSignal) break;
              if (sig instanceof ContinueSignal) continue;
              throw sig;
            }
          }
          break;
        }
        case 'for_in': {
          const iterable = evalExpr(stmt.iterableExpr, scope);
          if (!iterable || typeof iterable !== 'object' || !('kind' in iterable) || iterable.kind !== 'array') {
            break;
          }
          const snapshot = [...iterable.items];
          const loopScope: ScopeFrame = { parent: scope, vars: new Map() };
          for (let idx = 0; idx < snapshot.length; idx++) {
            if (++totalLoopSteps > MAX_LOOP_STEPS_TOTAL) {
              throw new PineRuntimeError(
                stmt.line,
                'Maksimum döngü iterasyon sınırına ulaşıldı (sonsuz döngü koruması).'
              );
            }
            loopScope.vars.clear();
            if (stmt.indexName) loopScope.vars.set(stmt.indexName, idx);
            loopScope.vars.set(stmt.valueName, snapshot[idx]);
            try {
              lastResult = execBlock(stmt.body, loopScope);
            } catch (sig) {
              if (sig instanceof BreakSignal) break;
              if (sig instanceof ContinueSignal) continue;
              throw sig;
            }
          }
          break;
        }
        case 'while': {
          const loopScope: ScopeFrame = { parent: scope, vars: new Map() };
          while (asBool(evalExpr(stmt.cond, scope))) {
            if (++totalLoopSteps > MAX_LOOP_STEPS_TOTAL) {
              throw new PineRuntimeError(
                stmt.line,
                'Maksimum döngü iterasyon sınırına ulaşıldı (sonsuz döngü koruması).'
              );
            }
            loopScope.vars.clear();
            try {
              lastResult = execBlock(stmt.body, loopScope);
            } catch (sig) {
              if (sig instanceof BreakSignal) break;
              if (sig instanceof ContinueSignal) continue;
              throw sig;
            }
          }
          break;
        }
        case 'break':
          throw new BreakSignal();
        case 'continue':
          throw new ContinueSignal();
        case 'expr':
          lastResult = evalExpr(stmt.expr, scope);
          break;
      }
    }
    return lastResult;
  };

  // ============================================================================
  // 8. BAR-BAZLI YÜRÜTME DÖNGÜSÜ (0 .. N-1)
  // ============================================================================

  try {
    for (currentBar = 0; currentBar < n; currentBar++) {
      const rootScope: ScopeFrame = { parent: null, vars: new Map() };
      execBlock(ast, rootScope);
    }
  } catch (err) {
    if (err instanceof PineRuntimeError) {
      diagnostics.push({ line: err.line, severity: 'error', message: err.message });
    } else if (!(err instanceof BreakSignal) && !(err instanceof ContinueSignal)) {
      const msg = err instanceof Error ? err.message : 'Bilinmeyen çalıştırma hatası.';
      diagnostics.push({ line: 1, severity: 'error', message: msg });
    }
  }

  // Sonuçları salt okunur çıktı dizilerine dönüştür
  const plots: PinePlotOutput[] = Array.from(plotRegistry.values()).map((rec) => ({
    id: rec.id,
    title: rec.title,
    values: rec.values,
    color: rec.color,
    colors: rec.hasDynamicColor ? rec.colors : null,
    linewidth: rec.linewidth,
    style: rec.style,
    displayDataWindowOnly: rec.displayDataWindowOnly,
  }));

  const hlines: PineHlineOutput[] = Array.from(hlineRegistry.values());

  const fills: PineFillOutput[] = Array.from(fillRegistry.values()).map((rec) => ({
    id: rec.id,
    plot1Id: rec.plot1Id,
    plot2Id: rec.plot2Id,
    color: rec.color,
    colors: rec.hasDynamicColor ? rec.colors : null,
  }));

  const shapes: PineShapeOutput[] = Array.from(shapeRegistry.values()).map((rec) => ({
    id: rec.id,
    title: rec.title,
    series: rec.series,
    style: rec.style,
    location: rec.location,
    color: rec.color,
    text: rec.text,
    textcolor: rec.textcolor,
  }));

  const bgcolors: PineBgColorOutput[] = Array.from(bgRegistry.values()).map((rec) => ({
    colors: rec.colors,
  }));

  const barcolors: PineBarColorOutput[] = Array.from(barColorRegistry.values()).map((rec) => ({
    colors: rec.colors,
  }));

  const lines: PineLineOutput[] = liveLines
    .filter((l) => !l.deleted)
    .slice(-maxLinesCount)
    .map((l) => ({
      id: l.id,
      x1: l.x1,
      y1: l.y1,
      x2: l.x2,
      y2: l.y2,
      xloc: l.xloc,
      extend: l.extend,
      color: l.color,
      style: l.style,
      width: l.width,
    }));

  const labels: PineLabelOutput[] = liveLabels
    .filter((lb) => !lb.deleted)
    .slice(-maxLabelsCount)
    .map((lb) => ({
      id: lb.id,
      x: lb.x,
      y: lb.y,
      text: lb.text,
      xloc: lb.xloc,
      color: lb.color,
      textcolor: lb.textcolor,
      style: lb.style,
      size: lb.size,
      tooltip: lb.tooltip,
    }));

  const boxes: PineBoxOutput[] = liveBoxes
    .filter((b) => !b.deleted)
    .slice(-maxBoxesCount)
    .map((b) => ({
      id: b.id,
      left: b.left,
      top: b.top,
      right: b.right,
      bottom: b.bottom,
      xloc: b.xloc,
      extend: b.extend,
      borderColor: b.borderColor,
      borderWidth: b.borderWidth,
      borderStyle: b.borderStyle,
      bgcolor: b.bgcolor,
      text: b.text,
      textColor: b.textColor,
      textSize: b.textSize,
      textHalign: b.textHalign,
      textValign: b.textValign,
    }));

  const tables: PineTableOutput[] = liveTables
    .filter((t) => !t.deleted && t.cells.size > 0)
    .map((t) => {
      const cells: PineTableCellOutput[] = [];
      for (let r = 0; r < t.rows; r++) {
        for (let c = 0; c < t.columns; c++) {
          const cell = t.cells.get(`${c}:${r}`);
          if (cell) {
            cells.push({ ...cell });
          }
        }
      }
      return {
        id: t.id,
        position: t.position,
        columns: t.columns,
        rows: t.rows,
        bgcolor: t.bgcolor,
        frameColor: t.frameColor,
        frameWidth: t.frameWidth,
        borderColor: t.borderColor,
        borderWidth: t.borderWidth,
        cells,
      };
    });

  const finishedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    scriptId,
    title,
    shortTitle,
    overlay,
    visible,
    plots,
    hlines,
    fills,
    shapes,
    bgcolors,
    barcolors,
    lines,
    labels,
    boxes,
    tables,
    diagnostics,
    executionMs: Number(Math.max(0.1, finishedAt - startedAt).toFixed(1)),
    barCount: n,
  };
}
