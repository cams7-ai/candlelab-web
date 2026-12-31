import { jsPDF } from "jspdf";
import { expect, it, vi } from "vitest";
import { drawSecondaryPdf, prepareSecondaryPdf } from "../secondaryPdf";
import { buildRunPdf } from "../runPdf";
import { dataset, runs, session } from "../mocks/fixtures";
import type { Candle, TradeEvent } from "../types";

const first = Date.UTC(2026, 10, 21, 12);
const makeCandles = (count: number, interval: number): Candle[] =>
  Array.from({ length: count }, (_, i) => ({
    open_time_ms: first + i * interval,
    close_time_ms: first + (i + 1) * interval - 1,
    open: "100",
    high: "103",
    low: "99",
    close: "101",
    base_volume: "10",
  }));
const primary = makeCandles(3, 3600000);
const lower = makeCandles(36, 300000);
const source = {
  dataset: {
    ...dataset,
    id: "saved-secondary",
    content_hash: "saved-hash",
    interval: "5m",
    candle_count: 36,
    first_open_time_ms: first,
    last_open_time_ms: lower.at(-1)!.open_time_ms,
  },
  candles: lower,
};
const run = {
  ...runs[0],
  policy: {
    secondary_contract: "SECONDARY_SIGNALS@3",
    secondary_dataset_id: source.dataset.id,
    secondary_content_hash: "saved-hash",
    secondary_interval: "5m",
    secondary_execution_interval: "1h",
  },
};
const events: TradeEvent[] = [
  {
    id: "s1",
    seq: 1,
    kind: "signal",
    side: "BUY",
    open_time_ms: first + 600000,
    occurred_at_ms: first + 899999,
    reason: "BUY",
  },
  {
    id: "f1",
    seq: 2,
    kind: "fill",
    side: "BUY",
    open_time_ms: first + 3600000,
    occurred_at_ms: first + 3600000,
    reason: "ENTRY",
    signal_id: "s1",
    price: "101",
    quantity: "1",
    fee: "0.1",
  },
  {
    id: "s2",
    seq: 3,
    kind: "signal",
    side: "SELL",
    open_time_ms: first + 6900000,
    occurred_at_ms: first + 7199999,
    reason: "SELL",
  },
  {
    id: "f2",
    seq: 4,
    kind: "fill",
    side: "SELL",
    open_time_ms: first + 7200000,
    occurred_at_ms: first + 7200000,
    reason: "EXIT",
    signal_id: "s2",
    price: "102",
    quantity: "1",
    fee: "0.1",
  },
];

it("preserva a ocorrência da execução rápida no secundário e informa o modo no PDF", () => {
  const fastRun = {
    ...run,
    policy: {
      ...run.policy,
      secondary_contract: "SECONDARY_SIGNALS@5",
      secondary_execution_interval: "5m",
      secondary_signals: JSON.stringify({
        dataset_id: source.dataset.id,
        interval: "5m",
        context_period: 20,
        confirmations: 2,
        cooldown_bars: 3,
        min_body_ratio: "0.25",
        execute_on_secondary: true,
      }),
    },
  };
  const fastEvents = events.map((e) =>
    e.id === "f1"
      ? {
          ...e,
          open_time_ms: first,
          occurred_at_ms: first + 900000,
          execution_open_time_ms: first + 900000,
          time_resolution: "OPEN" as const,
        }
      : e,
  );
  const projection = prepareSecondaryPdf(
    fastRun,
    source,
    primary,
    fastEvents,
    "0.001",
  );
  expect(projection.guides[0].index).toBe(3);
  const doc = buildRunPdf({
    session,
    dataset,
    run: fastRun,
    strategyName: "Teste",
    candles: primary,
    events: fastEvents,
    equity: [],
  });
  const text = doc.internal.pages.flat().join("\n");
  expect(text).toContain("SECONDARY_SIGNALS@5");
  expect(text).toContain("Ativada");
});

it("projeta sinais no candle nativo e guias na execução preservando o último período principal", () => {
  const result = prepareSecondaryPdf(
    run,
    source,
    primary.slice(1),
    events,
    "0.001",
  );
  expect(result.candles).toHaveLength(24);
  expect(result.candles.at(-1)!.close_time_ms).toBe(
    primary.at(-1)!.close_time_ms,
  );
  expect(result.signals).toMatchObject([{ index: 11, side: "SELL" }]);
  expect(result.guides).toMatchObject([
    { index: 0, side: "BUY" },
    { index: 12, side: "SELL" },
  ]);
});

it("rejeita fonte trocada, hash divergente, páginas ausentes e cobertura parcial", () => {
  expect(() =>
    prepareSecondaryPdf(
      run,
      { ...source, dataset: { ...source.dataset, id: "other" } },
      primary,
      events,
      "0.001",
    ),
  ).toThrow(/snapshot/);
  expect(() =>
    prepareSecondaryPdf(
      run,
      { ...source, dataset: { ...source.dataset, content_hash: "other" } },
      primary,
      events,
      "0.001",
    ),
  ).toThrow(/snapshot/);
  expect(() =>
    prepareSecondaryPdf(
      run,
      { ...source, candles: lower.slice(1) },
      primary,
      events,
      "0.001",
    ),
  ).toThrow(/incompletos/);
  expect(() =>
    prepareSecondaryPdf(
      run,
      {
        dataset: {
          ...source.dataset,
          candle_count: 24,
          last_open_time_ms: lower[23].open_time_ms,
        },
        candles: lower.slice(0, 24),
      },
      primary,
      events,
      "0.001",
    ),
  ).toThrow(/cobre integralmente/);
});

it("inclui a página secundária, sinais e guias no PDF somente quando a fonte é fornecida", () => {
  const report = {
    session,
    dataset: { ...dataset, interval: "1h" },
    run,
    candles: primary,
    events,
    equity: [],
    strategyName: "Bar up/down",
    selectedTimeWindow: {
      start_time_ms: primary[1].open_time_ms,
      end_time_ms: primary[2].open_time_ms,
    },
  };
  const base = buildRunPdf(report);
  const doc = buildRunPdf({ ...report, secondary: source });
  const text = doc.internal.pages.flat().join("\n");
  expect(doc.getNumberOfPages()).toBe(base.getNumberOfPages() + 1);
  expect(text).toContain("Candles secundários - 5m");
  expect(text).toContain("Setas cinza");
  expect(text).toContain("Linhas verticais tracejadas");
  expect(text).toContain("24 candles em 24 barras OHLC");
  expect(text).not.toContain("NaN");
  expect(text).not.toContain("Infinity");
  const page = (doc.internal.pages as unknown as string[][])
    .find((p) => p?.join("\n").includes("Candles secundários - 5m"))!
    .join("\n");
  expect(page).toMatch(/\[[\d.]+ [\d.]+\] 0\. d/); // Dashed guides are actual vector paths.
});

it("mantém sinais legíveis individuais no PDF e agrupa somente a densidade que não cabe", () => {
  for (const count of [700, 10000]) {
    const candles = makeCandles(count, 60000);
    const signals = candles.map((_, index) => ({
      index,
      side: "SELL" as const,
      color: "#71808c",
    }));
    const original = structuredClone(signals);
    const doc = new jsPDF();
    const boxes = vi.spyOn(doc, "roundedRect");
    const arrows = vi.spyOn(doc, "triangle");
    const text = vi.spyOn(doc, "text");
    drawSecondaryPdf(doc, {
      dataset: { ...source.dataset, interval: "1m" },
      candles,
      signals,
      guides: [],
    });
    if (count === 700) {
      expect(boxes).not.toHaveBeenCalled();
      expect(arrows).toHaveBeenCalledTimes(count);
    } else {
      expect(boxes.mock.calls.length).toBeGreaterThan(0);
      let grouped = 0;
      for (const [x, y, w, h] of boxes.mock.calls) {
        const label = text.mock.calls.find(
          (call) =>
            typeof call[0] === "string" &&
            Math.abs(Number(call[1]) - (x + w / 2 + 0.6)) < 1e-6 &&
            Math.abs(Number(call[2]) - (y + h / 2 + 0.65)) < 1e-6,
        );
        expect(label).toBeDefined();
        grouped += Number(label![0]);
      }
      expect(grouped + arrows.mock.calls.length - boxes.mock.calls.length).toBe(
        count,
      );
    }
    for (const [x1, y1, x2, y2, x3, y3] of arrows.mock.calls) {
      expect(Math.min(x1, x2, x3)).toBeGreaterThanOrEqual(38);
      expect(Math.max(x1, x2, x3)).toBeLessThanOrEqual(
        doc.internal.pageSize.getWidth() - 14,
      );
      expect(Math.min(y1, y2, y3)).toBeGreaterThanOrEqual(51);
      // All test signals are sales and must remain above the candle highs.
      expect(Math.max(y1, y2, y3)).toBeLessThan(63);
    }
    expect(signals).toEqual(original);
  }
});
