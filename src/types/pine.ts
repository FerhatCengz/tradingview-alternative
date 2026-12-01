/**
 * [MODÜL: PINE SCRIPT V5 / V6 TİP SÖZLEŞMELERİ]
 * Amaç: Sandboxed Pine Script v5/v6 bar-bazlı sanal makinesi, çizim nesneleri
 * (plot, hline, fill, plotshape, bgcolor, line, label, box, table) ve
 * kalıcı kullanıcı komut dosyaları için katı tip sözleşmelerini tanımlar.
 * Mimar Notu: Tüm çıktılar salt okunur veri yapılarıdır; HTML5 Canvas ve React
 * katmanları yorumlayıcı iç durumuna dokunmadan yalnızca derlenmiş çıktıları tüketir.
 */

export type PinePlotStyle =
  | 'line'
  | 'histogram'
  | 'columns'
  | 'circles'
  | 'cross'
  | 'stepline'
  | 'area';

export type PineHlineStyle = 'solid' | 'dashed' | 'dotted';
export type PineLineStyle = PineHlineStyle | 'arrow_left' | 'arrow_right' | 'arrow_both';

export type PineShapeStyle =
  | 'triangleup'
  | 'triangledown'
  | 'circle'
  | 'cross'
  | 'xcross'
  | 'arrowup'
  | 'arrowdown'
  | 'labelup'
  | 'labeldown'
  | 'diamond';

export type PineShapeLocation = 'abovebar' | 'belowbar' | 'top' | 'bottom' | 'absolute';

export type PineXloc = 'bar_index' | 'bar_time';
export type PineExtend = 'none' | 'right' | 'left' | 'both';

export type PineTablePosition =
  | 'top_left'
  | 'top_center'
  | 'top_right'
  | 'middle_left'
  | 'middle_center'
  | 'middle_right'
  | 'bottom_left'
  | 'bottom_center'
  | 'bottom_right';

export interface PineDiagnostic {
  readonly line: number;
  readonly severity: 'error' | 'warning' | 'info';
  readonly message: string;
}

export interface PinePlotOutput {
  readonly id: string;
  readonly title: string;
  readonly values: ReadonlyArray<number | null>;
  readonly color: string;
  readonly colors: ReadonlyArray<string | null> | null;
  readonly linewidth: number;
  readonly style: PinePlotStyle;
  readonly displayDataWindowOnly?: boolean;
}

export interface PineHlineOutput {
  readonly id: string;
  readonly price: number;
  readonly title: string;
  readonly color: string;
  readonly linestyle: PineHlineStyle;
  readonly linewidth: number;
}

export interface PineFillOutput {
  readonly id: string;
  readonly plot1Id: string;
  readonly plot2Id: string;
  readonly color: string;
  readonly colors: ReadonlyArray<string | null> | null;
}

export interface PineShapeOutput {
  readonly id: string;
  readonly title: string;
  readonly series: ReadonlyArray<boolean>;
  readonly style: PineShapeStyle;
  readonly location: PineShapeLocation;
  readonly color: string;
  readonly text: string;
  readonly textcolor: string;
}

export interface PineBgColorOutput {
  readonly colors: ReadonlyArray<string | null>;
}

/** Pine Script barcolor() çağrılarından üretilen mum başına renk geçersiz kılma serisi */
export interface PineBarColorOutput {
  readonly colors: ReadonlyArray<string | null>;
}

export interface PineLineOutput {
  readonly id: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly xloc: PineXloc;
  readonly extend: PineExtend;
  readonly color: string;
  readonly style: PineLineStyle;
  readonly width: number;
}

export interface PineLabelOutput {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly xloc: PineXloc;
  readonly color: string;
  readonly textcolor: string;
  readonly style: string;
  readonly size: string;
  readonly tooltip: string;
}

export interface PineBoxOutput {
  readonly id: string;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly xloc: PineXloc;
  readonly extend: PineExtend;
  readonly borderColor: string;
  readonly borderWidth: number;
  readonly borderStyle: PineHlineStyle;
  readonly bgcolor: string;
  readonly text: string;
  readonly textColor: string;
  readonly textSize: string;
  readonly textHalign: 'left' | 'center' | 'right';
  readonly textValign: 'top' | 'center' | 'bottom';
}

export interface PineTableCellOutput {
  readonly col: number;
  readonly row: number;
  readonly text: string;
  readonly textColor: string;
  readonly bgcolor: string | null;
  readonly textHalign: 'left' | 'center' | 'right';
  readonly textSize: string;
  readonly tooltip: string;
  readonly colSpan: number;
  readonly rowSpan: number;
  readonly hiddenByMerge: boolean;
}

export interface PineTableOutput {
  readonly id: string;
  readonly position: PineTablePosition;
  readonly columns: number;
  readonly rows: number;
  readonly bgcolor: string;
  readonly frameColor: string;
  readonly frameWidth: number;
  readonly borderColor: string;
  readonly borderWidth: number;
  readonly cells: ReadonlyArray<PineTableCellOutput>;
}

export interface PineExecutionContext {
  readonly symbol: string;
  readonly stepSeconds: number;
  readonly timeframeLabel: string;
}

export interface PineCompiledScript {
  readonly scriptId: string;
  readonly title: string;
  readonly shortTitle: string;
  readonly overlay: boolean;
  readonly visible: boolean;
  readonly plots: ReadonlyArray<PinePlotOutput>;
  readonly hlines: ReadonlyArray<PineHlineOutput>;
  readonly fills: ReadonlyArray<PineFillOutput>;
  readonly shapes: ReadonlyArray<PineShapeOutput>;
  readonly bgcolors: ReadonlyArray<PineBgColorOutput>;
  readonly barcolors: ReadonlyArray<PineBarColorOutput>;
  readonly lines: ReadonlyArray<PineLineOutput>;
  readonly labels: ReadonlyArray<PineLabelOutput>;
  readonly boxes: ReadonlyArray<PineBoxOutput>;
  readonly tables: ReadonlyArray<PineTableOutput>;
  readonly diagnostics: ReadonlyArray<PineDiagnostic>;
  readonly executionMs: number;
  readonly barCount: number;
}

export interface PineScriptItem {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly enabled: boolean;
  readonly visible: boolean;
  readonly updatedAt: number;
}

export interface PineTemplateSpec {
  readonly id: string;
  readonly name: string;
  readonly category: 'Trend' | 'Osilatör' | 'Volatilite' | 'Hacim' | 'Strateji' | 'SMC' | 'Boş';
  readonly overlay: boolean;
  readonly description: string;
  readonly code: string;
}
