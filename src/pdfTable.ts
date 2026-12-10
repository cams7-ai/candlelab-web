import type { jsPDF } from "jspdf";

interface TableRow {
  cells: string[][];
  height: number;
  lines: number;
}

/** Wrap and measure once, using the same text and font that will be drawn. */
export function preparePdfTableRows(
  doc: jsPDF,
  rows: string[][],
  widths: number[],
  layout: {
    fontSize: number;
    cellPadding: number;
    lineHeight: number;
    rowPadding: number;
    plain?: (value: string) => string;
  },
): TableRow[] {
  doc.setFont("helvetica", "normal").setFontSize(layout.fontSize);
  return rows.map((row) => {
    const cells = row.map((value, index): string[] => {
      const normalized = value === "Indisponível" ? "" : value;
      return doc.splitTextToSize(
        layout.plain ? layout.plain(normalized) : normalized,
        widths[index] - layout.cellPadding,
      );
    });
    const lines = Math.max(1, ...cells.map((cell) => cell.length));
    return {
      cells,
      lines,
      height: lines * layout.lineHeight + layout.rowPadding,
    };
  });
}

/** Shared pagination; callers retain their report headings, colors and typography. */
export function drawPdfTableRows(
  rows: TableRow[],
  layout: {
    y: number;
    bottom: number;
    pageTop: number;
    headerHeight: number;
    keepFirstRow?: boolean;
    splitRows?: {
      lineHeight: number;
      rowPadding: number;
      pageCapacity: number;
    };
    newPage: () => void;
    header: (y: number, continuation: boolean) => number;
    row: (cells: string[][], index: number, y: number, height: number) => void;
  },
) {
  let y = layout.y;
  const tableHeight =
    layout.headerHeight + rows.reduce((total, row) => total + row.height, 0);
  const requiredHeight =
    tableHeight <= layout.bottom - layout.pageTop
      ? tableHeight
      : layout.keepFirstRow
        ? layout.headerHeight + (rows[0]?.height ?? 0)
        : 0;
  if (requiredHeight && y + requiredHeight > layout.bottom) {
    layout.newPage();
    y = layout.pageTop;
  }
  y = layout.header(y, false);
  const nextPage = () => {
    layout.newPage();
    y = layout.header(layout.pageTop, true);
  };
  rows.forEach((row, index) => {
    const split = layout.splitRows;
    if (!split) {
      if (y + row.height > layout.bottom) nextPage();
      layout.row(row.cells, index, y, row.height);
      y += row.height;
      return;
    }
    for (let offset = 0; offset < row.lines; ) {
      if (
        y + split.lineHeight + split.rowPadding > layout.bottom ||
        (offset === 0 &&
          row.height <= split.pageCapacity &&
          y + row.height > layout.bottom)
      )
        nextPage();
      const count = Math.min(
        row.lines - offset,
        Math.max(
          1,
          Math.floor((layout.bottom - y - split.rowPadding) / split.lineHeight),
        ),
      );
      const height = count * split.lineHeight + split.rowPadding;
      layout.row(
        row.cells.map((cell) => cell.slice(offset, offset + count)),
        index,
        y,
        height,
      );
      y += height;
      offset += count;
    }
  });
  return y;
}
