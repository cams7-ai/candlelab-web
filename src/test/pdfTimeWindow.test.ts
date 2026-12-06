import { expect, it, vi } from "vitest";
import { jsPDF } from "jspdf";
import { drawPdfTimeWindow, pdfTimeWindowBounds } from "../pdfTimeWindow";

it("destaca os candles incluídos na janela, inclusive um único candle", () => {
  const times = [1000, 2000, 5000, 9000];
  expect(
    pdfTimeWindowBounds(
      times,
      { start_time_ms: 2000, end_time_ms: 5000 },
      10,
      90,
    ),
  ).toEqual({ from: 25, to: 85 });
  const single = pdfTimeWindowBounds(
    times,
    { start_time_ms: 2000, end_time_ms: 2000 },
    10,
    90,
  )!;
  expect(single.to - single.from).toBe(30);
  expect(
    pdfTimeWindowBounds(
      [1000],
      { start_time_ms: 1000, end_time_ms: 1000 },
      10,
      90,
    ),
  ).toEqual({ from: 10, to: 100 });
});

it("limita o destaque ao gráfico e respeita o eixo temporal do patrimônio com lacunas", () => {
  const times = [1000, 2000, 5000, 9000];
  expect(
    pdfTimeWindowBounds(
      times,
      { start_time_ms: 0, end_time_ms: 10000 },
      10,
      90,
    ),
  ).toEqual({ from: 10, to: 100 });
  expect(
    pdfTimeWindowBounds(
      times,
      { start_time_ms: 1000, end_time_ms: 2000 },
      0,
      80,
      (i) => (times[i] - 1000) / 100,
    ),
  ).toEqual({ from: 0, to: 25 });
});

it("não destaca janela ausente, inválida ou sem candles no período", () => {
  for (const range of [
    undefined,
    { start_time_ms: 5000, end_time_ms: 2000 },
    { start_time_ms: NaN, end_time_ms: 5000 },
    { start_time_ms: -1, end_time_ms: 5000 },
    { start_time_ms: 2500, end_time_ms: 4500 },
    { start_time_ms: 0, end_time_ms: 500 },
    { start_time_ms: 10000, end_time_ms: 11000 },
  ])
    expect(
      pdfTimeWindowBounds([1000, 2000, 5000], range, 10, 90),
    ).toBeUndefined();
  expect(
    pdfTimeWindowBounds([], { start_time_ms: 0, end_time_ms: 5000 }, 10, 90),
  ).toBeUndefined();
});

it("desenha somente o contorno pontilhado e restaura o estilo dos demais gráficos", () => {
  const doc = new jsPDF();
  const rect = vi.spyOn(doc, "rect");
  const dash = vi.spyOn(doc, "setLineDashPattern");
  const save = vi.spyOn(doc, "saveGraphicsState");
  const restore = vi.spyOn(doc, "restoreGraphicsState");
  doc.setDrawColor("#123456").setLineWidth(0.2);
  expect(
    drawPdfTimeWindow(
      doc,
      [1000, 2000, 5000],
      { start_time_ms: 2000, end_time_ms: 2000 },
      10,
      20,
      90,
      60,
    ),
  ).toBe(true);
  expect(rect).toHaveBeenCalledWith(32.85, 20.35, 44.3, 59.3);
  expect(dash).toHaveBeenCalledWith([0.1, 1.2], 0);
  expect(save).toHaveBeenCalledOnce();
  expect(restore).toHaveBeenCalledOnce();
  expect(drawPdfTimeWindow(doc, [1000], undefined, 10, 20, 90, 60)).toBe(false);
  expect(rect).toHaveBeenCalledOnce();
});

it("mantém visível e dentro do gráfico o destaque de um candle em séries extensas", () => {
  const doc = new jsPDF();
  const rect = vi.spyOn(doc, "rect");
  const times = Array.from({ length: 4000 }, (_, i) => i * 60000);
  for (const index of [0, 2000, 3999]) {
    drawPdfTimeWindow(
      doc,
      times,
      { start_time_ms: times[index], end_time_ms: times[index] },
      10,
      20,
      90,
      60,
    );
    const [x, , width] = rect.mock.calls.at(-1)!;
    expect(x).toBeGreaterThanOrEqual(10);
    expect(width).toBeGreaterThanOrEqual(1);
    expect(x + width).toBeLessThanOrEqual(100);
  }
});
