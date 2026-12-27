import { expect, it } from "vitest";
import { markersForCandles } from "../chartMarkers";
import { tradeColors } from "../tradeOutcomes";
import { candles as fixture } from "../mocks/fixtures";
import type { Candle, TradeEvent } from "../types";

const start = Date.UTC(2026, 10, 11, 13);
const mainMs = 3600000;
const lowerMs = 300000;
function rows(duration: number, count: number): Candle[] {
  return Array.from({ length: count }, (_, i) => ({
    ...fixture[0],
    open_time_ms: start + i * duration,
    close_time_ms: start + (i + 1) * duration - 1,
  }));
}
const signal: TradeEvent = {
  id: "signal",
  seq: 0,
  kind: "signal",
  side: "BUY",
  open_time_ms: start + 7 * lowerMs,
  occurred_at_ms: start + 8 * lowerMs - 1,
};
const fill: TradeEvent = {
  id: "fill",
  seq: 1,
  kind: "fill",
  side: "BUY",
  price: "100",
  quantity: "1",
  open_time_ms: start,
  occurred_at_ms: start + 9.5 * lowerMs,
};

it("mantém o mesmo sinal nos dois gráficos sem alterar o evento persistido", () => {
  const events = [Object.freeze(signal)];
  const primary = markersForCandles(events, rows(mainMs, 2), true, false);
  const lower = markersForCandles(
    events,
    rows(lowerMs, 24),
    true,
    false,
    undefined,
    { signalOccurrence: true },
  );
  expect(primary).toHaveLength(1);
  expect(lower).toHaveLength(1);
  expect(primary[0]).toMatchObject({
    id: signal.id,
    time: start / 1000,
    color: tradeColors.unknown,
    shape: "arrowUp",
    execution: false,
  });
  expect(lower[0]).toMatchObject({
    id: signal.id,
    time: (start + 7 * lowerMs) / 1000,
    color: primary[0].color,
    shape: primary[0].shape,
    execution: false,
  });
  expect(signal.open_time_ms).toBe(start + 7 * lowerMs);
});

it("alinha as guias pelo mesmo instante UTC em diferentes intervalos e janelas", () => {
  for (const duration of [mainMs, lowerMs, 900000]) {
    const candles = rows(duration, (2 * mainMs) / duration).filter(
      (c) => c.close_time_ms >= fill.occurred_at_ms,
    );
    const marker = markersForCandles([fill], candles, false, true, undefined, {
      executionOccurrence: true,
    })[0];
    expect(Number(marker.time) * 1000 + marker.timeOffset! * duration).toBe(
      fill.occurred_at_ms,
    );
    expect(marker.execution).toBe(true);
  }
});

it("preserva a âncora histórica de execuções sem relógio secundário", () => {
  const marker = markersForCandles([fill], rows(lowerMs, 24), false, true)[0];
  expect(Number(marker.time) * 1000).toBe(fill.open_time_ms);
  expect(marker.timeOffset).toBeUndefined();
});

it("preserva o resultado líquido de vendas mesmo com a compra fora da janela", () => {
  const sell: TradeEvent = {
    ...fill,
    id: "sell",
    seq: 2,
    side: "SELL",
    price: "90",
    open_time_ms: start + mainMs,
    occurred_at_ms: start + mainMs,
  };
  const marker = markersForCandles(
    [fill, sell],
    rows(mainMs, 2).slice(1),
    false,
    true,
    "0",
  )[0];
  expect(marker.id).toBe(sell.id);
  expect(marker.color).toBe(tradeColors.loss);
});

it("não inventa âncoras fora da cobertura e respeita os controles de visibilidade", () => {
  const candles = rows(mainMs, 2);
  expect(
    markersForCandles(
      [
        { ...signal, open_time_ms: start - 1 },
        { ...fill, open_time_ms: start + 2 * mainMs },
      ],
      candles,
      true,
      true,
    ),
  ).toEqual([]);
  expect(markersForCandles([signal, fill], candles, false, false)).toEqual([]);
});
