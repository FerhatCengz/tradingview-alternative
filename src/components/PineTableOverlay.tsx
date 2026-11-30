/**
 * [MODÜL: PINE SCRIPT V6 TABLO HUD KATMANI]
 * Amaç: Pine Script `table.new` / `table.cell` / `table.merge_cells` çıktılarını
 * TradingView koyu tema estetiğinde grafik köşelerine (fiyat ve zaman eksenlerini
 * kapatmadan) yerleştirir.
 */

import React from 'react';
import { PineTableCellOutput, PineTableOutput, PineTablePosition } from '../types/pine';

export interface PineTableOverlayProps {
  readonly tables: ReadonlyArray<PineTableOutput>;
}

const POSITION_CLASSES: Record<PineTablePosition, string> = {
  top_right: 'top-3 right-[78px]',
  bottom_right: 'bottom-9 right-[78px]',
  top_left: 'top-16 left-3',
  bottom_left: 'bottom-9 left-3',
  top_center: 'top-3 left-1/2 -translate-x-1/2',
  bottom_center: 'bottom-9 left-1/2 -translate-x-1/2',
  middle_left: 'top-1/2 left-3 -translate-y-1/2',
  middle_right: 'top-1/2 right-[78px] -translate-y-1/2',
  middle_center: 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2',
};

function resolveCellFontClass(size: string): string {
  switch (size) {
    case 'tiny':
      return 'text-[9px] leading-tight';
    case 'small':
      return 'text-[11px] leading-snug';
    case 'large':
      return 'text-[13px] leading-snug';
    case 'huge':
      return 'text-[15px] leading-snug';
    default:
      return 'text-[12px] leading-snug';
  }
}

function resolveAlignClass(halign: string): string {
  if (halign === 'right') return 'text-right';
  if (halign === 'center') return 'text-center';
  return 'text-left';
}

export const PineTableOverlay: React.FC<PineTableOverlayProps> = ({ tables }) => {
  if (tables.length === 0) return null;

  // Aynı köşeye yerleştirilen birden fazla tabloyu dikey yığınla (çakışmayı önle)
  const grouped = new Map<PineTablePosition, PineTableOutput[]>();
  for (const tbl of tables) {
    if (tbl.cells.length === 0 || tbl.rows <= 0 || tbl.columns <= 0) continue;
    const list = grouped.get(tbl.position) ?? [];
    list.push(tbl);
    grouped.set(tbl.position, list);
  }

  return (
    <>
      {Array.from(grouped.entries()).map(([position, groupTables]) => (
        <div
          key={position}
          className={`absolute ${POSITION_CLASSES[position] ?? POSITION_CLASSES.top_right} z-15 flex flex-col gap-2 pointer-events-none max-w-[380px]`}
        >
          {groupTables.map((tbl) => {
            const cellGrid = new Map<string, PineTableCellOutput>();
            for (const c of tbl.cells) {
              cellGrid.set(`${c.row}_${c.col}`, c);
            }

            // Sadece en az bir dolu veya birleşik hücresi bulunan satırları çiz
            const activeRows: number[] = [];
            for (let r = 0; r < tbl.rows; r++) {
              let hasContent = false;
              for (let c = 0; c < tbl.columns; c++) {
                const cell = cellGrid.get(`${r}_${c}`);
                if (cell && !cell.hiddenByMerge && (cell.text !== '' || cell.bgcolor)) {
                  hasContent = true;
                  break;
                }
              }
              if (hasContent) activeRows.push(r);
            }

            if (activeRows.length === 0) return null;

            return (
              <div
                key={tbl.id}
                onMouseDown={(e) => e.stopPropagation()}
                className="pointer-events-auto rounded overflow-hidden shadow-xl backdrop-blur-[2px]"
                style={{
                  backgroundColor: tbl.bgcolor || 'rgba(19, 23, 34, 0.88)',
                  border:
                    tbl.frameWidth > 0
                      ? `${Math.max(1, tbl.frameWidth)}px solid ${tbl.frameColor || '#2a2e39'}`
                      : '1px solid #2a2e39',
                }}
              >
                <table className="border-collapse w-full font-sans">
                  <tbody>
                    {activeRows.map((r) => (
                      <tr key={r}>
                        {Array.from({ length: tbl.columns }, (_, c) => {
                          const cell = cellGrid.get(`${r}_${c}`);
                          if (cell?.hiddenByMerge) return null;
                          return (
                            <td
                              key={c}
                              colSpan={cell?.colSpan ?? 1}
                              rowSpan={cell?.rowSpan ?? 1}
                              title={cell?.tooltip || undefined}
                              className={`px-2 py-1 whitespace-nowrap font-mono tabular-nums ${resolveCellFontClass(
                                cell?.textSize ?? 'small'
                              )} ${resolveAlignClass(cell?.textHalign ?? 'left')}`}
                              style={{
                                color: cell?.textColor || '#d1d4dc',
                                backgroundColor: cell?.bgcolor || undefined,
                                border:
                                  tbl.borderWidth > 0
                                    ? `${Math.max(1, tbl.borderWidth)}px solid ${
                                        tbl.borderColor || 'rgba(209, 212, 220, 0.12)'
                                      }`
                                    : undefined,
                              }}
                            >
                              {cell?.text ?? ''}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
};
