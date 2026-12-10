import { expect, it, vi } from "vitest";
import { jsPDF } from "jspdf";
import { drawPdfTableRows, preparePdfTableRows } from "../pdfTable";

it("mede o texto normalizado sem alterar os valores de entrada", () => {
  const doc = new jsPDF();
  const source = [["Indisponível", "0", "12345678901234567890".repeat(8)]];
  const rows = preparePdfTableRows(doc, source, [20, 20, 20], {
    fontSize: 9,
    cellPadding: 4,
    lineHeight: 4,
    rowPadding: 2,
  });
  expect(rows[0].cells[0].join("")).toBe("");
  expect(rows[0].cells[1]).toEqual(["0"]);
  expect(rows[0].cells[2].join("")).toBe(source[0][2]);
  expect(rows[0].height).toBe(rows[0].lines * 4 + 2);
  expect(source[0][0]).toBe("Indisponível");
});

it("move tabelas curtas completas e repete cabeçalhos ao dividir uma linha extensa", () => {
  const doc = new jsPDF();
  const rows = preparePdfTableRows(
    doc,
    [["curta"], ["palavra ".repeat(150)]],
    [25],
    {
      fontSize: 9,
      cellPadding: 4,
      lineHeight: 4,
      rowPadding: 2,
    },
  );
  const newPage = vi.fn();
  const header = vi.fn((y: number) => y + 12);
  const fragments: string[][] = [];
  const y = drawPdfTableRows(rows, {
    y: 60,
    bottom: 90,
    pageTop: 20,
    headerHeight: 12,
    splitRows: { lineHeight: 4, rowPadding: 2, pageCapacity: 58 },
    newPage,
    header,
    row: (cells, _index, top, height) => {
      expect(top + height).toBeLessThanOrEqual(90);
      fragments.push(cells[0]);
    },
  });
  expect(newPage).toHaveBeenCalled();
  expect(header.mock.calls.length).toBe(newPage.mock.calls.length + 1);
  expect(header.mock.calls.slice(1).every((call) => call[0] === 20)).toBe(true);
  expect(fragments.flat()).toEqual(rows.flatMap((row) => row.cells[0]));
  expect(y).toBeLessThanOrEqual(90);

  const shortHeader = vi.fn((top: number) => top + 12);
  drawPdfTableRows(rows.slice(0, 1), {
    y: 85,
    bottom: 90,
    pageTop: 20,
    headerHeight: 12,
    newPage,
    header: shortHeader,
    row: () => {},
  });
  expect(shortHeader).toHaveBeenCalledWith(20, false);
});
