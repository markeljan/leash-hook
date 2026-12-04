import type { ReactNode } from 'react';
import { cn } from './cn';

export interface DataTableColumn {
  key: string;
  header: ReactNode;
  /** Default 'start'. Numbers are tabular in both. */
  align?: 'start' | 'end';
}

export interface DataTableRow {
  key: string;
  /** One cell per column, in column order. */
  cells: readonly ReactNode[];
}

export interface DataTableProps {
  /** What the table holds, for assistive tech (a visually hidden caption). */
  caption: string;
  columns: readonly DataTableColumn[];
  rows: readonly DataTableRow[];
  /** default: 14px text, 14px 12px cells (Compare). compact: 13px text, 8px 12px cells (raw numbers). */
  density?: 'default' | 'compact';
  /** Render the first cell of each row as a row header in weight 600. Default true. */
  rowHeader?: boolean;
  /** Minimum width before the table scrolls sideways inside its own box: 'wide' 720px, 'narrow' 420px, 'none'. Default 'narrow'. */
  minWidth?: 'wide' | 'narrow' | 'none';
  className?: string;
}

const MIN_WIDTH: Record<NonNullable<DataTableProps['minWidth']>, string> = {
  wide: 'min-w-180',
  narrow: 'min-w-105',
  none: '',
};

/** A plain data table that scrolls sideways inside its own box, so the page never does. */
export function DataTable({
  caption,
  columns,
  rows,
  density = 'default',
  rowHeader = true,
  minWidth = 'narrow',
  className,
}: DataTableProps) {
  const compact = density === 'compact';
  const pad = (index: number) =>
    cn(
      compact ? 'py-2' : 'py-3.5',
      index === 0 ? 'pr-3' : index === columns.length - 1 ? 'pl-3' : 'px-3',
    );
  const headPad = (index: number) =>
    cn(
      compact ? 'py-2' : 'py-2.5',
      index === 0 ? 'pr-3' : index === columns.length - 1 ? 'pl-3' : 'px-3',
    );
  return (
    <section
      aria-label={caption}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls sideways has to be reachable by keyboard
      tabIndex={0}
      className={cn('overflow-x-auto', className)}
    >
      <table
        className={cn(
          'w-full border-collapse tabular-nums',
          compact ? 'text-caption leading-5.5' : 'text-sm leading-5.5',
          MIN_WIDTH[minWidth],
        )}
      >
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-caption text-ink-3 leading-5.5">
            {columns.map((column, index) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  'font-medium',
                  headPad(index),
                  column.align === 'end' ? 'text-right' : 'text-left',
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-line border-t">
              {columns.map((column, index) => {
                const align = column.align === 'end' ? 'text-right' : 'text-left';
                const cell = row.cells[index];
                if (index === 0 && rowHeader) {
                  return (
                    <th
                      key={column.key}
                      scope="row"
                      className={cn('font-semibold', pad(index), align)}
                    >
                      {cell}
                    </th>
                  );
                }
                return (
                  <td key={column.key} className={cn(pad(index), align)}>
                    {cell}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
