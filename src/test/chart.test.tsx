import { useState } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { vi, it, expect } from "vitest";
import { candles, makeSeries, runs } from "../mocks/fixtures";
import { createChart, type LogicalRange } from "lightweight-charts";
import { saveChartRange } from "../chartViewState";
const mocks = vi.hoisted(() => {
  const series = () => ({
    setData: vi.fn(),
    attachPrimitive: vi.fn(),
    detachPrimitive: vi.fn(),
    applyOptions: vi.fn(),
    setSeriesOrder: vi.fn(),
    createPriceLine: vi.fn(
      (_options: { price: number; [key: string]: unknown }) => ({
        applyOptions: vi.fn(),
      }),
    ),
    removePriceLine: vi.fn(),
  });
  const price = series();
  const lines: ReturnType<typeof series>[] = [];
  const timeScale = {
    fitContent: vi.fn(),
    subscribeVisibleLogicalRangeChange: vi.fn(),
    unsubscribeVisibleLogicalRangeChange: vi.fn(),
    getVisibleLogicalRange: vi.fn(() => ({ from: 0, to: 100 })),
    setVisibleLogicalRange: vi.fn(),
  };
  const chart = {
    autoSizeActive: () => true,
    applyOptions: vi.fn(),
    removeSeries: vi.fn(),
    addCustomSeries: vi.fn(() => series()),
    addSeries: vi.fn((type: unknown) => {
      const s = type === "candles" ? price : series();
      if (type !== "candles") lines.push(s);
      return s;
    }),
    priceScale: () => ({ applyOptions: vi.fn() }),
    panes: () => [
      {
        setStretchFactor: vi.fn(),
        attachPrimitive: vi.fn(),
        detachPrimitive: vi.fn(),
      },
    ],
    timeScale: () => timeScale,
    subscribeCrosshairMove: vi.fn(),
    unsubscribeCrosshairMove: vi.fn(),
    remove: vi.fn(),
  };
  return {
    chart,
    price,
    lines,
    timeScale,
    detach: vi.fn(),
    setMarkers: vi.fn(),
  };
});
vi.mock("lightweight-charts", () => ({
  CandlestickSeries: "candles",
  LineSeries: "line",
  HistogramSeries: "histogram",
  ColorType: { Solid: "solid" },
  LineStyle: { Dashed: 2 },
  LineType: { WithSteps: 1 },
  createChart: vi.fn(() => mocks.chart),
}));
vi.mock("../tradeMarkersPrimitive", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../tradeMarkersPrimitive")>();
  return {
    ...original,
    TradeMarkersPrimitive: class extends original.TradeMarkersPrimitive {
      setMarkers(markers: import("../tradeMarkersPrimitive").TradeMarker[]) {
        mocks.setMarkers(markers);
        super.setMarkers(markers);
      }
      detach() {
        mocks.detach();
        super.detach();
      }
    },
  };
});
import type { Run } from "../types";
import { Chart, chartTime, markersFor } from "../components/Chart";
import { tradeColors } from "../tradeOutcomes";
it("mostra o resumo dos ratings e apenas o voto selecionado em painel próprio", () => {
  const run: Run = {
    ...runs[0],
    kind: "analysis",
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          {
            key: "ratings",
            indicator_id: "TECHNICAL_RATINGS@3",
            parameters: {},
          },
        ],
      }),
    },
    series_metadata: Object.fromEntries(
      ["rating", "ma_rating", "oscillator_rating", "rsi_vote", "macd_vote"].map(
        (key) => [
          `ratings__${key}`,
          {
            label: key,
            unit: key.endsWith("_vote") ? "vote" : "rating",
            pane: "ratings",
            style: key.endsWith("_vote") ? "histogram" : "line",
            bounds: [-1, 1],
          },
        ],
      ),
    ),
  };
  const indicators = candles.map((candle) => ({
    open_time_ms: candle.open_time_ms,
    values: {
      ratings__rating: "0.5",
      ratings__ma_rating: "0.6",
      ratings__oscillator_rating: "0.4",
      ratings__rsi_vote: "1",
      ratings__macd_vote: "-1",
    },
  }));
  const start = mocks.chart.addSeries.mock.calls.length;
  const view = render(
    <Chart
      candles={candles}
      indicators={indicators}
      events={[]}
      equity={[]}
      run={run}
      signals
      fills
    />,
  );
  const calls = () =>
    mocks.chart.addSeries.mock.calls.slice(start) as unknown[][];
  expect(calls().filter((call) => call[0] === "line")).toHaveLength(3);
  expect(calls().filter((call) => call[0] === "histogram")).toHaveLength(0);
  const select = screen.getByRole("combobox", {
    name: "Detalhar voto · ratings",
  });
  fireEvent.change(select, { target: { value: "ratings__rsi_vote" } });
  expect(calls().at(-1)).toEqual([
    "histogram",
    expect.objectContaining({ title: "rsi_vote" }),
    2,
  ]);
  const previous = mocks.chart.addSeries.mock.results.at(-1)!.value;
  fireEvent.change(select, { target: { value: "ratings__macd_vote" } });
  expect(mocks.chart.removeSeries).toHaveBeenCalledWith(previous);
  expect(calls().at(-1)).toEqual([
    "histogram",
    expect.objectContaining({ title: "macd_vote" }),
    2,
  ]);
  const selected = mocks.chart.addSeries.mock.results.at(-1)!.value;
  fireEvent.change(select, { target: { value: "" } });
  expect(mocks.chart.removeSeries).toHaveBeenCalledWith(selected);
  expect(calls().at(-1)?.[0]).toBe("line");
  view.unmount();
});

it("reutiliza gráfico, candles e pontos preparados ao alternar processamentos", () => {
  const first = makeSeries(runs[0], candles);
  const second = makeSeries(runs[1], candles);
  const creations = vi.mocked(createChart).mock.calls.length;
  const candleWrites = mocks.price.setData.mock.calls.length;
  const removals = mocks.chart.remove.mock.calls.length;
  const lineStart = mocks.lines.length;
  const view = render(
    <Chart candles={candles} {...first} run={runs[0]} signals fills />,
  );
  const firstLine = mocks.lines[lineStart];
  const prepared = firstLine.setData.mock.calls[0][0];
  view.rerender(
    <Chart candles={candles} {...second} run={runs[1]} signals fills />,
  );
  expect(createChart).toHaveBeenCalledTimes(creations + 1);
  expect(mocks.price.setData).toHaveBeenCalledTimes(candleWrites + 1);
  expect(mocks.chart.removeSeries).toHaveBeenCalledWith(firstLine);
  expect(mocks.chart.remove).toHaveBeenCalledTimes(removals);
  const start = mocks.lines.length;
  view.rerender(
    <Chart candles={candles} {...first} run={runs[0]} signals fills />,
  );
  expect(mocks.lines[start].setData.mock.calls[0][0]).toBe(prepared);
  expect(mocks.price.setData).toHaveBeenCalledTimes(candleWrites + 1);
  view.rerender(
    <Chart candles={candles.slice(1)} {...first} run={runs[0]} signals fills />,
  );
  expect(mocks.price.setData).toHaveBeenCalledTimes(candleWrites + 2);
  expect(createChart).toHaveBeenCalledTimes(creations + 1);
  view.unmount();
  expect(mocks.chart.remove).toHaveBeenCalledTimes(removals + 1);
});

it("exibe o volume original dos candles mesmo sem indicadores", () => {
  const source = [
    { ...candles[0], open: "10", close: "11", base_volume: "125.5" },
    { ...candles[1], open: "11", close: "10", base_volume: "0" },
    { ...candles[2], base_volume: "invalid" },
  ];
  render(
    <Chart
      candles={source}
      indicators={[]}
      events={[]}
      equity={[]}
      signals
      fills
    />,
  );
  const volumeStart = mocks.chart.addSeries.mock.calls.length;
  enableVolumeBars();
  const index = mocks.chart.addSeries.mock.calls.findIndex(
    (call, index) =>
      index >= volumeStart && (call as unknown[])[0] === "histogram",
  );
  expect(index).toBeGreaterThanOrEqual(0);
  expect(mocks.chart.addSeries.mock.calls[index]).toEqual([
    "histogram",
    expect.objectContaining({ priceFormat: { type: "volume" }, base: 0 }),
    1,
  ]);
  expect(
    mocks.chart.addSeries.mock.results[index].value.setData,
  ).toHaveBeenCalledWith([
    {
      time: chartTime(source[0].open_time_ms),
      value: 125.5,
      color: "#13dfbe80",
    },
    { time: chartTime(source[1].open_time_ms), value: 0, color: "#ff626e80" },
    { time: chartTime(source[2].open_time_ms) },
  ]);
});
it("sobrepõe indicadores às barras de volume com escalas próprias para BTC e USDT", () => {
  const start = mocks.chart.addSeries.mock.calls.length;
  const scale = vi
    .spyOn(mocks.chart, "priceScale")
    .mockImplementation((...args: unknown[]) => {
      const paneIndex = args[1] ?? 0;
      const calls = mocks.chart.addSeries.mock.calls.slice(
        start,
      ) as unknown[][];
      if (!calls.some((call) => (call[2] ?? 0) === paneIndex))
        throw new Error(
          "O painel precisa existir antes de configurar sua escala.",
        );
      return { applyOptions: vi.fn() };
    });
  render(
    <Chart
      candles={candles}
      indicators={[
        {
          open_time_ms: candles[0].open_time_ms,
          values: { indicador_1__value: "1000000", volume_mean: "100" },
        },
      ]}
      events={[]}
      equity={[]}
      run={{
        ...runs[0],
        kind: "analysis",
        parameters: {
          indicators_json: JSON.stringify({
            indicators: [
              {
                key: "indicador_1",
                indicator_id: "VOLUME_24H@1",
                parameters: {},
              },
            ],
          }),
        },
        series_metadata: {
          indicador_1__value: {
            label: "Volume 24h (USDT)",
            unit: "quote_currency",
            pane: "indicador_1",
            style: "line",
            bounds: null,
            threshold_parameters: [],
          },
        },
      }}
      signals={false}
      fills={false}
    />,
  );
  const volumeStart = mocks.chart.addSeries.mock.calls.length;
  enableVolumeBars();
  const calls = mocks.chart.addSeries.mock.calls.slice(
    volumeStart,
  ) as unknown[][];
  expect(createChart).toHaveBeenLastCalledWith(
    expect.any(HTMLElement),
    expect.objectContaining({
      leftPriceScale: expect.objectContaining({
        visible: true,
        minimumWidth: 72,
      }),
    }),
  );
  expect(calls).toHaveLength(3);
  expect(calls.map((call) => call[2])).toEqual([1, 1, 1]);
  expect(calls[0][1]).toMatchObject({ priceScaleId: "left" });
  expect(calls[1][1]).toMatchObject({ priceScaleId: "right" });
  expect(calls[2][0]).toBe("histogram");
  for (const call of calls)
    expect(call[1]).toMatchObject({ lastValueVisible: false, title: "" });
  const legend = screen.getByRole("group", {
    name: "Legenda do painel de volume",
  });
  expect(legend).not.toHaveTextContent(
    "Volume por candle · ativo base · eixo direito",
  );
  expect(legend).toHaveTextContent(
    "Volume 24h (USDT) · moeda de cotação · eixo esquerdo",
  );
  expect(
    mocks.chart.addSeries.mock.results[volumeStart + 2].value.setSeriesOrder,
  ).toHaveBeenCalledWith(0);
  scale.mockRestore();
});
it("mantém ADL acumulado em painel próprio sem misturá-lo ao volume por candle", () => {
  const start = mocks.chart.addSeries.mock.calls.length;
  const points = [
    {
      open_time_ms: candles[0].open_time_ms,
      values: { adl__value: "-12214.79", media__value: "100" },
    },
  ];
  render(
    <Chart
      candles={candles}
      indicators={points}
      events={[]}
      equity={[]}
      run={{
        ...runs[0],
        kind: "analysis",
        parameters: {
          indicators_json: JSON.stringify({
            indicators: [
              { key: "adl", indicator_id: "ADL@1", parameters: {} },
              { key: "media", indicator_id: "VOLUME_MEAN@1", parameters: {} },
            ],
          }),
        },
        series_metadata: {
          adl__value: {
            label: "ADL",
            unit: "volume",
            pane: "adl",
            style: "line",
            bounds: null,
            threshold_parameters: [],
          },
          media__value: {
            label: "Média de volume",
            unit: "volume",
            pane: "media",
            style: "line",
            bounds: null,
            threshold_parameters: [],
          },
        },
      }}
      signals={false}
      fills={false}
    />,
  );
  const volumeStart = mocks.chart.addSeries.mock.calls.length;
  enableVolumeBars();
  const calls = mocks.chart.addSeries.mock.calls.slice(
    volumeStart,
  ) as unknown[][];
  expect(calls).toHaveLength(3);
  expect(calls[0]).toEqual([
    "line",
    expect.objectContaining({
      title: "ADL",
      lastValueVisible: true,
      priceFormat: { type: "volume" },
    }),
    2,
  ]);
  expect(calls[1][2]).toBe(1);
  expect(calls[2][2]).toBe(1);
  expect(
    mocks.chart.addSeries.mock.results[volumeStart].value.setData,
  ).toHaveBeenCalledWith([
    { time: chartTime(points[0].open_time_ms), value: -12214.79 },
  ]);
  const legend = screen.getByRole("group", {
    name: "Legenda do painel de volume",
  });
  expect(legend).not.toHaveTextContent("ADL");
  expect(legend).toHaveTextContent("Média de volume");
});
it("organiza uma análise mista sem duplicar barras ou unir acumulativos e osciladores", () => {
  const start = mocks.chart.addSeries.mock.calls.length;
  const selected = [
    ["vol", "VOLUME@1", ["value", "mean"]],
    ["obv", "OBV@1", ["value"]],
    ["cvd", "CVD@1", ["value"]],
    ["pvo", "PVO@1", ["value", "signal"]],
    ["vwma", "VWMA@1", ["value"]],
    ["net", "NET_VOLUME@1", ["value"]],
    ["taker", "TAKER_VOLUME@1", ["buy", "sell", "delta"]],
  ] as const;
  const metadata = Object.fromEntries(
    selected.flatMap(([key, , outputs]) =>
      outputs.map((output) => [
        key + "__" + output,
        {
          label: key + " " + output,
          unit: key === "vwma" ? "price" : "volume",
          pane: key,
          style:
            key === "taker" || key === "net" || key === "vol"
              ? ("histogram" as const)
              : ("line" as const),
          bounds: null,
        },
      ]),
    ),
  );
  render(
    <Chart
      candles={candles}
      indicators={[
        {
          open_time_ms: candles[0].open_time_ms,
          values: Object.fromEntries(
            Object.keys(metadata).map((key) => [key, "10"]),
          ),
        },
      ]}
      events={[]}
      equity={[]}
      signals={false}
      fills={false}
      run={{
        ...runs[0],
        kind: "analysis",
        parameters: {
          indicators_json: JSON.stringify({
            indicators: selected.map(([key, indicator_id]) => ({
              key,
              indicator_id,
              parameters: {},
            })),
          }),
        },
        series_metadata: metadata,
      }}
    />,
  );
  const volumeStart = mocks.chart.addSeries.mock.calls.length;
  enableVolumeBars();
  const calls = mocks.chart.addSeries.mock.calls.slice(
    volumeStart,
  ) as unknown[][];
  // The price series is retained. Rebuild mean, OBV, CVD, PVO + signal, VWMA, net, taker x3, original bars.
  expect(calls).toHaveLength(11);
  expect(calls.map((call) => call[2] ?? 0)).toEqual([
    1, 2, 3, 4, 4, 0, 1, 1, 1, 1, 1,
  ]);
  expect(calls[0][0]).toBe("line");
  expect(calls[10][0]).toBe("histogram");
  const legend = screen.getByRole("group", {
    name: "Legenda do painel de volume",
  });
  expect(legend).toHaveTextContent("vol mean");
  expect(legend).not.toHaveTextContent("vol value");
  for (const label of ["obv", "cvd", "pvo", "vwma"])
    expect(legend).not.toHaveTextContent(label);
  const takerColors = calls
    .slice(7, 10)
    .map((call) => (call[1] as { color: string }).color);
  expect(new Set(takerColors).size).toBe(3);
});
it("controla indicadores, operações e volume com os padrões solicitados e preserva o enquadramento", () => {
  const events = makeSeries(runs[0], candles).events;
  render(
    <Chart
      candles={candles}
      indicators={[
        {
          open_time_ms: candles[0].open_time_ms,
          values: { daily_peak: "10000" },
        },
      ]}
      events={events}
      equity={[{ open_time_ms: candles[0].open_time_ms, equity: "10000" }]}
      signals
      fills
      run={{
        ...runs[0],
        series_metadata: {
          daily_peak: {
            label: "Pico diário",
            unit: "quote_currency",
            pane: "daily",
            style: "line",
            bounds: null,
          },
        },
      }}
    />,
  );
  openChartOptions();
  const technical = screen.getByRole("checkbox", {
    name: "Indicadores técnicos",
  });
  const operations = screen.getByRole("checkbox", {
    name: "Indicadores de compra/venda",
  });
  const volume = screen.getByRole("checkbox", { name: "Barras de volume" });
  const equity = screen.getByRole("checkbox", { name: "Patrimônio" });
  expect(equity).toBeChecked();
  expect(screen.getByLabelText("Legenda do gráfico")).toBeInTheDocument();
  expect(technical).toBeChecked();
  expect(operations).toBeChecked();
  expect(volume).not.toBeChecked();
  expect(
    screen.queryByRole("group", { name: "Legenda do painel de volume" }),
  ).not.toBeInTheDocument();
  let start = mocks.chart.addSeries.mock.calls.length;
  mocks.timeScale.getVisibleLogicalRange.mockReturnValueOnce({
    from: 1,
    to: 9,
  });
  fireEvent.click(volume);
  expect(mocks.timeScale.setVisibleLogicalRange).toHaveBeenLastCalledWith({
    from: 1,
    to: 9,
  });
  expect(
    mocks.chart.addSeries.mock.calls.slice(start).map((call) => call[0]),
  ).toEqual(["line", "histogram", "line"]);
  start = mocks.chart.addSeries.mock.calls.length;
  fireEvent.click(technical);
  expect(
    mocks.chart.addSeries.mock.calls.slice(start).map((call) => call[0]),
  ).toEqual(["histogram", "line"]);
  const creations = vi.mocked(createChart).mock.calls.length;
  fireEvent.click(operations);
  expect(mocks.setMarkers).toHaveBeenLastCalledWith([]);
  expect(createChart).toHaveBeenCalledTimes(creations);
  fireEvent.click(operations);
  expect(mocks.setMarkers.mock.calls.at(-1)![0].length).toBeGreaterThan(0);
  start = mocks.chart.addSeries.mock.calls.length;
  fireEvent.click(volume);
  expect(
    mocks.chart.addSeries.mock.calls.slice(start).map((call) => call[0]),
  ).toEqual(["line"]);
  start = mocks.chart.addSeries.mock.calls.length;
  fireEvent.click(equity);
  expect(
    mocks.chart.addSeries.mock.calls.slice(start).map((call) => call[0]),
  ).toEqual([]);
  fireEvent.click(equity);
  expect(equity).toBeChecked();
  fireEvent.click(technical);
  expect(technical).toBeChecked();
  expect(operations).toBeChecked();
});
function enableVolumeBars() {
  openChartOptions();
  fireEvent.click(screen.getByRole("checkbox", { name: "Barras de volume" }));
}
function openChartOptions() {
  const button = screen.getByRole("button", {
    name: "Camadas do gráfico",
  });
  if (button.getAttribute("aria-expanded") === "false") fireEvent.click(button);
}
it("colore vendas executadas pelo resultado líquido e mantém todos os sinais neutros", () => {
  const base = {
    open_time_ms: candles[0].open_time_ms,
    occurred_at_ms: candles[0].open_time_ms,
    quantity: "1",
  };
  const events: import("../types").TradeEvent[] = [
    { ...base, id: "buy-signal", seq: 0, kind: "signal", side: "BUY" },
    { ...base, id: "buy", seq: 1, kind: "fill", side: "BUY", price: "100" },
    { ...base, id: "signal", seq: 2, kind: "signal", side: "SELL" },
    { ...base, id: "sell", seq: 3, kind: "fill", side: "SELL", price: "101" },
  ];
  const markers = markersFor(events, true, true, "0.01");
  expect(markers.find((marker) => marker.id === "buy-signal")).toMatchObject({
    color: tradeColors.unknown,
    execution: false,
    shape: "arrowUp",
  });
  expect(markers.find((marker) => marker.id === "buy")).toMatchObject({
    color: tradeColors.unknown,
    execution: true,
    shape: "arrowUp",
  });
  expect(markers.find((marker) => marker.id === "signal")?.color).toBe(
    tradeColors.unknown,
  );
  expect(markers.find((marker) => marker.id === "sell")).toMatchObject({
    color: tradeColors.loss,
    execution: true,
    shape: "arrowDown",
  });
  expect(
    markersFor(events, false, true, "0.01").find(
      (marker) => marker.id === "sell",
    )?.color,
  ).toBe(tradeColors.loss);
  expect(
    markersFor(events, false, true, "0").find((marker) => marker.id === "sell")
      ?.color,
  ).toBe(tradeColors.profit);
  expect(
    markersFor(events, true, true).find((marker) => marker.id === "sell")
      ?.color,
  ).toBe(tradeColors.unknown);
});
it("separa RSI de cada membro e usa seus limiares sem misturar com o preço", () => {
  const run: Run = {
    ...runs[0],
    strategy_id: "CUSTOM_COMBINATION@1",
    parameters: { definition_json: "{}" },
    combination_snapshot: {
      id: "snapshot",
      name: "SMA e RSI",
      kind: "custom" as const,
      strategy_id: null,
      parameters: {},
      buy_rule: "all" as const,
      sell_rule: "any" as const,
      members: [
        {
          strategy_id: "SMA_CROSS@1",
          parameters: { short_window: 2, long_window: 3 },
        },
        {
          strategy_id: "RSI_REVERSION@1",
          parameters: { period: 3, oversold: "25", overbought: "75" },
        },
      ],
    },
  };
  render(
    <Chart
      candles={candles}
      indicators={[
        {
          open_time_ms: candles[0].open_time_ms,
          values: { member_1__sma_short: "100", member_2__rsi: null },
        },
        {
          open_time_ms: candles[1].open_time_ms,
          values: { member_1__sma_short: "102", member_2__rsi: "30" },
        },
      ]}
      events={[]}
      equity={[]}
      run={run}
      signals
      fills
    />,
  );
  const calls = mocks.chart.addSeries.mock.calls as unknown[][];
  const sma = calls.find(
    (call) => (call[1] as { title?: string })?.title === "member_1__sma_short",
  );
  const rsi = calls.find(
    (call) => (call[1] as { title?: string })?.title === "member_2__rsi",
  );
  expect(sma?.[2]).toBe(0);
  expect(rsi?.[2]).toBe(1);
  expect(
    (
      rsi?.[1] as { autoscaleInfoProvider: () => unknown }
    ).autoscaleInfoProvider(),
  ).toEqual({ priceRange: { minValue: 0, maxValue: 100 } });
  const lines = mocks.lines.find((line) =>
    line.createPriceLine.mock.calls.some(([options]) => options.price === 25),
  )!;
  expect(lines.createPriceLine).toHaveBeenCalledWith(
    expect.objectContaining({ price: 75 }),
  );
  expect(lines.setData.mock.calls[0][0][0]).not.toHaveProperty("value");
});
it("preserva o zoom e a posição ao alternar sinais e execuções", () => {
  const data = makeSeries(runs[0], candles);
  const view = render(
    <Chart candles={candles} {...data} run={runs[0]} signals fills />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Zoom +" }));
  const fitCalls = mocks.timeScale.fitContent.mock.calls.length;
  const rangeCalls = mocks.timeScale.setVisibleLogicalRange.mock.calls.length;
  const removeCalls = mocks.chart.remove.mock.calls.length;
  const seriesCalls = mocks.chart.addSeries.mock.calls.length;

  for (const [signals, fills] of [
    [false, true],
    [false, false],
    [true, false],
    [true, true],
  ]) {
    view.rerender(
      <Chart
        candles={candles}
        {...data}
        run={runs[0]}
        signals={signals}
        fills={fills}
      />,
    );
    expect(mocks.setMarkers).toHaveBeenLastCalledWith(
      markersFor(data.events, signals, fills),
    );
  }

  expect(mocks.timeScale.fitContent).toHaveBeenCalledTimes(fitCalls);
  expect(mocks.timeScale.setVisibleLogicalRange).toHaveBeenCalledTimes(
    rangeCalls,
  );
  expect(mocks.chart.remove).toHaveBeenCalledTimes(removeCalls);
  expect(mocks.chart.addSeries).toHaveBeenCalledTimes(seriesCalls);
});
it("aproxima e afasta a área visível pelo centro e permite ver todo o histórico", () => {
  const data = makeSeries(runs[0], candles);
  render(<Chart candles={candles} {...data} run={runs[0]} signals fills />);

  fireEvent.click(screen.getByRole("button", { name: "Zoom +" }));
  expect(mocks.timeScale.setVisibleLogicalRange).toHaveBeenLastCalledWith({
    from: 10,
    to: 90,
  });

  fireEvent.click(screen.getByRole("button", { name: "Zoom -" }));
  expect(mocks.timeScale.setVisibleLogicalRange).toHaveBeenLastCalledWith({
    from: -12.5,
    to: 112.5,
  });

  const calls = mocks.timeScale.fitContent.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "Ver tudo" }));
  expect(mocks.timeScale.fitContent).toHaveBeenCalledTimes(calls + 1);
});
it("ancora sinais e fills em candles distintos com ordem estável", () => {
  const { events } = makeSeries(runs[0], candles);
  const markers = markersFor([...events].reverse(), true, true);
  expect(markers).toHaveLength(8);
  expect(markers[0].shape).toBe("arrowUp");
  expect(markers[1].shape).toBe("arrowUp");
  for (const expected of [
    { text: "", shape: "arrowUp", position: "belowBar", execution: false },
    { text: "", shape: "arrowDown", position: "aboveBar", execution: false },
    { text: "", shape: "arrowUp", position: "belowBar", execution: true },
    { text: "", shape: "arrowDown", position: "aboveBar", execution: true },
  ]) {
    expect(markers).toContainEqual(expect.objectContaining(expected));
  }
  expect(Number(markers[1].time) - Number(markers[0].time)).toBe(300);
  expect(markersFor(events, false, true)).toHaveLength(4);
  expect(markersFor(events, true, false)).toHaveLength(4);
  expect(chartTime(1787097600123)).toBe(1787097600);
});
it("usa painel RSI de 0 a 100, limiar efetivo, lacunas e limpa o gráfico", () => {
  const data = makeSeries(runs[0], candles);
  const view = render(
    <Chart candles={candles} {...data} run={runs[0]} signals fills />,
  );
  const rsiCall = mocks.chart.addSeries.mock.calls.find(
    (call) =>
      (call as unknown[])[1] &&
      ((call as unknown[])[1] as { title: string }).title === "rsi",
  ) as unknown[] | undefined;
  expect(rsiCall?.[2]).toBe(1);
  const options = rsiCall?.[1] as { autoscaleInfoProvider: () => unknown };
  expect(options.autoscaleInfoProvider()).toEqual({
    priceRange: { minValue: 0, maxValue: 100 },
  });
  const rsi = mocks.lines.find((s) => s.createPriceLine.mock.calls.length)!;
  expect(rsi.createPriceLine).toHaveBeenCalledWith(
    expect.objectContaining({ price: 50 }),
  );
  expect(rsi.setData.mock.calls[0][0][0]).toEqual({
    time: chartTime(candles[0].open_time_ms),
  });
  view.rerender(
    <Chart
      candles={candles}
      {...makeSeries(runs[1], candles)}
      run={runs[1]}
      signals
      fills
    />,
  );
  expect(mocks.detach).toHaveBeenCalledTimes(1);
  expect(mocks.chart.remove).not.toHaveBeenCalled();
  expect(mocks.chart.removeSeries).toHaveBeenCalledWith(rsi);
  view.unmount();
  expect(mocks.chart.remove).toHaveBeenCalledTimes(1);
});

it("mantém fills ETH no histórico sem plotá-los na escala de BTC", () => {
  const events = [
    {
      id: "eth",
      seq: 1,
      kind: "fill" as const,
      side: "SELL" as const,
      asset: "ETH",
      open_time_ms: 1787097600000,
      occurred_at_ms: 1787097600000,
    },
  ];
  expect(markersFor(events, true, true)).toEqual([]);
});

it("separa RSI aninhado e usa os limiares do membro interno", () => {
  const run: Run = {
    ...runs[0],
    combination_snapshot: {
      id: "outer",
      name: "Grupo externo",
      kind: "custom",
      strategy_id: null,
      parameters: {},
      buy_rule: "all",
      sell_rule: "any",
      members: [
        {
          strategy_id: "",
          parameters: {},
          combination: {
            name: "Grupo RSI",
            kind: "custom",
            strategy_id: null,
            parameters: {},
            buy_rule: "any",
            sell_rule: "all",
            members: [
              { strategy_id: "SMA_CROSS@1", parameters: {} },
              {
                strategy_id: "RSI_REVERSION@1",
                parameters: { oversold: "27", overbought: "73" },
              },
            ],
          },
        },
        { strategy_id: "EMA_CROSS@1", parameters: {} },
      ],
    },
  };
  const startIndex = mocks.chart.addSeries.mock.calls.length;
  render(
    <Chart
      candles={candles}
      indicators={[
        {
          open_time_ms: candles[0].open_time_ms,
          values: { member_1__member_2__rsi: "35" },
        },
      ]}
      events={[]}
      equity={[]}
      run={run}
      signals
      fills
    />,
  );
  const calls = mocks.chart.addSeries.mock.calls.slice(
    startIndex,
  ) as unknown[][];
  const rsiIndex = calls.findIndex(
    (call) =>
      (call[1] as { title?: string })?.title === "member_1__member_2__rsi",
  );
  expect(rsiIndex).toBeGreaterThanOrEqual(0);
  expect(calls[rsiIndex][2]).toBeGreaterThan(0);
  const series =
    mocks.chart.addSeries.mock.results[startIndex + rsiIndex].value;
  expect(series.createPriceLine).toHaveBeenCalledWith(
    expect.objectContaining({ price: 27 }),
  );
  expect(series.createPriceLine).toHaveBeenCalledWith(
    expect.objectContaining({ price: 73 }),
  );
});

it.each([
  ["BBTREND@1", "value", "index"],
  ["AWESOME_OSCILLATOR@1", "value", "price"],
  ["MACD@1", "histogram", "price"],
  ["SMI_ERGODIC@1", "histogram", "ratio"],
  ["NET_VOLUME@1", "value", "volume"],
])(
  "distingue barras positivas e negativas de %s sem alterar valores ou lacunas",
  (id, output, unit) => {
    const start = mocks.chart.addSeries.mock.calls.length;
    const key = `indicador_1__${output}`;
    const points = ["-2", "-1", "0", "3", null, "invalid"].map(
      (value, index) => ({
        open_time_ms: candles[index].open_time_ms,
        values: { [key]: value },
      }),
    );
    const original = structuredClone(points);
    render(
      <Chart
        candles={candles}
        indicators={points}
        events={[]}
        equity={[]}
        signals={false}
        fills={false}
        run={{
          ...runs[0],
          kind: "analysis",
          parameters: {
            indicators_json: JSON.stringify({
              indicators: [
                { key: "indicador_1", indicator_id: id, parameters: {} },
              ],
            }),
          },
          series_metadata: {
            [key]: { label: id, unit, pane: "indicador_1", style: "histogram" },
          },
        }}
      />,
    );
    const index = mocks.chart.addSeries.mock.calls.findIndex(
      (call, index) => index >= start && (call as unknown[])[0] === "histogram",
    );
    expect(index).toBeGreaterThanOrEqual(start);
    const positiveColor = (
      mocks.chart.addSeries.mock.calls[index] as unknown as [
        unknown,
        { color: string },
      ]
    )[1].color;
    if (id === "BBTREND@1") expect(positiveColor).toBe("#13dfbe80");
    expect(
      mocks.chart.addSeries.mock.results[index].value.setData,
    ).toHaveBeenCalledWith([
      {
        time: chartTime(points[0].open_time_ms),
        value: -2,
        color: "#ff626e80",
      },
      {
        time: chartTime(points[1].open_time_ms),
        value: -1,
        color: "#ff626e80",
      },
      {
        time: chartTime(points[2].open_time_ms),
        value: 0,
        color: positiveColor,
      },
      {
        time: chartTime(points[3].open_time_ms),
        value: 3,
        color: positiveColor,
      },
      { time: chartTime(points[4].open_time_ms) },
      { time: chartTime(points[5].open_time_ms) },
    ]);
    expect(points).toEqual(original);
  },
);

it("renders a new histogram and shared pane from the run's metadata", () => {
  const start = mocks.chart.addSeries.mock.calls.length;
  render(
    <Chart
      candles={candles}
      indicators={[
        {
          open_time_ms: candles[0].open_time_ms,
          values: { custom: "0.5", reference: "0.2" },
        },
      ]}
      events={[]}
      equity={[]}
      run={{
        ...runs[0],
        series_metadata: {
          custom: {
            label: "Impulso",
            unit: "ratio",
            pane: "custom-panel",
            style: "histogram",
            bounds: [-1, 1],
          },
          reference: {
            label: "Sinal",
            unit: "ratio",
            pane: "custom-panel",
            style: "line",
          },
        },
      }}
      signals
      fills
    />,
  );
  const calls = mocks.chart.addSeries.mock.calls.slice(start) as unknown[][];
  const histogram = calls.find(
    (c) => (c[1] as { title?: string }).title === "Impulso",
  )!;
  const line = calls.find(
    (c) => (c[1] as { title?: string }).title === "Sinal",
  )!;
  expect(histogram[0]).toBe("histogram");
  expect(histogram[2]).toBeGreaterThan(0);
  expect(histogram[2]).toBe(line[2]);
});

it("shows shared stochastic thresholds once per pane", () => {
  const start = mocks.chart.addSeries.mock.results.length;
  render(
    <Chart
      candles={candles}
      indicators={[
        {
          open_time_ms: candles[0].open_time_ms,
          values: { stoch_k: "25", stoch_d: "30" },
        },
      ]}
      events={[]}
      equity={[]}
      run={{
        ...runs[0],
        parameters: { oversold: "20", overbought: "80" },
        series_metadata: Object.fromEntries(
          ["stoch_k", "stoch_d"].map((key) => [
            key,
            {
              label: key,
              unit: "index",
              pane: "stochastic",
              style: "line" as const,
              bounds: [0, 100] as [number, number],
              threshold_parameters: ["oversold", "overbought"],
            },
          ]),
        ),
      }}
      signals
      fills
    />,
  );
  const priceLines = mocks.chart.addSeries.mock.results
    .slice(start)
    .flatMap((r) => r.value.createPriceLine.mock.calls);
  expect(priceLines).toHaveLength(2);
  expect(priceLines.map(([options]) => options.price)).toEqual([20, 80]);
});

it("representa proteção por níveis e identifica entradas e execuções nos marcadores de risco", () => {
  const base = {
    id: "armed",
    seq: 1,
    kind: "signal" as const,
    side: "SELL" as const,
    signal_id: "s",
    open_time_ms: 60000,
    occurred_at_ms: 59999,
  };
  const markers = markersFor(
    [
      { ...base, order_type: "PROTECTIVE_STOP@1" },
      { ...base, id: "target", order_type: "TAKE_PROFIT@1" },
      { ...base, id: "uniform-stop", order_type: "PROTECTIVE_STOP" },
      { ...base, id: "uniform-target", order_type: "TAKE_PROFIT" },
      { ...base, id: "entry", side: "BUY", order_type: "REPORT_MARKET_RISK@1" },
      { ...base, id: "fill", kind: "fill", order_type: "PROTECTIVE_STOP@1" },
    ],
    true,
    true,
  );
  expect(markers.map((m) => m.id)).toEqual(["entry", "fill"]);
  expect(markers.map((m) => m.text)).toEqual(["", ""]);
  expect(markers.map((m) => m.execution)).toEqual([false, true]);
});

it("mantém a origem temporal do pivô fora das escalas numéricas do gráfico", () => {
  const before = mocks.lines.length;
  render(
    <Chart
      candles={candles}
      indicators={[
        {
          open_time_ms: candles[0].open_time_ms,
          values: {
            pivot__high: "100",
            pivot__pivot_time_ms: String(candles[0].open_time_ms),
          },
        },
      ]}
      events={[]}
      equity={[]}
      run={{
        ...runs[0],
        kind: "analysis",
        series_metadata: {
          pivot__high: {
            label: "Pivô",
            unit: "price",
            pane: "price",
            style: "line",
          },
          pivot__pivot_time_ms: {
            label: "Origem",
            unit: "timestamp_ms",
            pane: "pivot_time",
            style: "line",
          },
        },
      }}
      signals={false}
      fills={false}
    />,
  );
  expect(mocks.lines.length).toBe(before + 1);
  expect(
    screen.queryByText(/Valores conhecidos no fechamento/),
  ).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Legenda do gráfico")).not.toBeInTheDocument();
});

it("mantém as séries da tabela sazonal fora dos painéis numéricos do gráfico", () => {
  const before = mocks.lines.length;
  const run = {
    ...runs[0],
    kind: "analysis" as const,
    strategy_id: "INDICATOR_ANALYSIS@1",
    summary: null,
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          {
            key: "ano",
            indicator_id: "SEASONALITY_CALENDAR@1",
            parameters: {},
          },
        ],
      }),
    },
  };
  render(
    <Chart
      candles={candles}
      indicators={[
        {
          open_time_ms: candles[0].open_time_ms,
          values: {
            ano__m01_sample_count: "0",
            ano__m01_mean_return_pct: null,
          },
        },
      ]}
      events={[]}
      equity={[]}
      run={run}
      signals={false}
      fills={false}
    />,
  );
  expect(mocks.lines.length - before).toBe(0);
});

it("oculta operações pelo controle compartilhado e restaura as escolhas de sinais e execuções", () => {
  const data = makeSeries(runs[0], candles);
  function SharedOperationsChart() {
    const [operationsEnabled, setOperationsEnabled] = useState(true);
    return (
      <Chart
        candles={candles}
        {...data}
        run={runs[0]}
        signals={false}
        fills
        operationsEnabled={operationsEnabled}
        onOperationsEnabledChange={setOperationsEnabled}
        onSignalsChange={vi.fn()}
        onFillsChange={vi.fn()}
      />
    );
  }
  render(<SharedOperationsChart />);
  openChartOptions();
  const toggle = screen.getByRole("checkbox", {
    name: "Indicadores de compra/venda",
  });
  fireEvent.click(toggle);
  expect(toggle).not.toBeChecked();
  expect(mocks.setMarkers).toHaveBeenLastCalledWith([]);
  expect(screen.getByRole("checkbox", { name: "Sinais" })).toBeDisabled();
  expect(screen.getByRole("checkbox", { name: "Execuções" })).toBeDisabled();
  fireEvent.click(toggle);
  expect(toggle).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Sinais" })).not.toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Execuções" })).toBeChecked();
  expect(mocks.setMarkers).toHaveBeenLastCalledWith(
    markersFor(data.events, false, true),
  );
});

it("recolhe opções sem ocultar zoom, preserva camadas e devolve foco com Escape", () => {
  const data = makeSeries(runs[0], candles);
  function InteractiveChart() {
    const [signals, setSignals] = useState(true);
    const [fills, setFills] = useState(true);
    return (
      <Chart
        candles={candles}
        {...data}
        run={runs[0]}
        signals={signals}
        fills={fills}
        onSignalsChange={setSignals}
        onFillsChange={setFills}
      />
    );
  }
  render(<InteractiveChart />);
  const trigger = screen.getByRole("button", {
    name: "Camadas do gráfico",
  });
  const active = screen.getByLabelText("Camadas ativas do gráfico");
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Zoom +" })).toBeVisible();
  expect(
    screen.queryByRole("button", { name: /Exportar PDF/ }),
  ).not.toBeInTheDocument();
  expect(active).toHaveTextContent("Sinais");
  expect(active).toHaveTextContent("Execuções");
  const rangeCalls = mocks.timeScale.setVisibleLogicalRange.mock.calls.length;
  const removeCalls = mocks.chart.remove.mock.calls.length;
  openChartOptions();
  fireEvent.click(screen.getByRole("checkbox", { name: "Sinais" }));
  expect(mocks.setMarkers).toHaveBeenLastCalledWith(
    markersFor(data.events, false, true),
  );
  expect(within(active).queryByText("Sinais")).not.toBeInTheDocument();
  const executions = screen.getByRole("checkbox", { name: "Execuções" });
  fireEvent.click(executions);
  fireEvent.keyDown(executions, { key: "Escape" });
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(within(active).queryByText("Execuções")).not.toBeInTheDocument();
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  openChartOptions();
  expect(screen.getByRole("checkbox", { name: "Sinais" })).not.toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Execuções" })).not.toBeChecked();
  expect(mocks.timeScale.setVisibleLogicalRange).toHaveBeenCalledTimes(
    rangeCalls,
  );
  expect(mocks.chart.remove).toHaveBeenCalledTimes(removeCalls);
  fireEvent.keyDown(trigger, { key: "Escape" });
  expect(trigger).toHaveAttribute("aria-expanded", "false");
});

it("omite controles de operações nas análises de indicadores", () => {
  render(
    <Chart
      candles={candles}
      indicators={[]}
      events={[]}
      equity={[]}
      run={{ ...runs[0], kind: "analysis" }}
      signals
      fills
      onSignalsChange={vi.fn()}
      onFillsChange={vi.fn()}
    />,
  );
  openChartOptions();
  expect(
    screen.queryByRole("checkbox", { name: "Sinais" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("checkbox", { name: "Execuções" }),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText("Camadas ativas do gráfico")).toHaveTextContent(
    "Nenhuma camada adicional",
  );
});

it("omite painéis de indicadores sem valores e preserva séries válidas de zero", () => {
  const start = mocks.chart.addSeries.mock.calls.length;
  const run: Run = {
    ...runs[0],
    series_metadata: {
      daily_peak: {
        label: "Pico diário",
        unit: "quote_currency",
        pane: "daily_equity",
        style: "line",
        bounds: null,
        threshold_parameters: [],
      },
      daily_blocked: {
        label: "Bloqueio diário",
        unit: "state",
        pane: "daily_blocked",
        style: "line",
        bounds: [0, 1],
        threshold_parameters: [],
      },
      invalid: {
        label: "Inválido",
        unit: "price",
        pane: "invalid",
        style: "line",
        bounds: null,
        threshold_parameters: [],
      },
    },
  };
  const points = [
    {
      open_time_ms: candles[0].open_time_ms,
      values: { daily_peak: null, daily_blocked: "0", invalid: "Infinity" },
    },
    {
      open_time_ms: candles[1].open_time_ms,
      values: { daily_peak: null, daily_blocked: "0", invalid: null },
    },
    {
      open_time_ms: candles[2].open_time_ms,
      values: { daily_peak: null, daily_blocked: "1", invalid: null },
    },
    {
      open_time_ms: candles[3].open_time_ms,
      values: { daily_peak: null, daily_blocked: null, invalid: null },
    },
  ];
  const view = render(
    <Chart
      candles={candles}
      indicators={points}
      events={[]}
      equity={[]}
      run={run}
      signals
      fills
    />,
  );
  let calls = mocks.chart.addSeries.mock.calls.slice(start) as unknown[][];
  expect(calls).toHaveLength(2);
  expect((calls[1][1] as { title: string }).title).toBe("Bloqueio diário");
  expect(calls[1][2]).toBe(1);
  expect(calls[1][1]).toMatchObject({ lineType: 1 });
  expect(calls[1][1]).toMatchObject({
    priceFormat: { type: "price", precision: 0, minMove: 1 },
  });
  const stateSeries = mocks.chart.addSeries.mock.results.at(-1)!.value;
  expect(stateSeries.setData).toHaveBeenCalledWith([
    { time: chartTime(points[0].open_time_ms), value: 0, color: "#13dfbe" },
    { time: chartTime(points[1].open_time_ms), value: 0, color: "#13dfbe" },
    { time: chartTime(points[2].open_time_ms), value: 1, color: "#ff626e" },
    { time: chartTime(points[3].open_time_ms) },
  ]);
  const before = mocks.chart.addSeries.mock.calls.length;
  view.rerender(
    <Chart
      candles={candles}
      indicators={points.map((point) => ({
        ...point,
        values: { ...point.values, daily_peak: "1000" },
      }))}
      events={[]}
      equity={[]}
      run={run}
      signals
      fills
    />,
  );
  calls = mocks.chart.addSeries.mock.calls.slice(before) as unknown[][];
  expect(calls).toHaveLength(2);
  expect((calls[0][1] as { title: string }).title).toBe("Pico diário");
  expect(calls[0][1]).toMatchObject({ lineType: 1 });
  expect(calls[0][2]).toBe(1);
  expect((calls[1][1] as { title: string }).title).toBe("Bloqueio diário");
  expect(calls[1][2]).toBe(2);
});

it("explica a ausência das séries diárias em processamentos antigos sem criar painéis vazios", () => {
  const before = mocks.chart.addSeries.mock.calls.length;
  render(
    <Chart
      candles={candles}
      indicators={[
        {
          open_time_ms: candles[0].open_time_ms,
          values: { daily_peak: null, daily_blocked: null },
        },
      ]}
      events={[]}
      equity={[]}
      run={{ ...runs[0], strategy_id: "TV_BAR_UP_DOWN@1" }}
      signals
      fills
    />,
  );
  expect(screen.getByRole("note")).toHaveTextContent(
    "Gere um novo processamento para calculá-los.",
  );
  expect(mocks.chart.addSeries.mock.calls.length - before).toBe(1);
});

it("mostra os dados do marcador sob o mouse e limpa o tooltip ao sair ou ocultar a camada", () => {
  const events = [
    {
      id: "hover-buy",
      seq: 1,
      kind: "fill" as const,
      side: "BUY" as const,
      open_time_ms: candles[0].open_time_ms,
      occurred_at_ms: candles[0].open_time_ms,
      reason: "MARKET_ENTRY",
      price: "123.45000001",
      quantity: "0.00250000",
    },
    {
      id: "hover-sell",
      seq: 2,
      kind: "signal" as const,
      side: "SELL" as const,
      open_time_ms: candles[0].open_time_ms,
      occurred_at_ms: candles[0].open_time_ms,
    },
  ];
  const props = {
    candles,
    indicators: [],
    events,
    equity: [],
    signals: true,
    fills: true,
  };
  const view = render(<Chart {...props} />);
  const host = screen.getByRole("img", { name: /Gráfico de candles/ });
  Object.defineProperties(host, {
    clientWidth: { value: 390, configurable: true },
    clientHeight: { value: 580, configurable: true },
  });
  const hover = mocks.chart.subscribeCrosshairMove.mock.calls.at(-1)![0];
  act(() => hover({ hoveredObjectId: "hover-buy", point: { x: 380, y: 560 } }));
  const tooltip = screen.getByRole("tooltip");
  expect(tooltip).toHaveTextContent("Compra");
  expect(within(tooltip).queryByText("Tipo")).not.toBeInTheDocument();
  expect(
    within(tooltip).getByText("Compra · MARKET_ENTRY"),
  ).toBeInTheDocument();
  expect(
    within(tooltip).queryByText("Código do motivo"),
  ).not.toBeInTheDocument();
  expect(tooltip).toHaveTextContent("Preço123,45000001");
  expect(tooltip).toHaveTextContent("Quantidade0,00250000");
  expect(tooltip.style.left).toBe("102px");
  act(() => hover({ hoveredObjectId: "hover-sell", point: { x: 50, y: 50 } }));
  expect(screen.getByRole("tooltip")).toHaveTextContent("Venda");
  expect(
    within(screen.getByRole("tooltip")).getAllByText("Venda"),
  ).toHaveLength(1);
  expect(
    within(screen.getByRole("tooltip")).queryByText("Preço"),
  ).not.toBeInTheDocument();
  expect(
    within(screen.getByRole("tooltip")).queryByText("Quantidade"),
  ).not.toBeInTheDocument();
  act(() => hover({ point: { x: 50, y: 50 } }));
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  act(() => hover({ hoveredObjectId: "hover-buy", point: { x: 50, y: 50 } }));
  fireEvent.mouseLeave(host.parentElement!);
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  act(() => hover({ hoveredObjectId: "hover-buy", point: { x: 50, y: 50 } }));
  view.rerender(<Chart {...props} fills={false} />);
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  expect(mocks.chart.unsubscribeCrosshairMove).toHaveBeenCalledWith(hover);
  const filteredHover =
    mocks.chart.subscribeCrosshairMove.mock.calls.at(-1)![0];
  act(() =>
    filteredHover({ hoveredObjectId: "hover-buy", point: { x: 50, y: 50 } }),
  );
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  view.unmount();
  expect(mocks.chart.unsubscribeCrosshairMove).toHaveBeenCalledWith(
    filteredHover,
  );
});

it("recorta a janela inclusiva sem recalcular indicadores e restaura dados e zoom ao fechar", () => {
  const source = candles.slice(0, 5);
  const indicators = source.map((c, index) => ({
    open_time_ms: c.open_time_ms,
    values: { sma_short: String(100 + index) },
  }));
  const equity = source.map((c, index) => ({
    open_time_ms: c.open_time_ms,
    equity: String(1000 + index),
  }));
  const events = source.map((c, index) => ({
    id: `window-${index}`,
    seq: index,
    kind: "signal" as const,
    side: "BUY" as const,
    open_time_ms: c.open_time_ms,
    occurred_at_ms: c.open_time_ms,
  }));
  const range = { from: 1, to: 4 };
  mocks.timeScale.getVisibleLogicalRange.mockReturnValue(range);
  render(
    <Chart
      candles={source}
      indicators={indicators}
      equity={equity}
      events={events}
      signals
      fills
    />,
  );
  const originalData = mocks.price.setData.mock.calls.at(-1)![0];
  expect(
    screen.queryByRole("form", { name: "Configurar janela de tempo" }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Editar período" }));
  expect(mocks.price.setData.mock.calls.at(-1)![0]).toEqual(originalData);
  const setTime = (label: string, index: number) =>
    fireEvent.change(screen.getByLabelText(label), {
      target: {
        value: new Date(source[index].open_time_ms).toISOString().slice(0, 23),
      },
    });
  setTime("Tempo inicial (UTC)", 1);
  setTime("Tempo final (UTC)", 3);
  fireEvent.click(screen.getByRole("button", { name: "Iniciar janela" }));
  expect(mocks.price.setData).toHaveBeenLastCalledWith(
    originalData.slice(1, 4),
  );
  expect(mocks.lines.at(-2)!.setData).toHaveBeenLastCalledWith(
    indicators.slice(1, 4).map((p) => ({
      time: chartTime(p.open_time_ms),
      value: Number(p.values.sma_short),
    })),
  );
  expect(mocks.lines.at(-1)!.setData).toHaveBeenLastCalledWith(
    equity.slice(1, 4).map((p) => ({
      time: chartTime(p.open_time_ms),
      value: Number(p.equity),
    })),
  );
  expect(
    mocks.setMarkers.mock.calls.at(-1)![0].map((m: { id: string }) => m.id),
  ).toEqual(["window-1", "window-2", "window-3"]);
  // Editing the fields takes effect only on submission; updates retain the original viewport.
  setTime("Tempo inicial (UTC)", 2);
  expect(mocks.price.setData).toHaveBeenLastCalledWith(
    originalData.slice(1, 4),
  );
  fireEvent.click(screen.getByRole("button", { name: "Atualizar janela" }));
  expect(mocks.price.setData).toHaveBeenLastCalledWith(
    originalData.slice(2, 4),
  );
  fireEvent.click(screen.getByRole("button", { name: "Remover recorte" }));
  expect(mocks.price.setData).toHaveBeenLastCalledWith(originalData);
  expect(mocks.timeScale.setVisibleLogicalRange).toHaveBeenLastCalledWith(
    range,
  );
  expect(mocks.setMarkers.mock.calls.at(-1)![0]).toHaveLength(5);
  expect(
    screen.queryByRole("form", { name: "Configurar janela de tempo" }),
  ).not.toBeInTheDocument();
});

it("rejeita intervalos invertidos ou sem candles sem alterar o gráfico", () => {
  render(
    <Chart
      candles={candles}
      indicators={[]}
      events={[]}
      equity={[]}
      signals
      fills
    />,
  );
  const calls = mocks.price.setData.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "Editar período" }));
  fireEvent.change(screen.getByLabelText("Tempo inicial (UTC)"), {
    target: { value: "2099-01-02T00:00" },
  });
  fireEvent.change(screen.getByLabelText("Tempo final (UTC)"), {
    target: { value: "2099-01-01T00:00" },
  });
  fireEvent.submit(
    screen.getByRole("form", { name: "Configurar janela de tempo" }),
  );
  expect(screen.getByRole("alert")).toHaveTextContent("fim igual ou posterior");
  fireEvent.change(screen.getByLabelText("Tempo final (UTC)"), {
    target: { value: "2099-01-03T00:00" },
  });
  fireEvent.submit(
    screen.getByRole("form", { name: "Configurar janela de tempo" }),
  );
  expect(screen.getByRole("alert")).toHaveTextContent("Nenhum candle");
  expect(mocks.price.setData).toHaveBeenCalledTimes(calls);
});

it("aplica uma janela salva da sessão e mantém o gráfico completo ao reabrir a tela", async () => {
  const { api } = await import("../api");
  const { session } = await import("../mocks/fixtures");
  const saved = await api.saveTimeWindow(session.id, {
    name: "Trecho selecionado",
    start_time_ms: candles[1].open_time_ms,
    end_time_ms: candles[3].open_time_ms,
  });
  const props = {
    sessionId: session.id,
    candles,
    indicators: [],
    events: [],
    equity: [],
    signals: true,
    fills: true,
  };
  let view = render(<Chart {...props} />);
  const originalData = mocks.price.setData.mock.calls.at(-1)![0];
  expect(screen.queryByLabelText("Janelas salvas")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Editar período" }));
  fireEvent.change(await screen.findByLabelText("Janelas salvas"), {
    target: { value: saved.id },
  });
  expect(mocks.price.setData).toHaveBeenLastCalledWith(originalData);
  fireEvent.click(
    screen.getByRole("button", { name: "Utilizar janela salva" }),
  );
  expect(mocks.price.setData).toHaveBeenLastCalledWith(
    originalData.slice(1, 4),
  );
  expect(screen.getByLabelText("Tempo inicial (UTC)")).toHaveValue(
    new Date(candles[1].open_time_ms)
      .toISOString()
      .slice(0, 19)
      .replace(/:00$/, ""),
  );
  fireEvent.change(screen.getByLabelText("Nome da janela"), {
    target: { value: "Meu período" },
  });
  const chartCreations = vi.mocked(createChart).mock.calls.length;
  fireEvent.click(
    screen.getByRole("button", {
      name: "Ocultar edição do período",
    }),
  );
  expect(
    screen.queryByRole("form", { name: "Configurar janela de tempo" }),
  ).not.toBeInTheDocument();
  const compactSummary = screen.getByRole("status", {
    name: "Intervalo da janela ativa",
  });
  expect(compactSummary).toHaveTextContent("Recorte ativo");
  expect(compactSummary).toHaveTextContent("3 candles");
  expect(
    Array.from(
      compactSummary.querySelectorAll("time"),
      (time) => time.dateTime,
    ),
  ).toEqual([
    new Date(saved.start_time_ms).toISOString(),
    new Date(saved.end_time_ms).toISOString(),
  ]);
  expect(mocks.price.setData).toHaveBeenLastCalledWith(
    originalData.slice(1, 4),
  );
  fireEvent.click(
    screen.getByRole("button", {
      name: "Editar período",
    }),
  );
  expect(screen.getByLabelText("Nome da janela")).toHaveValue("Meu período");
  expect(
    screen.getByRole("status", { name: "Intervalo da janela ativa" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Janelas salvas")).toHaveValue(saved.id);
  expect(vi.mocked(createChart)).toHaveBeenCalledTimes(chartCreations);
  // Closing also restores the full chart while the information panel is hidden.
  fireEvent.click(
    screen.getByRole("button", {
      name: "Ocultar edição do período",
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Remover recorte" }));
  expect(mocks.price.setData).toHaveBeenLastCalledWith(originalData);
  expect(
    screen.queryByRole("status", { name: "Intervalo da janela ativa" }),
  ).not.toBeInTheDocument();
  view.unmount();
  view = render(<Chart {...props} />);
  expect(
    screen.queryByRole("form", { name: "Configurar janela de tempo" }),
  ).not.toBeInTheDocument();
  expect(mocks.price.setData).toHaveBeenLastCalledWith(originalData);
  expect(await api.timeWindows(session.id)).toHaveLength(1);
});

it("restaura janela e camadas ao voltar à sessão sem aplicar filtros a outra sessão", () => {
  sessionStorage.clear();
  const source = candles.slice(0, 6);
  const chart = (sessionId: string) => (
    <Chart
      sessionId={sessionId}
      candles={source}
      indicators={[]}
      equity={[]}
      events={[]}
      signals
      fills
    />
  );
  let view = render(chart("preserved-view"));
  fireEvent.click(screen.getByRole("button", { name: "Editar período" }));
  for (const [label, index] of [
    ["Tempo inicial (UTC)", 1],
    ["Tempo final (UTC)", 3],
  ] as const)
    fireEvent.change(screen.getByLabelText(label), {
      target: {
        value: new Date(source[index].open_time_ms).toISOString().slice(0, 23),
      },
    });
  fireEvent.click(screen.getByRole("button", { name: "Iniciar janela" }));
  const filtered = mocks.price.setData.mock.calls.at(-1)![0];
  expect(filtered).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "Camadas do gráfico" }));
  fireEvent.click(screen.getByLabelText("Indicadores técnicos"));
  fireEvent.click(screen.getByLabelText("Barras de volume"));
  view.unmount();

  view = render(chart("other-view"));
  expect(mocks.price.setData.mock.calls.at(-1)![0]).toHaveLength(source.length);
  fireEvent.click(screen.getByRole("button", { name: "Camadas do gráfico" }));
  expect(screen.getByLabelText("Indicadores técnicos")).toBeChecked();
  expect(screen.getByLabelText("Barras de volume")).not.toBeChecked();
  view.unmount();

  view = render(chart("preserved-view"));
  expect(mocks.price.setData).toHaveBeenLastCalledWith(filtered);
  expect(screen.getByLabelText("Indicadores técnicos")).not.toBeChecked();
  expect(screen.getByLabelText("Barras de volume")).toBeChecked();
  expect(
    Date.parse(
      (screen.getByLabelText("Tempo inicial (UTC)") as HTMLInputElement).value +
        "Z",
    ),
  ).toBe(source[1].open_time_ms);
  fireEvent.click(screen.getByRole("button", { name: "Remover recorte" }));
  view.unmount();
  view = render(chart("preserved-view"));
  expect(mocks.price.setData.mock.calls.at(-1)![0]).toHaveLength(source.length);
  view.unmount();
  sessionStorage.clear();
});

it.each(["Zoom +", "Zoom -", "Ver tudo"])(
  "abre em Ver tudo mesmo com enquadramento antigo de %s salvo na sessão",
  (action) => {
    const source = candles.slice(0, 6);
    const chart = (sessionId: string, data = source) => (
      <Chart
        sessionId={sessionId}
        candles={data}
        indicators={[]}
        events={[]}
        equity={[]}
        signals
        fills
      />
    );
    let view = render(chart("zoom-navigation"));
    fireEvent.click(screen.getByRole("button", { name: action }));
    const range =
      action === "Ver tudo" ? { from: -1, to: 6 } : { from: 2.5, to: 4.75 };
    mocks.timeScale.getVisibleLogicalRange.mockReturnValueOnce(range);
    view.unmount();
    const fitCalls = mocks.timeScale.fitContent.mock.calls.length;
    const rangeCalls = mocks.timeScale.setVisibleLogicalRange.mock.calls.length;
    saveChartRange(
      "zoom-navigation",
      "viewport",
      source,
      range as LogicalRange,
    );
    view = render(
      chart(
        "zoom-navigation",
        source.map((c) => ({ ...c })),
      ),
    );
    expect(mocks.timeScale.setVisibleLogicalRange).toHaveBeenCalledTimes(
      rangeCalls,
    );
    expect(mocks.timeScale.fitContent).toHaveBeenCalledTimes(fitCalls + 1);
    view.unmount();
    view = render(chart("another-session"));
    expect(mocks.timeScale.fitContent).toHaveBeenCalledTimes(fitCalls + 2);
    view.unmount();
  },
);

it("recupera o zoom anterior à janela mesmo depois de sair e voltar à sessão", () => {
  const source = candles.slice(0, 6);
  const chart = () => (
    <Chart
      sessionId="window-navigation"
      candles={source}
      indicators={[]}
      events={[]}
      equity={[]}
      signals
      fills
    />
  );
  let view = render(chart());
  fireEvent.click(screen.getByRole("button", { name: "Editar período" }));
  for (const [label, index] of [
    ["Tempo inicial (UTC)", 1],
    ["Tempo final (UTC)", 3],
  ] as const)
    fireEvent.change(screen.getByLabelText(label), {
      target: {
        value: new Date(source[index].open_time_ms).toISOString().slice(0, 23),
      },
    });
  const original = { from: 0.5, to: 5.5 };
  mocks.timeScale.getVisibleLogicalRange.mockReturnValueOnce(original);
  fireEvent.click(screen.getByRole("button", { name: "Iniciar janela" }));
  const filtered = { from: 0.25, to: 2.25 };
  mocks.timeScale.getVisibleLogicalRange.mockReturnValueOnce(filtered);
  view.unmount();
  const fitCalls = mocks.timeScale.fitContent.mock.calls.length;
  const rangeCalls = mocks.timeScale.setVisibleLogicalRange.mock.calls.length;
  view = render(chart());
  expect(mocks.timeScale.fitContent).toHaveBeenCalledTimes(fitCalls + 1);
  expect(mocks.timeScale.setVisibleLogicalRange).toHaveBeenCalledTimes(
    rangeCalls,
  );
  expect(mocks.price.setData.mock.calls.at(-1)![0]).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "Remover recorte" }));
  expect(mocks.timeScale.setVisibleLogicalRange).toHaveBeenLastCalledWith(
    original,
  );
  view.unmount();
});

it("informa a janela aplicada e restaurada ao exportador e remove o destaque ao fechar", () => {
  const onTimeWindowChange = vi.fn();
  const range = {
    start: candles[1].open_time_ms,
    end: candles[3].open_time_ms,
  };
  sessionStorage.setItem(
    "candlelab:session-view:v1:export-window:timeWindow",
    JSON.stringify(range),
  );
  render(
    <Chart
      sessionId="export-window"
      candles={candles}
      indicators={[]}
      events={[]}
      equity={[]}
      signals
      fills
      onTimeWindowChange={onTimeWindowChange}
    />,
  );
  expect(onTimeWindowChange).toHaveBeenLastCalledWith({
    start_time_ms: range.start,
    end_time_ms: range.end,
  });
  fireEvent.click(screen.getByRole("button", { name: "Editar período" }));
  fireEvent.change(screen.getByLabelText("Tempo inicial (UTC)"), {
    target: {
      value: new Date(candles[2].open_time_ms).toISOString().slice(0, 16),
    },
  });
  fireEvent.change(screen.getByLabelText("Tempo final (UTC)"), {
    target: {
      value: new Date(candles[4].open_time_ms).toISOString().slice(0, 16),
    },
  });
  fireEvent.submit(
    screen.getByRole("form", { name: "Configurar janela de tempo" }),
  );
  expect(onTimeWindowChange).toHaveBeenLastCalledWith({
    start_time_ms: candles[2].open_time_ms,
    end_time_ms: candles[4].open_time_ms,
  });
  fireEvent.click(screen.getByRole("button", { name: "Remover recorte" }));
  expect(onTimeWindowChange).toHaveBeenLastCalledWith(undefined);
});

it("alterna o último garfo confirmado, preserva o histórico e restaura a preferência da sessão", () => {
  const source = candles.slice(0, 6);
  const run: Run = {
    ...runs[0],
    kind: "analysis",
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          {
            key: "fork",
            indicator_id: "PIVOT_PITCHFORK@1",
            parameters: { left: 3, right: 3 },
          },
        ],
      }),
    },
    series_metadata: Object.fromEntries(
      [
        "median",
        "parallel_b",
        "parallel_c",
        "a_time_ms",
        "b_time_ms",
        "c_time_ms",
      ].map((key) => [
        `fork__${key}`,
        {
          label: key === "median" ? "Mediana" : key,
          unit: key.endsWith("time_ms") ? "timestamp_ms" : "price",
          pane: "price",
          style: "line",
        },
      ]),
    ),
  };
  const indicators = source.map((c, i) => ({
    open_time_ms: c.open_time_ms,
    values: {
      fork__median: String(10 + i),
      fork__parallel_b: String(20 + i),
      fork__parallel_c: String(30 + i),
      fork__a_time_ms: String(source[0].open_time_ms),
      fork__b_time_ms: String(source[1].open_time_ms),
      fork__c_time_ms: String(source[i < 3 ? 2 : 3].open_time_ms),
    },
  }));
  const original = structuredClone(indicators);
  const onLatestPitchforkOnlyChange = vi.fn();
  const props = {
    sessionId: "pitchfork-view",
    candles: source,
    indicators,
    run,
    events: [],
    equity: [],
    signals: true,
    fills: true,
    onLatestPitchforkOnlyChange,
  };
  const medianData = () => {
    for (let i = mocks.chart.addSeries.mock.calls.length - 1; i >= 0; i--) {
      const [, options] = mocks.chart.addSeries.mock.calls[i] as unknown as [
        unknown,
        { title?: string },
      ];
      if (options?.title?.includes("Mediana"))
        return mocks.chart.addSeries.mock.results[
          i
        ].value.setData.mock.calls.at(-1)![0] as {
          time: number;
          value?: number;
        }[];
    }
    throw Error("Mediana não criada");
  };
  let view = render(<Chart {...props} />);
  expect(medianData().filter((p) => p.value !== undefined)).toHaveLength(6);
  openChartOptions();
  const toggle = screen.getByRole("checkbox", {
    name: "Exibir somente o último garfo confirmado",
  });
  fireEvent.click(toggle);
  expect(medianData().filter((p) => p.value !== undefined)).toHaveLength(3);
  expect(onLatestPitchforkOnlyChange).toHaveBeenLastCalledWith(true);
  fireEvent.click(toggle);
  expect(medianData().filter((p) => p.value !== undefined)).toHaveLength(6);
  fireEvent.click(toggle);
  view.unmount();
  view = render(<Chart {...props} />);
  expect(medianData().filter((p) => p.value !== undefined)).toHaveLength(3);
  expect(indicators).toEqual(original);
});

it.each([
  ["CMF@1", [-1, 1], true],
  ["BALANCE_OF_POWER@1", [-1, 1], true],
  ["TREND_STRENGTH@1", [-1, 1], true],
  ["RELATIVE_VIGOR@1", [-1, 1], true],
  ["SMI_ERGODIC@1", [-1, 1], true],
  ["TRUE_STRENGTH@1", [-100, 100], true],
  ["PPO@1", null, true],
  ["PVO@1", null, true],
  ["TRIX@1", null, true],
  ["DPO@1", null, true],
  ["MFI@1", [0, 100], false],
] as const)(
  "applies the oscillator scale and zero reference without changing %s metadata",
  (id, bounds, automatic) => {
    const start = mocks.chart.addSeries.mock.calls.length;
    const metadata = {
      label: id,
      unit: "ratio" as const,
      pane: "indicator",
      style: "line" as const,
      bounds: bounds ? ([...bounds] as [number, number]) : null,
    };
    render(
      <Chart
        candles={candles}
        indicators={[
          {
            open_time_ms: candles[0].open_time_ms,
            values: { indicator__value: "0.02" },
          },
        ]}
        events={[]}
        equity={[]}
        run={{
          ...runs[0],
          kind: "analysis",
          parameters: {
            indicators_json: JSON.stringify({
              indicators: [
                {
                  key: "indicator",
                  indicator_id: id,
                  parameters: { period: 20 },
                },
              ],
            }),
          },
          series_metadata: { indicator__value: metadata },
        }}
        signals
        fills
      />,
    );
    const index = mocks.chart.addSeries.mock.calls.findIndex(
      (call, index) => index >= start && (call as unknown[])[0] === "line",
    );
    expect(index).toBeGreaterThanOrEqual(start);
    const options = (
      mocks.chart.addSeries.mock.calls[index] as unknown[]
    )[1] as {
      autoscaleInfoProvider?: () => unknown;
    };
    const series = mocks.chart.addSeries.mock.results[index].value;
    if (automatic) {
      expect(options.autoscaleInfoProvider).toBeUndefined();
      expect(series.createPriceLine).toHaveBeenCalledWith(
        expect.objectContaining({
          price: 0,
          title: "Zero",
          lineStyle: 2,
        }),
      );
    } else {
      expect(options.autoscaleInfoProvider?.()).toEqual({
        priceRange: { minValue: bounds![0], maxValue: bounds![1] },
      });
      expect(series.createPriceLine).not.toHaveBeenCalled();
    }
    expect(metadata.bounds).toEqual(bounds);
  },
);

it("autoscales Ergodic lines and histogram with one zero reference per pane", () => {
  const start = mocks.chart.addSeries.mock.calls.length;
  const descriptors = {
    indicator__value: {
      label: "Ergodic value",
      unit: "ratio",
      pane: "indicator",
      style: "line",
      bounds: [-1, 1],
    },
    indicator__signal: {
      label: "Ergodic signal",
      unit: "ratio",
      pane: "indicator",
      style: "line",
      bounds: [-1, 1],
    },
    indicator__histogram: {
      label: "Ergodic histogram",
      unit: "ratio",
      pane: "indicator_histogram",
      style: "histogram",
      bounds: [-2, 2],
    },
  } as const;
  const series_metadata = Object.fromEntries(
    Object.entries(descriptors).map(([key, value]) => [
      key,
      { ...value, bounds: [...value.bounds] as [number, number] },
    ]),
  );
  render(
    <Chart
      candles={candles}
      indicators={[
        {
          open_time_ms: candles[0].open_time_ms,
          values: {
            indicator__value: "0.2",
            indicator__signal: "0.1",
            indicator__histogram: "0.1",
          },
        },
      ]}
      events={[]}
      equity={[]}
      run={{
        ...runs[0],
        kind: "analysis",
        parameters: {
          indicators_json: JSON.stringify({
            indicators: [
              {
                key: "indicator",
                indicator_id: "SMI_ERGODIC@1",
                parameters: {},
              },
            ],
          }),
        },
        series_metadata,
      }}
      signals
      fills
    />,
  );
  const created = mocks.chart.addSeries.mock.calls.flatMap((call, index) => {
    const args = call as unknown[];
    const options = args[1] as {
      title?: string;
      autoscaleInfoProvider?: unknown;
    };
    return index >= start && options.title?.includes("Ergodic")
      ? [
          {
            type: args[0],
            pane: args[2],
            options,
            series: mocks.chart.addSeries.mock.results[index].value,
          },
        ]
      : [];
  });
  expect(created).toHaveLength(3);
  const lines = created.filter((s) => s.type === "line");
  const histogram = created.find((s) => s.type === "histogram")!;
  expect(lines).toHaveLength(2);
  expect(lines[0].pane).toBe(lines[1].pane);
  expect(histogram.pane).not.toBe(lines[0].pane);
  for (const entry of created)
    expect(entry.options.autoscaleInfoProvider).toBeUndefined();
  expect(
    lines.reduce(
      (count, s) => count + s.series.createPriceLine.mock.calls.length,
      0,
    ),
  ).toBe(1);
  expect(histogram.series.createPriceLine).toHaveBeenCalledWith(
    expect.objectContaining({ price: 0, title: "Zero" }),
  );
  expect(series_metadata.indicator__histogram.bounds).toEqual([-2, 2]);
});

it("informa ao relatório a ativação dos desenhos e restaura a preferência da sessão", () => {
  const onRetrospectiveOverlaysChange = vi.fn();
  const props = {
    sessionId: "pdf-retrospective-toggle",
    candles,
    ...makeSeries(runs[0], candles),
    run: {
      ...runs[0],
      parameters: {
        ...runs[0].parameters,
        indicators_json: JSON.stringify({
          indicators: [
            { key: "gaps", indicator_id: "RANGE_GAPS@1", parameters: {} },
          ],
        }),
      },
    },
    signals: true,
    fills: true,
    onRetrospectiveOverlaysChange,
  };
  let view = render(<Chart {...props} />);
  expect(onRetrospectiveOverlaysChange).toHaveBeenLastCalledWith(false);
  openChartOptions();
  fireEvent.click(
    screen.getByRole("checkbox", {
      name: "Desenhos retrospectivos do relatório",
    }),
  );
  expect(onRetrospectiveOverlaysChange).toHaveBeenLastCalledWith(true);
  view.unmount();
  view = render(<Chart {...props} />);
  expect(onRetrospectiveOverlaysChange).toHaveBeenLastCalledWith(true);
  openChartOptions();
  const drawings = () =>
    screen.getByRole("checkbox", {
      name: "Desenhos retrospectivos do relatório",
    });
  expect(drawings()).toBeEnabled();
  expect(drawings()).toBeChecked();
  fireEvent.click(
    screen.getByRole("checkbox", { name: "Indicadores técnicos" }),
  );
  expect(drawings()).toBeDisabled();
  expect(drawings()).not.toBeChecked();
  expect(onRetrospectiveOverlaysChange).toHaveBeenLastCalledWith(false);
  expect(screen.queryByRole("button", { name: "Ver projeções" })).toBeNull();
  fireEvent.click(
    screen.getByRole("checkbox", { name: "Indicadores técnicos" }),
  );
  expect(drawings()).toBeEnabled();
  expect(drawings()).toBeChecked();
  view.rerender(<Chart {...props} run={runs[0]} />);
  expect(screen.queryByRole("group", { name: "Desenhos" })).toBeNull();
  expect(
    screen.queryByRole("checkbox", {
      name: "Desenhos retrospectivos do relatório",
    }),
  ).toBeNull();
  expect(onRetrospectiveOverlaysChange).toHaveBeenLastCalledWith(false);
  expect(
    screen.getByLabelText("Camadas ativas do gráfico"),
  ).not.toHaveTextContent("Desenhos retrospectivos");
  expect(screen.queryByText(/Apresentação retrospectiva:/)).toBeNull();
  view.rerender(<Chart {...props} />);
  expect(drawings()).toBeEnabled();
  expect(drawings()).toBeChecked();
  expect(onRetrospectiveOverlaysChange).toHaveBeenLastCalledWith(true);
  view.unmount();
});

it("informa ao PDF o estado de Barras de volume e restaura a preferência da sessão", () => {
  const onVolumeEnabledChange = vi.fn();
  const props = {
    sessionId: "pdf-volume-layer",
    candles,
    ...makeSeries(runs[0], candles),
    run: runs[0],
    signals: true,
    fills: true,
    onVolumeEnabledChange,
  };
  let view = render(<Chart {...props} />);
  expect(onVolumeEnabledChange).toHaveBeenLastCalledWith(false);
  openChartOptions();
  fireEvent.click(screen.getByRole("checkbox", { name: "Barras de volume" }));
  expect(onVolumeEnabledChange).toHaveBeenLastCalledWith(true);
  view.unmount();
  view = render(<Chart {...props} />);
  expect(onVolumeEnabledChange).toHaveBeenLastCalledWith(true);
  openChartOptions();
  fireEvent.click(screen.getByRole("checkbox", { name: "Barras de volume" }));
  expect(onVolumeEnabledChange).toHaveBeenLastCalledWith(false);
  view.unmount();
});

it.each([
  ["Anterior", { from: -25, to: 75 }],
  ["Próximo", { from: 25, to: 125 }],
] as const)(
  "navega pelo período visível com %s sem alterar o zoom",
  (label, expected) => {
    mocks.timeScale.getVisibleLogicalRange.mockReturnValue({
      from: 0,
      to: 100,
    });
    render(
      <Chart
        candles={candles}
        indicators={[]}
        events={[]}
        equity={[]}
        signals
        fills
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(mocks.timeScale.setVisibleLogicalRange).toHaveBeenLastCalledWith(
      expected,
    );
  },
);

it("posiciona execuções do relógio secundário no horário real dentro do candle principal", () => {
  const at = candles[0].open_time_ms;
  const fill = {
    ...makeSeries(runs[0], candles).events.find(
      (event) => event.kind === "fill",
    )!,
    kind: "fill" as const,
    open_time_ms: at,
    occurred_at_ms: at + 150000,
  };
  expect(markersFor([fill], false, true, undefined, 300000)[0].timeOffset).toBe(
    0.5,
  );
  expect(markersFor([fill], false, true)[0].timeOffset).toBeUndefined();
});

it("mantém as execuções no principal e envia os sinais exclusivamente ao secundário", () => {
  const data = makeSeries(runs[0], candles);
  const view = render(
    <Chart
      candles={candles}
      {...data}
      run={runs[0]}
      signals
      fills
      signalsOnSecondary
    />,
  );
  expect(mocks.setMarkers).toHaveBeenLastCalledWith(
    markersFor(data.events, false, true),
  );
  const executions = mocks.setMarkers.mock.calls.at(-1)![0];
  expect(executions.length).toBeGreaterThan(0);
  expect(
    executions.every((marker: { execution: boolean }) => marker.execution),
  ).toBe(true);
  view.rerender(
    <Chart candles={candles} {...data} run={runs[0]} signals fills />,
  );
  expect(mocks.setMarkers).toHaveBeenLastCalledWith(
    markersFor(data.events, true, true),
  );
});
